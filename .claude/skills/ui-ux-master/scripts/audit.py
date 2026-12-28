"""Audit one trusted local page or URL. Install playwright, Pillow and Playwright Chromium."""
import argparse
import json
from io import BytesIO
from pathlib import Path
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

PROBE = Path(__file__).with_name("inspect.js").read_text()
SPACING = Path(__file__).with_name("spacing.js").read_text()
STATES = Path(__file__).with_name("states.js").read_text()
GLYPHS = """async ({ choose, at }) => {
  const brush = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const texts = () => {
    const nodes = []
    for (const root of document.querySelectorAll('[data-over-art]:not([data-over-art] *)')) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) if (walker.currentNode.data.trim()) nodes.push(walker.currentNode)
    }
    return nodes.map(read)
  }
  const read = (node) => {
    const el = node.parentElement, style = getComputedStyle(el), size = parseFloat(style.fontSize)
    brush.clearRect(0, 0, 1, 1)
    brush.fillStyle = el instanceof SVGElement ? style.fill : style.webkitTextFillColor
    brush.fillRect(0, 0, 1, 1)
    const ink = [...brush.getImageData(0, 0, 1, 1).data]
    for (let up = el; up; up = up.parentElement) ink[3] *= getComputedStyle(up).opacity
    if (!el.checkVisibility({ visibilityProperty: true })) ink[3] = 0
    const range = document.createRange()
    range.selectNodeContents(node)
    const box = range.getBoundingClientRect(), middle = (box.top + box.bottom) / 2 / innerHeight
    return { text: node.data.trim().slice(0, 40), ink, shows: middle > 0 && middle < 1,
      min: size >= 24 || (size >= 18.67 && style.fontWeight >= 700) ? 3 : 4.5,
      boxes: [...range.getClientRects()].map((r) => [r.left, r.top, r.right, r.bottom]) }
  }
  const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  if (!choose) {
    if (scrollY !== at) scrollTo({ top: at, behavior: 'instant' })
    await frames()
    await frames()
    return texts()
  }
  // Every text gets the first scroll position where it is strongest, starting with the current one.
  const best = [], home = scrollY
  const visit = async () => {
    await frames()
    texts().forEach(({ ink, shows }, i) => {
      best[i] ??= { ink: 0 }
      if (shows && ink[3] > best[i].ink + 1) best[i] = { ink: ink[3], at: scrollY }
    })
  }
  await visit()
  const end = choose === 'page' ? document.documentElement.scrollHeight - innerHeight : -1
  for (let top = 0; top < end + innerHeight / 2; top += innerHeight / 2) {
    scrollTo({ top, behavior: 'instant' })
    await visit()
  }
  scrollTo({ top: home, behavior: 'instant' })
  return best.map(({ at }) => at ?? null)
}"""
BARE = """[data-over-art], [data-over-art] * { -webkit-text-fill-color: transparent !important;
  text-decoration-color: transparent !important; outline-color: transparent !important; transition: none !important }
  [data-over-art] text, [data-over-art] tspan, text[data-over-art] { fill: transparent !important }"""


def luminance(rgb):
    channels = [c / 255 / 12.92 if c / 255 < .04045 else ((c / 255 + .055) / 1.055) ** 2.4 for c in rgb]
    return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2]


def weakest(picture, scale, text):
    *ink, alpha = text["ink"]
    ratios = []
    for left, top, right, bottom in text["boxes"]:
        box = [max(0, round(left * scale)), max(0, round(top * scale)),
               min(picture.width, round(right * scale)), min(picture.height, round(bottom * scale))]
        if box[2] <= box[0] or box[3] <= box[1]:
            continue
        patch = picture.crop(box)
        patch.thumbnail((400, 100), Image.Resampling.NEAREST)
        for count, paper in patch.getcolors(40000):
            seen = [p + (i - p) * alpha / 255 for i, p in zip(ink, paper)]
            light, dark = sorted([luminance(seen), luminance(paper)], reverse=True)
            ratios.append(((light + .05) / (dark + .05), count))
    # The first hundredth is grain, not the background a reader sees.
    skip = sum(count for _, count in ratios) / 100
    for ratio, count in sorted(ratios):
        skip -= count
        if skip < 0:
            return round(ratio, 2)


def contrast_over_art(page, whole=True):
    """Weakest contrast of each text marked data-over-art against the pixels really behind it.

    A scene may stay fixed or change while the page scrolls, and words may fade with it. So each text is read
    where it already shows at full strength, or else where it is strongest while it passes through the window.
    Text that stays transparent is drawn by the artwork. Check that by eye.
    Set whole to False to read only what shows at the current scroll position.
    """
    home = page.evaluate("scrollY")
    spots = page.evaluate(GLYPHS, {"choose": "page" if whole else "window"})
    readings = {}
    for spot in sorted({spot for spot in spots if spot is not None}):
        page.evaluate(GLYPHS, {"at": spot})
        page.evaluate("css => { const s = document.createElement('style'); s.id = 'bare'; s.textContent = css; document.head.append(s) }", BARE)
        shot, before = page.screenshot(), None
        for _ in range(8):  # The picture may follow the scroll a moment later. One that never rests is read as it is.
            if shot == before:
                break
            page.wait_for_timeout(120)
            shot, before = page.screenshot(), shot
        page.evaluate("document.getElementById('bare').remove()")
        picture, density = Image.open(BytesIO(shot)).convert("RGB"), page.evaluate("devicePixelRatio")
        for i, text in enumerate(page.evaluate(GLYPHS, {"at": spot})):
            if i < len(spots) and spots[i] == spot and (ratio := weakest(picture, density, text)):
                readings[i] = {"text": text["text"], "ratio": ratio, "min": text["min"]}
    page.evaluate("top => scrollTo({ top, behavior: 'instant' })", home)
    return [readings[i] for i in sorted(readings)]


