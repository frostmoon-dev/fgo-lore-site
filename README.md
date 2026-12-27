# MoonPaper

A roleplay chat site for your own characters. Write bots, give them pictures, set up a
world of lore, choose who you are, and talk to them through any OpenAI-compatible API
or reverse proxy.

Everything you create lives in your browser (IndexedDB). No accounts, no database, no
server-side storage of your key.

## What it does

- **Bots** with picture, tagline, series (the fandom, which groups the home page), tags, definition, scenario, first message, alternate
  first messages, example dialogue, and per-bot overrides for the system prompt,
  post-history instructions, model, temperature and reply length.
- **Pictures you crop yourself**: drag to move, wheel, pinch or the slider to zoom, for
  both bot pictures and personas. Backgrounds crop to 16:9.
- **Chat backgrounds**: one per bot, or a default for every chat, dimmed by an amount you
  choose so the words always sit on a plain surface.
- **Import and export character cards** in the format other roleplay sites use
  (Character Card V2: PNG with the card embedded, or JSON). Lorebooks inside a card
  are imported too.
- **Replace from a card**: in the bot editor, overwrite an existing bot with a PNG or JSON card
  (or card JSON pasted into Paste a definition). Tick which parts to replace (name and tags,
  definition, scenario, openings, example dialogue, prompt overrides, creator notes, picture,
  settings, and the card's lorebook); chats, expressions and the background stay. Nothing is
  saved until Save bot, and the toast's Undo puts the form back.
- **Personas**: who you are in a chat, with a picture and description. Set a default
  and switch per chat.
- **Prompt page**: the main prompt, post-history instructions, what to include,
  generation settings (temperature, top P, max reply tokens, context size, frequency and
  presence penalties, plus optional top K and repetition penalty, sent only when set, for
  providers that accept them), and a preview of the exact prompt a bot will receive.
  Save several presets.
- **Lorebooks**: lore entries live in books. A book can be used by every bot, or linked
  to the bots you choose, so a Fate bot and a sci-fi bot never see each other's world.
  Entries still enter the prompt only when their keywords appear in recent messages.
- **Text size**: choose a size for the whole site and, separately, for chat messages
  (Settings > Appearance). Saved in this browser.
- **Write my reply**: the pen button beside Send writes your next message as your persona,
  answering the bot's latest reply. Type a keyword or rough line first and it becomes a full
  message in your voice. The draft lands in the message box for you to edit, retry or undo;
  nothing is sent until you press Send. Its prompt is editable on the Prompt page.
- **Memory in layers** (`public/js/memory.js`): the newest messages (at least 12) are sent
  word for word; older ones become short chapters (one per 20 messages by default, set in
  Settings); once a few pile up, the oldest chapters fold into a story so far; lasting facts
  (names, promises, secrets, injuries, possessions) live in their own list, updated with each
  chapter; and old moments come back by keyword when the chat mentions them again. The
  prompt puts what rarely changes first and what changes every turn after the chat, and drops
  old messages in blocks of ten, so providers that cache repeated prompts can reuse most of
  each request. In a 200-message test chat this cut a reply's input from about 7,800 to about
  2,100 tokens. Read and edit it all from the book button in a chat; the usage numbers show
  how much the provider reused from its cache.
- **Long chats stay fast**: a chat draws its latest 100 messages, with "Show earlier" for more
  (jumping to an old message from search or pinned draws back to it). Recall keeps a word
  index per chat and only adds new messages to it, so looking up old moments takes well under
  a millisecond per reply even in a 100,000-message chat. A 5,000-message chat opens in about
  half a second instead of five.
- **Scene director**: the megaphone button (Alt+D) adds a hidden direction for the next
  reply only, such as "time skip to nightfall". It never appears in the chat.
- **Reply nudges**: the Regenerate button offers Shorter, Longer, More emotion, More action
  and More dialogue for a new version.
- **Group scenes**: add other bots to a chat from the people button. Pick who replies next,
  or leave it on Auto (the character you name, otherwise whoever has been quiet longest).
  Press Send with an empty box to let the next character carry the scene on.
- **Branches**: start a new chat from any message to try another path; the original stays.
- **Lore suggestions**: from a chat's ⋯ menu, the model proposes lore entries for lasting
  facts that came up. Edit, untick, and save them to a lorebook.
- **Character check**: the shield button on a reply checks it against the bot's definition
  and can write a new version that fixes what it found. Can run on every reply (Settings).
- **Ideas for what to say**: the bulb button (Alt+S) offers three options for your next move
  that fit your persona. Tap one to put it in the message box.
- **Translate**: translate any message into your language from its ⋯ menu, or write in
  your language and translate it into the chat's language before sending (Alt+T). Set
  both languages in Settings.
- **Scene tracker**: the map button keeps the state of the scene (location, time, who is
  there, mood, clothes, what they hold) and sends it with every reply. It can update
  itself after every reply.
- **Pinned moments**: pin a message that matters; pinned messages are always sent to the
  model, even after they fall out of the context. List them from the chat's ⋯ menu.
- **Recaps**: coming back to a chat after 12 hours or more shows a short "Previously…"
  recap. Ask for one any time from the ⋯ menu.
- **Turn into a story**: rewrite a chat, or its last messages, as prose to read or download.
- **Chat names**: the Rename box can suggest a title from what happened.
- **Find anything**: Ctrl+K (⌘K on a Mac), or the search button in the header, opens one
  box for every page, bot, setting and chat action. Type a word and press Enter. With
  text typed, the last result searches every chat for that line and jumps to it.
- **Welcome tour**: a six-step guide shows on the first visit. Open it again from
  Settings → Help or by typing "tour" in the search box. After an update, the home page
  shows a short "What's new" card.
- **Backup reminders**: once you have 20 or more messages and no backup in 7 days, the home
  page offers a one-click backup (API keys left out) or a reminder in 3 days.
- **Dice**: type `/roll d20`, `/roll 2d6+1 to pick the lock`, or use + → Roll dice. The
  roll is a fair random number, shown in the chat, and the next reply is told to respect it.
- **Persona per bot**: each bot remembers who you last were with it, and new chats with it
  start as that persona.
- **Favourites**: star a bot on the home page to keep it at the front of the list.
- **Rename in place**: click a chat's name in the chat header to rename it. The ⋯ menu's
  Rename still offers a suggested title.
- **Colours**: **The Night Post** (a moonlit post office run by a black cat, with its own envelopes, stamps and postmarks), **Jirai Kei** (pale pink and black, or black and rose at night), **Mori Kei** (linen, moss and brass with thick hems), Nightshade (violet and rose, after BB; the default), Paper (cream and clay), Avalon
  (moss and gold), Chaldea (slate and blue), Sakura (blush and plum), Ember (charcoal and crimson),
  Mono, **Frostmoon** (midnight indigo, winter silver and moonlight, with Cormorant Garamond headings and Literata prose),
  **Baobhan Sith** (after Fairy Knight Tristan: porcelain and obsidian velvet, crimson-rose heels, lace-trimmed inner borders and Crimson Pro prose), each in light and dark, or Horror Story (after American Horror Story: Aubrey titles in the spirit of
  the show's Mackintosh-style logo, typewritten labels, hand-inked borders, square corners, moving
  film grain, a vignette, faded photographs, a fandom quote on the home page, and five seasons:
  Murder House, Asylum, Coven, Hotel and **Apocalypse**), with text at 7:1 contrast and the accent at 4.5:1. An accent colour of
  your own can replace the set's. Corners are round, except where a season or full look brings its own. Settings → Appearance, or Chat look.
- **Chat touches**: spoken lines in quotes are tinted toward the accent (Settings → Appearance →
  Chat dialogue: Tinted or Plain); a living scene strip under the chat header shows the scene tracker's location,
  time, mood and custom tracker lines (e.g. Sanity, Inventory); three dots wait for the first word of a reply; new messages ease in and expression
  pictures fade when the mood changes (redraws resume the animation rather than restart it; off with
  reduced motion); Novel layout opens the first message with a drop cap.
- **Ambient atmosphere & soundscapes** (`public/js/ambience.js`): optional subtle weather and particle layers (Rain, Snow & frost, Embers, Petals, Moonlit motes, or **Auto** to follow the scene tracker automatically; disabled with reduced motion) plus offline procedural Web Audio soundscapes (Soft rain, Fireplace, Night wind, Moon hum) with a top-bar mute toggle and volume slider. Set per chat in **⋯ → Chat look & atmosphere**, or set a default atmosphere per bot in the bot editor.
- **Chapter breaks, time skips & narrator beats**: drop editorial chapter headings or time skips (`/chapter`, `/skip`, or `+ → New chapter / time skip`) with a **Chapters** Table of Contents in the `⋯` menu and Scrapbook, or insert third-person world events (`/narrate`, or `+ → Narrator / world event`) that the model treats as omniscient narration rather than your persona's speech.
- **Fonts**: fourteen chat fonts (sans, serif, typewriter, handwritten), five site fonts and six
  heading fonts. Fonts not in `index.html` load from Google Fonts only once chosen; `looks.js`
  caches the choice so `theme-init.js` applies it before the first paint.
- **BB**: a built-in Moon Cancer bot, written from `bots/BB.md`.
- **Chat look**: ⋯ → Chat look in a chat sets the bot's background, the dim amount, the font
  (Rounded, Book or Plain), the message size, the layout (Chat, or Novel with no pictures beside
  messages) and the picture size (Small, Medium, Large), live.
  The font, layout and picture size are also in Settings → Appearance.
- **Author's note**: ⋯ → Author's note sets a lasting instruction for one chat ("slow burn",
  "past tense", "short replies"), sent with every reply and with Write my reply until removed. A
  pill above the message box shows it is on. Branches keep it. For one reply only, use the scene
  director (Alt+D).
- **Repetition guard**: before each reply, `repetitionHints` (prompt.js) reads the speaker's last
  five replies for habits (same opening words, four-word phrases in three or more replies, a
  six-word shape repeated with one word swapped, a descriptive word pair in four of the last six
  replies that the person does not use, ending on a question or the same words) and the request asks to vary them. Local, no extra request.
  Replies it shaped show "kept fresh". Settings → Chat turns it off.
- **Liked replies**: the heart under a reply saves it on the bot that wrote it. The bot's latest 3
  liked replies, from any chat, are sent as examples of the style, voice and length you want
  (never content to reuse). ⋯ → Liked replies lists and removes them.
- **What changed them**: when a memory update finds a lasting change in the character, it must name the message
  that caused it, and "This changed Morgan" shows under that message (no extra request). Open it to see the
  message and the feeling before and after. Keep holds it for the whole chat; Not Morgan undoes it. Rewinding
  past the message undoes it too. A change with no message behind it is never recorded.
  The Dossier tells them as a timeline per story, from how the character felt at first to now.
- **Not Morgan** (named after the character): under the last reply, say what was off (too nice, too harsh,
  too open, wrong voice, spoke for me, or your own words) and it is written again; the old version stays a
  swipe back. What you said is kept on the character and followed in every chat (the latest 12). Older
  replies have it in the ⋯ menu. See and remove corrections under Memory. They are not part of exported cards.
- **Phrases to avoid**: Settings → Phrases to avoid holds phrases models overuse (a starter list
  is included). Every request says never to use them; any that still appear are marked in the
  reply, and the "overused phrases" chip rewrites only those sentences as a new version (the old
  one stays a swipe back).
- **Read mode**: the scroll button in a chat's top bar (or Alt+B) leaves only the story and the
  message box, for privacy: no site header, chat list, top bar, names, pictures, tools or tags, and
  the tab shows only the chat's name. The same button inside the message box turns it off. The
  message box keeps + (Direct the next reply, Move the plot, Dice), Write my reply, and a Regenerate
  button for the last reply (new version, nudges, previous and next version, Continue).
  Remembered on this device.
- **Hide chats**: on a wide screen, the button left of the chat name folds the chat list away.
  Click it again to bring it back. The choice is remembered on this device.
- **Edit your persona from a chat**: the pencil beside "Speaking as" edits the persona's
  name and description. The change applies to every chat that uses that persona.
- **Bonds in group scenes**: every character in a group chat has a bond of their own.
  The bond meter opens all of them, with a chart of how each moved over the chat.
- **Rewind**: from a message's ⋯ menu, delete every message after it and continue from
  there. Offers to rebuild memory and the scene so they match. Can be undone.
- **Mature content**: Settings has three levels: Off (default), Mature (dark themes and
  violence, sexual content kept implied) and Explicit. Turning it on asks you to confirm
  you are 18 or older. Every request follows the level, including ideas, summaries and
  translations. A bot can be kept safe for work in its own settings. Characters in any
  sexual content are always adults. Your provider's own rules still apply.
- **Install as an app**: Settings → Install as an app puts the site on your home screen or
  app list. It opens full screen and loads bots and chats even offline (replies still
  need your connection).
- **Continue**: a reply cut off by the length limit says so and offers **Continue
  writing**, which finishes it in the same message. Also in any last reply's ⋯ menu.
- **Expressions**: upload a face per mood (neutral, happy, sad, angry, surprised,
  flustered, plus any moods you add, such as devious or mocking) in the bot editor. Replies end with a hidden mood tag, and the chat shows
  the matching face in place of the bot's picture. Only the moods you fill in are used; a reply
  without a mood shows the Neutral face if there is one.
  Kept in backups; not included in exported character cards.
- **Journal**: bots write a short private diary entry about the chat when you leave after
  12 or more new messages, or on demand. Read them from the chat's ⋯ menu.
- **Move the plot**: in the message box's + menu, an idea for what happens next, grown from
  threads already in the story (a forced decision, a discovery, a plan set in motion, a shift
  between the characters, a time skip), not random accidents. *A lighter moment* and *Raise the
  tension* ask for those moods on purpose. It reads the author's note and key facts, lands in the
  direction bar to edit or re-roll, and a re-roll avoids the ideas just turned down. With mature
  content on, *Turn up the heat* moves the story toward romance and intimacy (implied on Mature,
  explicit allowed on Explicit); it is hidden when content is off or the bot is safe for work.
- **Usage**: Settings → Usage shows tokens for today, 7 and 30 days, a 14-day chart and
  a table by model, with a cost estimate if you enter prices. Counts the provider does
  not report are estimated and labelled as such. Each chat's ⋯ menu shows its own total.
- **Model switch**: the model chip in the chat header shows which model answers and lets
  you pick another for that chat only (in the ⋯ menu on phones).
- **Swipe**: on touch screens, swipe a reply left or right to move between its versions;
  swiping left on the newest version of the last reply writes a new one.
- **At a glance**: header tools are labelled on wide screens, and a line under the
  message box says what is happening in the background (writing, updating memory,
  checking, translating, writing the journal).
- **Confirmations**: deleting a message, saving an edit, branching and removing a
  character from a scene ask first. Turn this off in Settings.
- **Start from an idea**: in the bot editor, describe a character in a line and the model
  drafts every field for you to edit before saving.
- **Bond meter**: an optional relationship score per chat, shown in the chat header and
  told to the bot. Each bot has its own kind of bond (Affection, Romance, Rivalry, Loyalty,
  Fear to trust, or Custom), which names the six levels and says how the bot acts at each.
  When the bond changes level, a divider marks it in the chat and the next reply shows
  the change.
- **Chat**: streaming replies, stop, regenerate with swipes between versions, edit any
  message, delete with undo, several chats per bot (named Chat 1, Chat 2, … until you rename them), export a chat as text, Markdown or
  JSON, and a per-message view of which lore was used and how many tokens were spent.
- **Token saver**: chat requests to a Claude model mark the system message and the newest chat
  message with `cache_control`, so OpenRouter and Anthropic-style proxies reuse that prefix on the
  next turn at about a tenth of the price (other providers cache without marks). A connection that
  answers 400 to the marks is sent plain requests for the rest of the session; Connection → Mark
  prompts for caching turns it off. Example dialogue stops being sent once a chat has 40 messages
  (Prompt page; 20, 80 or never). The prompt preview lists each section's token count.
- **Text messages, per chat** (⋯ menu): replies and Write my reply are asked for texts with no
  narration (`texting` in buildPrompt, after the chat), and the chat shows as bubbles whatever the
  layout. Older messages are kept as they were.
- **Choices, per chat** (⋯ menu): replies end with `<choices>a | b | c</choices>`; `readChoices`
  (prompt.js) keeps up to four, stored in the reply's meta and stripped from its text (and from the
  stream), so they are never sent back. Buttons show under the latest reply once it has fully
  arrived; tapping one sends it. Not asked for in Write my reply.
