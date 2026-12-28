"""See your work the way someone else will.

look.py compare OUT.png a.html b.html [c.html ...]   the first screens of several drafts on one sheet, phone and desktop
look.py use OUT_FOLDER page.html                     press every control, one at a time, and put every state on one sheet
look.py play OUT_FOLDER page.html                    go on pressing without a reset, the way a whole day goes, then reload

Needs Python with Playwright (Chromium) and Pillow.
"""
import argparse
import re
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import date, timedelta
from io import BytesIO
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

PHONE, DESKTOP = (390, 844), (1280, 800)
CONTROLS = "button, [role=button], [role=tab], [role=switch], input:not([type=hidden]), select, textarea, summary, a[href^='#']"
LIST = """selector => [...document.querySelectorAll(selector)].map((el, i) => {
  const box = el.getBoundingClientRect(), label = el.labels?.[0]
  const shown = [el, label].some(e => e && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 1)
  const name = (el.getAttribute('aria-label') || el.innerText || label?.innerText || el.title || el.placeholder || el.value || el.id || el.tagName).trim().replace(/\\s+/g, ' ')
  const top = (label && box.width < 2 ? label.getBoundingClientRect() : box).top + scrollY
  return { i, name: name.slice(0, 60), tag: el.tagName, type: el.type || '', kind: el.className + '|' + (el.innerText || '').trim().split(/\\s+/).slice(0, 2).join(' ').replace(/\\d+/g, '#'), shown, bad: el.matches('[aria-invalid=true], :user-invalid'), held: el === document.activeElement && !!el.value, about: [el.type, el.name, el.id, el.autocomplete, el.inputMode, label?.innerText].join(' ').toLowerCase(), off: el.disabled || el.getAttribute('aria-disabled') === 'true', top: Math.round(top) }
}).filter(c => c.shown && !c.off)"""


SHOW = """el => {  // like a person scrolling: only what can really be scrolled
  const thing = el.labels?.[0] && el.getBoundingClientRect().width < 24 ? el.labels[0] : el
  const middle = () => { const r = thing.getBoundingClientRect(); return r.top + r.height / 2 }
  for (let u = thing.parentElement; u && u !== document.body; u = u.parentElement) if (/auto|scroll/.test(getComputedStyle(u).overflowY) && u.scrollHeight > u.clientHeight + 1) {
    const r = u.getBoundingClientRect(); u.scrollTo({ top: u.scrollTop + middle() - r.top - r.height / 2, behavior: 'instant' })
  }
  for (let u = thing.parentElement; u && u !== document.body; u = u.parentElement) if (/auto|scroll/.test(getComputedStyle(u).overflowX) && u.scrollWidth > u.clientWidth + 1) {
    const r = u.getBoundingClientRect(), t = thing.getBoundingClientRect(); u.scrollTo({ left: u.scrollLeft + t.left + t.width / 2 - r.left - r.width / 2, behavior: 'instant' })
  }
  scrollTo({ top: scrollY + middle() - innerHeight / 2, behavior: 'instant' })
  const r = thing.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
  return !!hit && (thing.contains(hit) || hit.contains(thing))
}"""


def write(draw, at, text, size=22, fill="#111"):
    draw.text(at, text, fill=fill, font=ImageFont.load_default(size))


def picture(page):
    return Image.open(BytesIO(page.screenshot())).convert("RGB")


def opened(browser, path, size):
    page = browser.new_page(viewport=dict(width=size[0], height=size[1]), reduced_motion="reduce")
    page.set_default_timeout(4000)
    page.goto(path.resolve().as_uri())
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(900)
    return page


def compare(out, paths):
    """One row per draft. The letters say nothing about who made a draft or when."""
    high = 620
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        rows = []
        for path in paths:
            shots = []
            for size in (PHONE, DESKTOP):
                page = opened(browser, path, size)
                shots.append(picture(page))
                page.close()
            rows.append([shot.resize((round(shot.width * high / shot.height), high), Image.LANCZOS) for shot in shots])
        browser.close()
    sheet = Image.new("RGB", (sum(s.width for s in rows[0]) + 120, (high + 40) * len(rows) + 40), "#d8d8d8")
    draw = ImageDraw.Draw(sheet)
    for n, shots in enumerate(rows):
        x, y = 80, 40 + n * (high + 40)
        write(draw, (24, y), chr(65 + n), 48)
        for shot in shots:
            sheet.paste(shot, (x, y))
            x += shot.width + 24
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)
    print(out)


