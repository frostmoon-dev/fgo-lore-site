// Fills the UI kit preview page (ui-kit.html). Theme changes here are for the
// preview only and are not saved.
import { uiCard } from "./ui-kit.js";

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

// ---------- 1. Bot card ----------
const cards = [
  { name: "Morgan", tagline: "Queen of Fairy Britain. Cold, regal, and exact.", href: "#" },
  { name: "BB", tagline: "Your adorable, slightly evil kouhai from the Moon Cell.", href: "#" },
  { name: "Rimuru Tempest", href: "#" },
  { name: "The Archivist of Forgotten Letters", tagline: "Keeps every letter nobody sent, and will read you one if you ask nicely." },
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
