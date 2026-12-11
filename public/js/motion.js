// Small moments of motion, built on the browser's own Web Animations API:
// nothing to download, so they work offline. Every helper does nothing when
// someone asks for less motion or the tab is hidden, and returns the
// Animation (or null) so callers never depend on it finishing.

const reduce = matchMedia("(prefers-reduced-motion: reduce)");

export const motionOK = () => !reduce.matches && !document.hidden;

// The same spring the CSS uses (--spring in style.css), read once it exists.
let springCache = "";
export function spring() {
  if (!springCache) springCache = getComputedStyle(document.documentElement).getPropertyValue("--spring").trim() || "cubic-bezier(.34, 1.3, .64, 1)";
  return springCache;
}

export function animate(el, keyframes, options) {
  if (!el?.animate || !motionOK()) return null;
  try { return el.animate(keyframes, options); } catch { return null; }
}

// A small lift and settle, with a soft accent ring that fades. Used when
// something is saved, so the eye sees where it came from.
export function lift(el) {
  return animate(el, [
    { transform: "translateY(0)", boxShadow: "0 0 0 0 color-mix(in srgb, var(--accent) 0%, transparent)" },
    { transform: "translateY(-3px)", boxShadow: "0 0 0 6px color-mix(in srgb, var(--accent) 22%, transparent)", offset: .35 },
    { transform: "translateY(0)", boxShadow: "0 0 0 10px color-mix(in srgb, var(--accent) 0%, transparent)" },
  ], { duration: 620, easing: "ease-out" });
}

// Cards turn over one after another, like a hand being dealt.
export function deal(cards, { stagger = 70 } = {}) {
  [...cards].forEach((card, i) => animate(card, [
    { transform: "perspective(900px) rotateY(-88deg) translateY(6px)", opacity: 0 },
    { transform: "perspective(900px) rotateY(0) translateY(0)", opacity: 1 },
  ], { duration: 640, delay: i * stagger, easing: spring(), fill: "backwards" }));
}

// A quick press and spring back, for picking something.
export function pop(el, scale = 1.04) {
  return animate(el, [
    { transform: "scale(1)" }, { transform: `scale(${scale})`, offset: .3 }, { transform: "scale(1)" },
  ], { duration: 420, easing: "ease-out" });
}

// A short burst of sparks around an element, for a level gained. The sparks
// sit in a fixed layer on <body>, so they never shift the layout, and
// remove themselves when done.
export function burst(el, { count = 10, color = "var(--spark)" } = {}) {
  if (!el || !motionOK()) return;
  const r = el.getBoundingClientRect();
  if (!r.width) return;
  const layer = document.createElement("div");
  layer.className = "spark-burst";
  layer.setAttribute("aria-hidden", "true");
  layer.style.left = `${r.left + r.width / 2}px`;
  layer.style.top = `${r.top + r.height / 2}px`;
  document.body.append(layer);
  // The sparks fly out along an oval that follows the element's shape, so a
  // wide pill gets a wide, low burst rather than one that reaches far above it.
  const rx = r.width / 2 + 14, ry = r.height / 2 + 14;
  const runs = [];
  for (let i = 0; i < count; i++) {
    const dot = document.createElement("i");
    dot.style.background = color;
    layer.append(dot);
    const a = (i / count) * Math.PI * 2 + Math.random() * .4;
    const k = 1 + Math.random() * .25;
    const x = Math.cos(a) * rx * k, y = Math.sin(a) * ry * k;
    const at = (f, scale, opacity, offset, easing) => ({
      transform: `translate(calc(-50% + ${x * f}px), calc(-50% + ${y * f}px)) scale(${scale})`, opacity, offset, easing,
    });
    // Fly out quickly, glow for a moment, then drift and fade.
    runs.push(dot.animate([
      at(.3, .6, 0, 0, "cubic-bezier(.2, .7, .3, 1)"),
      at(.75, 1, 1, .25, "linear"),
      at(.9, .9, 1, .6, "ease-in"),
      at(1, .3, 0, 1),
    ], { duration: 820 + Math.random() * 160 }).finished);
  }
  Promise.allSettled(runs).then(() => layer.remove());
}

