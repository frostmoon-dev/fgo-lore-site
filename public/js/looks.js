// Decoupled appearance system: Color Themes (6 built-in + JSON custom themes),
// Typography (display, reading, UI fonts), and Layout/Surface preferences.
// Changing a Color Theme never alters fonts, corners, or reading layout;
// changing a Font never alters colors.

import { readable, mixHex, spinHue, tone, lightness, TARGETS } from "./contrast.js";

const gf = (spec) => `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

// Instrument Serif, Marcellus, Piazzolla, Newsreader, Source Serif 4, Source Sans 3, Courier Prime and Atkinson Hyperlegible Next are preloaded in index.html.
export const CHAT_FONTS = [
  { key: "newsreader", label: "Archival Book (Newsreader)", group: "Serif", stack: `"Newsreader", ${SERIF}` },
  { key: "sourceserif", label: "Transitional Press (Source Serif 4)", group: "Serif", stack: `"Source Serif 4", ${SERIF}` },
  { key: "literata", label: "Novel Serif (Literata)", group: "Serif", stack: `"Literata", ${SERIF}`, href: gf("Literata:ital,opsz,wght@0,7..72,400..600;1,7..72,400..500") },
  { key: "garamond", label: "Archival Print (EB Garamond)", group: "Serif", stack: `"EB Garamond", Garamond, ${SERIF}`, href: gf("EB+Garamond:ital,wght@0,400..600;1,400..600") },
  { key: "vollkorn", label: "Book Prose (Vollkorn)", group: "Serif", stack: `"Vollkorn", ${SERIF}`, href: gf("Vollkorn:ital,wght@0,400..600;1,400..500") },
  { key: "spectral", label: "Editorial Serif (Spectral)", group: "Serif", stack: `"Spectral", ${SERIF}`, href: gf("Spectral:ital,wght@0,400;0,500;0,600;1,400;1,600") },
  { key: "crimson", label: "Old-Style Book (Crimson Pro)", group: "Serif", stack: `"Crimson Pro", ${SERIF}`, href: gf("Crimson+Pro:ital,wght@0,400..600;1,400..600") },
  { key: "alegreya", label: "Calligraphic Fiction (Alegreya)", group: "Serif", stack: `"Alegreya", ${SERIF}`, href: gf("Alegreya:ital,wght@0,400..600;1,400..500") },
  { key: "serif", label: "Classic (your system's)", group: "Serif", stack: `"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", ${SERIF}` },
  { key: "sourcesans", label: "Humanist UI (Source Sans 3)", group: "Sans serif", stack: `"Source Sans 3", ${SANS}` },
  { key: "publicsans", label: "Clean Grotesque (Public Sans)", group: "Sans serif", stack: `"Public Sans", ${SANS}`, href: gf("Public+Sans:ital,wght@0,400..700;1,400..600") },
  { key: "alegreyasans", label: "Warm Humanist (Alegreya Sans)", group: "Sans serif", stack: `"Alegreya Sans", ${SANS}`, href: gf("Alegreya+Sans:ital,wght@0,400;0,500;0,700;1,400") },
  { key: "karla", label: "Editorial Sans (Karla)", group: "Sans serif", stack: `"Karla", ${SANS}`, href: gf("Karla:ital,wght@0,400..700;1,400") },
  { key: "clear", label: "Clear (Atkinson Hyperlegible)", group: "Sans serif", stack: `"Atkinson Hyperlegible Next", ${SANS}` },
  { key: "plain", label: "Plain (your system's)", group: "Sans serif", stack: `${SANS}, Roboto` },
  { key: "typewriter", label: "Manuscript (Courier Prime)", group: "Other", stack: '"Courier Prime", "Courier New", monospace' },
  { key: "hand", label: "Handwritten (Patrick Hand)", group: "Other", stack: `"Patrick Hand", ${SANS}`, href: gf("Patrick+Hand") },
];

export const SITE_FONTS = CHAT_FONTS.filter((f) => ["sourcesans", "publicsans", "alegreyasans", "karla", "clear", "plain"].includes(f.key));

export const HEAD_FONTS = [
  { key: "instrument", label: "Instrument Serif (tall editorial serif)", stack: `"Instrument Serif", ${SERIF}` },
  { key: "marcellus", label: "Marcellus (classical flared serif)", stack: `"Marcellus", "Piazzolla", ${SERIF}` },
  { key: "piazzolla", label: "Piazzolla (literary press serif)", stack: `"Piazzolla", ${SERIF}` },
  { key: "baskervville", label: "Baskervville (engraved print serif)", stack: `"Baskervville", ${SERIF}`, href: gf("Baskervville:ital@0;1") },
  { key: "sourceserif", label: "Source Serif 4 (editorial serif)", stack: `"Source Serif 4", ${SERIF}` },
  { key: "alegreya", label: "Alegreya (calligraphic literary)", stack: `"Alegreya", ${SERIF}`, href: gf("Alegreya:ital,wght@0,400..600;1,400..500") },
  { key: "bodoni", label: "Bodoni Moda (high-contrast Didone)", stack: `"Bodoni Moda", ${SERIF}`, href: gf("Bodoni+Moda:ital,opsz,wght@0,6..96,400..600;1,6..96,400..500") },
  { key: "petrona", label: "Petrona (modern book serif)", stack: `"Petrona", ${SERIF}`, href: gf("Petrona:ital,wght@0,400..600;1,400..500") },
  { key: "site", label: "Same as the site font", stack: "" },
];

// Graceful fallback for older saved font keys in localStorage.
const LEGACY_FONT_KEY = {
  niconne: "marcellus",
  cormorant: "marcellus",
  playfair: "bodoni",
  fraunces: "sourceserif",
  cinzel: "baskervville",
  lora: "alegreya",
  merriweather: "sourceserif",
  inter: "sourcesans",
  rounded: "sourcesans",
  quicksand: "alegreyasans",
};

// 6 distinct, zero-overlap built-in Color Themes (pure color — never override fonts or corners).
// Exact hex values stay synced with public/style.css and power JSON export.
export const PALETTES = [
  {
    key: "nightshade",
    label: "Nightshade",
    about: "Dusk violet and rose-pale ink, with antique gold for dialogue. The default look.",
    swatch: ["#efebf2", "#2a2238", "#8c3d6a"],
    dark: ["#16131f", "#f0d9e4", "#f4c3da"],
    modes: {
      light: {
        bg: "#efebf2", surface: "#f8f5f9", raised: "#ffffff",
        ink: "#1e1828", narration: "#3d3448", muted: "#5f5469",
        primary: "#2a2238", accent: "#8c3d6a", spark: "#6e4a0a",
        danger: "#9b2c3e", ok: "#2f6646",
      },
      dark: {
        bg: "#16131f", surface: "#1f1b29", raised: "#251f2f",
        ink: "#f3dce7", narration: "#e3cad6", muted: "#cdb7c5",
        primary: "#f0d9e4", accent: "#f4c3da", spark: "#ebc98a",
        danger: "#fda2ae", ok: "#93c9a8",
      },
    },
  },
  {
    key: "paper",
    label: "Dark Magic Academia",
    about: "Warm obsidian and cotton parchment, aged ivory, antique brass, and oxblood.",
    swatch: ["#efe8da", "#392819", "#7a5822"],
    dark: ["#141210", "#ece3d2", "#e2bf80"],
    modes: {
      light: {
        bg: "#efe8da", surface: "#f7f2e8", raised: "#fcf9f2",
        ink: "#1a1612", narration: "#3d342d", muted: "#615447",
        primary: "#392819", accent: "#78561f", spark: "#135450",
        danger: "#8c2c38", ok: "#385c3b",
      },
      dark: {
        bg: "#141210", surface: "#1d1a18", raised: "#272320",
        ink: "#ece3d2", narration: "#dbcfbb", muted: "#c7baa8",
        primary: "#ece3d2", accent: "#e2bf80", spark: "#94d7cd",
        danger: "#fea2a9", ok: "#a3c49b",
      },
    },
  },
  {
    key: "storm",
    label: "Storm & Study",
    about: "Midnight navy masthead, misty slate canvas, cool paper folios, and a slate-blue accent.",
    swatch: ["#eef0f3", "#1d294d", "#3d5a80"],
    dark: ["#111317", "#d5dde8", "#acc6e6"],
    modes: {
      light: {
        bg: "#e4e9ef", surface: "#eef0f3", raised: "#f6f7f9",
        ink: "#1a1e29", narration: "#32394a", muted: "#50586b",
        primary: "#1d294d", accent: "#3d5a80", spark: "#81390a",
        danger: "#8c2a30", ok: "#2e5947",
      },
      dark: {
        bg: "#111317", surface: "#181b21", raised: "#20242e",
        ink: "#dfe5ec", narration: "#ccd0db", muted: "#b4bccc",
        primary: "#d5dde8", accent: "#acc6e6", spark: "#feba8f",
        danger: "#ffa3a4", ok: "#98c6aa",
      },
    },
  },
  {
    key: "frostmoon",
    label: "Frostmoon",
    about: "Midnight indigo, winter silver, and cool moonlight blue for late-night reading.",
    swatch: ["#eaeff7", "#1d2b4d", "#3948a8"],
    dark: ["#0d121e", "#dce8ff", "#a2c5fe"],
    modes: {
      light: {
        bg: "#e6ecf5", surface: "#f5f8fd", raised: "#ffffff",
        ink: "#131a29", narration: "#313d57", muted: "#505e7a",
        primary: "#1d2b4d", accent: "#3948a8", spark: "#764f0a",
        danger: "#9e2d40", ok: "#29664d",
      },
      dark: {
        bg: "#0d121e", surface: "#131a2a", raised: "#1b2338",
        ink: "#e8effa", narration: "#c5d2e9", muted: "#abbddc",
        primary: "#dce8ff", accent: "#a2c5fe", spark: "#f1c674",
        danger: "#fda2ae", ok: "#87caa8",
      },
    },
  },
  {
    key: "sith",
    label: "Baobhan Sith",
    about: "Rose parchment and matte aubergine velvet with desaturated tea-rose accents.",
    swatch: ["#f1eaed", "#4b2133", "#7a3e6c"],
    dark: ["#161114", "#f0e7eb", "#fbadc8"],
    modes: {
      light: {
        bg: "#f1eaed", surface: "#f9f5f6", raised: "#fefcfd",
        ink: "#22161c", narration: "#48343d", muted: "#69545e",
        primary: "#4b2133", accent: "#7a3e6c", spark: "#6b4501",
        danger: "#99293d", ok: "#366346",
      },
      dark: {
        bg: "#161114", surface: "#1f181c", raised: "#2a2126",
        ink: "#f0e7eb", narration: "#deccd4", muted: "#cbb6c0",
        primary: "#f0e7eb", accent: "#fbadc8", spark: "#ebc57f",
        danger: "#fca3b0", ok: "#99c6a2",
      },
    },
  },
  {
    key: "avalon",
    label: "Avalon",
    about: "Deep forest moss, botanical linen paper, and tarnished old gold.",
    swatch: ["#e8efe8", "#1e3b2a", "#7a5208"],
    dark: ["#0f1410", "#e9efe6", "#e8be64"],
    modes: {
      light: {
        bg: "#e8efe8", surface: "#f3f8f4", raised: "#fafefa",
        ink: "#162018", narration: "#344437", muted: "#536455",
        primary: "#1e3b2a", accent: "#7a5208", spark: "#7a3a6c",
        danger: "#913135", ok: "#2b6340",
      },
      dark: {
        bg: "#0f1410", surface: "#161d17", raised: "#1e271f",
        ink: "#e9efe6", narration: "#c7d4c4", muted: "#b0c0ae",
        primary: "#e9efe6", accent: "#e8be64", spark: "#eeb8e1",
        danger: "#ffa3a3", ok: "#92c99c",
      },
    },
  },
  {
    key: "mono",
    label: "Mono",
    about: "Strict achromatic ink and paper with zero chroma.",
    swatch: ["#eeeeee", "#141414", "#595959"],
    dark: ["#131313", "#f0f0f0", "#bcbcbc"],
    modes: {
      light: {
        bg: "#eeeeee", surface: "#f7f7f7", raised: "#ffffff",
        ink: "#121212", narration: "#383838", muted: "#595959",
        primary: "#141414", accent: "#262626", spark: "#2e2e2e",
        danger: "#9b2c2c", ok: "#2f6b45",
      },
      dark: {
        bg: "#131313", surface: "#1b1b1b", raised: "#242424",
        ink: "#f0f0f0", narration: "#d0d0d0", muted: "#bcbcbc",
        primary: "#f0f0f0", accent: "#d9d9d9", spark: "#d4d4d4",
        danger: "#ffa3a2", ok: "#93c8a4",
      },
    },
  },
  // American Horror Story seasons. Unlike the colour-only themes above, these
  // also bring textures, borders and frames, all in ahs.css.
  {
    key: "ahs-murder",
    label: "AHS · Murder House",
    about: "American Horror Story: Murder House. Faded rose damask, oxblood and tarnished brass by day; black rubber and old blood by night. Damask wallpaper, double-ruled frames and a candlelit vignette.",
    swatch: ["#ece3dc", "#3a1418", "#8a1f2c"],
    dark: ["#130d0e", "#f2e4e2", "#f0a3ab"],
    modes: {
      light: {
        bg: "#ece3dc", surface: "#f6efe9", raised: "#fcf8f4",
        ink: "#1c1214", narration: "#3d2a2c", muted: "#5e484a",
        primary: "#3a1418", accent: "#8a1f2c", spark: "#6b4a12",
        danger: "#a3242f", ok: "#2f6646",
      },
      dark: {
        bg: "#130d0e", surface: "#1c1416", raised: "#241a1c",
        ink: "#f2e4e2", narration: "#e0cccb", muted: "#c9b2b1",
        primary: "#f0dcdc", accent: "#f0a3ab", spark: "#e2c286",
        danger: "#ffa3ad", ok: "#93c9a8",
      },
    },
  },
  {
    key: "ahs-coven",
    label: "AHS · Coven",
    about: "American Horror Story: Coven. Bone white and black lace with Supreme's gold and a drop of voodoo crimson. Lace netting, a scalloped header hem and gilt inner frames.",
    swatch: ["#efedea", "#121012", "#6e5210"],
    dark: ["#0a090b", "#f5f2ec", "#e6c47c"],
    modes: {
      light: {
        bg: "#efedea", surface: "#f8f7f4", raised: "#ffffff",
        ink: "#121012", narration: "#343034", muted: "#57525a",
        primary: "#121012", accent: "#6e5210", spark: "#7d1d36",
        danger: "#9b2335", ok: "#2f6646",
      },
      dark: {
        bg: "#0a090b", surface: "#131115", raised: "#1b181d",
        ink: "#f5f2ec", narration: "#ddd7cf", muted: "#c4bdb5",
        primary: "#f5f2ec", accent: "#e6c47c", spark: "#f2a7b8",
        danger: "#ffa3ae", ok: "#93c9a8",
      },
    },
  },
  {
    key: "ahs-freak",
    label: "AHS · Freak Show",
    about: "American Horror Story: Freak Show. Big-top canvas, tent red and circus navy by day; a midway at night under marquee gold. Striped awnings, marquee bulbs and ticket-stub cards.",
    swatch: ["#efe3c8", "#8c1a22", "#1f3a6b"],
    dark: ["#140d0b", "#f7ead3", "#f2c45a"],
    modes: {
      light: {
        bg: "#efe3c8", surface: "#f8efdb", raised: "#fdf8ec",
        ink: "#1d1410", narration: "#3f2e24", muted: "#5f4b3c",
        primary: "#8c1a22", accent: "#1f3a6b", spark: "#6e4c00",
        danger: "#9b1f2a", ok: "#2f6646",
      },
      dark: {
        bg: "#140d0b", surface: "#1e1512", raised: "#271c18",
        ink: "#f7ead3", narration: "#e6d5bc", muted: "#cdbb9f",
        primary: "#ff9d8f", accent: "#f2c45a", spark: "#9ec5ff",
        danger: "#ffa3a3", ok: "#93c9a8",
      },
    },
  },
  {
    key: "ahs-hotel",
    label: "AHS · Hotel",
    about: "American Horror Story: Hotel. Jet black lobby, champagne and deco gold with a garnet stain. Art deco fan tiling, stepped double frames and a gilt hairline under the header.",
    swatch: ["#efe8da", "#17130d", "#765510"],
    dark: ["#0b0907", "#f4ead6", "#e4c070"],
    modes: {
      light: {
        bg: "#efe8da", surface: "#f8f3e9", raised: "#fdfaf3",
        ink: "#17130d", narration: "#3a3127", muted: "#5c5143",
        primary: "#17130d", accent: "#765510", spark: "#85203a",
        danger: "#9a2138", ok: "#2b6340",
      },
      dark: {
        bg: "#0b0907", surface: "#15110c", raised: "#1d1811",
        ink: "#f4ead6", narration: "#e2d4bb", muted: "#c9b99c",
        primary: "#f4ead6", accent: "#e4c070", spark: "#f3a3b6",
        danger: "#ffa3b1", ok: "#93c9a8",
      },
    },
  },
  {
    key: "ahs-1984",
    label: "AHS · 1984",
    about: "American Horror Story: 1984. Aerobics pastels by day; a synthwave night at camp in hot pink and electric cyan. VHS scanlines, neon-lit frames and chromatic titles.",
    swatch: ["#f3edf4", "#2b0f3f", "#a0106a"],
    dark: ["#0d0716", "#f8edff", "#ff7ad6"],
    modes: {
      light: {
        bg: "#f3edf4", surface: "#fbf7fc", raised: "#ffffff",
        ink: "#170f1f", narration: "#382b44", muted: "#5a4b66",
        primary: "#2b0f3f", accent: "#a0106a", spark: "#00607a",
        danger: "#a3202f", ok: "#2f6646",
      },
      dark: {
        bg: "#0d0716", surface: "#160d22", raised: "#1f1430",
        ink: "#f8edff", narration: "#e4d2f2", muted: "#cdb8dd",
        primary: "#ffd6f2", accent: "#ff7ad6", spark: "#6fe6ff",
        danger: "#ffa3a8", ok: "#8fe3b0",
      },
    },
  },
  {
    key: "ahs-double",
    label: "AHS · Double Feature",
    about: "American Horror Story: Double Feature, two films in one theme. Light is Red Tide: sea fog and blood. Dark is Death Valley: desert night and saucer green. Film grain, sprocket holes and framed reels.",
    swatch: ["#e3e8ea", "#13252e", "#9a1b25"],
    dark: ["#0b0d0a", "#eaf2e5", "#a6ec7e"],
    modes: {
      light: {
        bg: "#e3e8ea", surface: "#eef2f3", raised: "#f9fbfb",
        ink: "#0f1a20", narration: "#2c3c45", muted: "#4b5b64",
        primary: "#13252e", accent: "#9a1b25", spark: "#2e5a68",
        danger: "#a12432", ok: "#2a6347",
      },
      dark: {
        bg: "#0b0d0a", surface: "#131611", raised: "#1b1f18",
        ink: "#eaf2e5", narration: "#cfdcc8", muted: "#b5c4ad",
        primary: "#eaf2e5", accent: "#a6ec7e", spark: "#ff9e9e",
        danger: "#ffa3a3", ok: "#8fd3c0",
      },
    },
  },
  {
    key: "ahs-apocalypse",
    label: "AHS · Apocalypse",
    about: "American Horror Story: Apocalypse. Fallout ash and the Cooperative's violet; the outpost at night in soot and candle gold. Drifting ash, iron-heavy frames and a shelter vignette.",
    swatch: ["#e6e3e4", "#2a1f2e", "#5f2a73"],
    dark: ["#0e0c0f", "#ece8ee", "#cfaaf0"],
    modes: {
      light: {
        bg: "#e6e3e4", surface: "#f1eff0", raised: "#fbfafa",
        ink: "#151215", narration: "#352f36", muted: "#575058",
        primary: "#2a1f2e", accent: "#5f2a73", spark: "#7a3d06",
        danger: "#9b2335", ok: "#2f6646",
      },
      dark: {
        bg: "#0e0c0f", surface: "#17141a", raised: "#1f1b23",
        ink: "#ece8ee", narration: "#d4cdd7", muted: "#bcb3bf",
        primary: "#ece8ee", accent: "#cfaaf0", spark: "#e9c27f",
        danger: "#ffa3ae", ok: "#93c9a8",
      },
    },
  },
];

const BUILTIN_KEYS = new Set(PALETTES.map((p) => p.key));

const THEME_EPIGRAPHS = {
  sith: { text: "If you're going to break, at least make it pretty.", who: "Baobhan Sith, Fairy Knight Tristan" },
};
export function epigraph() {
  const palette = botLook?.palette ?? getLook("palette");
  return THEME_EPIGRAPHS[palette] ?? null;
}

export const CORNERS = [["sharp", "Stationery"], ["soft", "Soft"], ["round", "Round"]];
export const SURFACE_STYLES = [["flat", "Flat"], ["soft", "Subtle"]];
// Neomorphic ("sculpted") was removed; saves that still hold it get Subtle.
const RETIRED_PREFS = { surfaceStyle: { sculpted: "soft" } };
export const MEASURES = [["compact", "Compact"], ["balanced", "Balanced"], ["wide", "Wide"]];
// Keys stay as stored in older saves; the labels describe the page ruling.
export const TEXTURES = [["fgo", "Ruled"], ["subtle", "Faint"], ["clean", "Clean"]];
export const AVATAR_SHAPES = [["circle", "Circle"], ["soft", "Soft"], ["square", "Square"]];
export const CHAT_DENSITIES = [["cozy", "Cozy"], ["balanced", "Balanced"], ["compact", "Compact"]];

// What a browser gets when it has saved nothing (keep in step with theme-init.js and the
// font tokens at the top of style.css). A white accent, picked per mode by accentVars.
const DEFAULTS = { palette: "nightshade", chatFont: "sourceserif", siteFont: "clear", headFont: "instrument", corners: "round", accent: "#ffffff" };
// Stored for "Use theme's own" accent, since leaving the key unset now means the default accent.
const NO_ACCENT = "none";
const PREF_DEFAULTS = {
  theme: "dark",
  textSize: "sm",
  chatTextSize: "sm",
  chatLayout: "chat",
  chatActions: "italic",
  chatQuotes: "tint",
  chatNarration: "show",
  chatPic: "sm",
  measure: "compact",
  textures: "fgo",
  surfaceStyle: "soft",
  avatarShape: "circle",
  chatDensity: "cozy",
};
// What the stylesheet draws with no data attribute. Any other value sets the attribute,
// even when it is the default above.
const PREF_CSS_BASE = {
  textSize: "md",
  chatTextSize: "md",
  chatLayout: "chat",
  chatActions: "italic",
  chatQuotes: "tint",
  chatNarration: "show",
  chatPic: "lg",
  measure: "balanced",
  textures: "clean",
  avatarShape: "circle",
  chatDensity: "balanced",
};
const PREF_DATA_ATTR = {
  textSize: "text",
  chatTextSize: "chatText",
  chatLayout: "chatLayout",
  chatActions: "chatActions",
  chatQuotes: "chatQuotes",
  chatNarration: "chatNarration",
  chatPic: "chatPic",
  measure: "measure",
  textures: "textures",
  surfaceStyle: "surface",
  avatarShape: "avatarShape",
  chatDensity: "chatDensity",
};
const VARS = ["--font", "--chat-font", "--font-display", "--accent", "--accent-hover", "--accent-soft", "--on-accent"];
const CUSTOM_THEMES_STORAGE_KEY = "customThemes";
const CUSTOM_THEME_CSS_KEY = "customThemeCSS";
const MAX_CUSTOM_THEMES = 24;

// ---------- Color math & validation ----------
const luminance = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v ?? "").trim());
const normHex = (v) => {
  const s = String(v ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  return "";
};
const onColor = (bgHex) => (contrast(bgHex, "#ffffff") >= contrast(bgHex, "#111111") ? "#ffffff" : "#111111");
// Label colour for a filled button: the theme's own paper or ink, so the label is
// tinted like the rest of the theme; pure white or black only if neither reads.
const onTone = (bgHex, paper, ink) => {
  const best = [paper, ink].filter(isHex).sort((a, b) => contrast(bgHex, b) - contrast(bgHex, a))[0];
  return best && contrast(bgHex, best) >= 4.5 ? best : onColor(bgHex);
};

// ---------- Custom Themes (moonpaper-theme v1 JSON) ----------
const REQUIRED_MODE_KEYS = ["bg", "surface", "raised", "ink", "muted", "primary", "accent"];
// navBg and sidebarBg are still accepted so older theme files import, but chrome
// colours are now derived from bg/surface/ink (see the --nav-* tokens in style.css).
const OPTIONAL_MODE_KEYS = ["narration", "spark", "navBg", "sidebarBg", "danger", "ok"];

function slugifyThemeId(raw, fallback = "custom-theme") {
  const base = String(raw ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const clean = base || fallback;
  if (BUILTIN_KEYS.has(clean) || clean === "academia" || clean === "default") return `custom-${clean}`;
  return clean;
}

function validateModeTokens(obj, modeLabel) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw new Error(`Theme "${modeLabel}" mode must be an object.`);
  }
  const out = {};
  for (const k of REQUIRED_MODE_KEYS) {
    const hex = normHex(obj[k]);
    if (!hex) throw new Error(`Theme "${modeLabel}.${k}" must be a valid 6-digit hex color (e.g. #1a1720).`);
    out[k] = hex;
  }
  for (const k of OPTIONAL_MODE_KEYS) {
    if (obj[k] == null || obj[k] === "") continue;
    const hex = normHex(obj[k]);
    if (!hex) throw new Error(`Theme "${modeLabel}.${k}" must be a valid hex color.`);
    out[k] = hex;
  }
  return out;
}

