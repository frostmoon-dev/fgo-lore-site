# Folding phones

People open the phone to see more of what they are already doing, and close it to go on with one hand. So write one more line into `answer.md`: what does opening it add? Closed, the screen has the answer and its action. Open, it adds the next level beside that: the list next to the item, the ingredients next to the step, the route next to the stop. The same screen, only larger, wastes the second half.

Read this together with the guide for the job, [phone](phone.md), [tool](tool.md) or [page](page.md). Wherever the skill says 390 and 1280 px, look at the closed and the open window first.

## The windows

These are sample windows in CSS pixels from the iPhone Duo simulator. Use them as test cases. Let the content decide where the layout changes.

| Held | Window | Left above the keyboard |
| --- | --- | --- |
| Closed | 382 × 580 | 306 |
| Closed, on its side | 594 × 368 | 168 |
| Open | 951 × 585 | 253 |
| Open, upright | 669 × 867 | 415 |
| Open, two apps side by side | 385 × 571 | Unmeasured |
| Home Screen, open, with cover | 951 × 669 | |
| Home Screen, on its side, with cover | 678 × 466 | |

The keyboard varies. In the open simulator the visible height also dropped to 219 px. Keep a focused field and its action within reach even if a suggestion bar appears.

Open, the window is as wide as a small laptop and lower than most phones. A desktop header can push the main button below the fold. Check height as well as width.

- The answer and its action are in view in every one of these windows, without scrolling. Size large type and pictures with both directions, such as `min(12vw, 18vh)`, and add queries for `max-height`.
- One fixed bar at most. On its side, a header and a bottom bar leave nothing between them. Let the header scroll away and set the answer beside its action.
- Upright, it isn't a stretched phone. Set pairs side by side and keep lines and buttons to a readable width.

## Two pages of a book

- Lay out the open window in two halves that meet in the middle, `grid-template-columns: 50vw minmax(0, 1fr)`, with at least 24 px on both sides of it. Each half does one whole job. Give both children `min-width: 0`. Try the longest title beside its price or status. Let the title wrap and move the status below it before either one clips.
- The crease may cross a picture, a color or running text. It may not cross a headline, an amount, a field or the words on a button. Three tabs or five put one of them exactly there.
- Leave the middle free in the flat layout. In our simulator run Safari reported the same window when half folded. Treat `(horizontal-viewport-segments: 2)` and `env(viewport-segment-width 0 0)` as optional enhancements.
- Upright, the crease runs across at about 390 px. Whatever scrolls can cross it. Fixed things can't sit there. Put what people look at above it and what they press below, and the page also works standing half folded on a table.
- The main action stays on the same side and in the same order in every window. Move only what has to move.

## The strip with the clock

In our Safari run the clock and camera sat outside the page. Launching from the Home Screen reserved an 84 px strip on the right when open and on the left when closed and turned sideways.

- With `viewport-fit=cover` the page fills the screen and half of its width is the crease. Then pad all four edges with `env(safe-area-inset-…)`, in the outer shell and only once. Colors and pictures run under the strip, words and controls don't.
- Without it, the system keeps the page off the strip, but the crease is no longer in the middle of the page. In the 867 px window it stayed at x = 475. Check the actual switch, icon and field bounds, including the padding around the words.

## Nothing gets lost

- One set of elements, moved by CSS. The page isn't reloaded, so words, cursor and focus survive by themselves until a script builds the page again. Keep the focused node mounted on resize. When tabs give way to two visible panes, keep the same record selected. On closing, return to that record.
- The window changes more than once while the phone opens. Don't measure once at the start. Drawings follow a `ResizeObserver`.
- Watch for automatic text enlargement. In our test 18 px became 28. Set `-webkit-text-size-adjust: 100%` on `html`. Chromium doesn't show this.
- The browser keeps the place in a plain list. When the list moves into its own scrolling half, it doesn't. Remember the item people were looking at, and scroll it back after the change of width.
- What is chosen stays chosen. Open, it is marked in the list and shown beside it. Closed, the person sees what they were working on, with a way back to the list.
- On the short side try the form with 168 px left. Let secondary copy scroll away. Check that the keyboard leaves a route to the next field and to Save.

## Look and check

```sh
python3 scripts/fold.py drafts.png a.html b.html c.html
python3 scripts/fold.py fold.png page.html
```

Use the first command for steps 3 and 7. It shows each draft closed and open. Use the second for step 5 on a local prototype with sample data. It presses controls and enters text.

- Read the first seven pictures. Red marks the crease, shading marks the side inset. A missing tab may be fine if both panels are visible. A missing booking button needs a fix.
- Check the reading position. The script follows one visible item halfway down a scrolling document. Try a nested list by hand too.
- Read the typing pictures. The script tries one editable field, checks its identity, value, focus and available caret position, then compares selections on return. Repeat with your longest entry and an open dialog. If it found no field, open the editor yourself.

These are separate visits in Chromium. Each visit resizes the same page. The keyboard pictures are crops. They cannot verify a system keyboard, Safari text sizing or physical hardware. Check the real flow in the target browser when available. Name the simulated checks and the ones you could not run.

Give the judge the closed and open sizes, the crease positions and a task to finish across a resize without reloading. Keep the desktop check.

## Native apps

Not tested with this skill. Follow [Apple's guideline](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo): one layout by size class, compact outside and regular inside. A split view shows one level more when open. The system moves tab bar and toolbar to the side, so give every item a title and a symbol and leave them there. Respect the safe area on all edges. `ArrangementView` holds two parts on either side of the crease, and `ReservedRegion` keeps your own controls off it.