def changed(before, after):
    """True when more than a hover is different."""
    spots = ImageChops.difference(before, after).convert("L").point(lambda v: 255 * (v > 24))
    return spots.histogram()[255] >= 0.0004 * after.width * after.height


FIELDS = ("text", "search", "email", "tel", "number", "url", "password", "date", "time")


def field(control):
    return control["tag"] == "TEXTAREA" or control["type"] in FIELDS


def answer(control, refused):
    """Something the field accepts. A long name first, and when the page refuses it a short one, then a number."""
    about = control["about"]
    for word, text in (("mail", "robin@example.com"), ("url", "https://example.com"), ("number", "3"), ("date", str(date.today() + timedelta(7))), ("time", "12:30")):
        if control["type"].endswith(word) or word == "mail" and word in about:
            return text
    if re.search(r"\bzip|post(al)? ?code|numeric|\btel\b|phone", about):
        return "12345" if not re.search(r"\btel\b|phone", about) else "555 0142"
    if "decimal" in about:
        return "3"
    return ("Bartholomew Featherstonehaugh", "Robin", "3")[min(max(refused, control["name"].endswith(")")), 2)]  # one long name per kind of field


def press(page, control, text=None):
    """Operate one control the way a person would."""
    el = page.locator(CONTROLS).nth(control["i"])
    kind = control["type"]
    if kind == "range":
        el.focus()
        before = el.input_value()
        page.keyboard.press("End")
        if el.input_value() == before:
            page.keyboard.press("Home")
    elif control["tag"] == "SELECT":
        el.select_option(index=el.evaluate("el => { const free = [...el.options].filter(o => !o.disabled && !o.selected); return (free.pop() || el.options[0]).index }"))
    elif kind in ("radio", "checkbox"):
        el.evaluate("el => (el.labels?.[0] && el.getBoundingClientRect().width < 24 ? el.labels[0] : el).click()")
    elif field(control) and (text or kind not in ("date", "time")):
        el.fill(text or ("12" if kind == "number" else "A longer answer than expected"))
        el.blur()
    elif kind not in ("date", "time", "color", "file"):
        el.click()


WORDS = "() => document.body.innerText.replace(/\\d+/g, '').replace(/\\s+/g, ' ').trim()"


LEAVE = re.compile(r"\b(close|cancel|back|not now|skip)\b|^[×✕✖x]$", re.I)


def follow_up(page, known):
    """The first button that wasn't there before."""
    fresh = [c for c in page.evaluate(LIST, CONTROLS) if c["name"] not in known and c["tag"] in ("BUTTON", "A") and not LEAVE.search(c["name"])]
    return fresh[0] if fresh else None


def hurry(browser, path, size, control, known):
    """Press a button and the one it brings up, once right away and once after a pause. Both must end the same."""
    ends = []
    for pause in (40, 1300):
        page = opened(browser, path, size)
        page.locator(CONTROLS).nth(control["i"]).evaluate(SHOW)
        press(page, control)
        page.wait_for_timeout(pause)
        second = follow_up(page, known)
        if second:
            page.locator(CONTROLS).nth(second["i"]).click(force=True)
            page.wait_for_timeout(900)
            ends.append((second["name"], page.evaluate(WORDS)))
        page.close()
    if len(ends) == 2 and ends[0][0] == ends[1][0] and ends[0][1] != ends[1][1]:
        return f"  quick hands: {ends[0][0]}, pressed right after {control['name']}, does something else than a second later"


OUT = """el => { const r = (el.labels?.[0] && el.getBoundingClientRect().width < 24 ? el.labels[0] : el).getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
  return r.width > 1 && !el.closest('[inert]') && (x < 0 || y < 0 || x > innerWidth || y > innerHeight) }"""