export function validateThemeObject(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Theme JSON must be an object.");
  }
  if (raw.format !== "moonpaper-theme") {
    throw new Error('Invalid theme format. Expected "format": "moonpaper-theme".');
  }
  if (raw.version !== 1) {
    throw new Error('Unsupported theme version. Expected "version": 1.');
  }
  const name = String(raw.name ?? "").trim().replace(/\s+/g, " ").slice(0, 48);
  if (!name) throw new Error('Theme must include a non-empty "name".');
  const author = String(raw.author ?? "").trim().replace(/\s+/g, " ").slice(0, 48);
  const id = slugifyThemeId(raw.id || name);

  if (!raw.modes || typeof raw.modes !== "object" || Array.isArray(raw.modes)) {
    throw new Error('Theme must include a "modes" object with "dark" and/or "light".');
  }
  const hasDark = raw.modes.dark != null;
  const hasLight = raw.modes.light != null;
  if (!hasDark && !hasLight) {
    throw new Error('Theme "modes" must provide at least one of "dark" or "light".');
  }
  const dark = hasDark ? validateModeTokens(raw.modes.dark, "dark") : null;
  const light = hasLight ? validateModeTokens(raw.modes.light, "light") : null;

  return {
    format: "moonpaper-theme",
    version: 1,
    id,
    name,
    ...(author ? { author } : {}),
    modes: {
      ...(dark ? { dark } : {}),
      ...(light ? { light } : {}),
    },
  };
}

