// MoonPaper UI kit: small functions that return HTML strings, styled by ui-kit.css.
// Each one escapes its text, so it is safe to pass user-written names.
import { escapeHTML as esc } from "./markdown.js";
import { safeImgSrc, safeHref, icon as iconSVG } from "./ui.js";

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
const safeLink = (href) => (/^(?:#|\/(?!\/))[^\s"'<>]*$/.test(href) ? href : href ? safeHref(href) : ""); // site routes (#/…, /…) or http(s)

export function uiCard({ name, tagline = "", portrait = "", alt = "", href = "", level = 3 } = {}) {
  const n = String(name ?? "").trim() || "Unnamed";
  const src = safeImgSrc(portrait) || (/^(?:https:\/\/|\/)[^\s"'<>]+$/i.test(portrait) ? portrait : "");
  const h = Math.min(6, Math.max(2, Number(level) || 3));
  const link = safeLink(href);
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

/**
 * Button.
 * @param {object} o
 * @param {string} o.label             Button text (required).
 * @param {"primary"|"secondary"} [o.variant]  Default "primary".
 * @param {string} [o.icon]            Icon name from ui.js (e.g. "plus"), shown before the label.
 * @param {string} [o.href]            Renders a link styled as a button.
 * @param {boolean} [o.disabled]
 * @param {"button"|"submit"|"reset"} [o.type]  Default "button".
 * @param {boolean} [o.small]
 * @param {boolean} [o.block]          Full width.
 * @param {string} [o.id]
 */
export function uiButton({ label, variant = "primary", icon = "", href = "", disabled = false, type = "button", small = false, block = false, id = "" } = {}) {
  const cls = ["ui-btn", variant === "secondary" ? "ui-btn-secondary" : "ui-btn-primary", small && "ui-btn-sm", block && "ui-btn-block"].filter(Boolean).join(" ");
  const inner = `${icon ? iconSVG(icon) : ""}<span>${esc(String(label ?? ""))}</span>`;
  const idAttr = id ? ` id="${esc(id)}"` : "";
  const link = safeLink(href);
  if (link) {
    return disabled
      ? `<a class="${cls}"${idAttr} role="link" aria-disabled="true">${inner}</a>`
      : `<a class="${cls}"${idAttr} href="${esc(link)}">${inner}</a>`;
  }
  const t = ["submit", "reset"].includes(type) ? type : "button";
  return `<button class="${cls}"${idAttr} type="${t}"${disabled ? " disabled" : ""}>${inner}</button>`;
}
