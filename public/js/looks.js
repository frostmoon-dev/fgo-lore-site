// Colours, fonts, accent and corners (Settings → Appearance, and Chat look).
// Each choice lives in localStorage like the rest of the look. Fonts that
// index.html does not load come from Google Fonts only once chosen, and the
// result is cached under "looks" so theme-init.js can apply it before paint.

const gf = (spec) => `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

// Marcellus, Piazzolla, Newsreader, Source Sans 3, Courier Prime and Atkinson Hyperlegible Next are already in index.html.
export const CHAT_FONTS = [
  { key: "newsreader", label: "Archival Book (Newsreader)", group: "Serif", stack: `"Newsreader", ${SERIF}` },
  { key: "sourceserif", label: "Transitional Press (Source Serif 4)", group: "Serif", stack: `"Source Serif 4", ${SERIF}`, href: gf("Source+Serif+4:ital,opsz,wght@0,8..60,400..600;1,8..60,400..500") },
  { key: "literata", label: "Novel Serif (Literata)", group: "Serif", stack: `"Literata", ${SERIF}`, href: gf("Literata:ital,opsz,wght@0,7..72,400..600;1,7..72,400..500") },
  { key: "garamond", label: "Archival Print (EB Garamond)", group: "Serif", stack: `"EB Garamond", Garamond, ${SERIF}`, href: gf("EB+Garamond:ital,wght@0,400..600;1,400") },
  { key: "vollkorn", label: "Book Prose (Vollkorn)", group: "Serif", stack: `"Vollkorn", ${SERIF}`, href: gf("Vollkorn:ital,wght@0,400..600;1,400..500") },
  { key: "spectral", label: "Editorial Serif (Spectral)", group: "Serif", stack: `"Spectral", ${SERIF}`, href: gf("Spectral:ital,wght@0,400..600;1,400") },
  { key: "crimson", label: "Old-Style Book (Crimson Pro)", group: "Serif", stack: `"Crimson Pro", ${SERIF}`, href: gf("Crimson+Pro:ital,wght@0,400..600;1,400") },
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

// Graceful fallback for users who saved older font keys in localStorage.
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

// swatch: background, primary and accent, light theme then dark.
export const PALETTES = [
  { key: "paper", label: "Dark Academia", about: "Warm obsidian, aged ivory, antique brass, and oxblood.", swatch: ["#f1eadc", "#3b261d", "#7a5924"], dark: ["#0e0c0b", "#c4a265", "#7a2e3a"] },
  { key: "storm", label: "Storm & Study", about: "Midnight navy header, misty sea slate, warm parchment linen, charcoal, and oxblood mahogany.", swatch: ["#ebe4d8", "#1d294d", "#632e2d"], dark: ["#1c2744", "#dfd6c7", "#9eb3ce"] },
  { key: "burgundy", label: "Ink & Burgundy", about: "Ink navy (#1B2A3D), parchment cream (#EDE3C8), and burgundy leather (#5C1F2E).", swatch: ["#ede3c8", "#1b2a3d", "#5c1f2e"], dark: ["#1b2a3d", "#ede3c8", "#b84b60"] },
  { key: "coloratura", label: "Coloratura", about: "Raw cream folio & deep umber espresso linen, accented with slate mist.", swatch: ["#eae4da", "#3a2c29", "#465368"], dark: ["#3e302d", "#ece6dc", "#b2bdd0"] },
  { key: "oat", label: "Warm Oat & Slate", about: "Kraft linen paper in daylight, coastal chambray slate dusk at night.", swatch: ["#e0d8cb", "#2f2320", "#2c3a4e"], dark: ["#333a49", "#efeae2", "#dfd7ca"] },
  { key: "lilac", label: "Slate & Lilac", about: "Deep slate (#17191D) and soft lilac (#D4BCC8) with smoked plum-mist harmony.", swatch: ["#efe7eb", "#17191d", "#d4bcc8"], dark: ["#17191d", "#d4bcc8", "#ede6ea"] },
  { key: "moon", label: "Moon Cell", about: "Violet and rose, after BB.", swatch: ["#f1edf5", "#2b1e3f", "#a8234b"], dark: ["#131019", "#efeaf6", "#f07ea2"] },
  { key: "avalon", label: "Avalon", about: "Moss green and old gold.", swatch: ["#eef1ea", "#1f3a2b", "#7a5000"], dark: ["#101511", "#e9efe6", "#e0b45a"] },
  { key: "chaldea", label: "Chaldea", about: "Slate and holographic blue.", swatch: ["#edf0f4", "#172a45", "#1d5fa8"], dark: ["#0f131a", "#e8edf4", "#6fb0f0"] },
  { key: "sakura", label: "Sakura", about: "Blush and plum.", swatch: ["#f7eff1", "#4a1f35", "#b0306a"], dark: ["#170f13", "#f6e9ee", "#f39abf"] },
  { key: "ember", label: "Ember", about: "Charcoal and crimson.", swatch: ["#f2efee", "#2a1d1b", "#b3261e"], dark: ["#141010", "#f3ecea", "#ff8a7a"] },
  { key: "mono", label: "Mono", about: "Black and white, nothing else.", swatch: ["#f4f4f4", "#111111", "#111111"], dark: ["#0d0d0d", "#f0f0f0", "#f0f0f0"] },
  { key: "frostmoon", label: "Frostmoon", about: "Midnight indigo, winter silver, and moonlight for quiet late-night reading.",
    swatch: ["#edf1f7", "#1f2b48", "#3f4aa6"], dark: ["#0a0e17", "#d9e6ff", "#8cb8ff"],
    fonts: {
      chat: { stack: `"Literata", ${SERIF}`, href: gf("Literata:ital,opsz,wght@0,7..72,400..600;1,7..72,400..500") },
      head: { stack: `"Petrona", ${SERIF}`, href: gf("Petrona:ital,wght@0,400..600;1,400..500") },
    } },
  { key: "sith", label: "Baobhan Sith", about: "After Fairy Knight Tristan (FGO): porcelain and black velvet, crimson-rose heels, lace-trimmed cards and thorny elegance.",
    swatch: ["#f3ecee", "#4c2233", "#943556"], dark: ["#161114", "#efe6ea", "#e295b0"],
    fonts: {
      chat: { stack: `"Crimson Pro", ${SERIF}`, href: gf("Crimson+Pro:ital,wght@0,400..600;1,400") },
      head: { stack: `"Bodoni Moda", ${SERIF}`, href: gf("Bodoni+Moda:ital,opsz,wght@0,6..96,400..600;1,6..96,400..500") },
    } },
  // A whole look rather than colours alone: its fonts replace the defaults
  // (a font picked in Settings still wins), and style.css adds the borders,
  // square corners, grain and faded photographs.
  { key: "horror", label: "Horror Story", about: "After American Horror Story: tall Art Nouveau titles in blood red, like the show's Mackintosh-style logo; typewritten case-file labels; antique print for the story; hand-inked borders and moving film grain, after the Super 16mm opening titles. Pick a season below.",
    swatch: ["#e6dcc8", "#1b1311", "#8f1218"], dark: ["#0d0b0a", "#e9dfcc", "#e2463e"],
    squareCorners: true,
    fonts: {
      site: { stack: '"Special Elite", "Courier New", monospace', href: gf("Special+Elite") },
      chat: { stack: `"IM Fell English", ${SERIF}`, href: gf("IM+Fell+English:ital@0;1") },
      // The logo is ITC Willow, after Charles Rennie Mackintosh's lettering
      // (neither is free); Aubrey is the closest free condensed Art Nouveau face.
      head: { stack: `"Aubrey", "IM Fell English SC", ${SERIF}`, href: gf("Aubrey") },
    } },
];

// Horror Story's seasons, the looks fans know them by.
export const SEASONS = [
  { key: "murder", label: "Murder House", about: "Blood red on black, the house on Westmoreland Place." },
  { key: "asylum", label: "Asylum", about: "Briarcliff: institutional green, rust, and ruled case files." },
  { key: "coven", label: "Coven", about: "Black lace and white, with a witch's violet." },
  { key: "hotel", label: "Hotel", about: "The Cortez: art deco crimson and gold, with neon." },
  { key: "apocalypse", label: "Apocalypse", about: "Outpost 3: fallout ash, charred obsidian, sulphur gold and hellfire ember." },
];

// Short lines the fandom quotes most, shown under the home page title.
// A season shows its own line; the others take turns, one a day.
const EPIGRAPHS = [
  { season: "murder", text: "Normal people scare me.", who: "Tate Langdon, Murder House" },
  { season: "asylum", text: "All monsters are human.", who: "Sister Jude, Asylum" },
  { season: "coven", text: "Surprise, bitch.", who: "Madison Montgomery, Coven" },
  { season: "hotel", text: "Goddesses don't speak in whispers. They scream.", who: "The Countess, Hotel" },
  { season: "apocalypse", text: "Find our sisters.", who: "Cordelia Goode, Apocalypse" },
];
const THEME_EPIGRAPHS = {
  sith: { text: "If you're going to break, at least make it pretty.", who: "Baobhan Sith, Fairy Knight Tristan" },
};
export function epigraph() {
  const palette = botLook?.palette ?? getLook("palette");
  if (palette === "horror") {
    const season = botLook?.season ?? getLook("horrorSeason");
    return EPIGRAPHS.find((e) => e.season === season)
      ?? EPIGRAPHS[Math.floor(Date.now() / 86400000) % EPIGRAPHS.length];
  }
  return THEME_EPIGRAPHS[palette] ?? null;
}

// Curated palette + font pairings: each combines a WCAG-checked colour palette
// with harmonised heading, reading prose, and UI typefaces. Picking one updates
// every slot at once; individual controls remain editable underneath.
export const EDITIONS = [
  {
    key: "atelier", label: "Dark Academia", pair: "Marcellus · Newsreader",
    about: "Warm obsidian study, aged ivory paper, tarnished antique brass, and oxblood accents.",
    palette: "paper", headFont: "marcellus", chatFont: "newsreader", siteFont: "sourcesans", corners: "sharp",
  },
  {
    key: "storm", label: "Storm & Study", pair: "Piazzolla · Newsreader",
    about: "Midnight navy masthead, misty sea slate, warm parchment linen, charcoal, and oxblood mahogany.",
    palette: "storm", headFont: "piazzolla", chatFont: "newsreader", siteFont: "sourcesans", corners: "sharp",
  },
  {
    key: "burgundy", label: "Ink & Burgundy", pair: "Marcellus · Crimson",
    about: "Ink navy, parchment cream, and burgundy leather binding with classic bookish serifs.",
    palette: "burgundy", headFont: "marcellus", chatFont: "crimson", siteFont: "sourcesans", corners: "sharp",
  },
  {
    key: "coloratura", label: "Coloratura Folio", pair: "Baskervville · Vollkorn",
    about: "Raw cream cotton folio by day, espresso linen umber by night, accented in slate mist.",
    palette: "coloratura", headFont: "baskervville", chatFont: "vollkorn", siteFont: "sourcesans", corners: "sharp",
  },
  {
    key: "kyoto", label: "Kyoto Linen", pair: "Piazzolla · Spectral",
    about: "Unbleached kraft oat and coastal slate dusk paired with refined editorial serifs.",
    palette: "oat", headFont: "piazzolla", chatFont: "spectral", siteFont: "publicsans", corners: "sharp",
  },
  {
    key: "lilac", label: "Slate & Lilac", pair: "Instrument Serif · Newsreader",
    about: "Deep slate (#17191D) and soft lilac (#D4BCC8) paired with tall condensed editorial headings.",
    palette: "lilac", headFont: "instrument", chatFont: "newsreader", siteFont: "karla", corners: "soft",
  },
  {
    key: "aldine", label: "Aldine Classic", pair: "Source Serif · Garamond",
    about: "Moss green and antique gold hardcover styling with transitional titles and archival Garamond prose.",
    palette: "avalon", headFont: "sourceserif", chatFont: "garamond", siteFont: "sourcesans", corners: "sharp",
  },
  {
    key: "frostmoon", label: "Frostmoon Nocturne", pair: "Petrona · Literata",
    about: "Midnight indigo and winter silver with Literata's open letterforms, built for late-night reading.",
    palette: "frostmoon", headFont: "petrona", chatFont: "literata", siteFont: "publicsans", corners: "sharp",
  },
  {
    key: "velvet", label: "Velvet Thorn", pair: "Bodoni · Crimson",
    about: "Porcelain and matte aubergine velvet with tea-rose accents and dramatic Didone headlines.",
    palette: "sith", headFont: "bodoni", chatFont: "crimson", siteFont: "alegreyasans", corners: "sharp",
  },
  {
    key: "outpost", label: "Outpost 3 Dossier", pair: "Aubrey · IM Fell",
    about: "Fallout ash, charred umber and antique brass with typewritten case-file labels and antique print.",
    palette: "horror", season: "apocalypse", headFont: "baskervville", chatFont: "vollkorn", siteFont: "sourcesans", corners: "sharp",
    swatch: ["#e7e1d6", "#4a3728", "#7a541b"], dark: ["#141210", "#e8e0d3", "#d4ad6e"],
  },
  {
    key: "daylight", label: "Clear Daylight", pair: "Source Serif · Atkinson",
    about: "Calm slate paper with Braille Institute's Atkinson Hyperlegible for effortless, low-strain reading.",
    palette: "chaldea", headFont: "sourceserif", chatFont: "clear", siteFont: "clear", corners: "soft",
  },
];

export const CORNERS = [["sharp", "Stationery"], ["soft", "Soft"], ["round", "Round"]];
export const SURFACE_STYLES = [["sculpted", "Neomorphic"], ["soft", "Subtle"], ["flat", "Flat"]];
export const MEASURES = [["compact", "Compact"], ["balanced", "Balanced"], ["wide", "Wide"]];
export const TEXTURES = [["fgo", "Engraved"], ["subtle", "Subtle"], ["clean", "Clean"]];
export const AVATAR_SHAPES = [["circle", "Circle"], ["soft", "Soft"], ["square", "Square"]];
export const CHAT_DENSITIES = [["cozy", "Cozy"], ["balanced", "Balanced"], ["compact", "Compact"]];

const DEFAULTS = { palette: "paper", chatFont: "newsreader", siteFont: "sourcesans", headFont: "marcellus", corners: "sharp", accent: "", horrorSeason: "murder" };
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
  surfaceStyle: "sculpted",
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
    horrorSeason: getLook("horrorSeason"),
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
    try { !v || v === DEFAULTS[k] ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ }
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
    if ((key === "chatFont" || key === "siteFont" || key === "headFont") && LEGACY_FONT_KEY[raw]) {
      return LEGACY_FONT_KEY[raw];
    }
    return raw;
  } catch { return DEFAULTS[key]; }
}

export function setLook(key, value) {
  try { !value || value === DEFAULTS[key] ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* private mode */ }
  applyLooks();
}

export function applyEdition(key) {
  const ed = EDITIONS.find((e) => e.key === key);
  if (!ed) return null;
  const save = (k, v) => {
    try { !v || v === DEFAULTS[k] ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ }
  };
  save("palette", ed.palette);
  save("horrorSeason", ed.season ?? DEFAULTS.horrorSeason);
  save("siteFont", ed.siteFont ?? DEFAULTS.siteFont);
  save("headFont", ed.headFont ?? DEFAULTS.headFont);
  save("chatFont", ed.chatFont ?? DEFAULTS.chatFont);
  save("corners", ed.corners ?? DEFAULTS.corners);
  save("accent", "");
  applyLooks();
  return ed;
}

export function activeEdition() {
  if (isHex(getLook("accent"))) return null;
  const palette = getLook("palette");
  const season = getLook("horrorSeason");
  const siteFont = getLook("siteFont");
  const headFont = getLook("headFont");
  const chatFont = getLook("chatFont");
  const corners = getLook("corners");
  return EDITIONS.find((ed) =>
    ed.palette === palette &&
    (ed.palette !== "horror" || (ed.season ?? "murder") === season) &&
    (ed.siteFont ?? DEFAULTS.siteFont) === siteFont &&
    (ed.headFont ?? DEFAULTS.headFont) === headFont &&
    (ed.chatFont ?? DEFAULTS.chatFont) === chatFont &&
    (ed.palette === "horror" || (ed.corners ?? DEFAULTS.corners) === corners)
  )?.key ?? null;
}

// ---------- Accent ----------
const luminance = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v ?? ""));

// One colour for both themes: hover leans toward the ink, the soft tint
// toward the surface, so both follow light and dark on their own.
function accentVars(hex) {
  return {
    "--accent": hex,
    "--accent-hover": `color-mix(in srgb, ${hex} 78%, var(--ink))`,
    "--accent-soft": `color-mix(in srgb, ${hex} 20%, var(--surface))`,
    "--on-accent": contrast(hex, "#ffffff") >= contrast(hex, "#111111") ? "#ffffff" : "#111111",
  };
}

// ---------- A look per bot ----------
// A bot may carry colours of its own: { palette, season }. While one is set
// (in that bot's chat or editor) it stands in for the site's colours and
// season; fonts you picked yourself still win. It is never saved as the
// site's look, so the next page load starts from your own.
let botLook = null;
export const validLook = (look) => (look && PALETTES.some((p) => p.key === look.palette)
  ? { palette: look.palette, ...(look.palette === "horror" ? { season: SEASONS.some((s) => s.key === look.season) ? look.season : "murder" } : {}) }
  : null);
export function setBotLook(look) {
  botLook = validLook(look);
  applyLooks();
}

// ---------- Apply ----------
export function applyLooks() {
  const root = document.documentElement;
  const pick = (list, key) => list.find((f) => f.key === getLook(key)) ?? list[0];
  const palette = botLook?.palette ?? getLook("palette");
  // A palette with fonts of its own fills each slot left at its default.
  const own = PALETTES.find((p) => p.key === palette)?.fonts;
  const chat = own?.chat && getLook("chatFont") === DEFAULTS.chatFont ? { key: "theme", ...own.chat } : pick(CHAT_FONTS, "chatFont");
  const site = own?.site && getLook("siteFont") === DEFAULTS.siteFont ? { key: "theme", ...own.site } : pick(SITE_FONTS, "siteFont");
  const head = own?.head && getLook("headFont") === DEFAULTS.headFont ? { key: "theme", ...own.head } : pick(HEAD_FONTS, "headFont");

  const vars = {};
  if (site.key !== DEFAULTS.siteFont) vars["--font"] = site.stack;
  if (chat.key !== DEFAULTS.chatFont) vars["--chat-font"] = chat.stack;
  if (head.key !== DEFAULTS.headFont) vars["--font-display"] = head.key === "site" ? site.stack : head.stack;
  // Your own accent belongs to your colours, not to a bot's.
  const accent = botLook ? "" : getLook("accent");
  if (isHex(accent)) Object.assign(vars, accentVars(accent));
  for (const k of VARS) root.style.removeProperty(k);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);

  if (palette === "paper") delete root.dataset.palette; else root.dataset.palette = palette;
  if (chat.key === DEFAULTS.chatFont || chat.key === "theme") delete root.dataset.chatFont; else root.dataset.chatFont = chat.key;
  const corners = getLook("corners");
  if (corners === "sharp") delete root.dataset.corners; else root.dataset.corners = corners;
  const season = palette === "horror" ? botLook?.season ?? getLook("horrorSeason") : "murder";
  if (season === "murder") delete root.dataset.season; else root.dataset.season = season;
  if (palette === "horror") addScratchFilter();

  const links = [...new Set([chat, site, head].map((f) => f.href).filter(Boolean))];
  loadFonts(links);
  if (botLook) return; // the saved look stays your own
  try { localStorage.setItem("looks", JSON.stringify({ vars, links })); } catch { /* private mode */ }
}

// Rough, scratched edges for big titles, like the show's logo. A CSS filter
// can only point at an SVG filter in the same page, so it is added here once.
function addScratchFilter() {
  if (document.getElementById("mp-scratch")) return;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden");
  svg.innerHTML = '<filter id="mp-scratch" x="-2%" y="-10%" width="104%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="1" seed="7" result="n"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G"/></filter>';
  document.body.append(svg);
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
      <span class="font-card-check" aria-hidden="true">✓</span>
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

export function editionsHTML(currentKey = activeEdition()) {
  return `<div class="editions" role="group" aria-label="Curated editions">${EDITIONS.map((ed) => {
    const p = PALETTES.find((x) => x.key === ed.palette);
    const sw = ed.swatch ?? p.swatch;
    const dk = ed.dark ?? p.dark;
    const on = ed.key === currentKey;
    const headStack = p?.fonts?.head?.stack ?? HEAD_FONTS.find((f) => f.key === ed.headFont)?.stack ?? "";
    return `<button type="button" class="edition-card${on ? " is-active" : ""}" data-edition="${ed.key}" aria-pressed="${on}" title="${esc(ed.about)}">
      <span class="edition-swatch" aria-hidden="true" style="--sw-bg:${sw[0]};--sw-ink:${sw[1]};--sw-accent:${sw[2]};--sw-bg-dark:${dk[0]};--sw-ink-dark:${dk[1]};--sw-accent-dark:${dk[2]}">
        <span class="edition-aa"${headStack ? ` style="font-family:${esc(headStack)}"` : ""}>Aa</span>
        <span class="edition-dots"><i></i><i></i></span>
      </span>
      <span class="edition-name">${esc(ed.label)}</span>
      <span class="edition-pair">${esc(ed.pair)}</span>
    </button>`;
  }).join("")}</div>`;
}

// none: the label of a first choice that means "no palette" (value "").
export function paletteSwatchesHTML(name, value, { none = "" } = {}) {
  return `<div class="swatches">${none ? `
    <label class="swatch">
      <input type="radio" name="${name}" value="" ${value ? "" : "checked"}>
      <span class="swatch-chip swatch-none" aria-hidden="true"></span>
      <span class="swatch-name">${esc(none)}</span>
    </label>` : ""}${PALETTES.map((p) => `
    <label class="swatch" title="${esc(p.about)}">
      <input type="radio" name="${name}" value="${p.key}" ${p.key === value ? "checked" : ""}>
      <span class="swatch-chip" aria-hidden="true" style="--sw-bg:${p.swatch[0]};--sw-ink:${p.swatch[1]};--sw-accent:${p.swatch[2]};--sw-bg-dark:${p.dark[0]};--sw-ink-dark:${p.dark[1]};--sw-accent-dark:${p.dark[2]}"><i></i><i></i></span>
      <span class="swatch-name">${esc(p.label)}</span>
    </label>`).join("")}</div>`;
}
