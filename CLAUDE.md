# MoonPaper: notes for Claude

MoonPaper is a roleplay chat site for the owner's own characters. What matters most: characters that feel real and stay themselves over long stories, in a site that looks handmade, never like an AI template.

## The look

- `public/style.css` is the source of truth; `DESIGN.md` describes it. Don't change palette, fonts or shapes unless asked.
- Every built-in theme is a world of its own: props, lettering, corners, card shape and often a wall, never only a palette. The shared parts are the subtle surface, fine ruling, compact reading width. These are fixed in `public/js/theme-init.js`, not settings. Don't add layout settings back: each one multiplies the screens that must look right.
- The Greenhouse is the default theme. A new theme gets its props and shapes in `public/looks/worlds.css`, or a full sheet of its own like The Greenhouse, not a new knob. The props are the owner's own cut-outs (`public/looks/props/`, printed by `scripts/make-looks-art.py`).

## Before shipping UI or copy

- Look at it: screenshots at 390px and 1440px, in the default look and in the owner's own (dark, Baobhan Sith). `node tests/visual.mjs record <dir>` before and after a CSS change, then `compare`.
- No em dashes, no fake stats or links, no dead buttons, tap targets of 44px on phones, WCAG AA contrast, real empty, loading and error states, no AI template layouts or buzzwords.
- The `antislop` skill has the full list; mode for this project is `during`.
- When changing CSS, bump `style.css?v=` / `ahs.css?v=` in index.html, ui-kit.html and sw.js, plus the CACHE name.
- `npm ci` once, then `npm test` (needs Playwright).

<!-- antislop:start -->
## antislop
For UI, copy, people, mobile layout, code comments, or a pixel clone from a reference, read these installed skill files directly (use these paths even if a same-named global skill exists):
- Core filter, UI, copy, or code comments: `antislop`: `.claude/skills/antislop/SKILL.md`
Before starting UI, web, copy, or code comment work, follow the core's "Two Usage Modes" section in strict order: explicit session instruction first, then global preference, then ask. A session instruction always wins. For a resolved mode, say `antislop active: <mode> (session override).` or `antislop active: <mode> (global preference).` once before presenting findings or making edits, using the actual mode and source. Acknowledging the user's request without naming the source does not replace this notice. For a task with no UI, copy, interface, or comment surface, do not load or apply antislop and do not ask the mode question.
Only an explicit choice of antislop during or after selects a session mode. A request to review, audit, or avoid file edits does not select a mode; read the global preference in that case. Another skill's mode does not select antislop's mode.
If the mode is unresolved, ask during/after and end the response; wait for the answer before any UI review, planning, or concept. For read-only tasks, put the active-mode notice only at the start of the final answer, never in progress messages. For editing tasks, announce before the first edit and omit it from the final answer.
To update antislop later: `npx antislop-ai --update`, or run `npx antislop-ai` and pick Overwrite them.
<!-- antislop:end -->
