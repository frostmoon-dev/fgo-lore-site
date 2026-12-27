<!--
Paste this whole file into a new chat to make another site match MoonPaper.
Written Dec 10, 2026. MoonPaper's public/style.css is the source of truth:
where the two differ, follow style.css. Since this was written: button
outlines use --line-control (3:1 against the page), the plastic bevel is
gone, pick cards are plain cards, and the Neomorphic surface option was
removed (only the subtle depth remains).
-->

# Design system: Nightshade (use for everything you build in this session)

Every screen, page, app, tool or game UI you build in this session must use the **Nightshade** design system below, so it looks like part of the same family of sites. The product can be anything (a calculator, a fitness tracker, a game, a dashboard): the *look* stays the same. Do not invent another palette, font set or component style. If something is not covered here, derive it from these tokens and rules.

## 1. Character

Calm, literary and tactile: dusk violet surfaces, rose-pale ink, one pale rose accent and a small touch of antique gold. Elegant condensed serif headings, a clean humanist sans for controls. Rounded, soft "neomorphic" depth: surfaces look gently raised out of the page, inputs look gently pressed in, buttons sink when clicked. Quiet, never loud: no decorative gradients (the faint page ruling in section 5 is the one exception), no glows, no neon, no emoji as icons.

## 2. Non-negotiable rules

1. **Colors only from the tokens** in section 4. Never hard-code another hex, pure `#000` or pure `#fff` for text or surfaces. (The black/white rgba values inside the shadow tokens are part of the system; leave them.)
2. **60-30-10:** ~60% page and card surfaces, ~30% the deep `--primary` (light-mode header band, main buttons), ~10% accent. The gold `--spark` is a tiny highlight only (a key number, an active tag, a streak, a "you" marker), never a large fill.
3. **Both modes:** support light and dark. Default to the visitor's system setting (`prefers-color-scheme`), offer a sun/moon toggle, remember the choice in `localStorage` (key `theme`), and set it on `<html data-theme="dark|light">` **before first paint** (inline script in `<head>`).
4. **Headings use Instrument Serif at weight 400** (it has no bold; never fake bold). UI text uses Source Sans 3. Long reading text may use Newsreader. Numbers and code use Courier Prime.
5. **Layout spacing only in the scale** 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96 px (margins, gaps, section and card padding). The small inner paddings written into the components in section 5 (e.g. 18px, 20px, 14px) are part of those components; keep them. Content max width 1080px; reading text max 680px.
6. **Shapes:** cards 20px corners (14px for a box inside a card), inputs 20px, small items 16px, buttons and chips fully pill-shaped (999px). Avatars are circles.
7. **Accessibility:** body text ≥ 4.5:1 contrast, large text and icons ≥ 3:1 (the tokens already pass; keep text on the surfaces they were made for). Visible focus ring (`2px solid var(--accent)`, offset 2px) on every interactive element; inside the header use `var(--nav-ink)` instead, so it shows on the light-mode band. Hit areas: main controls ≥ 40px tall, compact controls (chips, `.btn-sm`, segmented options) ≥ 32px, and everything ≥ 44px on touch screens (`@media (pointer: coarse)`). Respect `prefers-reduced-motion`. Use real `<button>`, `<label>`, `<dialog>` elements.
8. **Responsive:** must work from 360px phones to wide desktops with no sideways scrolling.
9. **Motion:** 160ms, `cubic-bezier(.22, 1, .36, 1)`. Only color, shadow and tiny press movement; no bouncing or sliding page elements.

