"""Take one open page through every way of holding a folding phone.

fold.py OUT.png page.html                    every window, the crease, and what gets lost on the way
fold.py OUT.png a.html b.html [c.html ...]   the first screens of several drafts on one sheet, closed and open

Separate visits check the first screen, reading position and typing. Each visit resizes the same page.
The windows are those of Safari on iPhone Duo, measured in its simulator. The red line is the crease. This is a simulation in Chromium.

Needs Python with Playwright (Chromium) and Pillow.
"""
import argparse
import sys
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

sys.dont_write_bytecode = True
from look import CONTROLS, LEAVE, LIST, SHOW, TROUBLE, WIPE, changed, field, picture, press, write  # noqa: E402

NONE = dict(top=0, right=0, bottom=0, left=0)
# name: width, height, crease (axis, place), height left above the keyboard, safe area
POSES = {
    "closed": (382, 580, None, 306, NONE),
    "two apps side by side": (385, 571, None, None, NONE),
    "closed, on its side": (594, 368, None, 168, NONE),
    "open": (951, 585, ("x", 475), 253, dict(NONE, bottom=34)),
    "open, upright": (669, 867, ("y", 391), 415, dict(NONE, bottom=34)),
    "from the Home Screen, open": (951, 669, ("x", 475), 337, dict(NONE, right=84, bottom=34)),
    "from the Home Screen, on its side": (678, 466, None, 266, dict(NONE, left=84, bottom=34)),
}

FIRST = """selector => [...document.querySelectorAll(selector)].filter(el => {
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
  if (r.width < 2 || r.height < 2 || r.top < -2 || r.bottom > innerHeight + 2 || x < 0 || x > innerWidth || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
  const hit = document.elementFromPoint(x, y)
  return hit && (el.contains(hit) || hit.contains(el))
}).map(el => (el.getAttribute('aria-label') || el.innerText || el.placeholder || el.id || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40))"""

CLOCK = """([left, right]) => {  // words and controls under the clock and the camera
  const found = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement
    if (!walk.currentNode.data.trim() || el.closest('script, style, option') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    const range = document.createRange(); range.selectNodeContents(walk.currentNode)
    const behind = r => {
      if (r.width < 2 || r.bottom <= 0 || r.top >= innerHeight) return false
      const x1 = Math.max(0, r.left), x2 = Math.min(innerWidth, r.right)
      if (x2 <= x1) return false
      const y = (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2
      return (left && x1 < left - 2 && el.contains(document.elementFromPoint(x1 + 1, y))) ||
             (right && x2 > innerWidth - right + 2 && el.contains(document.elementFromPoint(x2 - 1, y)))
    }
    if ([...range.getClientRects()].some(behind)) found.push('"' + (el.innerText || el.textContent).trim().replace(/\\s+/g, ' ').slice(0, 30) + '"')
  }
  const names = [...new Set(found)]
  return names.length ? ['under the clock: ' + names.slice(0, 4).join(', ') + (names.length > 4 ? ' and ' + (names.length - 4) + ' more' : '')] : []
}"""

CREASE = """([axis, at]) => {  // words a person has to read or press at a glance, cut by the crease
  const found = [], still = el => { for (let u = el; u; u = u.parentElement) if (/fixed|sticky/.test(getComputedStyle(u).position)) return true; return false }
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement
    if (!walk.currentNode.data.trim() || el.closest('script, style, option') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    const control = el.closest('button, a, [role=button], [role=tab], label, select'), big = parseFloat(getComputedStyle(el).fontSize) >= 26
    if (!control && !big || axis === 'y' && !still(el)) continue  // upright, whatever scrolls can be moved off the crease
    const range = document.createRange(); range.selectNodeContents(walk.currentNode)
    for (const r of range.getClientRects()) {
      const [from, to] = axis === 'x' ? [r.left, r.right] : [r.top, r.bottom]
      if (r.top < 0 || r.bottom > innerHeight || from > at - 3 || to < at + 3) continue
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)
      if (hit && (el.contains(hit) || hit.contains(el))) { found.push((control ? 'control' : 'large text') + ' on the crease: "' + (el.innerText || el.textContent).trim().replace(/\\s+/g, ' ').slice(0, 40) + '"'); break }
    }
  }
  return [...new Set(found)]
}"""