export function parseThemeJSON(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text ?? ""));
  } catch (err) {
    throw new Error(`Invalid JSON: ${err.message}`);
  }
  return validateThemeObject(parsed);
}

export function getCustomThemes() {
  try {
    const raw = JSON.parse(localStorage.getItem(CUSTOM_THEMES_STORAGE_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    const out = [];
    const seen = new Set();
    for (const item of raw) {
      try {
        const clean = validateThemeObject(item);
        if (seen.has(clean.id)) continue;
        seen.add(clean.id);
        out.push(clean);
      } catch { /* drop corrupted entries silently */ }
    }
    return out;
  } catch {
    return [];
  }
}

export function setCustomThemes(list) {
  const cleanList = [];
  const seen = new Set();
  for (const item of Array.isArray(list) ? list : []) {
    try {
      const clean = validateThemeObject(item);
      if (seen.has(clean.id)) continue;
      seen.add(clean.id);
      cleanList.push(clean);
    } catch { /* ignore invalid entries */ }
    if (cleanList.length >= MAX_CUSTOM_THEMES) break;
  }
  try {
    if (cleanList.length) localStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(cleanList));
    else localStorage.removeItem(CUSTOM_THEMES_STORAGE_KEY);
  } catch { /* private mode */ }
  applyLooks();
  return cleanList;
}

export function saveCustomTheme(rawTheme) {
  const clean = validateThemeObject(rawTheme);
  const existing = getCustomThemes().filter((t) => t.id !== clean.id);
  const next = [clean, ...existing].slice(0, MAX_CUSTOM_THEMES);
  setCustomThemes(next);
  return clean;
}

export function deleteCustomTheme(id) {
  const next = getCustomThemes().filter((t) => t.id !== id);
  const active = getLook("palette");
  if (active === id) {
    try { localStorage.removeItem("palette"); } catch {}
  }
  setCustomThemes(next);
  return next;
}

export function allThemes() {
  const custom = getCustomThemes().map((t) => {
    const lt = t.modes.light ?? t.modes.dark;
    const dk = t.modes.dark ?? t.modes.light;
    return {
      key: t.id,
      label: t.name,
      author: t.author || "",
      about: t.author ? `Custom theme by ${t.author}.` : "Imported custom theme.",
      swatch: [lt.bg, lt.primary, lt.accent],
      dark: [dk.bg, dk.primary, dk.accent],
      custom: true,
      theme: t,
    };
  });
  return [...PALETTES, ...custom];
}

export function resolvePaletteKey(raw) {
  const key = String(raw ?? "").trim();
  if (key === "academia") return "paper";
  if (!key || key === "default") return DEFAULTS.palette;
  if (BUILTIN_KEYS.has(key)) return key;
  if (getCustomThemes().some((t) => t.id === key)) return key;
  return DEFAULTS.palette;
}

/**
 * Text colours that read on their theme. Each keeps its hue; only its lightness
 * moves, and only as far as it must to pass WCAG 4.5:1 and the APCA target on
 * the page, panel, card and fill colours. A theme that already reads is untouched.
 */
function guardTokens(t, mode) {
  if (![t.bg, t.surface, t.raised, t.ink].every(isHex)) return t;
  const isDark = mode === "dark";
  // Approximates the derived --fill (see buildModeVars) so text on fills is checked too.
  const fill = isDark ? mixHex(t.surface, t.raised, 0.62) : mixHex(t.ink, t.bg, 0.06);
  const surfaces = [t.bg, t.surface, t.raised, fill];
  const out = { ...t, ink: readable(t.ink, surfaces, TARGETS.ink) };
  if (isHex(t.narration)) out.narration = readable(t.narration, surfaces, TARGETS.narration);
  if (isHex(t.muted)) out.muted = readable(t.muted, surfaces, TARGETS.muted);
  if (isHex(t.accent)) out.accent = readable(t.accent, [...surfaces, mixHex(t.accent, t.surface, isDark ? 0.18 : 0.13)], TARGETS.accent);
  for (const k of ["danger", "ok"]) if (isHex(t[k])) out[k] = readable(t[k], surfaces, TARGETS.status);
  if (isHex(t.spark)) {
    // The tint is the spark's hue at a lightness just off the surface, so it stays a colour, not a grey.
    const L = lightness(t.surface) + (isDark ? 0.07 : -0.04);
    out.sparkTint = tone(t.spark, L, isDark ? 0.035 : 0.045);
    out.spark = readable(t.spark, [...surfaces, out.sparkTint], TARGETS.spark);
  }
  return out;
}

function buildModeVars(raw, mode) {
  const isDark = mode === "dark";
  const canMix = isHex(raw.ink) && isHex(raw.bg);
  const tokens = guardTokens({
    ...raw,
    narration: raw.narration || (canMix ? mixHex(raw.ink, raw.bg, isDark ? 0.82 : 0.78) : ""),
    danger: raw.danger || (isDark ? "#e68595" : "#962a3b"),
    ok: raw.ok || (isDark ? "#8ec7a7" : "#2f6444"),
    // No second colour given: take the accent's opposite on the colour wheel.
    spark: raw.spark || spinHue(raw.accent, 180),
  }, mode);
  const narration = tokens.narration || `color-mix(in srgb, ${tokens.ink} ${isDark ? "82%" : "78%"}, ${tokens.bg})`;
  const { danger, ok } = tokens;
  const fill = isDark
    ? `color-mix(in srgb, ${tokens.surface} 62%, ${tokens.raised})`
    : `color-mix(in srgb, ${tokens.bg} 74%, ${tokens.ink} 6%)`;
  const fillStrong = isDark
    ? `color-mix(in srgb, ${tokens.raised} 88%, ${tokens.ink} 6%)`
    : `color-mix(in srgb, ${tokens.bg} 66%, ${tokens.ink} 12%)`;
  const primaryHover = `color-mix(in srgb, ${tokens.primary} 86%, ${isDark ? "#ffffff" : tokens.ink})`;
  const accentHover = `color-mix(in srgb, ${tokens.accent} 82%, ${isDark ? "#ffffff" : tokens.ink})`;
  const accentSoft = `color-mix(in srgb, ${tokens.accent} ${isDark ? "18%" : "13%"}, ${tokens.surface})`;

  return [
    `--bg: ${tokens.bg};`,
    `--bg-desk: color-mix(in srgb, ${tokens.bg} ${isDark ? "82%" : "93%"}, ${isDark ? "#000000" : tokens.ink});`,
    `--surface: ${tokens.surface};`,
    `--raised: ${tokens.raised};`,
    `--fill: ${fill};`,
    `--fill-strong: ${fillStrong};`,
    `--ink: ${tokens.ink};`,
    `--narration: ${narration};`,
    `--muted: ${tokens.muted};`,
    `--line-quiet: color-mix(in srgb, ${tokens.ink} ${isDark ? "9%" : "8%"}, transparent);`,
    `--line: color-mix(in srgb, ${tokens.ink} ${isDark ? "15%" : "14%"}, transparent);`,
    `--line-strong: color-mix(in srgb, ${tokens.ink} ${isDark ? "34%" : "32%"}, transparent);`,
    `--primary: ${tokens.primary};`,
    `--primary-hover: ${primaryHover};`,
    `--on-primary: ${onTone(tokens.primary, tokens.raised, tokens.ink)};`,
    `--accent: ${tokens.accent};`,
    `--accent-hover: ${accentHover};`,
    `--on-accent: ${onTone(tokens.accent, tokens.raised, tokens.ink)};`,
    `--accent-soft: ${accentSoft};`,
    `--danger: ${danger};`,
    `--ok: ${ok};`,
    ...(isHex(tokens.spark) ? [`--spark: ${tokens.spark};`, `--spark-tint: ${tokens.sparkTint};`] : []),
  ].join(" ");
}

export function buildCustomThemeCSS(theme) {
  if (!theme) return "";
  const id = theme.id.replace(/[^a-z0-9_-]/gi, "");
  if (!id) return "";
  const light = theme.modes.light ?? theme.modes.dark;
  const dark = theme.modes.dark ?? theme.modes.light;
  return [
    `:root[data-palette="${id}"] { ${buildModeVars(light, "light")} }`,
    `:root[data-palette="${id}"][data-theme="dark"] { ${buildModeVars(dark, "dark")} }`,
  ].join("\n");
}

function injectCustomThemeCSS(css) {
  let el = document.getElementById("mp-custom-theme");
  if (!css) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement("style");
    el.id = "mp-custom-theme";
    document.head.append(el);
  }
  if (el.textContent !== css) el.textContent = css;
}

