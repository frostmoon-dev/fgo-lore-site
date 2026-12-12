// MoonPaper UI kit: small functions that return HTML strings, styled by ui-kit.css.
// Each one escapes its text, so it is safe to pass user-written names.
import { escapeHTML as esc } from "./markdown.js";
import { safeImgSrc, safeHref } from "./ui.js";

// ---------- Class glyphs (24px line drawings, original to MoonPaper) ----------
// Any class without a glyph shows a short text code in the slot instead.
const GLYPH = {
  saber: '<path d="M19 5 9.5 14.5"/><path d="m7 12 5 5"/><path d="M9.5 14.5 5 19"/>',
  archer: '<path d="M8 4q11 8 0 16"/><path d="M8 4v16"/><path d="M5 12h12"/><path d="m15 10 2 2-2 2"/>',
  lancer: '<path d="M5 19 15.5 8.5"/><path d="M14 7.5 19 5l-2.5 5Z"/>',
  caster: '<path d="M4 6q4-1 8 1 4-2 8-1v12q-4-1-8 1-4-2-8-1Z"/><path d="M12 7v12"/>',
  rider: '<path d="M7 5v7a5 5 0 0 0 10 0V5"/><path d="M5 5h4M15 5h4"/>',
  assassin: '<path d="M12 3l2 9h-4Z"/><path d="M8 12h8"/><path d="M12 12v7"/><path d="M10.5 19.5h3"/>',
  berserker: '<path d="m6 6 4 12"/><path d="m11 5 4 14"/><path d="m16 6 3 9"/>',
  ruler: '<path d="M6 21V4"/><path d="M6 4h11l-2 4 2 4H6"/>',
  shielder: '<path d="M12 3 19 6v6c0 4-3 7-7 9-4-2-7-5-7-9V6Z"/>',
};

const key = (s) => String(s ?? "").toLowerCase().replace(/[^a-z]/g, "");

/** Inline SVG for a class, or "" if there is no glyph for it. */
export function uiClassGlyph(cls) {
  const d = GLYPH[key(cls)];
  return d ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>` : "";
}

/** Short text code for a class without a glyph: "Moon Cancer" -> "MC", "Avenger" -> "AVG". */
function classCode(label) {
  const words = String(label).trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.slice(0, 3).map((w) => w[0]).join("");
  const w = words[0] ?? "";
  return (w[0] ?? "") + w.slice(1).replace(/[aeiou]/gi, "").slice(0, 2);
}

/**
 * Character card.
 * @param {object} o
 * @param {string} o.name        Character name (required).
 * @param {string} [o.subtitle]  One short line under the name (series, title).
 * @param {string} [o.portrait]  Picture URL. Without one the card shows the first letter.
 * @param {string} [o.alt]       Picture description; defaults to "".
 * @param {string} [o.cls]       Class name, e.g. "Saber". Leave empty to hide the slot.
 * @param {string} [o.href]      Makes the whole card a link.
 * @param {number} [o.level]     Heading level for the name (default 3).
 */
export function uiCard({ name, subtitle = "", portrait = "", alt = "", cls = "", href = "", level = 3 } = {}) {
  const n = String(name ?? "").trim() || "Unnamed";
  const src = safeImgSrc(portrait) || (/^(?:https:\/\/|\/)[^\s"'<>]+$/i.test(portrait) ? portrait : "");
  const h = Math.min(6, Math.max(2, Number(level) || 3));
  const glyph = cls ? uiClassGlyph(cls) : "";
  const classSlot = cls
    ? `<span class="ui-card-class" title="${esc(cls)}">${glyph || esc(classCode(cls))}<span class="sr-only">Class: ${esc(cls)}</span></span>`
    : "";
  const link = /^(?:#|\/(?!\/))[^\s"'<>]*$/.test(href) ? href : href ? safeHref(href) : ""; // site routes (#/…, /…) or http(s)
  const tag = link ? "a" : "article";
  const hrefAttr = link ? ` href="${esc(link)}"` : "";
  return `<${tag} class="ui-card"${hrefAttr}>
  <div class="ui-card-portrait">${src
    ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async">`
    : `<span class="ui-card-mono" aria-hidden="true">${esc([...n][0].toUpperCase())}</span>`}</div>
  <div class="ui-card-bar">
    ${classSlot}
    <div class="ui-card-text">
      <h${h} class="ui-card-name">${esc(n)}</h${h}>
      ${subtitle ? `<p class="ui-card-sub">${esc(subtitle)}</p>` : ""}
    </div>
  </div>
</${tag}>`;
}