TARGETS = """([selector, crease, left, right]) => {
  const found = []
  for (const el of document.querySelectorAll(selector)) {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
    if (r.width < 2 || r.height < 2 || !el.checkVisibility({opacityProperty:true, visibilityProperty:true})) continue
    if (!el.contains(document.elementFromPoint(x, y))) continue
    const name = el.getAttribute('aria-label') || el.innerText || el.placeholder || el.id || el.tagName
    if ((left && r.left < left - 2) || (right && r.right > innerWidth - right + 2))
      found.push('control under the clock: "' + name.slice(0, 40) + '"')
    if (!crease) continue
    const [axis, at] = crease
    if (axis === 'y') {
      let parent = el
      while (parent && !/fixed|sticky/.test(getComputedStyle(parent).position)) parent = parent.parentElement
      if (!parent) continue
    }
    const [start, end] = axis === 'x' ? [r.left, r.right] : [r.top, r.bottom]
    if (start < at - 3 && end > at + 3) found.push('control on the crease: "' + name.slice(0, 40) + '"')
  }
  return found
}"""
HELD = """() => { const el = window.heldField; return { there: !!el?.isConnected && el.checkVisibility({opacityProperty:true, visibilityProperty:true}), focus: document.activeElement === el, value: el?.value ?? null, caret: el?.selectionStart ?? null } }"""
STATE = """() => [...document.querySelectorAll('[aria-pressed=true], [aria-selected=true], [aria-current]:not([aria-current=false]), [aria-expanded=true], :checked, dialog[open], [role=dialog]')]
  .filter(el => el.checkVisibility() || el.matches('input, option')).map(el => (el.getAttribute('aria-label') || el.labels?.[0]?.innerText || el.innerText || el.value || el.id).trim().replace(/\\s+/g, ' ').slice(0, 40)).sort()"""
PLACE = """() => {  // the thing being read: the first list item, row or heading in the upper half
  const all = [...document.querySelectorAll('li, tr, h2, h3, h4, article, section > div, p')].filter(el => { const r = el.getBoundingClientRect(); return r.height > 8 && r.top >= innerHeight * .15 && r.top < innerHeight * .6 && el.checkVisibility() })
  window.heldPlace = all[0]; return all[0]?.innerText.trim().replace(/\\s+/g, ' ').slice(0, 40)
}"""
IN_VIEW = "() => { const r = window.heldPlace?.getBoundingClientRect(); return !!window.heldPlace?.isConnected && r.bottom > 0 && r.top < innerHeight }"


class Phone:
    def __init__(self, browser, path, errors=None):
        context = browser.new_context(viewport=dict(width=382, height=580), has_touch=True, is_mobile=True, reduced_motion="reduce")
        self.page = context.new_page()
        self.page.set_default_timeout(4000)
        self.cdp = context.new_cdp_session(self.page)
        self.cover = False
        self.errors = [] if errors is None else errors
        self.page.on("pageerror", lambda e: self.errors.append(str(e).splitlines()[0]))
        self.hold("closed")
        self.page.goto(path.resolve().as_uri())
        self.page.evaluate("document.fonts.ready")
        self.page.wait_for_timeout(900)
        self.cover = self.page.evaluate("/viewport-fit\\s*=\\s*cover/.test(document.querySelector('meta[name=viewport]')?.content)")

    def window(self, pose):
        """A page without viewport-fit=cover never gets the strip with the clock. Its window is narrower instead."""
        width, height, crease, left, insets = POSES[pose]
        strip = insets["left"] + insets["right"]
        return (width, height, crease, left, insets) if self.cover or not strip else (width - strip, height, crease, left, NONE)

    def hold(self, pose, half=False):
        width, height, crease, _, insets = self.window(pose)
        self.page.set_viewport_size(dict(width=width, height=height))
        self.cdp.send("Emulation.setSafeAreaInsetsOverride", dict(insets=insets))
        if half:  # what a browser with the segment queries switched on would report
            feature = dict(orientation="vertical" if crease[0] == "x" else "horizontal", offset=crease[1], maskLength=0)
            self.cdp.send("Emulation.setDeviceMetricsOverride", dict(width=width, height=height, deviceScaleFactor=1, mobile=True, displayFeature=feature, devicePosture=dict(type="folded")))
        self.page.wait_for_timeout(500)

    def obstacles(self, pose):
        _, _, crease, _, insets = self.window(pose)
        left, right = insets["left"], insets["right"]
        found = self.page.evaluate(TARGETS, [CONTROLS + ", a[href]", crease, left, right])
        if crease:
            found += self.page.evaluate(CREASE, crease)
        if left or right:
            found += self.page.evaluate(CLOCK, [left, right])
        return list(dict.fromkeys(found))

    def photo(self, pose, keyboard=False, pushed=0):
        """The window with the crease and the clock drawn in. With the keyboard up, only the part it leaves free."""
        width, height, crease, left, insets = self.window(pose)
        shot = picture(self.page)
        draw = ImageDraw.Draw(shot, "RGBA")
        if crease:
            axis, at = crease
            draw.line([(at, 0), (at, height)] if axis == "x" else [(0, at), (width, at)], fill="#ff0055", width=2)
        for side in ("left", "right"):  # clock and camera
            if insets[side]:
                draw.rectangle((0, 0, insets["left"], height) if side == "left" else (width - insets["right"], 0, width, height), fill=(0, 0, 0, 90))
        return shot.crop((0, pushed, width, pushed + left)) if keyboard else shot