export function exportCurrentThemeJSON() {
  const key = getLook("palette");
  const customAccent = getLook("accent");
  const custom = getCustomThemes().find((t) => t.id === key);
  if (custom) {
    const out = structuredClone(custom);
    if (isHex(customAccent)) {
      if (out.modes.dark) out.modes.dark.accent = customAccent.toLowerCase();
      if (out.modes.light) out.modes.light.accent = customAccent.toLowerCase();
    }
    return JSON.stringify(out, null, 2);
  }
  const built = PALETTES.find((p) => p.key === key) ?? PALETTES[0];
  const out = {
    format: "moonpaper-theme",
    version: 1,
    id: built.key === "paper" ? "dark-magic-academia" : built.key,
    name: built.label,
    author: "MoonPaper",
    modes: structuredClone(built.modes),
  };
  if (isHex(customAccent)) {
    out.modes.dark.accent = customAccent.toLowerCase();
    out.modes.light.accent = customAccent.toLowerCase();
  }
  return JSON.stringify(out, null, 2);
}

// ---------- Preferences & Looks ----------
export function getPref(key) {
  let v;
  try { v = localStorage.getItem(key) ?? PREF_DEFAULTS[key]; } catch { v = PREF_DEFAULTS[key]; }
  return RETIRED_PREFS[key]?.[v] ?? v;
}