## 3. Fonts (put in `<head>`)

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Courier+Prime:wght@400;700&family=Instrument+Serif:ital@0;1&family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400..600&family=Source+Sans+3:ital,wght@0,400..700;1,400..600&display=swap" rel="stylesheet">
```

## 4. Tokens (copy exactly; this is the source of truth)

```css
:root {
  /* Fonts */
  --font: "Source Sans 3", system-ui, -apple-system, "Segoe UI", sans-serif;
  --font-display: "Instrument Serif", Georgia, "Times New Roman", serif;
  --font-read: "Newsreader", Georgia, "Times New Roman", serif;
  --mono: "Courier Prime", ui-monospace, "SF Mono", Consolas, monospace;

  /* Type scale (rem, so browser text size scales it) */
  --t-xs: .75rem; --t-sm: .8125rem; --t-ui: .875rem; --t-base: .9375rem;
  --t-md: 1.0625rem; --t-lg: 1.25rem; --t-xl: 1.625rem; --t-2xl: 2.375rem;
  --lh-tight: 1.15; --lh-ui: 1.5; --lh-read: 1.72;

  /* Spacing */
  --s1: 4px; --s2: 8px; --s3: 12px; --s4: 16px; --s5: 24px;
  --s6: 32px; --s7: 48px; --s8: 64px; --s9: 96px;
  --page: 1080px; --measure: 680px;

  /* Shape */
  --r-sm: 16px; --r-md: 20px; --r-lg: 28px; --r-pill: 999px;

  /* Motion */
  --ease: cubic-bezier(.22, 1, .36, 1); --dur: 160ms;

  /* Light mode colors */
  --bg: #efebf2;          /* page */
  --surface: #f8f5f9;     /* cards, dialogs */
  --raised: #ffffff;      /* buttons, rows, inputs */
  --fill: #e6e0eb;        /* chips, tracks, quiet fills */
  --fill-strong: #dad2e1; /* hover on fills */
  --ink: #1e1828;         /* main text */
  --narration: #3d3448;   /* long reading text */
  --muted: #5f5469;       /* secondary text, labels, placeholders */
  --primary: #2a2238;     /* main buttons, light-mode header band */
  --primary-hover: #3a3050;
  --on-primary: #f8f5f9;  /* text on --primary */
  --accent: #8c3d6a;      /* links, focus, selected state, avatar initials */
  --accent-hover: #73305a;
  --on-accent: #ffffff;
  --spark: #6e4a0a;       /* gold: tiny highlights only */
  --spark-tint: #f6ead6;  /* background behind a gold highlight */
  --danger: #9b2c3e;
  --ok: #2f6646;
  --scrim: rgba(18, 12, 28, .5);  /* behind dialogs */

  /* Header: deep band in light mode */
  --nav-bg: var(--primary);
  --nav-ink: var(--on-primary);
  --nav-muted: color-mix(in srgb, var(--on-primary) 74%, var(--primary));

  /* Neomorphic light: white highlight top-left, ink shadow bottom-right */
  --nm-hi: rgba(255, 255, 255, .44);
  --nm-hi-soft: rgba(255, 255, 255, .28);
  --nm-lo: color-mix(in srgb, var(--ink) 13%, transparent);
  --nm-lo-soft: color-mix(in srgb, var(--ink) 8%, transparent);
  --nm-edge-hi: rgba(255, 255, 255, .48);
  --nm-edge-lo: color-mix(in srgb, var(--ink) 8%, transparent);
  --nm-inset-lo: color-mix(in srgb, var(--ink) 14%, transparent);
  --nm-inset-hi: rgba(255, 255, 255, .48);
  --nm-press-lo: rgba(0, 0, 0, .32);
  --nm-press-hi: rgba(255, 255, 255, .14);
  color-scheme: light;
}

:root[data-theme="dark"] {
  --bg: #16131f;
  --surface: #1f1b29;
  --raised: #251f2f;
  --fill: #221d2c;
  --fill-strong: #2c2638;
  --ink: #f3dce7;
  --narration: #e3cad6;
  --muted: #cdb7c5;
  --primary: #f0d9e4;
  --primary-hover: #f8e8ef;
  --on-primary: #241e2e;
  --accent: #f4c3da;
  --accent-hover: color-mix(in srgb, var(--accent) 70%, var(--ink));
  --on-accent: #241e2e;
  --spark: #ebc98a;
  --spark-tint: #30271a;
  --danger: #fda2ae;
  --ok: #93c9a8;
  --scrim: rgba(8, 6, 14, .7);

  /* Header: one rose-tinted step above the page in dark mode */
  --nav-bg: color-mix(in srgb, var(--accent) 9%, var(--surface));
  --nav-ink: var(--ink);
  --nav-muted: var(--muted);

  /* Neomorphic dark: near-invisible ink highlight, deep black shadow */
  --nm-hi: color-mix(in srgb, var(--ink) 3.8%, transparent);
  --nm-hi-soft: color-mix(in srgb, var(--ink) 2.4%, transparent);
  --nm-lo: rgba(0, 0, 0, .66);
  --nm-lo-soft: rgba(0, 0, 0, .44);
  --nm-edge-hi: color-mix(in srgb, var(--ink) 7%, transparent);
  --nm-edge-lo: rgba(0, 0, 0, .5);
  --nm-inset-lo: rgba(0, 0, 0, .64);
  --nm-inset-hi: color-mix(in srgb, var(--ink) 4.2%, transparent);
  --nm-press-lo: rgba(0, 0, 0, .36);
  --nm-press-hi: rgba(255, 255, 255, .16);
  color-scheme: dark;
}