- **Reply to a message**: the reply arrow under a message (or ⋯ → Reply to this) quotes it in the
  next message you send (`replyTo: { id, name, text }`, 140 characters). The quote shows above your
  message and jumps back to the original; the model gets `[Replying to <name>: <text>]` before that
  message, the same every turn so prompt caching is not disturbed.
- **Texts arrive one at a time** (Text messages chats, `settings.textPace`): the reply on screen
  shows one paragraph per bubble, with typing dots and a pause of 30 ms a character (0.5–2 s) before
  each. A text shows once it is complete (a blank line follows it, or the reply ended). The full
  reply is saved at once; tapping the dots or sending shows the rest. The header reads typing…,
  online (last reply under 10 minutes ago) or last seen.
- **Messages layout**: Chat look or Settings → Appearance. Each paragraph is a bubble (yours in the
  primary colour on the right), a paragraph that is all actions (`p.act`, marked by renderMarkdown)
  is a small caption, and "Read" shows under your message once it is answered.
- **Dialogue only** (Chat narration: Hide): hides `p.act` paragraphs and actions outside quotes.
- **Scrapbook per bot** (`#/scrapbook/<bot>`, views/scrapbook.js): gathers what chats already
  store, with nothing new saved: days together, how they changed, the bond chart (`bondPoints`, store.js, now shared
  with the chat), pinned moments, liked replies, hidden thoughts, journal entries and chapters, each
  linking back to its message.