export function setPref(key, value) {
  const def = PREF_DEFAULTS[key];
  const next = RETIRED_PREFS[key]?.[value] ?? (value || def);
  try { next === def ? localStorage.removeItem(key) : localStorage.setItem(key, next); } catch { /* private mode */ }
  const root = document.documentElement;
  if (key === "theme") {
    const dark = next === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : next === "dark";
    root.dataset.theme = dark ? "dark" : "light";
    return;
  }
  const attr = PREF_DATA_ATTR[key];
  if (attr) {
    // No attribute means the stylesheet's base value; the surface style is only drawn
    // with the attribute set.
    if (key !== "surfaceStyle" && next === PREF_CSS_BASE[key]) delete root.dataset[attr];
    else root.dataset[attr] = next;
  }
}

/** Back to the default look: colour theme, accent, fonts and layout. Mode and imported themes stay. */
export function resetLooks() {
  for (const k of Object.keys(DEFAULTS)) {
    try { localStorage.removeItem(k); } catch { /* private mode */ }
  }
  for (const k of Object.keys(PREF_DEFAULTS)) if (k !== "theme") setPref(k, PREF_DEFAULTS[k]);
  applyLooks();
}

export function captureLookSnapshot() {
  let theme = document.documentElement.dataset.theme || "dark";
  try {
    const stored = localStorage.getItem("theme");
    if (stored === "dark" || stored === "light") theme = stored;
  } catch {}
  return {
    theme,
    palette: getLook("palette"),
    accent: getLook("accent"),
    corners: getLook("corners"),
    siteFont: getLook("siteFont"),
    headFont: getLook("headFont"),
    chatFont: getLook("chatFont"),
    textSize: getPref("textSize"),
    chatTextSize: getPref("chatTextSize"),
    chatLayout: getPref("chatLayout"),
    chatActions: getPref("chatActions"),
    chatQuotes: getPref("chatQuotes"),
    chatNarration: getPref("chatNarration"),
    chatPic: getPref("chatPic"),
    measure: getPref("measure"),
    textures: getPref("textures"),
    surfaceStyle: getPref("surfaceStyle"),
    avatarShape: getPref("avatarShape"),
    chatDensity: getPref("chatDensity"),
  };
}