/* Derived tokens (same formula in both modes) */
:root {
  --line-quiet: color-mix(in srgb, var(--ink) 8%, transparent);
  --line: color-mix(in srgb, var(--ink) 14%, transparent);
  --line-strong: color-mix(in srgb, var(--ink) 32%, transparent);
  --line-hover: color-mix(in srgb, var(--ink) 45%, transparent);
  --line-control: color-mix(in srgb, var(--ink) 50%, transparent);       /* button outlines: >= 3:1 on the page */
  --line-control-hover: color-mix(in srgb, var(--ink) 72%, transparent);
  --accent-soft: color-mix(in srgb, var(--accent) 13%, var(--surface));
  --nm-border: color-mix(in srgb, var(--ink) 7%, transparent);
  --nm-ctrl: color-mix(in srgb, var(--raised) 55%, var(--surface));
  --nm-concave: color-mix(in srgb, var(--bg) 70%, var(--fill));

  /* Elevation: raised (xs → lg), recessed, primary button */
  --raise-xs: 2.5px 2.5px 6px var(--nm-lo-soft), -1.5px -1.5px 4px var(--nm-hi-soft), inset 1px 1px 0 var(--nm-edge-hi), inset -1px -1px 0 var(--nm-edge-lo);
  --raise-sm: 4px 4px 10px var(--nm-lo), -2.5px -2.5px 7px var(--nm-hi), inset 1px 1px 0 var(--nm-edge-hi), inset -1px -1px 0 var(--nm-edge-lo);
  --raise-md: 7px 7px 16px var(--nm-lo), -4px -4px 12px var(--nm-hi), inset 1px 1px 0 var(--nm-edge-hi), inset -1px -1px 0 var(--nm-edge-lo);
  --raise-lg: 11px 11px 26px var(--nm-lo), -6px -6px 16px var(--nm-hi), inset 1px 1px 0 var(--nm-edge-hi), inset -1px -1px 0 var(--nm-edge-lo);
  --recess: inset 3px 3px 7px var(--nm-inset-lo), inset -2px -2px 5px var(--nm-inset-hi);
  --recess-sm: inset 2px 2px 5px var(--nm-inset-lo), inset -1.5px -1.5px 4px var(--nm-inset-hi);
  --primary-shadow: 4px 4px 11px var(--nm-lo), -2px -2px 6px var(--nm-hi-soft);
  --primary-shadow-hover: 6px 6px 15px var(--nm-lo), -3px -3px 8px var(--nm-hi);
  --primary-press: inset 2.5px 2.5px 6px var(--nm-press-lo), inset -1px -1px 3px var(--nm-press-hi);
}
:root[data-theme="dark"] { --accent-soft: color-mix(in srgb, var(--accent) 18%, var(--surface)); --nm-concave: color-mix(in srgb, var(--bg) 90%, #000); }
```

## 5. Base and components (adapt, but keep these values)

```css
* { box-sizing: border-box; margin: 0; padding: 0; }
[hidden] { display: none !important; }   /* so hidden empty states, panels etc. never show */
body {
  background-color: var(--bg);
  /* Signature texture: very faint horizontal ruling on the page canvas only */
  background-image: repeating-linear-gradient(to bottom, color-mix(in srgb, var(--ink) 1.5%, transparent) 0 1px, transparent 1px 4px);
  color: var(--ink); font-family: var(--font); font-size: var(--t-base); line-height: var(--lh-ui);
  -webkit-font-smoothing: antialiased; min-height: 100svh;
}
h1, h2, h3 { font-family: var(--font-display); font-weight: 400; line-height: var(--lh-tight); letter-spacing: -.005em; font-synthesis: none; }
h1 { font-size: clamp(2.45rem, 4.1vw, 3.35rem); line-height: 1.06; letter-spacing: -.02em; }
h2 { font-size: var(--t-xl); }
h3 { font-size: var(--t-md); }
.lead { font-family: var(--font-read); font-style: italic; font-size: var(--t-md); line-height: 1.55; color: var(--narration); }
.section-label { /* small caps section heading + hairline after it */
  display: flex; align-items: center; gap: var(--s3);
  font: 600 var(--t-xs)/1 var(--font); letter-spacing: .12em; text-transform: uppercase; color: var(--muted);
}
.section-label::after { content: ""; flex: 1; height: 1px; background: var(--line); }
a { color: var(--accent); text-underline-offset: 3px; }
a:hover { color: var(--accent-hover); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
::selection { background: color-mix(in srgb, var(--accent) 28%, transparent); color: var(--ink); }
.wrap { max-width: var(--page); margin: 0 auto; padding: 0 var(--s5); }
@media (max-width: 600px) { .wrap { padding: 0 var(--s4); } }
.page { padding-block: var(--s8) var(--s9); }   /* main content: 64px below the header */
@media (max-width: 600px) { .page { padding-block: var(--s6) var(--s7); } }
.page-head { display: flex; flex-wrap: wrap; gap: var(--s4); align-items: flex-end; justify-content: space-between; margin-bottom: var(--s7); }
.page-head .lead { margin-top: var(--s2); }

/* Header bar */
.site-header { position: sticky; top: 0; z-index: 40; background: var(--nav-bg); color: var(--nav-ink); }
.site-header .wrap { display: flex; align-items: center; gap: var(--s5); min-height: 64px; }
.site-header .brand { font: 400 1.5rem/1 var(--font-display); color: var(--nav-ink); text-decoration: none; margin-right: auto; }
.site-header nav a { display: inline-flex; align-items: center; min-height: 40px; color: var(--nav-muted); font-size: var(--t-ui); text-decoration: none; padding: 0 var(--s3); border-radius: var(--r-pill); }
.site-header nav a:hover, .site-header nav a[aria-current] { color: var(--nav-ink); background: color-mix(in srgb, var(--nav-ink) 10%, transparent); }
.site-header .brand:focus-visible, .site-header .nav-icon:focus-visible, .site-header nav a:focus-visible { outline-color: var(--nav-ink); }
/* Round icon button in the header (theme toggle, menu) */
.nav-icon { width: 40px; height: 40px; display: grid; place-items: center; border-radius: 50%; cursor: pointer;
  color: var(--nav-muted); background: color-mix(in srgb, var(--nav-ink) 8%, transparent); border: 1px solid color-mix(in srgb, var(--nav-ink) 16%, transparent); }
.nav-icon:hover { color: var(--nav-ink); background: color-mix(in srgb, var(--nav-ink) 14%, transparent); }
.nav-menu-btn { display: none; }   /* the phone menu button; shown only ≤600px */
/* Phones: nav links move into a dropdown panel under the header, opened by a .nav-icon menu button */
@media (max-width: 600px) {
  .site-header nav { display: none; position: absolute; top: 100%; left: var(--s4); right: var(--s4); padding: var(--s2);
    background: var(--surface); border: 1px solid var(--nm-border); border-radius: var(--r-lg); box-shadow: var(--raise-lg); }
  .site-header nav.open { display: grid; }
  .nav-menu-btn { display: grid; }
  /* The panel is a light/dark surface, not the header band: use page colors inside it */
  .site-header nav a { color: var(--ink); padding: 0 var(--s4); min-height: 44px; }
  .site-header nav a:hover, .site-header nav a[aria-current] { color: var(--accent); background: var(--fill); }
  .site-header nav a:focus-visible { outline-color: var(--accent); }   /* same specificity, later: wins inside the panel */
}

/* Card */
.card h2 { font-size: 1.375rem; letter-spacing: -.01em; margin-bottom: var(--s4); }   /* card titles */
.card { background: var(--surface); border: 1px solid var(--nm-border); border-radius: var(--r-lg); padding: var(--s5); box-shadow: var(--raise-md); }
@media (max-width: 600px) { .card { padding: var(--s4); } }

/* Buttons: default, primary, ghost, quiet, danger, small */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: var(--s2);
  height: 40px; padding: 0 20px; border-radius: var(--r-pill);
  border: 1px solid var(--line-control); background: var(--nm-ctrl); color: var(--ink);
  font: 500 var(--t-ui)/1 var(--font); cursor: pointer; white-space: nowrap; text-decoration: none;
  box-shadow: var(--raise-sm);
  transition: background var(--dur) var(--ease), color var(--dur) var(--ease), box-shadow var(--dur) var(--ease), transform var(--dur) var(--ease), border-color var(--dur) var(--ease);
}
.btn:hover { border-color: var(--line-control-hover); box-shadow: var(--raise-md); }
.btn:active { background: var(--nm-concave); box-shadow: var(--recess-sm); transform: translateY(.5px); }
.btn-primary { background: var(--primary); color: var(--on-primary); border-color: transparent; font-weight: 600; letter-spacing: .015em; box-shadow: var(--primary-shadow); }
.btn-primary:hover { background: var(--primary-hover); border-color: transparent; box-shadow: var(--primary-shadow-hover); }
.btn-primary:active { background: var(--primary); box-shadow: var(--primary-press); }
.btn-ghost { background: var(--fill); box-shadow: var(--raise-xs); }
.btn-accent-text { color: var(--accent); }   /* secondary keys, e.g. calculator operators */
.btn-quiet { background: transparent; border-color: transparent; color: var(--muted); box-shadow: none; }
.btn-quiet:hover { color: var(--ink); background: var(--nm-ctrl); box-shadow: var(--raise-xs); }
.btn-danger { color: var(--danger); }          /* only the label is red */
.btn-sm { height: 32px; padding: 0 var(--s4); font-size: var(--t-sm); }
.btn:disabled { cursor: not-allowed; color: var(--muted); background: var(--fill); box-shadow: none; transform: none; }
@media (pointer: coarse) {
  .btn, .btn-sm, .chip, .segmented button, .site-header nav a, .check { min-height: 44px; }
  .nav-icon, .toast .close { width: 44px; height: 44px; }
}
/* Checkbox / radio row: <label class="check"><input type="checkbox"> Sound</label> */
.check { display: flex; align-items: center; gap: var(--s3); min-height: 40px; font-weight: 400; cursor: pointer; }

/* Inputs: pressed into the surface */
input:not([type=checkbox]):not([type=radio]):not([type=range]), select, textarea {
  width: 100%; height: 40px; padding: 0 18px; font: inherit; font-size: var(--t-base); color: var(--ink);
  background: color-mix(in srgb, var(--bg) 72%, var(--surface));
  border: 1px solid var(--nm-border); border-radius: var(--r-md); box-shadow: var(--recess);
}
textarea { height: auto; min-height: 88px; padding: var(--s3) 18px; line-height: var(--lh-read); }
input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-color: var(--accent); }
::placeholder { color: var(--muted); opacity: 1; }
input[type=checkbox], input[type=radio] { accent-color: var(--accent); width: 18px; height: 18px; }
/* Range slider: recessed track, raised accent thumb */
input[type=range] { -webkit-appearance: none; appearance: none; width: 100%; height: 32px; background: none; }
input[type=range]::-webkit-slider-runnable-track { height: 8px; border-radius: 999px; background: var(--nm-concave); box-shadow: var(--recess-sm); }
input[type=range]::-moz-range-track { height: 8px; border-radius: 999px; background: var(--nm-concave); box-shadow: var(--recess-sm); }
input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 20px; height: 20px; margin-top: -6px; border-radius: 50%; background: var(--accent); border: 2px solid var(--surface); box-shadow: var(--raise-xs); }
input[type=range]::-moz-range-thumb { width: 18px; height: 18px; border-radius: 50%; background: var(--accent); border: 2px solid var(--surface); box-shadow: var(--raise-xs); }
label { font-size: var(--t-ui); font-weight: 600; }   /* form field labels (not the same as .section-label) */
.hint { font-size: var(--t-sm); color: var(--muted); }
.field { display: grid; gap: var(--s2); }  .field + .field { margin-top: var(--s4); }
.error-text { font-size: var(--t-sm); color: var(--danger); }
input[aria-invalid="true"] { border-color: var(--danger); }

