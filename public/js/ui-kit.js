// MoonPaper UI kit: small functions that return HTML strings, styled by ui-kit.css.
// Each one escapes its text, so it is safe to pass user-written names.
import { escapeHTML as esc } from "./markdown.js";
import { safeImgSrc, safeHref } from "./ui.js";

/**
 * Bot card.
 * @param {object} o
 * @param {string} o.name       Bot name (required).
 * @param {string} [o.tagline]  One short line under the name; clipped to two lines.
 * @param {string} [o.portrait] Picture URL. Without one the card shows the first letter.
 * @param {string} [o.alt]      Picture description; defaults to "".
 * @param {string} [o.href]     Makes the whole card a link (#/… route, /path or https URL).
 * @param {number} [o.level]    Heading level for the name (default 3).
 */
export function uiCard({ name, tagline = "", portrait = "", alt = "", href = "", level = 3 } = {}) {
  const n = String(name ?? "").trim() || "Unnamed";
  const src = safeImgSrc(portrait) || (/^(?:https:\/\/|\/)[^\s"'<>]+$/i.test(portrait) ? portrait : "");
  const h = Math.min(6, Math.max(2, Number(level) || 3));
  const link = /^(?:#|\/(?!\/))[^\s"'<>]*$/.test(href) ? href : href ? safeHref(href) : "";
  const tag = link ? "a" : "article";
  const hrefAttr = link ? ` href="${esc(link)}"` : "";
  return `<${tag} class="ui-card"${hrefAttr}>
  <div class="ui-card-portrait">${src
    ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async">`
    : `<span class="ui-card-mono" aria-hidden="true">${esc([...n][0].toUpperCase())}</span>`}</div>
  <div class="ui-card-bar">
    <h${h} class="ui-card-name">${esc(n)}</h${h}>
    ${tagline ? `<p class="ui-card-tagline">${esc(tagline)}</p>` : ""}
  </div>
</${tag}>`;
}
