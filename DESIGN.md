# MoonPaper design

Values live in `public/style.css`; this file says what they are for. If the two disagree, the stylesheet is right: fix this file. `docs/design-prompt.md` explains the look for use outside this project.

## Direction

A quiet, literary place to write stories with characters. It should feel like good paper at night: calm, warm, readable. Avoid dashboard looks, hype and decoration that competes with the story.

Design Read for the whole site: `ENERGY 1 / RHYTHM 1 / MOTION 1`. Calm, unhurried, reading first. The Night Post, a full look, goes further: `ENERGY 2 / RHYTHM 2 / MOTION 1`. The play is in the paper and the cat, never in the story text.

## Fonts

| Token | Family | For |
|---|---|---|
| `--font` | Atkinson Hyperlegible Next | Interface |
| `--font-display` | Instrument Serif, weight 400 | Headings, names |
| `--chat-font` | Source Serif 4 | Story text |
| `--mono` | Courier Prime | Code, and small typed details: a card's series, date or "Default" (`.plate-line`) |

Sizes: `--t-xs` 12, `--t-sm` 13, `--t-ui` 14, `--t-base` 15, `--t-md` 17 (story), `--t-lg` 20, `--t-xl` 26, `--t-2xl` 38px. Line height: `--lh-tight` 1.15, `--lh-ui` 1.5, `--lh-read` 1.72. Fields on touch screens are never under 16px, or phones zoom in. Nothing is drawn under 12px, at any text size. A page's section title (`h2.sub`, `--t-xl`) is larger than the groups and cards under it.

## Color

The Greenhouse is the default. Every palette sets the same roles. Nightshade's values, as an example:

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

### Worlds: what each theme owns

A theme is a place, not a tint. Each has its own objects, lettering, corners and card shape. `public/looks/worlds.css` dresses all of them except The Greenhouse and The Night Post, which have full sheets.

| Theme | The place | Headings | Cards | Objects |
|---|---|---|---|---|
| The Greenhouse | An archive at night, papered with roses | Alice in Wonderland | Paper, taped specimens, square | Roses, butterfly, nine specimens |
| Nightshade | A garden window at midnight | Instrument Serif | Arched panes | Moon, moth, roses |
| Dark Magic Academia | The restricted section | Baskervville, italic titles | Catalogue cards, red rule | Open book, witch's hat, watch |
| Storm & Study | A boarding school in the rain | Petrona | Files with a paperclip | School, envelope, keyhole |
| Frostmoon | An observatory in winter | Marcellus | Round lenses | Moon, star chart, moth |
| Baobhan Sith | A fairy's dressing table | Bodoni Moda, italic names | Tall fashion plates | Velvet bow, claws, dried rose |
| Avalon | The lady's lake | Alegreya | Ovals; the last story looks out of a mirror | Quail, dragonfly, roses |
| Mono | A photocopied zine | Courier Prime, bold | Thick black boxes | Eye, hand, cat, newsprint |
| Jirai Kei | A pink blouse in a dark room | DM Serif Text | A lace hem under each picture | Gingham, lace, black velvet bow, hamster, pastry |
| Mori Kei | See below | DM Serif Text | See below | Quail, dried rose, roses |
| Horror Story | See below | See below | See below | One signature each: house, hat, hand, watch, cassette, eye, star chart |

- The objects are the owner's own cut-outs, made small by `scripts/make-looks-art.py`, which also prints each wall from them. No other art is added.
- A character's own picture always wins. An object only stands in for a missing one.
- The wall never enters a chat. Story text sits on a plain page.
- By day a wall is printed paler than the page, by night a little lighter, so quiet words keep 4.6:1 on it.
- On a phone the big object gets a row under the buttons and never covers one. A test checks this in every theme.
- Alice in Wonderland is by Marco T.L., free for non-commercial use, unaltered, with its read-me beside it. It is all small capitals, so it is used from about 24px up; names in lists and chat use the site's font.

### Full looks

A full look goes beyond a world: it redraws the last story and the cards entirely. It is a folder of its own, loaded only while it is worn, so looks never touch each other or the pages. The Night Post (`public/looks/nightpost/`) is the first.