export function applyLookSnapshot(snap) {
  if (!snap || typeof snap !== "object") return;
  const saveLookKey = (k, v) => storeLook(k, k === "palette" ? resolvePaletteKey(v) : v);
  for (const k of Object.keys(DEFAULTS)) {
    if (k in snap) saveLookKey(k, snap[k]);
  }
  if (snap.theme) {
    try { snap.theme === "system" ? localStorage.removeItem("theme") : localStorage.setItem("theme", snap.theme); } catch {}
    const dark = snap.theme === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : snap.theme === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }
  for (const k of Object.keys(PREF_DATA_ATTR)) {
    if (k in snap) setPref(k, snap[k]);
  }
  applyLooks();
}

export function getLook(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return DEFAULTS[key];
    if (key === "accent" && raw === NO_ACCENT) return "";
    if (key === "palette") return resolvePaletteKey(raw);
    if ((key === "chatFont" || key === "siteFont" || key === "headFont") && LEGACY_FONT_KEY[raw]) {
      return LEGACY_FONT_KEY[raw];
    }
    return raw;
  } catch { return DEFAULTS[key]; }
}

// Saves one look key; the default is stored as "unset". An empty accent means the
// theme's own accent, which is not the default, so it is stored as NO_ACCENT.
function storeLook(key, clean) {
  try {
    if (key === "accent" && !clean) localStorage.setItem(key, NO_ACCENT);
    else if (!clean || clean === DEFAULTS[key]) localStorage.removeItem(key);
    else localStorage.setItem(key, clean);
  } catch { /* private mode */ }
}