def try_all(path, size, chosen, known):
    """Each control gets a fresh page, so one press never hides behind another. Returns (lines, tile) per control."""
    found = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for control, first in chosen:
            page, errors, lines, tile = opened(browser, path, size), [], [], None
            page.on("pageerror", lambda e: errors.append(str(e).splitlines()[0]))
            try:
                page.locator(CONTROLS).nth(control["i"]).evaluate(SHOW)
                page.wait_for_timeout(150)
                before = picture(page)
                press(page, control)
                page.wait_for_timeout(700)
                after = picture(page)
                if changed(before, after):
                    tile = (control["name"], after)
                    if size == DESKTOP and control["tag"] == "BUTTON" and first and follow_up(page, known):
                        lines.append(hurry(browser, path, size, control, known))
                else:
                    lines.append(f"  nothing visible changed: {control['name']}")
            except Exception as problem:
                lines.append(f"  could not press: {control['name']} ({str(problem).splitlines()[0][:90]})")
            lines += [f"  error after {control['name']}: {e}" for e in dict.fromkeys(errors)]
            page.close()
            found.append(([line for line in lines if line], tile))
        browser.close()
    return found


def walk(path, size, limit=28, hands=3):
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = opened(browser, path, size)
        rest, controls = ("at rest", picture(page)), page.evaluate(LIST, CONTROLS)
        browser.close()
    below = [c["name"] for c in controls if c["top"] > size[1] - 24]
    lines = [f"{size[0]} px: {len(controls)} controls, {len(controls) - len(below)} on the first screen"]
    if below:
        lines.append("  below the first screen: " + ", ".join(dict.fromkeys(below))[:300])
    chosen, kinds = [], {}
    for control in controls:  # the same button in every row is tried twice
        kinds[control["kind"]] = kinds.get(control["kind"], 0) + 1
        if kinds[control["kind"]] < 3 and len(chosen) < limit:
            chosen.append((control, kinds[control["kind"]] == 1))
    found, known = [None] * len(chosen), {c["name"] for c in controls}
    with ThreadPoolExecutor(hands) as pool:
        parts = [pool.submit(try_all, path, size, chosen[n::hands], known) for n in range(hands)]
    for n, part in enumerate(parts):
        found[n::hands] = part.result()
    return lines + [line for some, _ in found for line in some], [rest] + [tile for _, tile in found if tile]


TROUBLE = """() => {
  const found = [], seen = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  if (document.documentElement.scrollWidth > innerWidth + 1) found.push('the page is wider than the screen')
  const name = el => '"' + (el.innerText || el.getAttribute('aria-label') || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40) + '"'
  const fixed = el => { for (let u = el; u; u = u.parentElement) if (/fixed|sticky/.test(getComputedStyle(u).position)) return true; return false }
  const up = function* (el) { for (let u = el; u && u !== document.body; u = u.parentElement) yield u }
  const unseen = el => [...up(el)].some(u => { const r = u.getBoundingClientRect(), c = getComputedStyle(u)
    return u.ariaHidden === 'true' && c.opacity < .05 || (r.width < 3 || r.height < 3) && c.overflow !== 'visible' || /inset\\((50|100)%/.test(c.clipPath) || /rect\\([01]px/.test(c.clip) })
  const scrolls = el => [...up(el)].some(u => /auto|scroll/.test(getComputedStyle(u).overflowX + getComputedStyle(u).overflowY) && (u.scrollHeight > u.clientHeight + 1 || u.scrollWidth > u.clientWidth + 1))
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), texts = []
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement
    if (!walk.currentNode.data.trim() || !seen(el) || el.closest('svg, script, style, option') || unseen(el)) continue
    const range = document.createRange(); range.selectNodeContents(walk.currentNode)
    const box = range.getBoundingClientRect()
    if (box.width < 2 || box.height < 2) continue
    for (const box_ of up(el)) {
      const css = getComputedStyle(box_), edge = box_.getBoundingClientRect()
      if (css.overflowX === 'hidden' && (box.right > edge.right + 2 || box.left < edge.left - 2)) { found.push('cut off sideways: ' + name(el)); break }
      if (css.overflowY === 'hidden' && (box.bottom > edge.bottom + box.height / 4 || box.top < edge.top - box.height / 4)) { found.push('cut off above or below: ' + name(el)); break }
      if (/auto|scroll/.test(css.overflowX + css.overflowY)) break
    }
    if ((box.top + scrollY < -2 || box.left + scrollX < -2) && !scrolls(el) && !fixed(el)) found.push('starts outside the page: ' + name(el))
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2]
    if ([...up(el)].some(u => { const r = u.getBoundingClientRect(), c = getComputedStyle(u); return c.overflowY !== 'visible' && (y < r.top || y > r.bottom) || c.overflowX !== 'visible' && (x < r.left || x > r.right) })) continue  // scrolled away inside its box
    if (box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth) texts.push([el, box])
  }
  for (const [el, box] of texts) {
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    if (top && !el.contains(top) && !top.contains(el) && !top.closest('dialog, [role=dialog], label') && ![...up(el)].some(u => getComputedStyle(u).mixBlendMode !== 'normal')) {
      const bar = [top, ...(function* () { for (let u = top.parentElement; u; u = u.parentElement) yield u })()].find(u => /fixed|sticky/.test(getComputedStyle(u).position))
      const solid = [top, ...(function* () { for (let u = top.parentElement; u && !u.contains(el); u = u.parentElement) yield u })()].some(u => /^(IMG|CANVAS|VIDEO)$/.test(u.tagName) || !/^rgba.*, 0\\)$|transparent/.test(getComputedStyle(u).backgroundColor))
      if (!bar && solid) found.push(name(el) + ' lies under ' + name(top))
    }
  }
  const lines = texts.flatMap(([el]) => [...el.childNodes].filter(n => n.nodeType === 3 && n.data.trim()).flatMap(n => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()].filter(b => b.width > 3).map(b => [el, b]) }))
  const front = el => { const d = [...document.querySelectorAll('dialog[open], [role=dialog]')].filter(seen).pop(); return !d || d.contains(el) }
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const [a, p] = lines[i], [b, q] = lines[j]
    if (a === b || a.contains(b) || b.contains(a) || !front(a) || !front(b)) continue
    if (a.textContent === b.textContent && Math.abs(p.left - q.left) + Math.abs(p.top - q.top) < 3) continue  // two layers of one drawing
    const w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top)
    if (w > 4 && h > .55 * Math.min(p.height, q.height) && !fixed(a) && !fixed(b)) found.push(name(a) + ' runs into ' + name(b))
  }
  return [...new Set(found)]
}"""


