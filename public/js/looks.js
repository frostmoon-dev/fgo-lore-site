// Decoupled appearance system: Color Themes (6 built-in + JSON custom themes),
// Typography (display, reading, UI fonts), and Layout/Surface preferences.
// Changing a Color Theme never alters fonts, corners, or reading layout;
// changing a Font never alters colors.

const gf = (spec) => `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

// Marcellus, Piazzolla, Newsreader, Source Sans 3, Courier Prime and Atkinson Hyperlegible Next are preloaded in index.html.
export const CHAT_FONTS = [
  { key: "newsreader", label: "Archival Book (Newsreader)", group: "Serif", stack: `"Newsreader", ${SERIF}` },
  { key: "sourceserif", label: "Transitional Press (Source Serif 4)", group: "Serif", stack: `"Source Serif 4", ${SERIF}`, href: gf("Source+Serif+4:ital,opsz,wght@0,8..60,400..600;1,8..60,400..500") },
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
  { key: "marcellus", label: "Marcellus (classical flared serif)", stack: `"Marcellus", "Piazzolla", ${SERIF}` },
  { key: "piazzolla", label: "Piazzolla (literary press serif)", stack: `"Piazzolla", ${SERIF}` },
  { key: "instrument", label: "Instrument Serif (tall editorial serif)", stack: `"Instrument Serif", ${SERIF}`, href: gf("Instrument+Serif:ital@0;1") },
  { key: "baskervville", label: "Baskervville (engraved print serif)", stack: `"Baskervville", ${SERIF}`, href: gf("Baskervville:ital@0;1") },
  { key: "sourceserif", label: "Source Serif 4 (editorial serif)", stack: `"Source Serif 4", ${SERIF}`, href: gf("Source+Serif+4:ital,opsz,wght@0,8..60,400..600;1,8..60,400..500") },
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
    key: "paper",
    label: "Dark Magic Academia",
    about: "Warm obsidian and cotton parchment, aged ivory, antique brass, and oxblood.",
    swatch: ["#efe8da", "#3b261d", "#7a5822"],
    dark: ["#12100e", "#ece3d2", "#c8a668"],
    modes: {
      light: {
        bg: "#efe8da", surface: "#f7f2e8", raised: "#fcf9f2",
        ink: "#1b1613", narration: "#3d342d", muted: "#615447",
        primary: "#3b261d", accent: "#7a5822",
        navBg: "#261b17", sidebarBg: "#e7decb", danger: "#8c2c38", ok: "#385c3b",
      },
      dark: {
        bg: "#12100e", surface: "#181513", raised: "#201c19",
        ink: "#ece3d2", narration: "#c5b9a6", muted: "#9e9180",
        primary: "#ece3d2", accent: "#c8a668",
        navBg: "#100e0d", sidebarBg: "#141110", danger: "#e0828b", ok: "#94b58c",
      },
    },
  },
  {
    key: "storm",
    label: "Storm & Study",
    about: "Midnight navy masthead, misty slate canvas, cool paper folios, and a slate-blue accent.",
    swatch: ["#eef0f3", "#1d294d", "#3d5a80"],
    dark: ["#15171c", "#e2dcd0", "#9bb4d4"],
    modes: {
      light: {
        bg: "#dde2e8", surface: "#eef0f3", raised: "#f6f7f9",
        ink: "#1a1e29", narration: "#32394a", muted: "#50586b",
        primary: "#1d294d", accent: "#3d5a80",
        navBg: "#1b2646", sidebarBg: "#d7dde5", danger: "#8c2a30", ok: "#2e5947",
      },
      dark: {
        bg: "#15171c", surface: "#1c1f26", raised: "#242832",
        ink: "#e8e4dc", narration: "#c6cad4", muted: "#98a0b0",
        primary: "#e2dcd0", accent: "#9bb4d4",
        navBg: "#18223b", sidebarBg: "#131722", danger: "#e48b8d", ok: "#91bea3",
      },
    },
  },
  {
    key: "frostmoon",
    label: "Frostmoon",
    about: "Midnight indigo, winter silver, and cool moonlight blue for late-night reading.",
    swatch: ["#eaeff7", "#1d2b4d", "#3948a8"],
    dark: ["#0f1420", "#dce8ff", "#8cb8ff"],
    modes: {
      light: {
        bg: "#eaeff7", surface: "#f5f8fd", raised: "#fcfdff",
        ink: "#131a29", narration: "#313d57", muted: "#505e7a",
        primary: "#1d2b4d", accent: "#3948a8",
        navBg: "#1b2744", sidebarBg: "#e2e9f4", danger: "#9e2d40", ok: "#29664d",
      },
      dark: {
        bg: "#0f1420", surface: "#151c2c", raised: "#1d263b",
        ink: "#e8effa", narration: "#c2cfe6", muted: "#93a4c2",
        primary: "#dce8ff", accent: "#8cb8ff",
        navBg: "#121a2d", sidebarBg: "#0d121d", danger: "#ee8998", ok: "#84c7a6",
      },
    },
  },
  {
    key: "sith",
    label: "Baobhan Sith",
    about: "Rose parchment and matte aubergine velvet with desaturated tea-rose accents.",
    swatch: ["#f1eaed", "#4b2133", "#7a3e6c"],
    dark: ["#161114", "#f0e7eb", "#e296b1"],
    modes: {
      light: {
        bg: "#f1eaed", surface: "#f9f5f6", raised: "#fefcfd",
        ink: "#22161c", narration: "#48343d", muted: "#69545e",
        primary: "#4b2133", accent: "#7a3e6c",
        navBg: "#361624", sidebarBg: "#eadfe4", danger: "#99293d", ok: "#366346",
      },
      dark: {
        bg: "#161114", surface: "#1e171b", raised: "#271e23",
        ink: "#f0e7eb", narration: "#d2c0c8", muted: "#a9959e",
        primary: "#f0e7eb", accent: "#e296b1",
        navBg: "#24131c", sidebarBg: "#140f12", danger: "#eb8e9c", ok: "#93bf9c",
      },
    },
  },
  {
    key: "avalon",
    label: "Avalon",
    about: "Deep forest moss, botanical linen paper, and tarnished old gold.",
    swatch: ["#eaeee6", "#1e3b2a", "#7a5208"],
    dark: ["#111612", "#e9efe6", "#dab056"],
    modes: {
      light: {
        bg: "#eaeee6", surface: "#f5f8f2", raised: "#fcfdf9",
        ink: "#162018", narration: "#344437", muted: "#536455",
        primary: "#1e3b2a", accent: "#7a5208",
        navBg: "#1c3627", sidebarBg: "#e1e8db", danger: "#913135", ok: "#2b6340",
      },
      dark: {
        bg: "#111612", surface: "#171e18", raised: "#1f2820",
        ink: "#e9efe6", narration: "#c4d1c1", muted: "#98a896",
        primary: "#e9efe6", accent: "#dab056",
        navBg: "#15221a", sidebarBg: "#0f1410", danger: "#e48b8c", ok: "#8dc497",
      },
    },
  },
  {
    key: "mono",
    label: "Mono",
    about: "Strict achromatic ink and paper with zero chroma.",
    swatch: ["#eeeeee", "#141414", "#595959"],
    dark: ["#111111", "#f0f0f0", "#9a9a9a"],
    modes: {
      light: {
        bg: "#eeeeee", surface: "#f7f7f7", raised: "#ffffff",
        ink: "#121212", narration: "#383838", muted: "#595959",
        primary: "#141414", accent: "#262626",
        navBg: "#141414", sidebarBg: "#e7e7e7", danger: "#9b2c2c", ok: "#2f6b45",
      },
      dark: {
        bg: "#111111", surface: "#181818", raised: "#202020",
        ink: "#f0f0f0", narration: "#c7c7c7", muted: "#9a9a9a",
        primary: "#f0f0f0", accent: "#d9d9d9",
        navBg: "#151515", sidebarBg: "#0e0e0e", danger: "#e48b8b", ok: "#8fc4a0",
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
export const SURFACE_STYLES = [["flat", "Flat"], ["soft", "Subtle"], ["sculpted", "Neomorphic"]];
export const MEASURES = [["compact", "Compact"], ["balanced", "Balanced"], ["wide", "Wide"]];
export const TEXTURES = [["fgo", "Engraved"], ["subtle", "Subtle"], ["clean", "Clean"]];
export const AVATAR_SHAPES = [["circle", "Circle"], ["soft", "Soft"], ["square", "Square"]];
export const CHAT_DENSITIES = [["cozy", "Cozy"], ["balanced", "Balanced"], ["compact", "Compact"]];

const DEFAULTS = { palette: "paper", chatFont: "newsreader", siteFont: "sourcesans", headFont: "marcellus", corners: "sharp", accent: "" };
const PREF_DEFAULTS = {
  theme: "dark",
  textSize: "md",
  chatTextSize: "md",
  chatLayout: "chat",
  chatActions: "italic",
  chatQuotes: "tint",
  chatNarration: "show",
  chatPic: "lg",
  measure: "balanced",
  textures: "fgo",
  surfaceStyle: "flat",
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
const isDarkHex = (hex) => luminance(hex) < 0.28;

// ---------- Custom Themes (moonpaper-theme v1 JSON) ----------
const REQUIRED_MODE_KEYS = ["bg", "surface", "raised", "ink", "muted", "primary", "accent"];
const OPTIONAL_MODE_KEYS = ["narration", "navBg", "sidebarBg", "danger", "ok"];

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
  if (!key || key === "academia" || key === "default") return DEFAULTS.palette;
  if (BUILTIN_KEYS.has(key)) return key;
  if (getCustomThemes().some((t) => t.id === key)) return key;
  return DEFAULTS.palette;
}

function buildModeVars(tokens, mode) {
  const isDark = mode === "dark";
  const narration = tokens.narration || (isDark ? `color-mix(in srgb, ${tokens.ink} 82%, ${tokens.bg})` : `color-mix(in srgb, ${tokens.ink} 78%, ${tokens.bg})`);
  const navBg = tokens.navBg || (isDark ? `color-mix(in srgb, ${tokens.bg} 86%, #000000)` : `color-mix(in srgb, ${tokens.primary} 88%, #000000)`);
  const navIsDark = isDarkHex(navBg);
  const navInk = navIsDark ? "#f2f2f2" : "#141414";
  const navMuted = navIsDark ? "rgba(242, 242, 242, .72)" : "rgba(20, 20, 20, .68)";
  const navSurface = navIsDark ? "rgba(255, 255, 255, .09)" : "rgba(0, 0, 0, .06)";
  const navSurfaceHover = navIsDark ? "rgba(255, 255, 255, .16)" : "rgba(0, 0, 0, .12)";
  const navLine = `color-mix(in srgb, ${tokens.accent} 32%, ${navIsDark ? "rgba(255,255,255,.16)" : "rgba(0,0,0,.16)"})`;
  const navActiveBg = `color-mix(in srgb, ${tokens.accent} ${navIsDark ? "24%" : "18%"}, ${navBg})`;
  const navActiveInk = navIsDark ? "#ffffff" : "#111111";
  const navActiveLine = tokens.accent;
  const sidebarBg = tokens.sidebarBg || (isDark ? `color-mix(in srgb, ${tokens.bg} 90%, #000000)` : `color-mix(in srgb, ${tokens.bg} 92%, ${tokens.ink})`);
  const danger = tokens.danger || (isDark ? "#e68595" : "#962a3b");
  const ok = tokens.ok || (isDark ? "#8ec7a7" : "#2f6444");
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
    `--on-primary: ${onColor(tokens.primary)};`,
    `--accent: ${tokens.accent};`,
    `--accent-hover: ${accentHover};`,
    `--on-accent: ${onColor(tokens.accent)};`,
    `--accent-soft: ${accentSoft};`,
    `--danger: ${danger};`,
    `--ok: ${ok};`,
    `--candlelight: radial-gradient(ellipse 85% 65% at 10% 0%, color-mix(in srgb, ${tokens.accent} ${isDark ? "6%" : "7%"}, transparent) 0%, transparent 66%);`,
    `--nav-bg: ${navBg};`,
    `--nav-ink: ${navInk};`,
    `--nav-muted: ${navMuted};`,
    `--nav-surface: ${navSurface};`,
    `--nav-surface-hover: ${navSurfaceHover};`,
    `--nav-line: ${navLine};`,
    `--nav-active-bg: ${navActiveBg};`,
    `--nav-active-ink: ${navActiveInk};`,
    `--nav-active-line: ${navActiveLine};`,
    `--sidebar-bg: ${sidebarBg};`,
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
  try { return localStorage.getItem(key) ?? PREF_DEFAULTS[key]; } catch { return PREF_DEFAULTS[key]; }
}

