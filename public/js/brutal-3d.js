// Interactive 3D Neo-Brutalist pointer-tracking tilt and directional hard shadows.
// Uses single-listener event delegation so all SPA views and modals work automatically,
// and stays inert on touch devices or when prefers-reduced-motion is enabled.

const TARGETS = ".sanctuary-hero, .bot-card, .fate-card, .edition-card, .swatch, .auth-card";
const GENTLE = ".sanctuary-hero, .auth-card";

export function initBrutal3D() {
  if (typeof window === "undefined" || !window.matchMedia) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  let active = null;
  let raf = 0;
  let lastX = 0;
  let lastY = 0;

  function reset(el) {
    if (!el) return;
    el.classList.remove("is-tilting");
    el.style.removeProperty("--b3d-rx");
    el.style.removeProperty("--b3d-ry");
    el.style.removeProperty("--b3d-sx");
    el.style.removeProperty("--b3d-sy");
  }

  function paint() {
    raf = 0;
    if (!active || !active.isConnected) { active = null; return; }
    const r = active.getBoundingClientRect();
    if (!r.width || !r.height) return;
    // Normalized coordinates in [-1, 1] from element center.
    const nx = Math.max(-1, Math.min(1, ((lastX - r.left) / r.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((lastY - r.top) / r.height) * 2 - 1));
    const isWide = active.matches(GENTLE);
    const maxTilt = isWide ? 2.1 : 4.2;
    const baseOffset = isWide ? 7 : 6;
    const shift = isWide ? 3.5 : 4;

    const rx = (-ny * maxTilt).toFixed(2);
    const ry = (nx * maxTilt).toFixed(2);
    // Cast the crisp hard-offset 3D shadow away from the pointer.
    const sx = (baseOffset - nx * shift).toFixed(1);
    const sy = (baseOffset - ny * shift).toFixed(1);

    active.style.setProperty("--b3d-rx", `${rx}deg`);
    active.style.setProperty("--b3d-ry", `${ry}deg`);
    active.style.setProperty("--b3d-sx", `${sx}px`);
    active.style.setProperty("--b3d-sy", `${sy}px`);
  }

  document.addEventListener("pointermove", (e) => {
    if (reduced.matches || e.pointerType !== "mouse" || e.buttons) return;
    const hit = e.target instanceof Element ? e.target.closest(TARGETS) : null;
    if (hit !== active) {
      reset(active);
      active = hit;
      if (active) active.classList.add("is-tilting");
    }
    if (!active) return;
    lastX = e.clientX;
    lastY = e.clientY;
    if (!raf) raf = requestAnimationFrame(paint);
  }, { passive: true });

  document.addEventListener("pointerdown", () => {
    if (active) { reset(active); active = null; }
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    if (active) { reset(active); active = null; }
  }, { passive: true });

  window.addEventListener("blur", () => {
    if (active) { reset(active); active = null; }
  }, { passive: true });
}