To add one:

1. Colors: a light and dark block in `style.css`, repeated in `PALETTES` (`js/looks.js`) with a name and a one-line note, plus its row in `looks/worlds.css` (or its key in `OWN_DRESS`, `js/theme-init.js`, if its own sheet draws everything). Tests check both, and contrast in every mode.
2. Dressing: `public/looks/<key>/look.css`, with its pictures beside it. Every selector starts with `:root[data-palette="<key>"]`.
3. Registry: one line in `FULL_LOOKS` (`js/theme-init.js`), and the sheet in `SHELL` (`sw.js`). Raise `?v=` whenever the sheet changes.
4. Optional heading font: `OWN_HEAD_FONT` in `js/looks.js`.

Pages offer places a look may draw in. They are hidden until a look shows them, and must stay decoration (`aria-hidden`):

| Place | Where |
|---|---|
| `.look-topper` | Top edge of the continue panel, and of Get started |
| `.look-seal` | Middle of the continue panel |
| `.look-mark` (`data-date`, `data-year`) | On an opened character, the continue picture and each chapter; the date is real |
| `data-art="0"` to `"8"` | Every character card: always the same number for the same name |

Rules: no picture behind story text, corners are the look's own, and a character's own picture always wins over a look's art.

### The Night Post

The black cat from the logo runs a moonlit post office. The last story is a sealed letter, characters are postage stamps, a new chapter is a postmark, and an empty page is the cat asleep on the mail.

- Headings are IM Fell Double Pica, cut from 17th century type, because the letters and postmarks are printed things. Story text and interface keep the site's fonts.
- Things made of paper keep dark ink on cream in both modes; the page around them turns from morning blue to night.
- Oxblood wax is the main button and the seal. The red, cream and blue edge is airmail paper: it marks the header, the message box and Get started, and nothing else.
- Paper grain and shadow appear on the envelope and stamps only, because those are objects. Cards, dialogs and fields stay flat.

### Jirai Kei

`ENERGY 2 / RHYTHM 1 / MOTION 1`. Sweet on top, dark underneath: pink gingham, black lace and a velvet bow, put together like a blouse.

- Color: one rose hue from near-white to near-black. Wine is the only accent by day, pink by night. No silver, violet or other second hue.
- Cards stand off the page in both modes (1.17:1 by day, 1.19:1 at night, plus an edge). Text is 5.6:1 or better on every surface, story text 7:1.
- The last story is pink cloth with a black lace yoke and the bow pinned to it, day and night. It stays pink after dark: a deep rose there turned muddy and the bow was lost on it.
- Lace trims three things only: the header, the last story (or Get started) and the hem under each character picture. Black on light, pink on dark. The strip is cut without its row of beads, which read as a dotted line.
- The bow is printed in true black. Baobhan Sith has the same bow in its own midnight blue.
- Every edge is one solid line.
- Headings are DM Serif Text, chosen by the owner for this look and Mori Kei. Its heavy strokes hold their own beside solid black.
- Bandages, pills and syringes belong to the street style and stay out: they point at self-harm. Characters owned by others, such as Kuromi, stay out too.

### Mori Kei

`ENERGY 2 / RHYTHM 1 / MOTION 1`. A forest cottage wardrobe: undyed linen, moss, bark and old brass, minded by a quail.

- Color: linen and greens share an olive undertone in both modes. Bark brown is the only accent by day, brass by night. No burgundy: red text on green clashes.
- Cards, the book and Get started end in one thick hem along the bottom, like a heavy cloth. It is part of the border, not a second line.
- The last story is a book bound in moss cloth, day and night, so it is the strongest shape on the page. Brass takes the place of moss as the main button at night.
- Headings are DM Serif Text, as in Jirai Kei: soft and bookish next to linen and moss.

### Horror Story seasons

The seven `ahs-*` palettes live in `public/ahs.css`, and their colors are repeated in `PALETTES` (`js/looks.js`); a test keeps the two the same.

