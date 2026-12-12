// Runs before paint so the saved theme, custom theme CSS, and text sizes apply without a flash.
const root = document.documentElement;
// Defaults for a browser that has saved nothing: keep in step with DEFAULTS in looks.js.
const DEFAULT_PALETTE = "nightshade";
const BUILTIN_PALETTES = new Set(["nightshade", "paper", "storm", "frostmoon", "sith", "avalon", "mono"]);
try {
  const t = localStorage.getItem("theme");
  const dark = t ? t === "dark" : true;
  root.dataset.theme = dark ? "dark" : "light";
  const text = localStorage.getItem("textSize");
  const chatText = localStorage.getItem("chatTextSize");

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

  if (text) root.dataset.text = text;
  if (chatText) root.dataset.chatText = chatText;
  const chatFont = localStorage.getItem("chatFont");
  if (chatFont) root.dataset.chatFont = chatFont;
  const chatQuotes = localStorage.getItem("chatQuotes");
  if (chatQuotes) root.dataset.chatQuotes = chatQuotes;
  const chatActions = localStorage.getItem("chatActions");
  if (chatActions) root.dataset.chatActions = chatActions;
  const chatPic = localStorage.getItem("chatPic");
  if (chatPic) root.dataset.chatPic = chatPic;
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
  const corners = localStorage.getItem("corners") ?? "soft";
  if (corners !== "sharp") root.dataset.corners = corners;
  const measure = localStorage.getItem("measure");
  if (measure) root.dataset.measure = measure;
  const textures = localStorage.getItem("textures");
  if (textures) root.dataset.textures = textures;
  const surface = localStorage.getItem("surfaceStyle");
  if (surface === "sculpted") localStorage.removeItem("surfaceStyle"); // Neomorphic was retired: back to Subtle
  root.dataset.surface = surface && surface !== "sculpted" ? surface : "soft";
  const avatarShape = localStorage.getItem("avatarShape");
  if (avatarShape) root.dataset.avatarShape = avatarShape;
  const chatDensity = localStorage.getItem("chatDensity");
  if (chatDensity) root.dataset.chatDensity = chatDensity;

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
  const looks = JSON.parse(localStorage.getItem("looks") || "null");
  for (const [k, v] of Object.entries(looks?.vars ?? {})) root.style.setProperty(k, v);
  for (const href of looks?.links ?? []) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.dataset.font = href;
    document.head.append(l);
  }
} catch {
  root.dataset.theme = "dark";
}
