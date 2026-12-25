// Runs before paint so the saved theme, custom theme CSS, and text sizes apply without a flash.
const root = document.documentElement;
// Defaults for a browser that has saved nothing: keep in step with DEFAULTS in looks.js.
const DEFAULT_PALETTE = "nightpost";
// Full looks: themes with their own art. Each keeps it in one folder, and the sheet
// loads only while the look is on. looks.js reads this list too; DESIGN.md says how to add one.
window.FULL_LOOKS = { nightpost: "looks/nightpost/look.css?v=1" };
const BUILTIN_PALETTES = new Set([...Object.keys(window.FULL_LOOKS), "nightshade", "paper", "storm", "frostmoon", "sith", "avalon", "mono", "ahs-murder", "ahs-coven", "ahs-freak", "ahs-hotel", "ahs-1984", "ahs-double", "ahs-apocalypse"]);
try {
  const t = localStorage.getItem("theme");
  const dark = t ? t === "dark" : true;
  root.dataset.theme = dark ? "dark" : "light";

  // The default used to be Nightshade, and a default is stored as nothing. Someone who
  // was here before The Night Post keeps the look they had.
  if (!localStorage.getItem("lookEra")) {
    if (localStorage.getItem("looks") && !localStorage.getItem("palette")) localStorage.setItem("palette", "nightshade");
    localStorage.setItem("lookEra", "2");
  }

  // Validate saved palette (built-in or imported custom theme); gracefully migrate retired IDs to default.
  const rawPalette = localStorage.getItem("palette") ?? DEFAULT_PALETTE;
  let palette = DEFAULT_PALETTE;
  if (BUILTIN_PALETTES.has(rawPalette)) {
    palette = rawPalette;
  } else {
    const customList = JSON.parse(localStorage.getItem("customThemes") || "[]");
    if (Array.isArray(customList) && customList.some((c) => c && c.id === rawPalette)) {
      palette = rawPalette;
    }
  }
  if (palette !== "paper") root.dataset.palette = palette;
  if (window.FULL_LOOKS[palette]) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = window.FULL_LOOKS[palette]; l.dataset.look = palette;
    l.setAttribute("blocking", "render");
    document.head.append(l);
  }

  // Layout settings whose default differs from what the stylesheet draws with no
  // attribute: [setting, data attribute, default, stylesheet base]. Keep in step with
  // PREF_DEFAULTS and PREF_CSS_BASE in looks.js.
  for (const [key, attr, def, base] of [
    ["textSize", "text", "sm", "md"],
    ["chatTextSize", "chatText", "sm", "md"],
    ["chatPic", "chatPic", "sm", "lg"],
    ["measure", "measure", "compact", "balanced"],
    ["textures", "textures", "fgo", "clean"],
    ["chatDensity", "chatDensity", "cozy", "balanced"],
  ]) {
    const v = localStorage.getItem(key) ?? def;
    if (v !== base) root.dataset[attr] = v;
  }
  const chatFont = localStorage.getItem("chatFont");
  if (chatFont) root.dataset.chatFont = chatFont;
  const chatQuotes = localStorage.getItem("chatQuotes");
  if (chatQuotes) root.dataset.chatQuotes = chatQuotes;
  const chatActions = localStorage.getItem("chatActions");
  if (chatActions) root.dataset.chatActions = chatActions;
  const chatNarration = localStorage.getItem("chatNarration");
  if (chatNarration) root.dataset.chatNarration = chatNarration;
  const chatLayout = localStorage.getItem("chatLayout");
  if (chatLayout) root.dataset.chatLayout = chatLayout;
  const chatSidebar = localStorage.getItem("chatSidebar");
  if (chatSidebar) root.dataset.chatSidebar = chatSidebar;
  const chatRead = localStorage.getItem("chatRead");
  if (chatRead) root.dataset.chatRead = chatRead;
  const chatStage = localStorage.getItem("chatStage");
  if (chatStage) root.dataset.chatStage = chatStage;
  const corners = localStorage.getItem("corners") ?? (palette.startsWith("ahs-") || window.FULL_LOOKS[palette] ? "theme" : "round");
  if (corners !== "sharp") root.dataset.corners = corners;
  const surface = localStorage.getItem("surfaceStyle");
  if (surface === "sculpted") localStorage.removeItem("surfaceStyle"); // Neomorphic was retired: back to Subtle
  root.dataset.surface = surface && surface !== "sculpted" ? surface : "soft";
  const avatarShape = localStorage.getItem("avatarShape");
  if (avatarShape) root.dataset.avatarShape = avatarShape;

  // Restore cached custom theme stylesheet before paint when a custom theme is active.
  if (palette !== "paper" && !BUILTIN_PALETTES.has(palette)) {
    const customCSS = localStorage.getItem("customThemeCSS");
    if (customCSS) {
      const style = document.createElement("style");
      style.id = "mp-custom-theme";
      style.textContent = customCSS;
      document.head.append(style);
    }
  }

  // Fonts and accent override from looks.js: CSS variables, and font files to load.
  // On a first visit there are none yet, so the default look's heading font is named here.
  const looks = JSON.parse(localStorage.getItem("looks") || "null") ?? (palette === DEFAULT_PALETTE ? {
    vars: { "--font-display": '"IM Fell Double Pica", Georgia, "Times New Roman", serif' },
    links: ["https://fonts.googleapis.com/css2?family=IM+Fell+Double+Pica:ital@0;1&display=swap"],
  } : null);
  for (const [k, v] of Object.entries(looks?.vars ?? {})) root.style.setProperty(k, v);
  for (const href of looks?.links ?? []) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.dataset.font = href;
    document.head.append(l);
  }
} catch {
  root.dataset.theme = "dark";
}
