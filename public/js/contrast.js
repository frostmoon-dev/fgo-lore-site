// Readable colours. A text colour keeps its hue and only moves in lightness
// (OKLCH) until it reads against every surface it sits on: WCAG 2 ratio for
// the legal floor, APCA Lc for how readable it actually looks (APCA is
// polarity-aware, so it catches the weak light-on-dark text WCAG lets through).
// No DOM or storage access, so the theme code and build scripts share it.

const hexRe = /^#[0-9a-f]{6}$/i;
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export const isHex = (v) => hexRe.test(String(v ?? "").trim());
export const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
export const rgbToHex = (rgb) =>
  "#" + rgb.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0")).join("");

/** Mix two hex colours in sRGB, like color-mix(in srgb, a p, b). */
export function mixHex(a, b, p) {
  const x = hexToRgb(a), y = hexToRgb(b);
  return rgbToHex(x.map((v, i) => v * p + y[i] * (1 - p)));
}

function rgbToOklch(rgb) {
  const [r, g, b] = rgb.map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

function oklchToRgb(L, C, H) {
  const A = C * Math.cos(H), B = C * Math.sin(H);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(toGamma);
}

const relLum = (h) => {
  const [r, g, b] = hexToRgb(h).map(toLin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2 contrast ratio, 1 to 21. */
export function wcag(a, b) {
  const [x, y] = [relLum(a), relLum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** APCA (0.0.98G) lightness contrast, as a magnitude: 0 to about 106. */
export function apca(text, bg) {
  const Y = (h) => {
    const [r, g, b] = hexToRgb(h);
    return 0.2126729 * r ** 2.4 + 0.7151522 * g ** 2.4 + 0.072175 * b ** 2.4;
  };
  const clamp = (y) => (y > 0.022 ? y : y + (0.022 - y) ** 1.414);
  const t = clamp(Y(text)), k = clamp(Y(bg));
  if (Math.abs(k - t) < 0.0005) return 0;
  if (k > t) {
    const s = (k ** 0.56 - t ** 0.57) * 1.14;
    return s < 0.1 ? 0 : (s - 0.027) * 100;
  }
  const s = (k ** 0.65 - t ** 0.62) * 1.14;
  return s > -0.1 ? 0 : -(s + 0.027) * 100;
}

/**
 * Text targets: body copy, secondary text and coloured text (links, tags, status).
 * APCA asks Lc 75 for body text and Lc 60 for small secondary text; the extra 3
 * covers the slightly darker fills (hover rows, chips) the same text also sits on.
 */
export const TARGETS = {
  ink: { lc: 85, ratio: 7 },
  narration: { lc: 75, ratio: 4.5 },
  muted: { lc: 63, ratio: 4.5 },
  accent: { lc: 63, ratio: 4.5 },
  // Dialogue is read as body text, so the second colour sits between narration and accent.
  spark: { lc: 70, ratio: 4.5 },
  status: { lc: 63, ratio: 4.5 },
};

/** A colour with hex's hue at OKLCH lightness L, chroma capped at maxC (for tints). */
export function tone(hex, L, maxC) {
  if (!isHex(hex)) return hex;
  const [, C0, H] = rgbToOklch(hexToRgb(hex));
  let C = Math.min(C0, maxC), rgb = oklchToRgb(L, C, H);
  while (rgb.some((c) => c < -0.0005 || c > 1.0005) && C > 0.0005) { C *= 0.94; rgb = oklchToRgb(L, C, H); }
  return rgbToHex(rgb);
}

export const lightness = (hex) => rgbToOklch(hexToRgb(hex))[0];

/** Turn a colour around the OKLCH hue wheel by deg, keeping its lightness and chroma. */
export function spinHue(hex, deg) {
  if (!isHex(hex)) return hex;
  const [L, C0, H] = rgbToOklch(hexToRgb(hex));
  const h = H + (deg * Math.PI) / 180;
  let C = C0, rgb = oklchToRgb(L, C, h);
  while (rgb.some((c) => c < -0.0005 || c > 1.0005) && C > 0.0005) { C *= 0.94; rgb = oklchToRgb(L, C, h); }
  return rgbToHex(rgb);
}

export const meets = (fg, bgs, { lc, ratio }) => bgs.every((b) => wcag(fg, b) >= ratio && apca(fg, b) >= lc);

/**
 * Return fg unchanged if it already reads on every background in bgs; otherwise
 * the nearest colour with the same OKLCH hue (chroma eased only to stay in sRGB)
 * that does. Light backgrounds push it darker, dark ones lighter.
 */
export function readable(fg, bgs, target = TARGETS.accent) {
  if (!isHex(fg)) return fg;
  const list = bgs.filter(isHex);
  if (!list.length || meets(fg, list, target)) return fg.toLowerCase();
  const [L0, C0, H] = rgbToOklch(hexToRgb(fg));
  const darkBg = list.reduce((s, b) => s + rgbToOklch(hexToRgb(b))[0], 0) / list.length < 0.5;
  const step = darkBg ? 0.004 : -0.004;
  for (let L = L0 + step; L >= 0 && L <= 1; L += step) {
    let C = C0, rgb = oklchToRgb(L, C, H);
    while (rgb.some((c) => c < -0.0005 || c > 1.0005) && C > 0.0005) { C *= 0.94; rgb = oklchToRgb(L, C, H); }
    const hex = rgbToHex(rgb);
    if (meets(hex, list, target)) return hex;
  }
  return darkBg ? "#ffffff" : "#000000";
}