export function setLook(key, value) {
  storeLook(key, key === "palette" ? resolvePaletteKey(value) : value);
  applyLooks();
}

// ---------- Accent override ----------
// A picked accent is checked against the active theme in each mode, so a pale pick
// still reads in light mode and a deep one in dark mode; light-dark() chooses.
function accentVars(hex, modes) {
  const per = (mode) => (modes?.[mode] ? guardTokens({ ...modes[mode], accent: hex }, mode).accent : hex);
  const light = per("light"), dark = per("dark");
  const pair = (a, b) => (a === b ? a : `light-dark(${a}, ${b})`);
  return {
    "--accent": pair(light, dark),
    "--accent-hover": "color-mix(in srgb, var(--accent) 78%, var(--ink))",
    "--accent-soft": "color-mix(in srgb, var(--accent) 16%, var(--surface))",
    "--on-accent": pair(
      onTone(light, modes?.light?.raised, modes?.light?.ink),
      onTone(dark, modes?.dark?.raised, modes?.dark?.ink),
    ),
  };
}

// ---------- Per-bot color theme ----------
let botLook = null;
export const validLook = (look) => {
  if (!look?.palette) return null;
  const key = String(look.palette).trim();
  const exists = BUILTIN_KEYS.has(key) || getCustomThemes().some((t) => t.id === key);
  return exists ? { palette: key } : null;
};
export function setBotLook(look) {
  botLook = validLook(look);
  applyLooks();
}

// ---------- Apply (strict separation: themes never touch fonts; fonts never touch colors) ----------
export function applyLooks() {
  const root = document.documentElement;
  const pick = (list, key) => list.find((f) => f.key === getLook(key)) ?? list[0];
  const palette = resolvePaletteKey(botLook?.palette ?? getLook("palette"));
  const customTheme = getCustomThemes().find((t) => t.id === palette) ?? null;

  const chat = pick(CHAT_FONTS, "chatFont");
  const site = pick(SITE_FONTS, "siteFont");
  const head = pick(HEAD_FONTS, "headFont");

  const vars = {};
  if (site.key !== DEFAULTS.siteFont) vars["--font"] = site.stack;
  if (chat.key !== DEFAULTS.chatFont) vars["--chat-font"] = chat.stack;
  if (head.key !== DEFAULTS.headFont) vars["--font-display"] = head.key === "site" ? site.stack : head.stack;
  const accent = botLook ? "" : getLook("accent");
  if (isHex(accent)) {
    const modes = customTheme?.modes ?? PALETTES.find((p) => p.key === palette)?.modes;
    Object.assign(vars, accentVars(accent, modes && { light: modes.light ?? modes.dark, dark: modes.dark ?? modes.light }));
  }
  for (const k of VARS) root.style.removeProperty(k);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);

  if (palette === "paper") delete root.dataset.palette; else root.dataset.palette = palette;
  delete root.dataset.season;
  if (chat.key === DEFAULTS.chatFont) delete root.dataset.chatFont; else root.dataset.chatFont = chat.key;
  const corners = getLook("corners");
  if (corners === "sharp") delete root.dataset.corners; else root.dataset.corners = corners;

  const customCSS = customTheme ? buildCustomThemeCSS(customTheme) : "";
  injectCustomThemeCSS(customCSS);

  const links = [...new Set([chat, site, head].map((f) => f.href).filter(Boolean))];
  loadFonts(links);
  if (botLook) return;
  try {
    localStorage.setItem("looks", JSON.stringify({ vars, links }));
    if (customCSS) localStorage.setItem(CUSTOM_THEME_CSS_KEY, customCSS);
    else localStorage.removeItem(CUSTOM_THEME_CSS_KEY);
    // Clean up retired keys silently without touching fonts/layout.
    localStorage.removeItem("horrorSeason");
    const savedPal = localStorage.getItem("palette");
    if (savedPal && savedPal !== palette) {
      if (palette === DEFAULTS.palette) localStorage.removeItem("palette");
      else localStorage.setItem("palette", palette);
    }
  } catch { /* private mode */ }
}

