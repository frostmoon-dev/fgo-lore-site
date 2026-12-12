// Fills the UI kit preview page (ui-kit.html). Theme changes here are for the
// preview only and are not saved.
import { uiCard, uiClassGlyph } from "./ui-kit.js";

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

// ---------- 1. Character card ----------
const cards = [
  { name: "Morgan", subtitle: "Fairy Britain", cls: "Berserker", href: "#" },
  { name: "BB", subtitle: "Fate/Grand Order", cls: "Moon Cancer", href: "#" },
  { name: "Rimuru Tempest", subtitle: "Reincarnated as a Slime", href: "#" },
  { name: "Saber of the Round Table", subtitle: "Camelot", cls: "Saber" },
];
$("#kit-cards").innerHTML = cards.map((c) => uiCard(c)).join("");

$("#kit-glyphs").innerHTML = ["Saber", "Archer", "Lancer", "Caster", "Rider", "Assassin", "Berserker", "Ruler", "Shielder"].map((c) =>
  `<figure class="kit-glyph"><span class="ui-card-class">${uiClassGlyph(c)}</span><figcaption>${c}</figcaption></figure>`
).join("");

$("#kit-card-sizes").innerHTML = [140, 200, 260].map((w) =>
  `<div style="width:${w}px">${uiCard({ name: "Morgan", subtitle: "Fairy Britain", cls: "Berserker" })}<div class="kit-caption">${w}px</div></div>`
).join("");

$("#kit-card-code").textContent = `import { uiCard } from "./js/ui-kit.js";

uiCard({
  name: "Morgan",            // required
  subtitle: "Fairy Britain", // optional line under the name
  portrait: "/path/to.png",  // optional; first letter shows without it
  alt: "Morgan, smiling",    // picture description
  cls: "Berserker",          // optional class slot
  href: "#/bot/morgan",      // optional: makes the card a link
});

<!-- or by hand, CSS only -->
<article class="ui-card">
  <div class="ui-card-portrait"><img src="…" alt="…"></div>
  <div class="ui-card-bar">
    <span class="ui-card-class">…svg…</span>
    <div class="ui-card-text">
      <h3 class="ui-card-name">Morgan</h3>
      <p class="ui-card-sub">Fairy Britain</p>
    </div>
  </div>
</article>`;
