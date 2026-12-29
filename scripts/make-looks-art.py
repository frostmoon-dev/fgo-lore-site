"""Prints the themes' pictures from Teha's cut-outs: python3 scripts/make-looks-art.py <shiru-site folder> [theme ...]

Needs Pillow and numpy. Writes public/looks/props/: small copies of the cut-outs, and one day and
one night wallpaper for each theme that has a wall. A wallpaper is a block print: every cut-out is
split into three flat inks and set in a half-drop repeat. The inks are mixed from the theme's own
colors in public/js/looks.js: by day paler than the wall, which only helps the words on it, and by
night lighter, stopping where quiet words would drop under 4.6:1.
"""
import re, sys
from PIL import Image, ImageFilter, ImageOps
import numpy as np

SRC, OUT = sys.argv[1] + '/src/assets/', 'public/looks/props/'
W, H = 920, 1240  # one repeat, shown at half size

PROPS = {'eye': 380, 'hand': 420, 'keyhole': 380, 'moon': 440, 'star-chart': 520, 'newspaper': 760, 'envelope': 420, 'dragonfly': 420}
DESIGN = {'bow': 460, 'pocket-watch': 440, 'hamster': 420, 'pastry': 380, 'paperclip': 200}
# theme: (first cut-out, width), (second, width)
WALLS = {
    'nightshade': (('collage/moon', 250), ('collage/butterfly', 300)),
    'paper': (('collage/star-chart', 380), ('collage/witch-hat', 270)),
    'storm': (('collage/building', 380), ('collage/keyhole', 130)),
    'frostmoon': (('collage/moon', 330), ('collage/star-chart', 300)),
    'sith': (('collage/dried-rose', 150), ('design/bow', 300)),
    'avalon': (('collage/mirror', 280), ('collage/dragonfly', 280)),
    'mono': (('collage/eye', 300), ('collage/hand', 250)),
}


def shrink(folder, items):
    for name, size in items.items():
        path = 'collage/' if name == 'paperclip' else folder
        im = Image.open(f'{SRC}{path}{name}.png').convert('RGBA')
        im.thumbnail((size, size), Image.LANCZOS)
        im.save(f'{OUT}{name}.webp', quality=82, method=6)


def rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


def lum(c):
    c = np.array(c) / 255
    c = np.where(c <= .03928, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    return float(c @ [.2126, .7152, .0722])


def ratio(a, b):
    a, b = sorted((lum(a), lum(b)))
    return (b + .05) / (a + .05)


def block(name, width, inks, ground):
    """Greyscale, evened out so each part has light and shade, then three inks. Clear parts stay clear."""
    im = Image.open(f'{SRC}{name}.png').convert('RGBA')
    im = im.resize((width * 2, round(im.height * width * 2 / im.width)), Image.LANCZOS)
    a = np.asarray(im.getchannel('A'), float) / 255
    g = np.asarray(ImageOps.grayscale(im.convert('RGB')), float)
    blur = lambda x, r: np.asarray(Image.fromarray(x.clip(0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), float)
    r = max(6, width // 9)
    v = .5 + (blur(g, 1.4) - blur(g * a, r) / (blur(a * 255, r) / 255 + 1e-3)) / 128 * 1.8
    idx = (v > .36).astype(int) + (v > .62)
    out = np.zeros((*a.shape, 4), 'uint8')
    out[..., :3] = np.array(inks)[idx]
    out[..., 3] = (a > .5) * 255
    return Image.fromarray(out).resize((im.width // 2, im.height // 2), Image.LANCZOS)


js = open('public/js/looks.js').read()


def colors(theme, mode):
    part = js[js.index(f'key: "{theme}"'):]
    part = part[part.index(f'{mode}: {{'):]
    return {k: rgb(re.search(rf'\b{k}: "(#\w+)"', part)[1]) for k in ('bg', 'ink', 'muted', 'accent')}


def spots(pair):
    a, b = pair
    return ((a, W * .25, H * .2, -8), (b, W * .75, H * .45, 10), (b, W * .25, H * .7, -14), (a, W * .75, H * .95, 8))


def wall(theme, mode):
    c = colors(theme, mode)
    ground = c['bg'] * .93 + c['ink'] * .07 if mode == 'light' else c['bg'] * .82
    tint, strong = (np.array([255., 255., 255.]), .62) if mode == 'light' else ((c['ink'] + c['accent']) / 2, .17)
    on = lambda: ratio(ground + (tint - ground) * strong, c['muted'])
    while on() < 4.6:
        strong -= .005
    inks = [ground + (tint - ground) * strong * k for k in (.3, .62, 1)]
    tile = Image.new('RGB', (W, H), tuple(int(round(x)) for x in ground))
    for (name, width), cx, cy, turn in spots(WALLS[theme]):
        im = block(name, width, inks, ground).rotate(turn, Image.BICUBIC, expand=True)
        for dx in (-W, 0, W):
            for dy in (-H, 0, H):
                tile.paste(im, (round(cx - im.width / 2) + dx, round(cy - im.height / 2) + dy), im)
    tile.save(f"{OUT}wall-{theme}-{'day' if mode == 'light' else 'night'}.webp", quality=88, method=6)
    print(theme, mode, 'ink', round(strong, 3))


def jirai():
    """Jirai Kei: scalloped lace cut from Teha's lace frame, her gingham in two pinks, and the bow in true black."""
    lace = Image.open(SRC + 'design/lace-frame.png').convert('RGBA').crop((270, 1264, 690, 1378))  # two scallops, below the beads
    for name, ink in (('lace-black', (22, 14, 16)), ('lace-pink', (245, 173, 186))):
        im = Image.new('RGBA', lace.size, ink)
        im.putalpha(lace.getchannel('A'))
        im.resize((210, 57), Image.LANCZOS).save(f'{OUT}{name}.webp', lossless=True)
    bow = Image.open(SRC + 'design/bow.png').convert('RGBA')
    grey = ImageOps.grayscale(bow.convert('RGB')).point(lambda v: min(255, int(v * .8)))
    black = Image.merge('RGBA', (grey.point(lambda v: min(255, int(v * 1.08))), grey, grey, bow.getchannel('A')))
    black.thumbnail((460, 460), Image.LANCZOS)
    black.save(OUT + 'bow-black.webp', quality=84, method=6)
    cloth = np.asarray(ImageOps.grayscale(Image.open(SRC + 'design/gingham.jpg')), float)
    # The weave repeats by the square: find the step across and down, then cut two whole squares each way.
    def step(line):
        line = line - line.mean()
        c = np.correlate(line, line, 'full')[len(line):]
        return 200 + int(np.argmax(c[199:500]))
    sx, sy = step(cloth.mean(0)), step(cloth.mean(1))
    part = cloth[200:200 + 2 * sy, 200:200 + 2 * sx]
    v = ((part - 45) / (225 - 45)).clip(0, 1)[..., None]
    for name, dark, light in (('day', (247, 218, 224), (254, 243, 245)), ('night', (17, 10, 12), (44, 24, 30))):
        tile = np.array(dark) + v * (np.array(light) - np.array(dark))
        Image.fromarray(tile.astype('uint8')).resize((176, 176), Image.LANCZOS).save(f'{OUT}wall-jirai-{name}.webp', quality=88, method=6)
    print('jirai squares', sx, sy)


if 'jirai' in sys.argv[2:] or not sys.argv[2:]:
    jirai()
if not sys.argv[2:]:
    shrink('collage/', PROPS)
    shrink('design/', DESIGN)
for t in [t for t in sys.argv[2:] or WALLS if t in WALLS]:
    for m in ('light', 'dark'):
        wall(t, m)