UNDO = re.compile(r"\bundo\b|\b(put|bring|take)\b.*\bback\b|\brestore\b", re.I)
WIPE = re.compile(r"\b(clear|reset|delete all|remove all|discard|start (over|fresh|empty|again|new|with))\b", re.I)


def day(path, size, steps=40):
    """Press on and on in one page. New controls come first, so dialogs and follow-up steps get their turn.
    Fields get answers they accept, so an order reaches its confirmation."""
    lines, tiles, done, errors = [], [], {}, []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = opened(browser, path, size)
        page.on("pageerror", lambda e: errors.append(str(e).splitlines()[0]))
        known, there, button, owed = {}, set(), None, None  # owed: the button that was refused gets another press once its fields are right
        for step in range(steps):
            controls, usable, seen = page.evaluate(LIST, CONTROLS), [], {}
            for c in controls:  # three name fields are three fields
                seen[c["name"]] = seen.get(c["name"], 0) + 1
                c["name"] += f" ({seen[c['name']]})" if field(c) and seen[c["name"]] > 1 else ""
                if field(c) and c["tag"] != "TEXTAREA" and c["held"] and c["name"] in there and done.get(c["name"]) and not c["bad"]:  # the page sent the person back here
                    c["bad"] = True
                    lines.append(f"  step {step}, the page returns to a field but doesn't mark it with aria-invalid: {c['name']}")
            there = {c["name"] for c in controls if not c["held"]}
            if button and any(field(c) and c["bad"] for c in controls):
                owed, button = button, None
                done[owed] -= 1
            for c in controls:
                times, undo = done.get(c["name"], 0), bool(UNDO.search(c["name"]))
                if field(c):
                    if times and not (c["bad"] and times < 3):
                        continue  # filled in and accepted
                elif times > 1 or done.get("undo" if undo else c["kind"], 0) >= (1 if undo else 4):
                    continue  # an undo pressed again and again would never let the day get anywhere
                try:
                    if page.locator(CONTROLS).nth(c["i"]).evaluate(SHOW):
                        usable.append(c)
                    elif page.locator(CONTROLS).nth(c["i"]).evaluate(OUT):
                        lines.append(f"  step {step}, nobody can scroll to it: {c['name']}")
                except Exception:
                    pass
            if not usable:
                break
            # a refused answer first, then what is new, fields before buttons, leaving after finishing, and wiping everything only late in the day
            pick = min(usable, key=lambda c: (bool(WIPE.search(c["name"])) and step < steps * .6, not (field(c) and c["bad"]), c["name"] != owed,
                                              done.get(c["name"], 0), known.get(c["name"], -step) if c["name"] in known else -steps, not field(c), bool(LEAVE.search(c["name"])), c["i"]))
            for c in controls:
                known.setdefault(c["name"], step)
            button, owed = (button, owed) if field(pick) else (pick["name"], None)
            try:
                page.locator(CONTROLS).nth(pick["i"]).evaluate(SHOW)
                before = picture(page)
                press(page, pick, answer(pick, max(done.get(pick["name"], 0), pick["bad"])))
            except Exception as problem:
                before = None
                lines.append(f"  step {step + 1}, could not press {pick['name']}: {str(problem).splitlines()[0][:80]}")
            done[pick["name"]] = done.get(pick["name"], 0) + 1
            group = "undo" if UNDO.search(pick["name"]) else pick["kind"]
            done[group] = done.get(group, 0) + 1
            page.wait_for_timeout(600 if size == PHONE else 120)  # calm hands on the phone, quick ones on the desktop
            after = picture(page)
            if before and not field(pick) and not changed(before, after):
                page.wait_for_timeout(700)
                after = picture(page)
                if not changed(before, after) and pick["tag"] != "SELECT":
                    verdict = "nothing happened"
                    try:
                        page.wait_for_timeout(600)
                        press(page, pick, answer(pick, 0))
                        page.wait_for_timeout(500)
                        if changed(before, after := picture(page)):
                            verdict = "swallowed when pressed quickly, works a moment later"
                    except Exception:
                        pass
                    lines.append(f"  step {step + 1}, {verdict}: {pick['name']}")
            tiles.append((f"{step + 1} {pick['name']}", after))
            lines += [f"  step {step + 1}, after {pick['name']}: {t}" for t in page.evaluate(TROUBLE)]
        before = page.evaluate(WORDS)
        page.reload()
        page.wait_for_timeout(900)
        after = page.evaluate(WORDS)
        fresh = opened(browser, path, size).evaluate(WORDS)
        tiles.append(("after a reload", picture(page)))
        if before != fresh:
            lines.append("  after a reload the page is as new. Fine for a marked sample, a fault for one's own entries" if after == fresh else "  a reload keeps what was done")
        browser.close()
    said, kept = set(), [f"{size[0]} px: {len(tiles) - 1} presses in one go"]
    for line in lines + [f"  error: {e}" for e in dict.fromkeys(errors)]:
        fault = re.sub(r"^  step \d+, (after .*?: )?", "", line)
        if fault not in said:
            said.add(fault)
            kept.append(line)
    return kept, tiles


