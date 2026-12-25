# MoonPaper: notes for Claude

## UI and copy workflow

For any change to the interface or its wording, use these three in order. Skip them for work with no visible result (API, data, tests).

MoonPaper already has a look. `public/style.css` is the source of truth and `docs/design-prompt.md` explains it. Suggestions from these tools fit inside that look; do not change the palette, fonts or shapes unless asked to.

1. **`ui-ux-pro-max`: direction first.** Pick the design system, palette, typography and anti-patterns to avoid. Its search needs Python 3: `python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<query>" --design-system -p "MoonPaper"`.
2. **`better-design`: then build.** Keep `DESIGN.md` in step with the code, build the UI, and test layout and interactions on mobile and desktop. If `DESIGN.md` is missing, write it from `public/style.css` at the first redesign or multi-component change; do not invent values.
3. **`antislop.md`: check before shipping.** Read the root `antislop.md`.
   - Before building, declare the Design Read with its three dials, each 1 to 3: `ENERGY / RHYTHM / MOTION`.
   - Before shipping any UI or copy, check all 40 rules (R-01 to R-40) and give the Delivery Gate as a PASS/FAIL report with evidence. Fix every FAIL and run it again; never ship with one.

The gate always covers:

- No em dashes.
- No fake stats, testimonials or avatars.
- No dead buttons or fake links.
- Tap targets of at least 44px on mobile.
- WCAG AA contrast.
- Real empty, loading and error states.
- No generic AI template layouts, calls to action or buzzwords.

**antislop mode for this project: `during`.** The owner chose this, so do not ask the during/after question. Announce it once as `antislop active: during (project setting).` If the owner names another mode in the conversation, that wins.

If the tools disagree: the owner's request comes first, then MoonPaper's existing look, then the `antislop.md` gate, then `better-design`, then `ui-ux-pro-max`. If the existing look itself fails a gate rule, report it and ask before changing it.

<!-- antislop:start -->
## antislop
For UI, copy, people, mobile layout, code comments, or a pixel clone from a reference, read these installed skill files directly (use these paths even if a same-named global skill exists):
- Core filter, UI, copy, or code comments: `antislop`: `.claude/skills/antislop/SKILL.md`
Before starting UI, web, copy, or code comment work, follow the core's "Two Usage Modes" section in strict order: explicit session instruction first, then global preference, then ask. A session instruction always wins. For a resolved mode, say `antislop active: <mode> (session override).` or `antislop active: <mode> (global preference).` once before presenting findings or making edits, using the actual mode and source. Acknowledging the user's request without naming the source does not replace this notice. For a task with no UI, copy, interface, or comment surface, do not load or apply antislop and do not ask the mode question.
Only an explicit choice of antislop during or after selects a session mode. A request to review, audit, or avoid file edits does not select a mode; read the global preference in that case. Another skill's mode does not select antislop's mode.
If the mode is unresolved, ask during/after and end the response; wait for the answer before any UI review, planning, or concept. For read-only tasks, put the active-mode notice only at the start of the final answer, never in progress messages. For editing tasks, announce before the first edit and omit it from the final answer.
To update antislop later: `npx antislop-ai --update`, or run `npx antislop-ai` and pick Overwrite them.
<!-- antislop:end -->