/* Chips (filters, tags; toggle on/off with aria-pressed) */
.chip { display: inline-flex; align-items: center; height: 32px; padding: 0 14px; border-radius: var(--r-pill);
  font: 500 var(--t-sm)/1 var(--font); color: var(--muted); background: var(--fill); border: 1px solid var(--line); cursor: pointer; }
.chip[aria-pressed="true"] { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }

/* Segmented control (2–5 options, pick one): <div class="segmented" role="radiogroup"> of
   <button role="radio" aria-checked="true|false">; arrow keys move the choice. */
.segmented { display: inline-flex; gap: var(--s1); padding: var(--s1); border-radius: var(--r-pill); background: var(--nm-concave); box-shadow: var(--recess-sm); }
.segmented button { height: 32px; padding: 0 18px; border: 0; border-radius: var(--r-pill); background: none; color: var(--muted); font: 500 var(--t-ui)/1 var(--font); cursor: pointer; }
.segmented button[aria-checked="true"] { background: var(--raised); color: var(--ink); box-shadow: var(--raise-xs); }

/* Dialog */
dialog { margin: auto; border: 1px solid var(--line-strong); border-radius: var(--r-lg); background: var(--surface); color: var(--ink);
  width: min(520px, calc(100vw - 32px)); padding: var(--s5); box-shadow: var(--raise-lg); }