- `--accent` is for reading. `--frame` is for rules and borders only: 3:1 or better against the page, but not enough for text.
- Each season keeps one color family through both modes: Murder House oxblood and faded rose, Coven ivory and gilt, Freak Show vermilion and orange, Hotel brass on black with bottle green, Double Feature sea blue by day and reel green by night, Apocalypse purple. 1984 is the one planned pair, tape red with cold blue speech. No red text beside green.
- Story text, narration and dialogue read at 7:1 or better, everything else at 5.5:1. Cards stand 1.18:1 or better off the page.
- No film holes or other marks along an edge.
- Each season has its own chapter rule and corners. Until the reader picks their own, it also brings its own link color, and Hotel and Apocalypse bring Marcellus headings.
- Texture stays on the page canvas and never goes behind story text.
- Seasons are flat print: no raised cards or buttons, no sunken fields. Frames and rules carry the look, and fields get a `--line-strong` edge so they stay easy to find.
- Theme descriptions say what the reader will see, in plain words. No stacks of colour adjectives.

## Space and shape

- Reading width: `--read` caps story lines at 60 to 68 characters (30.5em, fixed).
- Every edge is one solid line, in every theme. No double outlines, no second line inside a box, nothing dashed or dotted; the owner does not like them. A picture on a card has no frame of its own.
- Bookplate cards: characters in Sanctuary and Explore are flat paper with the picture mounted 10px in, a centered serif name, and typed details under a rule. No shadow. Personas are calling cards, two to a row.
- Tabs (`.ux-tabbar`) are words on a rule; the open one is underlined.

- Space: `--s1` to `--s9` are 4, 8, 12, 16, 24, 32, 48, 64, 96px.
- Corners: Round everywhere (`--r-sm` 16, `--r-md` 20, `--r-lg` 20px, `--r-pill` full), except where a season or full look brings its own. A card's curve never exceeds its padding, and a box inside a card uses 14px so the two edges stay evenly spaced. Corners, surface, ruling, width, message spacing and avatar shape are fixed in theme-init.js, not settings.
- Depth: `--shadow-1` at rest, `--shadow-2` for things that float.
- Page width 1080px. The main phone breakpoint is 600px. Check 320, 360, 390, 768 and 1280px.

## Controls

- Icon buttons are drawn at 36px, buttons and fields at 40px, small buttons at 32px.
- On touch screens every control takes taps over at least 44 by 44px. Bordered controls grow through an invisible `::before`, borderless ones through a clear border (`--hit`). Neighbours must not share that area.
- Every field has a visible label. A placeholder is an example, never the label.
- One line-icon set, drawn in the text color.
- Anything that can be pressed shows a pointer, a hover state and a visible focus ring.
- A focus ring on a field touches its border, so it reads as one edge. `--header-h` is measured by `app.js`, and pages with a bottom bar keep room for it, so a focused field is never behind either.
- A form's action bar is a plain strip along the bottom of its card or page, never a floating pill.
- A card that holds only one disclosure is that disclosure's frame. No box inside the box.
- On a phone, a card's row of buttons fills the width. On its side (under 480px tall), chat folds the row under the message box up beside it.
- An error says what happened and offers a next step that is always visible.
- Storage: writes go through `db.js`, which throws `StorageError` when the browser refuses. A view that can lose typed words puts them back; anything else reaches the notice in `app.js`. A restore is one write, so it lands whole or not at all.
- While you write in a chat, the buttons under the last reply step back until you point at it.

## Motion

`--dur` 160ms with `--ease`; `--spring` only for things that arrive. Pages settle by 6px and a new chapter's rule is drawn outward like a pen line; both move only opacity and transform. All of it stops under reduced motion.

## Words

Plain, short and warm. Say what a button does. No em dashes, buzzwords or invented numbers.

## Known exceptions

| Rule | Where | Why |
|---|---|---|
| Visible label | Renaming a chat in the top bar | The field takes the place of the name it edits. It is labelled for screen readers. |
| Mixed corners | Pills beside 20px cards | Part of Round corners: pills for controls, 20px for cards. |
