// Runs before paint so the saved theme, custom theme CSS, and text sizes apply without a flash.
const root = document.documentElement;
// Defaults for a browser that has saved nothing: keep in step with DEFAULTS in looks.js.
const DEFAULT_PALETTE = "greenhouse";
// Full looks: themes with their own dressing. Each keeps it in one folder, and the sheet
// loads only while the look is on. looks.js reads this list too; DESIGN.md says how to add one.
window.FULL_LOOKS = {
  greenhouse: "looks/greenhouse/look.css?v=1",
  nightpost: "looks/nightpost/look.css?v=2",
  jirai: "looks/jirai/look.css?v=6",
  mori: "looks/mori/look.css?v=5",
};
// Looks that dress the last story and the character cards entirely by themselves.
window.OWN_DRESS = ["greenhouse", "nightpost"];
const BUILTIN_PALETTES = new Set([...Object.keys(window.FULL_LOOKS), "nightshade", "paper", "storm", "frostmoon", "sith", "avalon", "mono", "ahs-murder", "ahs-coven", "ahs-freak", "ahs-hotel", "ahs-1984", "ahs-double", "ahs-apocalypse"]);
try {
  const t = localStorage.getItem("theme");
  const dark = t ? t === "dark" : true;
  root.dataset.theme = dark ? "dark" : "light";

  // A default is stored as nothing, so when the default changes, a returning visitor
  // keeps the look they had: Nightshade before era 2 and in era 3, The Night Post in era 2.
  const era = localStorage.getItem("lookEra");
  if (era !== "4") {
    if (!localStorage.getItem("palette")) {
      if (era === "2") localStorage.setItem("palette", "nightpost");
      else if (era === "3" || localStorage.getItem("looks")) localStorage.setItem("palette", "nightshade");
    }
    localStorage.setItem("lookEra", "4");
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
  // Fixed layout (these were settings; keep in step with cornersFor in looks.js).
  // A built-in theme brings its own corners. The ones dressed by looks/worlds.css are marked for it.
  root.dataset.corners = BUILTIN_PALETTES.has(palette) ? "theme" : "round";
  if (BUILTIN_PALETTES.has(palette) && !window.OWN_DRESS.includes(palette)) root.dataset.world = "";
  Object.assign(root.dataset, { surface: "soft", textures: "fgo", measure: "compact", chatDensity: "cozy" });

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