- **A look per bot**: `bot.look = { palette, season }`, chosen in the bot editor. `setBotLook`
  (looks.js) applies it while that bot's chat or editor is open and restores the site's on leaving;
  it is never written to the saved look, and it travels in exported cards.
- **Backgrounds for places**: `bot.backgrounds = [{ id, url, tags }]` (up to 8). The chat picks the
  one whose comma-separated tags appear most in the scene tracker's Location and Time lines, falls
  back to the bot's main background, and cross-fades on a change (no fade with reduced motion).
- **Real time, per bot**: with *Knows the real time* on, a block after the chat (so prompt caching
  is unaffected) tells the bot the local weekday, part of day and hour, and how long the person was
  away (`clockNote`, prompt.js). Opening a chat 12 hours or more after its last message shows a bar
  that lets the bot speak first: one request, only on a click.
- **Hidden thoughts, per bot**: the bot may end a reply with `<thought>…</thought>`. It is stored in
  the reply's meta, stripped from the text (so it is never sent back as history), hidden while
  streaming, and shown by the "thought" chip under the message.
- **Extra scene tracker lines, per bot**: up to six labels of your own (Sanity, Inventory…) that the
  scene tracker keeps with its usual lines.
- **Thinking control** (`api.js`): a connection sets how much the model may reason, separately for
  chat replies and background tasks (Provider default, Off, Low, High, Max). DeepSeek, which thinks
  at high effort by default and bills it as output, gets Off for both unless changed: `thinking:
  {type: "disabled"}` on its own API, `reasoning: {effort: "none"}` through OpenRouter. With thinking
  on, `max_tokens` gets headroom for the reasoning. A provider that answers 400 to the fields is
  sent plain requests for the session. Usage counts reasoning tokens and takes a cached-input price.