export function loadFonts(links) {
  for (const href of links) {
    if (document.querySelector(`link[data-font="${CSS.escape(href)}"]`)) continue;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = href;
    l.dataset.font = href;
    document.head.append(l);
  }
}

// ---------- Controls ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function fontSelectHTML(id, list, value) {
  const groups = [...new Set(list.map((f) => f.group ?? ""))];
  const opt = (f) => `<option value="${f.key}" ${f.key === value ? "selected" : ""}>${esc(f.label)}</option>`;
  return `<select id="${id}">${groups.map((g) => (g
    ? `<optgroup label="${esc(g)}">${list.filter((f) => f.group === g).map(opt).join("")}</optgroup>`
    : list.filter((f) => !f.group).map(opt).join(""))).join("")}</select>`;
}

const FONT_META = {
  newsreader: ["Newsreader", "Archival book"],
  sourceserif: ["Source Serif 4", "Editorial press"],
  literata: ["Literata", "Novel serif"],
  garamond: ["EB Garamond", "Archival print"],
  vollkorn: ["Vollkorn", "Book prose"],
  spectral: ["Spectral", "Refined serif"],
  crimson: ["Crimson Pro", "Old-style book"],
  alegreya: ["Alegreya", "Calligraphic"],
  serif: ["System Serif", "Classic device"],
  sourcesans: ["Source Sans 3", "Humanist UI"],
  publicsans: ["Public Sans", "Clean neutral"],
  alegreyasans: ["Alegreya Sans", "Warm humanist"],
  karla: ["Karla", "Editorial sans"],
  clear: ["Atkinson Clear", "Easy-read"],
  plain: ["System Sans", "Device default"],
  typewriter: ["Courier Prime", "Manuscript mono"],
  hand: ["Patrick Hand", "Handwritten"],
  marcellus: ["Marcellus", "Classical flared"],
  piazzolla: ["Piazzolla", "Literary press"],
  instrument: ["Instrument Serif", "Tall editorial"],
  baskervville: ["Baskervville", "Engraved print"],
  bodoni: ["Bodoni Moda", "High-contrast"],
  petrona: ["Petrona", "Modern book"],
  site: ["Match Site", "Same as site font"],
};

export function fontShortLabel(list, key) {
  if (FONT_META[key]) return FONT_META[key][0];
  const item = list.find((f) => f.key === key);
  return item ? item.label.replace(/\s*\([^)]*\)/, "") : key;
}

export function preloadFontPreviews(list) {
  loadFonts(list.map((f) => f.href).filter(Boolean));
}

export function fontPickerHTML(id, list, value, { compact = false, label = "Choose font" } = {}) {
  const groups = [...new Set(list.map((f) => f.group ?? ""))];
  const hasGroups = groups.some(Boolean);
  const card = (f) => {
    const [name, vibe] = FONT_META[f.key] ?? [f.label, ""];
    const on = f.key === value;
    const style = f.stack ? ` style="font-family:${esc(f.stack)}"` : "";
    return `<button type="button" class="font-card${on ? " is-active" : ""}" role="radio" aria-checked="${on}" data-font-key="${esc(f.key)}" title="${esc(f.label)}">
      <span class="font-card-aa" aria-hidden="true"${style}>Aa</span>
      <span class="font-card-name">${esc(name)}</span>
      <span class="font-card-vibe">${esc(vibe)}</span>
      <span class="font-card-check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg></span>
    </button>`;
  };
  const body = hasGroups
    ? groups.map((g) => `<div class="font-group">${g ? `<span class="font-group-label">${esc(g)}</span>` : ""}<div class="font-grid">${list.filter((f) => (f.group ?? "") === g).map(card).join("")}</div></div>`).join("")
    : `<div class="font-grid">${list.map(card).join("")}</div>`;
  return `<div class="font-picker${compact ? " is-compact" : ""}" id="${id}" data-value="${esc(value)}" role="radiogroup" aria-label="${esc(label)}">${body}</div>`;
}

export function setFontPickerValue(root, id, value) {
  const el = root.querySelector(`#${CSS.escape(id)}`);
  if (!el) return;
  el.dataset.value = value;
  el.querySelectorAll(".font-card").forEach((btn) => {
    const on = btn.dataset.fontKey === value;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-checked", String(on));
  });
}

export function wireFontPicker(root, id, onChange) {
  const el = root.querySelector(`#${CSS.escape(id)}`);
  if (!el) return;
  const select = (key) => {
    if (!key || el.dataset.value === key) return;
    setFontPickerValue(root, id, key);
    onChange(key);
  };
  el.addEventListener("click", (e) => {
    const btn = e.target.closest(".font-card");
    if (!btn) return;
    select(btn.dataset.fontKey);
  });
  el.addEventListener("keydown", (e) => {
    if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) return;
    const cards = [...el.querySelectorAll(".font-card")];
    const i = cards.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const step = (e.key === "ArrowRight" || e.key === "ArrowDown") ? 1 : -1;
    const next = cards[(i + step + cards.length) % cards.length];
    next.focus();
    select(next.dataset.fontKey);
  });
}

// none: the label of a first choice that means "no palette" (value "").
// allowDelete: show a delete button on user-imported custom theme swatches.
export function paletteSwatchesHTML(name, value, { none = "", allowDelete = false } = {}) {
  const items = allThemes();
  return `<div class="swatches">${none ? `
    <label class="swatch">
      <input type="radio" name="${name}" value="" ${value ? "" : "checked"}>
      <span class="swatch-chip swatch-none" aria-hidden="true"></span>
      <span class="swatch-name">${esc(none)}</span>
    </label>` : ""}${items.map((p) => `
    <div class="swatch-wrap${p.custom ? " is-custom" : ""}">
      <label class="swatch" title="${esc(p.about)}">
        <input type="radio" name="${name}" value="${esc(p.key)}" ${p.key === value ? "checked" : ""}>
        <span class="swatch-chip" aria-hidden="true" style="--sw-bg:${p.swatch[0]};--sw-ink:${p.swatch[1]};--sw-accent:${p.swatch[2]};--sw-bg-dark:${p.dark[0]};--sw-ink-dark:${p.dark[1]};--sw-accent-dark:${p.dark[2]}"><i></i><i></i></span>
        <span class="swatch-name">${esc(p.label)}</span>
      </label>${p.custom && allowDelete ? `<button type="button" class="swatch-del" data-del-theme="${esc(p.key)}" aria-label="Remove custom theme ${esc(p.label)}" title="Remove ${esc(p.label)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button>` : ""}
    </div>`).join("")}</div>`;
}