def try_states(page, limit=40):
    """Operate each choice and slider. Report type that changes with it, controls that move, and new layout findings."""
    def key(item):
        return item["issue"], item.get("selector") or item.get("index"), item.get("text")
    seen, found = {key(item) for item in page.evaluate(PROBE)["findings"]}, []
    count = page.evaluate(f"() => {{ {STATES}; window.pageStates = pageStates(); return window.pageStates.count }}")
    for i in range(min(count, limit)):
        result = page.evaluate("i => window.pageStates.enter(i)", i)
        fresh = result["findings"] + [{**item, "state": result["state"]} for item in page.evaluate(PROBE)["findings"]]
        found += [item for item in fresh if key(item) not in seen]
        seen |= {key(item) for item in fresh}
    return {"tried": min(count, limit), "of": count, "findings": found}


def compare(path, baseline, tolerance):
    reference = baseline / path.name
    if not reference.is_file():
        return {"issue": "missing baseline"}
    with Image.open(reference) as before, Image.open(path) as after:
        if before.size != after.size:
            return {"issue": "size changed", "before": before.size, "after": after.size}
        red, green, blue = ImageChops.difference(before.convert('RGB'), after.convert('RGB')).split()
        mask = ImageChops.lighter(red, ImageChops.lighter(green, blue)).point(
            lambda channel: 255 if channel > tolerance else 0)
        changed = mask.histogram()[255]
        if changed:
            overlay = Image.blend(after.convert("RGB"), Image.new("RGB", after.size, "white"), .72)
            overlay.paste((225, 0, 94), mask=mask)
            overlay.save(path.with_suffix(".diff.png"))
            return {"issue": "changed pixels", "count": changed, "bounds": mask.getbbox()}


def audit(args):
    url = args.target if args.target.startswith(("http://", "https://")) else Path(args.target).resolve().as_uri()
    args.out.mkdir(parents=True, exist_ok=False)
    report = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for width in args.widths:
            page = browser.new_page(viewport={"width": width, "height": args.height},
                                    device_scale_factor=args.scale,
                                    reduced_motion="no-preference" if args.motion else "reduce")
            failures = []
            page.on("pageerror", lambda _: failures.append({"issue": "page error"}))
            response = page.goto(url, wait_until="load")
            if response and not response.ok:
                failures.append({"issue": "HTTP error", "status": response.status})
            page.evaluate("document.fonts.ready")
            if args.click:
                page.locator(args.click).click(timeout=5000)
            page.wait_for_timeout(args.settle)
            row = page.evaluate(PROBE)
            row.update(browser=browser.version, motion=args.motion, tolerance=args.tolerance)
            path = args.out / f"{width}x{args.height}@{args.scale}.png"
            page.screenshot(path=path, full_page=True)
            if args.spacing:
                page.evaluate(f"() => {{ {SPACING}; spacingView() }}")
                page.wait_for_timeout(900 if args.motion else 0)
                page.screenshot(path=path.with_suffix(".spacing.png"), full_page=True)
            row["overArt"] = contrast_over_art(page)
            failures += [{"issue": "low contrast over artwork", **text} for text in row["overArt"]
                         if text["ratio"] < text["min"]]
            if args.baseline:
                delta = compare(path, args.baseline, args.tolerance)
                if delta:
                    failures.append(delta)
            if args.states:
                tried = try_states(page)
                failures += tried.pop("findings")
                row["states"] = tried
            row["findings"].extend(failures)
            report.append(row)
            page.close()
        browser.close()
    (args.out / 'report.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps({row["width"]: [f["issue"] for f in row["findings"]] for row in report}))
    return int(any(row["findings"] for row in report))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target")
    parser.add_argument("--out", type=Path, required=True, help="New directory for private evidence")
    parser.add_argument("--widths", type=lambda s: [int(x) for x in s.split(",")], default=[320,390,768,1440])
    parser.add_argument("--height", type=int, default=900)
    parser.add_argument("--scale", type=int, choices=[1,2,3], default=1)
    parser.add_argument("--click", help="Unique CSS selector for a safe local interaction")
    parser.add_argument("--motion", action="store_true")
    parser.add_argument("--settle", type=int, default=300, help="Wait after load or click in milliseconds")
    parser.add_argument("--spacing", action="store_true", help="Also save each view with its spacing drawn on top")
    parser.add_argument("--states", action="store_true", help="Try every radio, tab, switch and slider and check each state")
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--tolerance", type=int, default=0, help="Allowed difference per 8-bit RGB channel")
    options = parser.parse_args()
    if not 0 <= options.tolerance < 255 or min(options.widths) <= 0 or options.height <= 0:
        parser.error("Use positive dimensions and tolerance between 0 and 254")
    raise SystemExit(audit(options))
