// Fills the components page (ui-kit.html) with the site's real components.
// Theme changes here are for this page only and are not saved.
import { botCardHTML, icon } from "./ui.js";

const root = document.documentElement;
const $ = (s) => document.querySelector(s);

const mode = $("#kit-mode");
const palette = $("#kit-palette");
mode.value = root.dataset.theme === "light" ? "light" : "dark";
palette.value = root.dataset.palette || "paper";
mode.addEventListener("change", () => { root.dataset.theme = mode.value; });
palette.addEventListener("change", () => {
  if (palette.value === "paper") delete root.dataset.palette;
  else root.dataset.palette = palette.value;
});

// Links on this page go nowhere: it shows the parts, not the app.
document.addEventListener("click", (e) => { if (e.target.closest("#kit a[href^='#/']")) e.preventDefault(); });

$("#kit-cards").innerHTML = [
  { id: "morgan", name: "Morgan", tagline: "Queen of Fairy Britain. Cold, regal, and exact.", favorite: true },
  { id: "bb", name: "BB", tagline: "Your adorable, slightly evil kouhai from the Moon Cell." },
  { id: "rimuru", name: "Rimuru Tempest", tagline: "Demon Lord of Tempest. Easygoing, until you touch his people." },
  { id: "logo", name: "With a picture", tagline: "Any picture is cropped to the card.", avatar: "logo.png" },
].map((b, i) => botCardHTML(b, { when: ["2h ago", "Yesterday", "Unopened", "Mar 3"][i] })).join("");

$("#kit-btns").innerHTML = `
  <button class="btn btn-primary" type="button">Save character</button>
  <button class="btn" type="button">Open story</button>
  <button class="btn" type="button">${icon("globe")} Publish</button>
  <button class="btn btn-quiet" type="button">Cancel</button>
  <button class="btn btn-danger" type="button">Delete</button>
  <button class="btn" type="button" disabled>Disabled</button>`;
$("#kit-btns-sm").innerHTML = `
  <button class="btn btn-sm btn-primary" type="button">Small primary</button>
  <button class="btn btn-sm" type="button">Small</button>
  <button class="btn btn-sm btn-quiet" type="button">Small quiet</button>`;

$("#kit-picks-list").innerHTML = [
  ["World lore", "Used with every character.", true],
  ["Fairy Britain", "Places, people and history.", false],
].map(([t, s, on]) => `<label class="pick-card"><input type="checkbox" ${on ? "checked" : ""}>
  <span class="grow"><span class="t">${t}</span><small>${s}</small></span></label>`).join("");

$("#kit-notes-list").innerHTML = `
  <p class="note">${icon("info")}<span>Nothing pinned yet. Use the pin button on a message that matters.</span></p>
  <p class="note bad">${icon("info")}<span>No API connection yet. <a href="#/connection">Set one up</a> to start talking.</span></p>`;