- **What they remember** (the book button in a chat): the scene right now, how the character feels about
  you, and a list of memories to edit, pin or forget. Secrets are folded away as spoilers, and the technical
  controls sit under More settings.
- **Recent messages sent in full**: the last 24 messages are sent word for word by default (6 to 60, in
  Settings → Memory and per chat under More settings). The window moves forward ten messages at a time, so the start of the chat
  part of the prompt stays the same for several turns and providers that cache repeated prompts can reuse it.
- **Where instructions go** (`api.js`, Connection page): the prompt sends post-history instructions, scene, lore,
  bond and the Anti-Drift blocks as extra system messages inside the chat. DeepSeek's chat template moves every
  system message to the top, which puts them far from the reply and changes the cached front of the prompt
  every turn. On Automatic, DeepSeek models and Pawan.Krd get every system message after the first as a
  `<system_note>` inside the chat instead, with messages of the same role in a row joined.
- **Connection**: as many API profiles as you like, a model list fetched from the
  provider, a test button, custom headers for fussy proxies, and extra request fields (JSON
  merged into every chat request, e.g. OpenRouter's `provider` routing). With OpenRouter and a
  Kimi model, a button pins requests to Moonshot's own servers so prompt caching works.
- Light and dark theme, keyboard shortcuts, and a full backup/restore of your data.

## Running it locally

Requires Node 22.9 or newer.

```bash
npm install
npm start          # http://localhost:3000
```

`npm start` compiles `bots/*.md` and `lore/*.md` into `public/library.json`, then serves
`public/` and the `api/` functions. The server only listens on 127.0.0.1, so nobody else
on your network can open it.

## Deploying to Vercel

1. Push this folder to a Git repository.
2. In Vercel, **Add New → Project**, import the repository, and deploy. No settings to
   change: `vercel.json` already sets the build command and output directory.
3. Open the site, go to **Connection**, and add your API base URL, key and model.

Or from this folder:

```bash
npx vercel
```

Environment variables are optional (see below). The site works with none set: each
visitor brings their own key, and it is kept in their own browser.

## How requests reach your API

Set this per connection, on the Connection page.

| Mode | Path | Use when |
| --- | --- | --- |
| **Relay** (default) | Browser → this site's `/api/chat` → your proxy | Almost always. Avoids CORS errors that stop proxies working from a browser. Your key is sent with each request, used once, and never stored or logged. |
| **Direct** | Browser → your proxy | Your provider allows browser requests, or you run a local server such as Ollama. The key never touches this site. |
| **This site's key** | Browser → `/api/chat` → the key in the site's environment | You run the site and want to supply the key yourself. |

The relay refuses non-HTTPS URLs and private or local addresses when deployed, so a
public deployment can't be used to reach machines inside a network. Locally those
restrictions are off, so `http://localhost:11434/v1` works through the relay too.

## Environment variables (optional)

Copy `.env.example` to `.env` for local use, or set them in Vercel's project settings.

| Variable | Meaning |
| --- | --- |
| `API_BASE_URL` | Base URL used by the "This site's key" mode. |
| `API_KEY` | The key for that mode. |
| `DEFAULT_MODEL` | Model used when a request doesn't name one. |
| `ACCESS_CODE` | Required to allow "This site's key" on a deployed site. Without it, that mode works only when you run the site locally, so strangers can't spend your credit. Visitors type the code once on the Connection page. |
| `PORT` | Local server port. Default 3000. |

## The bond meter

When bond tracking is on, two things happen. The bot is told where it stands, for
example `Bond is 34 out of 100 (Civil)`, so the number colours how it behaves. And it is
asked to end each reply with a hidden tag such as `<bond:+2>`, from -5 to +5, which the
site strips out before showing the message.

The meter is worked out from the replies currently on screen, not from a running total,
so swiping to another version of a reply, editing it or deleting it moves the bond back
in step. The header shows a tier: Hostile, Wary, Civil, Warm, Close, Devoted.

Click the meter to set where *this* chat starts, so a stranger can begin at Hostile and
an old friend at Close. Anything the conversation has already earned stays on top of the
new figure, and other chats keep their own starting point. **Settings** holds the figure
new chats begin at.

Turn it off for one bot in that bot's **Scene** section, or everywhere in **Settings**.
Some small models ignore the tag; the bond then simply stays where it is.

## Lorebooks

Every entry belongs to a book, managed on the **Lore** page.

- A book marked **use with every bot** behaves like plain shared world lore.
- Any other book reaches a bot only when that bot ticks it in its **Scene** section.
- Importing a character card that carries a lorebook creates a book for it and links it
  to the imported bot.
- **Export** writes the book you are looking at; **Import** reads a book exported here, a
  plain array of entries, or a SillyTavern world-info file into the current book.

## Adding built-in bots and lore

Files in `bots/` and `lore/` are compiled at build time and copied into each visitor's
browser the first time they open the site. After that the copy belongs to them: editing
or deleting it does not come back on reload, and changing the `.md` file does not
overwrite their version.

A bot file:

```markdown
---
title: Morgan
tagline: Queen of Fairy Britain. Cold, exact, and slow to trust.
series: Fate/Grand Order        # optional: the fandom or world
tags: [royalty]
avatar: avatars/morgan.webp     # a file you put in public/
greeting: Speak.
alternate_greetings:
  - You again. Say what you came to say.
scenario: The throne room of Camelot, late in the night.
temperature: 0.85
max_tokens: 600
---

You are Morgan le Fay… (the definition: who they are, how they speak, their rules)
```

A lore file:

```markdown
---
title: Chaldea Security Organization
category: Organizations
keywords: [chaldea, security organization]
priority: 10
constant: false     # true = always in the prompt, ignoring keywords
---

Two to six short lines. Only what a bot needs in order to behave correctly.
```

Use `{{char}}` for the bot's name and `{{user}}` for your persona's name in any of these.

## Project layout

```
api/            Vercel functions: chat.js, models.js, config.js (thin wrappers)
lib/relay.js    Forwards requests to your API; blocks private addresses when deployed
lib/entries.js  Reads the .md files
scripts/build.js  bots/ + lore/  ->  public/library.json
dev.js          Local server; runs the same api/ handlers Vercel does
public/         The whole site: plain ES modules, no build step, no framework
  js/store.js     IndexedDB data layer
  js/prompt.js    Builds the messages sent to the model
  js/api.js       Talks to the API, parses streams
  js/card.js      Character card V2 import/export, including PNG
  js/ui.js        Shared widgets: crop dialog, pickers, dialogs, toasts
  js/views/       One file per page
```

There is no bundler and no dependency in the browser. `gray-matter` is used only by the
build script.

## Your data

Bots, chats, personas, lorebooks, presets, pictures and API keys are stored by your
browser, for this site only. Clearing site data deletes them. **Settings → Download backup** writes a JSON
file with everything (API keys are left out unless you tick the box), and **Restore**
reads it back.

## Multi-User & Bot Creator Platform Setup (Supabase + Vercel)

MoonPaper can run either locally in a single browser or as a full multi-user community site where anyone can create an account, sync across devices, claim a `@handle`, publish characters, bundle lorebooks, follow creators, star favorites, and comment.

1. **Create a Supabase project** at [supabase.com](https://supabase.com).
2. **Run the database schema**: Open **SQL Editor → New query**, paste the contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**. This creates all private sync tables (`mp_records`) and public community tables (`mp_profiles`, `mp_published_bots`, `mp_bot_likes`, `mp_creator_follows`, `mp_bot_comments`, `mp_bot_reports`) with Postgres Row-Level Security (RLS) and atomic counters.
3. **Configure Authentication** in Supabase (**Authentication → Providers**):
   - Keep **Email** enabled so users can sign up with email & password (no third-party account needed).
   - Optionally enable **Google**, **Discord**, and/or **GitHub**.
   - Under **Authentication → URL Configuration**, set **Site URL** to your deployed domain (e.g. `https://your-site.vercel.app`) and add `https://your-site.vercel.app/api/auth?action=callback` to **Redirect URLs**.
4. **Set Vercel Environment Variables** (see [`.env.example`](.env.example)):
   - `SUPABASE_URL` — Project Settings → API → Project URL
   - `SUPABASE_ANON_KEY` — Project Settings → API → `anon public` key
   - `AUTH_SECRET` — A random 32+ character string (`openssl rand -hex 32`) to encrypt HttpOnly session cookies and synced LLM API keys at rest (AES-256-GCM)
   - `AUTH_PROVIDERS` — e.g. `google,discord,github` (only list providers you enabled in Supabase)
   - `AUTH_ALLOW_EMAIL` — `true` (default)
   - `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` — optional; the same Google client as Supabase's Google provider. With them set, Google sign-in returns to your own site, so Google's account picker shows your domain instead of `<project>.supabase.co`. Add `https://your-site.vercel.app/api/google-callback` (and the same path on any custom domain) to that client's **Authorized redirect URIs** in Google Cloud. Preview deployments keep the Supabase flow.
   - `RELAY_RPM` — optional per-IP requests/min limit for `/api/chat` (default `120`)
5. **Deploy & Verify**: Redeploy on Vercel and open `/api/health` to confirm `supabaseConfigured: true`, `authSecretSet: true`, and `communityReady: true`.

