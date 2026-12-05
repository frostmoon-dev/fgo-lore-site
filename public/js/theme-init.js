// Runs before paint so the saved theme and text sizes apply without a flash.
const root = document.documentElement;
try {
  const t = localStorage.getItem("theme");
  const dark = t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "dark" : "light";
  const text = localStorage.getItem("textSize");
  const chatText = localStorage.getItem("chatTextSize");
  // Paper (muslin, sand, sage, deep maroon) is the default (:root).
  const palette = localStorage.getItem("palette") ?? "paper";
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
  const corners = localStorage.getItem("corners");
  if (corners) root.dataset.corners = corners;
  const season = localStorage.getItem("horrorSeason");
  if (season && palette === "horror") root.dataset.season = season;
  // Fonts and accent from looks.js: CSS variables, and font files to load.
  const looks = JSON.parse(localStorage.getItem("looks") || "null");
  for (const [k, v] of Object.entries(looks?.vars ?? {})) root.style.setProperty(k, v);
  for (const href of looks?.links ?? []) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.dataset.font = href;
    document.head.append(l);
  }
} catch {
  root.dataset.theme = "light";
}