dialog::backdrop { background: var(--scrim); }
dialog h2 { font-size: var(--t-xl); margin-bottom: var(--s2); }
.dialog-actions { display: flex; justify-content: flex-end; gap: var(--s3); margin-top: var(--s5); }
/* Dialog buttons: Cancel (.btn) on the left, confirm on the right. A normal confirm is .btn-primary; a destructive confirm (Delete) is .btn .btn-danger. */

/* List rows (history, settings, results): hairline-separated rows inside a card */
.list { list-style: none; }
.list li { display: flex; align-items: center; gap: var(--s3); min-height: 48px; padding: var(--s3) 0; }
.list li + li { border-top: 1px solid var(--line-quiet); }
.list .meta { font-size: var(--t-sm); color: var(--muted); }

/* Toasts: stack bottom-right, 24px from the edges; full width on phones.
   Info/success hide after 4s; errors stay until closed. Fade in over --dur. Every toast has a .close button. Container has aria-live="polite". */
.toasts { position: fixed; right: var(--s5); bottom: var(--s5); z-index: 60; display: grid; gap: var(--s2); width: min(360px, calc(100vw - 32px)); }
@media (max-width: 600px) { .toasts { left: var(--s4); right: var(--s4); bottom: var(--s4); width: auto; } }
.toast { display: flex; align-items: center; gap: var(--s3); padding: var(--s2) var(--s3) var(--s2) 20px;
  background: var(--raised); color: var(--ink); border: 1px solid var(--line-strong); border-radius: var(--r-md); box-shadow: var(--raise-md); font-size: var(--t-ui); }