def sheets(folder, path, how, title):
    folder.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(2) as pool:
        walks = [pool.submit(how, path, size) for size in (PHONE, DESKTOP)]
    for size, done in zip((PHONE, DESKTOP), walks):
        lines, tiles = done.result()
        wide, across = (300, 6) if size == PHONE else (620, 3)
        high = round(wide * size[1] / size[0])
        sheet = Image.new("RGB", (across * (wide + 20) + 20, -(-len(tiles) // across) * (high + 56) + 20), "#d8d8d8")
        draw = ImageDraw.Draw(sheet)
        for n, (name, shot) in enumerate(tiles):
            x, y = 20 + n % across * (wide + 20), 20 + n // across * (high + 56)
            write(draw, (x, y), name[: wide // 11], 20)
            sheet.paste(shot.resize((wide, high), Image.LANCZOS), (x, y + 32))
        file = folder / f"{title}-{size[0]}.png"
        sheet.save(file)
        print("\n".join(lines), f"\n  {len(tiles)} pictures on {file}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=["compare", "use", "play"])
    parser.add_argument("out", type=Path)
    parser.add_argument("pages", type=Path, nargs="+")
    args = parser.parse_args()
    if args.what == "compare":
        compare(args.out, args.pages)
    else:
        sheets(args.out, args.pages[0], *((walk, "states") if args.what == "use" else (day, "day")))