def compare(out, paths):
    """One row per draft, closed and open. The letters say nothing about who made a draft or when."""
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        sheet = Image.new("RGB", (1500, 625 * len(paths) + 40), "#d8d8d8")
        for n, path in enumerate(paths):
            phone, y = Phone(browser, path), 40 + n * 625
            write(ImageDraw.Draw(sheet), (24, y), chr(65 + n), 48)
            for x, pose in ((90, "closed"), (500, "open")):
                phone.hold(pose)
                sheet.paste(phone.photo(pose), (x, y))
        browser.close()
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)
    print(out)


def start_typing(phone):
    """Find a field, if need be behind the buttons of the first screen, and leave a sentence unfinished in it."""
    page, tried = phone.page, set()
    for _ in range(6):
        controls = page.evaluate(LIST, CONTROLS)
        fields = [c for c in controls if field(c) and c["name"] not in tried and c["type"] in ("text", "search", "textarea", "email", "tel", "")]
        if fields:
            chosen = fields[0]
            el = page.locator(CONTROLS).nth(chosen["i"])
            el.evaluate(SHOW)
            if not el.is_editable():
                tried.add(chosen["name"])
                continue
            el.click()
            el.evaluate("el => { window.heldField = el }")
            el.fill("Half a sen")
            page.evaluate("() => { const el = window.heldField; if (el?.isConnected && el.selectionStart != null) el.setSelectionRange(6, 6) }")
            return chosen["name"]
        fresh = [c for c in controls if c["name"] not in tried and c["tag"] in ("BUTTON", "A", "SUMMARY") and not LEAVE.search(c["name"])]
        fresh.sort(key=lambda c: (not any(w in c["name"].lower() for w in ("add", "new", "edit", "write", "note", "own", "book", "order", "+")), bool(WIPE.search(c["name"]))))
        if not fresh:
            return None
        tried.add(fresh[0]["name"])
        try:
            page.locator(CONTROLS).nth(fresh[0]["i"]).evaluate(SHOW)
            press(page, fresh[0])
            page.wait_for_timeout(500)
        except Exception:
            pass