.toast.error { background: var(--danger); color: var(--on-primary); border-color: var(--danger); }
.toast .ok-icon { color: var(--ok); }            /* success: a small check icon in --ok before the text */
.toast .close { margin-left: auto; flex: none; width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 50%; background: none; color: inherit; opacity: .75; cursor: pointer; }
.toast .close:hover { opacity: 1; background: var(--fill); }
@keyframes toast-in { from { opacity: 0; transform: translateY(4px); } }
.toast { animation: toast-in var(--dur) var(--ease) both; }

/* Avatar: circle, initials in the display font and accent color */
.avatar { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--fill);
  color: var(--accent); font-family: var(--font-display); box-shadow: 0 0 0 1px var(--line-strong), var(--raise-xs); }

/* Gold highlight (use sparingly) */
.spark { color: var(--spark); }
.spark-pill { background: var(--spark-tint); color: var(--spark); border-radius: var(--r-pill); padding: 2px 12px; font-size: var(--t-sm); }

/* Progress bar */
.progress { height: 8px; border-radius: 999px; background: var(--nm-concave); box-shadow: var(--recess-sm); overflow: hidden; }
.progress > span { display: block; height: 100%; border-radius: inherit; background: var(--accent); }

/* Stat tile (HUD, dashboards): small caps label over a big number, recessed */
.stat { padding: var(--s3) var(--s4); border-radius: var(--r-md); background: var(--nm-concave); box-shadow: var(--recess-sm); }
.stat .k { font: 600 var(--t-xs)/1 var(--font); letter-spacing: .12em; text-transform: uppercase; color: var(--muted); }
.stat .v { margin-top: var(--s1); font: 400 var(--t-lg)/1.2 var(--mono); font-variant-numeric: tabular-nums; }

