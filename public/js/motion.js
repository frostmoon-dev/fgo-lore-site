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