// ---------- Gestures ----------
// Rubber banding: the further past the edge, the harder it pulls back, so a
// drag never stops dead and never runs away. limit is the most it can stretch.
export function rubberband(d, limit = 72) {
  const sign = Math.sign(d), a = Math.abs(d);
  return sign * limit * (1 - 1 / (a * .55 / limit + 1));
}

// Spring an element from where the finger left it back to rest. The returned
// Animation can be cancelled, so a new touch catches it mid-flight.
export function settle(el, fromX) {
  if (!fromX) return null;
  return animate(el, [{ transform: `translateX(${fromX}px)` }, { transform: "translateX(0)" }], { duration: 420, easing: spring() });
}

// Slide out in the direction of a flick, for content that is about to change.
export function flingOut(el, fromX, dir) {
  return animate(el, [
    { transform: `translateX(${fromX}px)`, opacity: 1 },
    { transform: `translateX(${dir * 48}px)`, opacity: 0 },
  ], { duration: 160, easing: "cubic-bezier(.4, 0, 1, 1)", fill: "forwards" });
}

// ---------- Numbers ----------
// Count from the number shown before to the new one, so a change is seen,
// not just a different digit. format turns the number into text.
const rolling = new WeakMap();
export function rollNumber(el, to, { format = (n) => Math.round(n).toLocaleString(), duration = 700 } = {}) {
  if (!el) return;
  const from = Number(el.dataset.value ?? NaN);
  el.dataset.value = String(to);
  cancelAnimationFrame(rolling.get(el) ?? 0);
  if (!Number.isFinite(from) || from === to || !motionOK()) { el.textContent = format(to); return; }
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = format(from + (to - from) * eased);
    if (t < 1) rolling.set(el, requestAnimationFrame(tick));
  };
  rolling.set(el, requestAnimationFrame(tick));
}

// ---------- Lists ----------
// Items rise in one after another. Only the first few wait, so a long list
// is never slow to read.
export function stagger(items, { step = 35, max = 10 } = {}) {
  [...items].forEach((item, i) => animate(item, [
    { transform: "translateY(8px)", opacity: 0 },
    { transform: "translateY(0)", opacity: 1 },
  ], { duration: 360, delay: Math.min(i, max) * step, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "backwards" }));
}

// ---------- Origin ----------
// Grow a menu or dialog out of the control that opened it.
export function growFrom(el, from) {
  if (!el || !motionOK()) return null;
  const box = el.getBoundingClientRect();
  let ox = "50%", oy = "0%";
  if (from?.isConnected) {
    const o = from.getBoundingClientRect();
    if (o.width || o.height) {
      ox = `${Math.round(o.left + o.width / 2 - box.left)}px`;
      oy = `${Math.round(o.top + o.height / 2 - box.top)}px`;
    }
  }
  return animate(el, [
    { transform: "scale(.92)", opacity: 0, transformOrigin: `${ox} ${oy}` },
    { transform: "scale(1)", opacity: 1, transformOrigin: `${ox} ${oy}` },
  ], { duration: 220, easing: "cubic-bezier(.22, 1, .36, 1)" });
}

// ---------- Change ----------
// A soft accent glow that fades, for something that changed by itself
// (the scene tracker, memory), so the change is noticed without a popup.
export function glow(el) {
  return animate(el, [
    { boxShadow: "0 0 0 0 color-mix(in srgb, var(--accent) 0%, transparent)" },
    { boxShadow: "0 0 0 3px color-mix(in srgb, var(--accent) 45%, transparent)", offset: .25 },
    { boxShadow: "0 0 0 9px color-mix(in srgb, var(--accent) 0%, transparent)" },
  ], { duration: 1100, easing: "ease-out" });
}