export function setPref(key, value) {
  const def = PREF_DEFAULTS[key];
  const next = value || def;
  try { next === def ? localStorage.removeItem(key) : localStorage.setItem(key, next); } catch { /* private mode */ }
  const root = document.documentElement;
  if (key === "theme") {
    const dark = next === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : next === "dark";
    root.dataset.theme = dark ? "dark" : "light";
    return;
  }
  const attr = PREF_DATA_ATTR[key];
  if (attr) {
    if (next === def) delete root.dataset[attr];
    else root.dataset[attr] = next;
  }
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
  const saveLookKey = (k, v) => {
    const clean = k === "palette" ? resolvePaletteKey(v) : v;
    try { !clean || clean === DEFAULTS[k] ? localStorage.removeItem(k) : localStorage.setItem(k, clean); } catch { /* private mode */ }
  };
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
    if (key === "palette") return resolvePaletteKey(raw);
    if ((key === "chatFont" || key === "siteFont" || key === "headFont") && LEGACY_FONT_KEY[raw]) {
      return LEGACY_FONT_KEY[raw];
    }
    return raw;
  } catch { return DEFAULTS[key]; }
}

export function setLook(key, value) {
  const clean = key === "palette" ? resolvePaletteKey(value) : value;
  try { !clean || clean === DEFAULTS[key] ? localStorage.removeItem(key) : localStorage.setItem(key, clean); } catch { /* private mode */ }
  applyLooks();
}

// ---------- Accent override ----------
function accentVars(hex) {
  return {
    "--accent": hex,
    "--accent-hover": `color-mix(in srgb, ${hex} 78%, var(--ink))`,
    "--accent-soft": `color-mix(in srgb, ${hex} 16%, var(--surface))`,
    "--on-accent": onColor(hex),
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
  if (isHex(accent)) Object.assign(vars, accentVars(accent));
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
