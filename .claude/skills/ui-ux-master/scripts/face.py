"""face.py NAME [NAME ...] > faces.css   the bundled typefaces as @font-face rules with everything inside

Names: dm-sans archivo big-shoulders bricolage-grotesque fredoka literata martian-mono
"""
import base64
import sys
from pathlib import Path

FOLDER = Path(__file__).resolve().parent.parent / "assets" / "fonts"
FACES = {  # family, weights, widths
    "dm-sans": ("DM Sans", "100 1000", None),
    "archivo": ("Archivo", "100 900", "62% 125%"),
    "big-shoulders": ("Big Shoulders", "100 900", None),
    "bricolage-grotesque": ("Bricolage Grotesque", "200 800", "75% 100%"),
    "fredoka": ("Fredoka", "300 700", "75% 125%"),
    "literata": ("Literata", "200 900", None),
    "martian-mono": ("Martian Mono", "100 800", "75% 112.5%"),
}
names = sys.argv[1:]
if not names or any(name not in FACES for name in names):
    sys.exit(__doc__)
print("/* Fonts under the SIL Open Font License 1.1, https://openfontlicense.org */")
for name in names:
    family, weights, widths = FACES[name]
    data = base64.b64encode((FOLDER / f"{name}.woff2").read_bytes()).decode()
    print(f'@font-face{{font-family:"{family}";font-weight:{weights};{f"font-stretch:{widths};" if widths else ""}src:url(data:font/woff2;base64,{data}) format("woff2")}}')
