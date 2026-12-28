# Numbers and traps

## Type

- The typeface is half of the character. Choose it for the subject before the first draft and say why in a few words. If the reason would fit any page, choose again. Two families at most.
- Seven free ones come with this skill, all variable, for Latin languages. `python3 scripts/face.py archivo literata > faces.css` writes them ready to paste into the page.

| Voice | Family | Good for |
| --- | --- | --- |
| Signs, timetables, tags | Archivo, 62 to 125% wide | Boards, tools, long names in narrow columns, very wide titles |
| Posters, sports, tall numbers | Big Shoulders | Events, scores, prices, one short line across the page |
| A shop with a hand and a temper | Bricolage Grotesque | Food, crafts, music, local business |
| Round and friendly | Fredoka | Children, toys, games, anything playful |
| Books and long reading | Literata | Stories, lessons, letters, anything read for long |
| Machines and measuring | Martian Mono, 75 to 112% wide | Timers, meters, labels, code. Rarely for sentences |
| Quiet, steps back | DM Sans | When the picture or the data does the talking |

- A system font only when the page is for one known system. Elsewhere it is replaced by another and the layout breaks.
- Body 16 to 18 px with 1.45 to 1.6 line height and at most 68 characters. Large type 0.95 to 1.1. Tighten letters only above 32 px, never beyond -0.03em. Smallest text 12 px, and only for things nobody must read.
- Jump clearly between levels, by 1.5 times or more, or use weight alone at the same size. Four sizes in one card are two too many.
- `text-wrap: balance` for headlines, `pretty` for text. No single word alone on a last line, no unit without its number, `font-variant-numeric: tabular-nums` for numbers that change or line up.
- The size, weight and width of words never react to a control, unless the control is about type.

## Space and edges

- Spacing steps 4, 8, 12, 16, 24, 32, 48, 72, 112. Things that belong together are at least twice as close as things that don't.
- Every text starts on one of two or three vertical lines. Check with a ruler on the screenshot. Icons, round shapes and quotation marks move a pixel or two to look aligned.
- Inner corner radius is the outer radius minus the padding. One kind of corner per page. A border or a shadow, rarely both.
- At 1280 px the content uses the width. At 390 px the side margin is 16 to 20 px. Between them nothing breaks at any width.

## Color

- Take the palette from the subject, from its materials, its place and its hour. Pale blue, cream, mint and near black are what comes without thinking, so give a reason when you use them. One ground, one ink, one accent, and at most two for states. Mix grays with the ground's hue. The accent means one thing.
- Use color in whole planes that run to the edge and touch each other. A field in full color says more, and from farther away, than a white card with a colored label. Rounded boxes floating on a pale ground are the habit to break.
- Text 4.5:1, large text and control edges 3:1, also when selected, disabled with a reason, or on a picture.
- The page also reads in gray.

## Movement

- Things answer within 100 ms, move for 150 to 300 ms with ease-out, and leave faster than they come. One larger moment per page is enough.
- Movement shows where something went or what caused it. Everything can be interrupted and starts from where it is.
- `prefers-reduced-motion`: the same result without the way there. Nothing important appears only after scrolling.

## Controls

- Real `button`, `a`, `input` and `label`. A refused field carries `aria-invalid` and its message. Visible focus ring, Escape closes, focus returns. Hover, pressed, selected, disabled and busy look different from rest and from each other.
- Every sheet, drawer and panel scrolls when its content is taller than the window, with its main button in view. Try it at 1280 × 720 with everything filled in.
- Never lock the page for a moment after a press. It swallows the next step of quick hands. Against a double press, take the pressed button away or disable that one, and make the action harmless when it comes twice.
- Every button visibly does something, also when it only leads back to the start. An action that binds someone else waits for their yes.
- A list that can grow past a dozen has a search.
- Reserve the space for messages, longer labels and changing numbers so nothing jumps.
- Text on the page says what the person needs to act. Remove lines that explain the design, repeat the label or praise the product.
