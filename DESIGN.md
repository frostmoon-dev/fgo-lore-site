# MoonPaper design

Values live in `public/style.css`; this file says what they are for. If the two disagree, the stylesheet is right: fix this file. `docs/design-prompt.md` explains the look for use outside this project.

## Direction

A quiet, literary place to write stories with characters. It should feel like good paper at night: calm, warm, readable. Avoid dashboard looks, hype and decoration that competes with the story.

Design Read for the chat page: `ENERGY 1 / RHYTHM 1 / MOTION 2`.

## Fonts

| Token | Family | For |
|---|---|---|
| `--font` | Atkinson Hyperlegible Next | Interface |
| `--font-display` | Instrument Serif, weight 400 | Headings, names |
| `--chat-font` | Source Serif 4 | Story text |
| `--mono` | Courier Prime | Code |

Sizes: `--t-xs` 12, `--t-sm` 13, `--t-ui` 14, `--t-base` 15, `--t-md` 17 (story), `--t-lg` 20, `--t-xl` 26, `--t-2xl` 38px. Line height: `--lh-tight` 1.15, `--lh-ui` 1.5, `--lh-read` 1.72. Fields on touch screens are never under 16px, or phones zoom in.

## Color

Nightshade is the default palette. Every palette sets the same roles.

| Token | Light | Dark | For |
|---|---|---|---|
| `--bg` | `#efebf2` | `#16131f` | Page |
| `--surface` | `#f8f5f9` | `#1f1b29` | Cards, dialogs |
| `--raised` | `#ffffff` | `#251f2f` | Raised controls |
| `--fill` | `#e6e0eb` | `#221d2c` | Quiet areas |
| `--ink` | `#1e1828` | `#f3dce7` | Text |
| `--muted` | `#5f5469` | `#cdb7c5` | Labels, hints |
| `--primary` | `#2a2238` | `#f0d9e4` | Main button |
| `--accent` | `#8c3d6a` | `#f4c3da` | Links, focus |
| `--danger` | `#9b2c3e` | `#fda2ae` | Errors, deleting |

`--spark` marks dialogue and small highlights. Lines, tints and shadows are mixed from these; never write a color by hand in a component. Text meets WCAG AA in every palette, light and dark.

## Space and shape

- Space: `--s1` to `--s9` are 4, 8, 12, 16, 24, 32, 48, 64, 96px.
- Corners: Round is the default (`--r-sm` 16, `--r-md` 20, `--r-lg` 28px, `--r-pill` full). Soft and Sharp are the reader's choice in Settings.
- Depth: `--shadow-1` at rest, `--shadow-2` for things that float.
- Page width 1080px. The main phone breakpoint is 600px. Check 320, 360, 390, 768 and 1280px.

## Controls

- Icon buttons are drawn at 36px, buttons and fields at 40px, small buttons at 32px.
- On touch screens every control takes taps over at least 44 by 44px. Bordered controls grow through an invisible `::before`, borderless ones through a clear border (`--hit`). Neighbours must not share that area.
- Every field has a visible label. A placeholder is an example, never the label.
- One line-icon set, drawn in the text color.
- Anything that can be pressed shows a pointer, a hover state and a visible focus ring.
- An error says what happened and offers a next step that is always visible.

## Motion

`--dur` 160ms with `--ease`; `--spring` only for things that arrive. All of it stops under reduced motion.

## Words

Plain, short and warm. Say what a button does. No em dashes, buzzwords or invented numbers.

## Known exceptions

| Rule | Where | Why |
|---|---|---|
| Visible label | Renaming a chat in the top bar | The field takes the place of the name it edits. It is labelled for screen readers. |
| Mixed corners | Pills beside 20 and 28px cards | Part of the Round setting, which the reader can change. |