/* Keyboard keys */
kbd { font: 400 var(--t-sm)/1 var(--mono); padding: 3px 8px; border-radius: var(--r-pill); background: var(--fill); border: 1px solid var(--line); box-shadow: var(--raise-xs); }

/* Numbers that line up (prices, stats, timers, calculator displays) */
.num { font-family: var(--mono); font-variant-numeric: tabular-nums; }

@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
```

**Theme script** (inline in `<head>`, before the stylesheet renders):

```html
<script>
  (function () {
    var t = null; try { t = localStorage.getItem("theme"); } catch (e) {}
    var dark = t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  })();
</script>
```

The toggle flips `data-theme` and saves `"dark"` or `"light"` to `localStorage.theme`.

## 6. Layout and patterns

- **Header:** sticky bar in `--nav-bg`, 64px tall. Site name (`.brand`) on the left in Instrument Serif; nav links on the right; the light/dark toggle as a `.nav-icon` (see Theme toggle below). On phones (≤600px) the links move into the dropdown panel opened by a `.nav-icon` menu button.
- **Page head (`.page-head`):** an h1, then an italic `.lead` line in Newsreader. A page-level action on the right is optional; only add one if the page has a real page-wide action, and make it a default `.btn` when a card on the page already has the primary.
- **Sections:** each starts with a `.section-label` (small caps + hairline), 24px above its content; 64px between sections stacked vertically (48px on phones). When two sections sit side by side in a grid, each column has its own label and the grid gap (24px) separates them.
- **Use the width on desktop:** put related cards side by side (`display: grid; gap: var(--s5); grid-template-columns: repeat(auto-fit, minmax(280px, 1fr))`, or a main column plus a ~340px side column). Never leave one narrow card with a big empty area beside it. On phones, everything stacks in one column.
- **Primary buttons:** at most one per card or task area: the main action of that area (Save, Calculate, Start, =). Page-level and destructive actions (Delete, Clear history, Reset) are default `.btn` + `.btn-danger` and always ask for confirmation in a `<dialog>`. Everything else is a default, ghost or quiet button.
- **Icons:** simple line icons on a 24px grid, `stroke="currentColor"`, stroke-width 1.75–2, round caps and joins, 17–20px in buttons (the Lucide icon set matches this style; inline SVG is fine). No filled or multicolor icons, no emoji.
- **Empty states:** a short serif heading, one muted sentence, one button; give the element the `hidden` attribute whenever there is data.
- **Theme toggle:** the icon shows the mode you will switch to (moon while light, sun while dark), with `aria-label="Switch to dark mode"` / `"Switch to light mode"`.
- **Navigation:** the link to the page you are on has `aria-current="page"`; for links that jump to a section on the same page, use `aria-current="location"` on the section in view (style it the same).
- **Feedback:** success and errors as toasts; field errors as `.error-text` under the field, with `aria-invalid="true"` on the field. Never use color alone: pair it with text or an icon.
- **Loading:** a quiet line of `--muted` text or a small spinner in `--accent`; skeleton blocks use `--fill`. No full-screen spinners.

## 7. Adapting to other kinds of projects

- **Any framework (React, Vue, Svelte, Next.js…):** put sections 3–5 in the global stylesheet and use the classes or wrap them as components. Keep the token names.
- **Tailwind:** keep the CSS variables and map them in the theme (`colors: { bg: "var(--bg)", surface: "var(--surface)", ink: "var(--ink)", muted: "var(--muted)", primary: "var(--primary)", accent: "var(--accent)", spark: "var(--spark)", … }`, `borderRadius: { sm: "16px", md: "20px", lg: "28px" }`, `boxShadow: { raise: "var(--raise-md)", recess: "var(--recess)" }`, fonts likewise). Use `[data-theme="dark"]` as the dark variant, not Tailwind's default palette.
- **Games and canvas:** menus, dialogs, scoreboards and buttons use these components; the HUD is a row of `.stat` tiles. Put the canvas inside a card, in a recessed frame (`background: var(--nm-concave); box-shadow: var(--recess); border-radius: var(--r-md); padding: var(--s2)`). Draw the scene with token colors (resolve them with the probe helper under Charts; the resulting color strings work directly as `fillStyle`/`strokeStyle`) and redraw on theme change. Rule 1 applies to the game too: build sprites and scenery from the tokens and their mixes (e.g. `--accent` at 30% over `--surface`), not new hues. Scale the canvas for sharpness: set `canvas.width = cssWidth * devicePixelRatio` and `ctx.scale(devicePixelRatio, devicePixelRatio)`; keep its aspect ratio with `width: 100%; aspect-ratio: 16 / 9`. Game keys (Space, arrows) act only when focus is on the canvas or the page body, never when a button or input has focus. Pause, game-over and level messages are a small card drawn in the middle of the play area (or an HTML `.card` over it), not a toast; toasts are for app events like "Settings saved".
- **Calculators and number-heavy tools:** keys are `.btn` at least 48px tall (56px on phones) in a 4-column grid with 12px gaps; operators `.btn .btn-accent-text`; equals `.btn-primary` (the area's one primary). The display is a recessed panel (`background: var(--nm-concave); box-shadow: var(--recess); border-radius: var(--r-md)`) with `.num` digits, right-aligned, result at `--t-2xl` in `--spark`, the expression above it at `--t-sm` in `--muted`. Errors (e.g. ÷ 0) show as `--danger` text in the display.
- **Charts:** series colors in this order: `--accent`, `--spark`, `--ok`, `--muted`, `--danger`. Lines 2px with round joins; points 3.5px radius, filled `--surface`, stroked in the series color; optional area fill = series color at 10% opacity; a goal or target line is dashed (4 4) in `--spark`. Gridlines `--line-quiet` (horizontal only, no axis box), axis text `--muted` at `--t-xs` in `--font`, tooltips styled like `.toast`. If there is no data, show the empty state instead of an empty chart. In SVG, set colors with `style="stroke: var(--accent)"` so they follow the theme automatically. For canvas, resolve tokens to real colors first (derived tokens are `color-mix()` strings), and redraw when `data-theme` changes:
  ```js
  const probe = document.createElement("i"); document.body.append(probe);
  const token = (name) => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; };
  new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  ```
- **Progress, streaks and goals:** use `.progress`; a streak, reached goal or record shows a `.spark-pill`.
- **Number inputs:** show the unit (kg, $, %) as muted text inside the right edge of the field; use `inputmode="decimal"`.

## 8. Before you finish, check

- Page, cards and controls look right in **both** light and dark mode, with no stray color that isn't a token.
- Headings are Instrument Serif at weight 400, and the fonts actually load.
- At 360px, 768px and 1440px wide: no sideways scroll, nothing clipped, buttons ≥ 40px tall.
- Every interactive element shows the accent focus ring when tabbed to.
- Gold appears only as small highlights; at most one primary button per card or task area.
- On desktop the width is used well (no single narrow card beside empty space).
