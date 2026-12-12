// Fills the UI kit preview page (ui-kit.html). Theme changes here are for the
// preview only and are not saved.
import { uiCard, uiButton } from "./ui-kit.js";

const root = document.documentElement;
const $ = (s) => document.querySelector(s);

// ---------- Theme controls ----------
const mode = $("#kit-mode");
const palette = $("#kit-palette");
mode.value = root.dataset.theme === "light" ? "light" : "dark";
palette.value = root.dataset.palette || "paper";
mode.addEventListener("change", () => { root.dataset.theme = mode.value; });
palette.addEventListener("change", () => {
  if (palette.value === "paper") delete root.dataset.palette;
  else root.dataset.palette = palette.value;
});

// ---------- Bot card ----------
const cards = [
  { name: "Morgan", tagline: "Queen of Fairy Britain. Cold, regal, and exact.", href: "#" },
  { name: "BB", tagline: "Your adorable, slightly evil kouhai from the Moon Cell.", href: "#" },
  { name: "Rimuru Tempest", href: "#" },
];
$("#kit-cards").innerHTML = cards.map((c) => uiCard(c)).join("");

$("#kit-card-sizes").innerHTML = [140, 200, 260].map((w) =>
  `<div style="width:${w}px">${uiCard({ name: "Morgan", tagline: "Queen of Fairy Britain. Cold, regal, and exact." })}<div class="kit-caption">${w}px</div></div>`
).join("");

$("#kit-card-code").textContent = `import { uiCard } from "./js/ui-kit.js";

uiCard({
  name: "Morgan",                    // required
  tagline: "Queen of Fairy Britain.", // optional, up to two lines
  portrait: "/path/to.png",          // optional; first letter shows without it
  alt: "Morgan, smiling",            // picture description
  href: "#/bot/morgan",              // optional: makes the card a link
});

<!-- or by hand, CSS only -->
<article class="ui-card">
  <div class="ui-card-portrait"><img src="…" alt="…"></div>
  <div class="ui-card-bar">
    <h3 class="ui-card-name">Morgan</h3>
    <p class="ui-card-tagline">Queen of Fairy Britain.</p>
  </div>
</article>`;

// ---------- Buttons ----------
const hover = (h) => h.replace('class="ui-btn ', 'data-state="hover" class="ui-btn ');
$("#kit-btn-states").innerHTML = `
  <span></span><span class="h">Default</span><span class="h">Hover</span><span class="h">Disabled</span>
  ${["primary", "secondary"].map((v) => {
    const label = v === "primary" ? "Start chat" : "Edit bot";
    return `<span class="h">${v === "primary" ? "Primary" : "Secondary"}</span>
      ${uiButton({ label, variant: v })}
      ${hover(uiButton({ label, variant: v }))}
      ${uiButton({ label, variant: v, disabled: true })}`;
  }).join("")}`;

$("#kit-btn-more").innerHTML = [
  uiButton({ label: "New bot", icon: "plus" }),
  uiButton({ label: "Share", icon: "share", variant: "secondary" }),
  uiButton({ label: "Save", small: true }),
  uiButton({ label: "Cancel", small: true, variant: "secondary" }),
].join("");
$("#kit-btn-block").innerHTML = uiButton({ label: "Sign in", block: true });

$("#kit-btn-code").textContent = `import { uiButton } from "./js/ui-kit.js";

uiButton({ label: "Start chat" });                         // primary
uiButton({ label: "Edit bot", variant: "secondary" });
uiButton({ label: "New bot", icon: "plus" });              // icon names from ui.js
uiButton({ label: "Save", disabled: true });
uiButton({ label: "Open", href: "#/explore" });            // a link that looks like a button
uiButton({ label: "Sign in", type: "submit", block: true });
uiButton({ label: "Cancel", small: true, variant: "secondary" });

<!-- or by hand -->
<button class="ui-btn ui-btn-primary" type="button">Start chat</button>
<button class="ui-btn ui-btn-secondary" type="button">Edit bot</button>
<button class="ui-btn ui-btn-primary" type="button" disabled>Save</button>`;