def fold(out, path):
    lines, tiles, seen, errors = [], [], {}, []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        phone = Phone(browser, path, errors)
        page, main = phone.page, None
        for pose in POSES:
            phone.hold(pose)
            tiles.append((pose, phone.photo(pose)))
            found, first = page.evaluate(TROUBLE), page.evaluate(FIRST, CONTROLS)
            if main is None:
                main = first
                lines.append("closed, on the first screen: " + ", ".join(filter(None, first)))
            if gone := [name for name in dict.fromkeys(main) if name and name not in first]:
                found.append("no longer on the first screen: " + ", ".join(gone[:5]) + (f" and {len(gone) - 5} more" if len(gone) > 5 else ""))
            found += phone.obstacles(pose)
            for fault in found:
                seen.setdefault(fault, []).append(pose)
        for fault, poses in seen.items():
            lines.append(f"  {fault}  [{'everywhere' if len(poses) == len(POSES) else '; '.join(poses)}]")
        if page.evaluate("!/^100%$/.test(getComputedStyle(document.documentElement).webkitTextSizeAdjust)"):
            lines.append("  check text enlargement in Safari: set -webkit-text-size-adjust: 100% on html")
        phone.hold("open", half=True)
        half = phone.photo("open")
        if changed(dict(tiles)["open"], half):
            tiles.append(("open, half folded, once the browser says so", half))
            lines += [f"  {fault}  [half folded]" for fault in phone.obstacles("open")]

        page.context.close()
        phone = Phone(browser, path, errors)  # reading on: is the same thing still there after opening?
        page = phone.page
        page.evaluate("scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * .5, behavior: 'instant' })")
        page.wait_for_timeout(300)
        reading = page.evaluate(PLACE) if page.evaluate("scrollY > 40") else None
        for pose in ("open", "closed") if reading else ():
            phone.hold(pose)
            if not page.evaluate(IN_VIEW):
                lines.append(f"  the reader loses the place, now {pose}: {reading}")

        page.context.close()
        phone = Phone(browser, path, errors)  # typing: the same field, words, cursor and choices all the way round
        page, name = phone.page, start_typing(phone)
        if name:
            before = page.evaluate(STATE)
            for pose in ("closed", "open", "open, upright", "closed, on its side", "closed"):
                phone.hold(pose)
                held = page.evaluate(HELD)
                for wrong, what in ((not held["there"], "the field is gone"), (held["value"] != "Half a sen", "the words are gone"), (not held["focus"], "the field lost its focus"), (held["caret"] not in (6, None), "the cursor moved")):
                    if wrong:
                        lines.append(f"  typing in {name}, now {pose}: {what}")
                        break
                if held["there"] and f"typing, {pose}" not in dict(tiles):
                    page.evaluate("room => { const r = heldField.getBoundingClientRect(); if (r.bottom > room - 8 || r.top < 0) for (let u = heldField.parentElement; u; u = u.parentElement) if (u === document.documentElement || /auto|scroll/.test(getComputedStyle(u).overflowY) && u.scrollHeight > u.clientHeight + 1) { u.scrollBy({ top: r.top + r.height / 2 - room / 2, behavior: 'instant' }); break } }", POSES[pose][3])
                    # a field in a fixed panel can't be scrolled, so Safari pushes the whole window up
                    page.evaluate("room => { const r = heldField.getBoundingClientRect(), up = Math.min(innerHeight - room, r.top + r.height / 2 - room / 2); window.pushed = r.bottom > room ? up : 0 }", POSES[pose][3])
                    tiles.append((f"typing, {pose}", phone.photo(pose, True, round(page.evaluate("pushed")))))
            after = page.evaluate(STATE)
            if after != before:
                lines.append(f"  after opening and closing, chosen or open is {after or 'nothing'}, before it was {before or 'nothing'}")
        else:
            lines.append("  found no field to type in")
        lines += [f"  error: {e}" for e in dict.fromkeys(errors)]
        browser.close()

    across, x, y, high, placed = 2090, 20, 20, 0, []
    for name, shot in tiles:  # one scale for all, so a small window looks small
        if x + shot.width > across:
            x, y, high = 20, y + high + 56, 0
        placed.append((x, y, name, shot))
        x, high = x + shot.width + 20, max(high, shot.height)
    sheet = Image.new("RGB", (across, y + high + 52), "#d8d8d8")
    draw = ImageDraw.Draw(sheet)
    for x, y, name, shot in placed:
        write(draw, (x, y), name, 20)
        sheet.paste(shot, (x, y + 32))
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)
    print("\n".join(dict.fromkeys(lines)), f"\n  {len(tiles)} pictures on {out}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("out", type=Path)
    parser.add_argument("pages", type=Path, nargs="+")
    args = parser.parse_args()
    fold(args.out, args.pages[0]) if len(args.pages) == 1 else compare(args.out, args.pages)
