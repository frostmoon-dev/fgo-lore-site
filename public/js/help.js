// First-visit tour and "What's new". The tour shows once, and any time from
// the command palette or Settings. After an update, the home page shows a
// short card listing what changed and where to find it.
import { getMeta, setMeta } from "./store.js";
import { $, esc, icon, openDialog } from "./ui.js";

// Newest first. Each item says what it is and where it lives.
export const NEWS = [
  {
    version: "2027.01.01.1",
    items: [
      ["One API for replies, another for memory", "On the Connection page, Which API does it lets the work behind the chat use another API. Write replies with your own, and leave memory, scene and checks to DeepSeek Flash."],
      ["Less to set up", "A long chat now offers one button to give its character better memory. The cheaper model of your provider is picked for the work behind the chat when you have not chosen one."],
      ["Story mistakes fix themselves", "In a long chat each reply is checked against the story, and if it gets something wrong only that sentence is rewritten. Settings, Chat, Reply helpers can hold replies back until they are checked, or turn this off. Press story fixed to see what changed or go back to the first version."],
    ],
  },
  {
    version: "2027.01.01",
    items: [
      ["A summary of the whole story", "Open Memory in a chat and choose Summarize the story. The character gets it with every reply, and the character check, Wrong memory and the recap use it too. You can change it or save it as a file, and it keeps going as you chat."],
      ["Characters remember much more", "Each reply now gets up to 18 memories that fit the moment, and your pinned ones have their own space. When something old comes up, the original lines from that scene are sent too, and asked about something they were never told, they are told not to make it up. A chat keeps 400 memories, up from 80."],
      ["Odd answers from a model are caught", "Every answer behind the chat is checked before it is used. A wrong one is asked for once more, and if that fails nothing you saved is changed."],
    ],
  },
  {
    version: "2026.12.31",
    items: [
      ["A cheaper model for the work behind the chat", "On the Connection page the model list now loads by itself. Pick one model for chat replies, one for memory, scene and lore, and one for reading a whole story. Test connection checks them all."],
      ["Memory updates no longer lose their ending", "Long updates were cut off just before the new memories, and sometimes sent twice. Both are fixed, and Memory now says when an update failed."],
      ["Fix a wrong memory", "When a reply gets the story wrong, press Not and the character's name, then Wrong memory. The whole chat is searched, you see the lines that prove it, and Fix it corrects the memory and the reply. You can add an exported chat, and stop sending the messages that carry the mistake."],
      ["Clear and update memory", "If a character has the story wrong, open Memory in the chat and choose Clear and update. It reads the whole story again and keeps what you pinned. The old memory stays there too, so you can bring it back any time."],
    ],
  },
  {
    version: "2026.12.29",
    items: [
      ["The Greenhouse", "A new default theme: rose wallpaper, paper cards with pressed specimens, and storybook headings. If you had a theme already, you keep it. Find this one in Settings, under Appearance."],
      ["Every theme is its own place", "Each theme now has its own objects, card shapes and lettering: arched windows in Nightshade, a velvet bow in Baobhan Sith, a gold mirror in Avalon, a cassette in 1984."],
    ],
  },
  {
    version: "2026.12.28",
    items: [
      ["One clean line everywhere", "Every theme now draws each box with a single solid edge. The second line inside persona and character cards is gone, and so are the dashed boxes."],
    ],
  },
  {
    version: "2026.12.27.2",
    items: [
      ["Clearer Horror Story looks", "All seven seasons have new colors in light and dark, so boxes stand out from the page and each season looks like itself at night. Double lines and film holes are gone: every box has one clean edge."],
    ],
  },
  {
    version: "2026.12.27.1",
    items: [
      ["Jirai Kei and Mori Kei", "Two new looks. Jirai Kei is dusty pink and black, and your last story is a pink diary. Mori Kei is linen and moss, and your last story is a book bound in green cloth. Find them in Settings, Appearance."],
    ],
  },
  {
    version: "2026.12.27",
    items: [
      ["Fewer settings, one way to draw", "Corners, surface depth, page ruling, reading width, message spacing and avatar shape are no longer settings. Every theme is drawn one way, so spacing stays even everywhere. Horror Story seasons and The Night Post keep their own corners."],
      ["Nightshade is the default", "New visitors start on Nightshade. If you were here before, your look has not changed."],
    ],
  },
  {
    version: "2026.12.25.1",
    items: [
      ["The Night Post", "A new look, run by the black cat. Your last story is a sealed letter, your characters are stamps, and each chapter gets a postmark with its date. Find it first in Settings, Appearance. If you were here before, your own look has not changed."],
    ],
  },
  {
    version: "2026.12.25",
    items: [
      ["Your words are safe when storage is full", "If the browser has no room left, your message goes back in the box and a notice takes you to Storage. A restore that fails changes nothing."],
      ["Seven new Horror Story looks", "Each season is now its own piece of print, from mourning stationery to a slasher tape sleeve. Find them in Settings, Appearance, under American Horror Story."],
      ["Calmer pages", "Characters and personas look like bookplates, your last story comes first, and story lines are shorter and easier to read."],
      ["Try again on Explore", "When shared characters don't load, the page says why and has a button to try again."],
    ],
  },
  {
    version: "2026.12.22",
    items: [
      ["See what changed a character", "When something in a story changes a character for good, This changed them shows under the message that did it, with their name. Open it to keep or undo the change. Their Dossier tells the whole path, from how they felt at first to now."],
      ["Not them? Say so", "Under the last reply, press Not and the character's name, and say what was off. It is written again, and the correction is followed in every chat."],
      ["Memory in plain words", "The Memory button shows what the character remembers: the scene, how they feel about you, and a list to edit, pin or forget. The technical controls are under More settings."],
      ["No more drift check", "It mistook story growth for a mistake and could cost an extra request after a reply, so it is gone."],
    ],
  },
  {
    version: "2026.12.11.1",
    items: [
      ["Swipe feels right", "On a phone, swiping a reply to see other versions now follows your finger, stretches and pulls back when there is nothing more that way, and a quick flick is enough to change version."],
      ["Things you can watch happen", "The bond number and token counts roll to their new value, usage totals count up, menus and dialogs open out of the button you pressed, character cards and search results rise in one after another, and a character's picture carries over from their card to their Dossier or chat."],
      ["Web search shows its steps", "While it works you see Searching, Reading 3 pages and Writing, instead of a spinner."],
      ["Quiet updates are pointed out", "When the scene line or memory updates by itself, it glows for a moment."],
    ],
  },
  {
    version: "2026.12.11",
    items: [
      ["A plainer look", "Headings use Piazzolla, a book serif, instead of Instrument Serif. Buttons and fields are gently rounded instead of pill-shaped, cards lose their inner frames, and the faint lined paper behind pages is off. Section headings are normal sentence case, italics are kept for the story itself, and the typewriter font only shows code."],
      ["Your old look is one click away", "Settings → Appearance still has Instrument Serif, Round corners, Neomorphic surfaces and Ruled paper. Anything you picked yourself stays as you set it."],
      ["Shorter hints", "Long explanations across the site were cut down."],
    ],
  },
  {
    version: "2026.12.10.2",
    items: [
      ["Characters from a story", "On a new character's page, open Start from an idea and choose From a story. Type the character and series, tick the pages to trust, and it fills the definition, first message, example dialogue, Voice Anchor and canon sheet from those pages. Nothing is saved until you press Save."],
      ["World lorebooks from the web", "On the Worlds page, press Build from the web. Search a world or series, tick the pages, and it writes 5 to 15 entries about its places, groups and rules. Edit or untick any, then save them into a new book or one you have."],
    ],
  },
  {
    version: "2026.12.10.1",
    items: [
      ["Canon sheet", "On a character's page, open Canon sheet and press Build from the web. It searches the web with DeepSeek, you tick the pages to trust, and it writes a short sheet of checked facts, how they speak, and what they would never do. Read it through, then save: it is sent with every reply, and Check character uses it too."],
      ["Search uses DeepSeek", "Web search needs a DeepSeek connection with its key (about a tenth of a cent a search). You can keep chatting with any other connection."],
    ],
  },
  {
    version: "2026.12.10",
    items: [
      ["Clipboard", "Save any message with its ⋯ menu → Save to clipboard, then paste it into another chat from + → Paste from clipboard, or type /paste. It keeps your last 30 saves and syncs between devices when you're signed in."],
      ["Name swap", "When you paste a reply from another character, their name is changed to this chat's character (full name, first name and surname). Untick Swap names to paste it as it was."],
      ["Notched pick cards", "Choosing characters for a group scene, and lorebooks on a character's page, now uses cards with the check set into the corner."],
      ["Motion", "Pages slide as you move between them, and Back slides the other way. New messages rise in, Turning Point cards turn over as they are dealt, a bond level gained sends up a few sparks, and a message you save to the clipboard lifts for a moment. If your device is set to reduce motion, all of this stays still."],
    ],
  },
  {
    version: "2026.11.27.1",
    items: [
      ["Three new looks: Frostmoon, Baobhan Sith & Apocalypse", "Frostmoon (midnight indigo, winter silver and moonlight), Baobhan Sith (porcelain and obsidian velvet with crimson-rose heels and lace-trimmed frames, after Fairy Knight Tristan), and Apocalypse as a fifth Horror Story season (Outpost 3 fallout ash, sulphur gold and hellfire ember)."],
      ["Ambient atmosphere & soundscapes", "Add gentle rain, snow, embers, petals, or moonlit motes (or set Auto to follow the scene tracker), plus offline procedural soundscapes (soft rain, fireplace, night wind, Moon hum) in Chat look & atmosphere."],
      ["Chapters, time skips & narrator beats", "Drop editorial chapter breaks (/chapter, /skip) with a Table of Contents in the ⋯ menu, or third-person world events (/narrate) that are not spoken by your persona. The scene strip now shows Mood and custom tracker lines live."],
    ],
  },
  {
    version: "2026.11.11.8",
    items: [
      ["Choices", "Turn on Choices from a chat's ⋯ menu, and after each reply the bot offers two to four options for your next move, as buttons. Tap one to send it, or type your own. In Text messages chats they are texts you could send back. A few tokens a reply."],
    ],
  },
  {
    version: "2026.11.11.7",
    items: [
      ["Reply to a message", "The arrow under any message, or Reply to this in its ⋯ menu, quotes it in your next message. The bot is told which line you answered, and tapping the quote jumps back to it. Esc cancels."],
    ],
  },
  {
    version: "2026.11.11.6",
    items: [
      ["Texts arrive like someone typing", "In Text messages chats, a reply's texts now appear one at a time, with typing dots and a pause sized to each text. Tap the dots to see the rest at once. The header shows the bot as typing…, online, or last seen 3 hours ago. Settings → Chat turns the pacing off."],
    ],
  },
  {
    version: "2026.11.11.5",
    items: [
      ["Text messages", "Turn a chat into a phone conversation from its ⋯ menu: the bot texts you, with no narration, a few short messages at a time, and the chat shows as message bubbles with “Read” under yours. Write my reply texts too. Turn it off the same way."],
      ["Messages layout", "A third chat layout beside Chat and Novel: every paragraph a bubble, yours on the right, theirs on the left, with lines of pure narration as small captions. Settings → Appearance, or Chat look."],
      ["Dialogue only", "Chat narration: Hide leaves only what is said. Lines that are all *actions* disappear, and so do actions beside speech. Settings → Appearance, or Chat look."],
    ],
  },
  {
    version: "2026.11.11.4",
    items: [
      ["A scrapbook for each bot", "Everything you have kept with a bot, on one page: the bond's chart, pinned moments, liked replies, hidden thoughts, its journal and the chapters memory wrote, each with a link back into the chat. Open it from the book button on a bot's card, the link under its name in a chat, or Ctrl+K."],
    ],
  },
  {
    version: "2026.11.11.3",
    items: [
      ["A look for each bot", "Give a bot colours of its own in its editor, under Look. Open its chat and the whole site wears them (a Horror Story bot can even pick its season); leave, and your own colours come back."],
      ["Backgrounds that follow the scene", "Add up to eight backgrounds to a bot and tag each with places or times: throne room, forest, night. When the scene tracker's location or time names a tag, the chat fades to that background. Turn on Update after every reply in the scene tracker, or edit the scene yourself."],
    ],
  },
  {
    version: "2026.11.11.2",
    items: [
      ["Bots that know the time", "Turn on Knows the real time in a bot's editor and it is told your local time of day and how long you were away. Come back after half a day or more and a bar offers to let the bot speak first. For companions who live in your world, not stories with a clock of their own."],
      ["Hidden thoughts", "With Hidden thoughts on, a bot may add a private thought after a reply. Tap “thought” under the message to peek. It is kept beside the reply and never sent back to the model."],
      ["Your own tracker lines", "Give a bot extra scene tracker lines in its editor, such as Sanity, Injuries or Inventory, and the tracker keeps them with the place, time and mood."],
    ],
  },
  {
    version: "2026.11.11.1",
    items: [
      ["DeepSeek stops thinking on your bill", "DeepSeek's current models reason before every answer unless told not to, and bill that reasoning as output. MoonPaper now tells DeepSeek not to think: for chat replies, and for every background task (summaries, scene tracker, ideas, translations, names). Your temperature works again too, since DeepSeek ignores it while thinking."],
      ["Thinking, your choice", "Connection → Thinking sets how much the model may reason, for chat replies and for background tasks: Off, Low, High or Max. With thinking on, a reply gets extra length for the reasoning, so it is not cut off and asked for twice."],
      ["See what thinking costs", "A reply's token line shows how much of the output was thinking. Settings → Usage shows the share over 30 days, and takes a cached-input price so the cost estimate is right when cache hits are far cheaper."],
    ],
  },
  {
    version: "2026.10.28.2",
    items: [
      ["Horror Story, season by season", "Pick a season under Settings → Appearance → Colours: Murder House (blood red on black), Asylum (Briarcliff green and rust, cards ruled like case files), Coven (black lace and white with a witch's violet) or Hotel (the Cortez's art deco crimson and gold, with a neon title)."],
      ["A logo-like title", "Horror Story's titles now use Aubrey, a tall Art Nouveau face close to the show's Mackintosh-style logo, in blood red with scratched edges. The film grain moves like the Super 16mm opening titles, and the home page opens with a line the fandom quotes."],
      ["On phones too", "Menus get the inked frame, taps flash the season's colour, and the browser bar follows the season."],
    ],
  },
  {
    version: "2026.10.28.1",
    items: [
      ["Horror Story", "A whole new look after American Horror Story, not just colours: typewritten labels, antique print for headings and the story, hand-inked borders, square corners, film grain, a vignette, faded photographs, a blood-red first letter and a title that flickers now and then. Case-file paper in light, a dark house in dark. Settings → Appearance → Colours, or Chat look."],
      ["Proper quotes", "Spoken lines in chats now use curly quotes, so book fonts never open a line with a closing mark."],
    ],
  },
  {
    version: "2026.10.26.2",
    items: [
      ["Dialogue stands out", "Spoken lines in \"quotes\" now carry a touch of the accent colour, so speech and narration read apart at a glance. Settings → Appearance → Chat dialogue, or Chat look, switches it back to Plain."],
      ["Where are we?", "When the scene tracker knows the place and time, a slim line under the chat header shows them. Click it to open the tracker."],
      ["Little signs of life", "Three dots while a reply is on its way, new messages ease in, and an expression picture fades across when the mood changes. All of it stops if your device asks for reduced motion."],
      ["Chapter opening", "In Novel layout, the story's first message opens with a drop cap, like the first page of a book."],
    ],
  },
  {
    version: "2026.10.26.1",
    items: [
      ["More colours", "Five new sets of colours beside Moon Cell and Paper: Avalon (moss and gold), Chaldea (slate and blue), Sakura (blush and plum), Ember (charcoal and crimson) and Mono. Each has a light and a dark version. Settings → Appearance, Chat look, or Ctrl+K → Switch to…"],
      ["Your own accent", "Pick any accent colour in Settings → Appearance. It works with every set of colours, light and dark, and warns you when it is hard to see."],
      ["More fonts", "Fourteen chat fonts, from Garamond and Literata to a typewriter and a handwritten one, plus a choice of site font and heading font (Cinzel for carved capitals). They load only once you pick them."],
      ["Corners", "Sharp, Soft or Round corners on buttons, cards and fields."],
    ],
  },
  {
    version: "2026.10.22.2",
    items: [
      ["Cheaper Claude chats", "Claude only reuses a repeated prompt when it is marked for caching. Chat replies and Write my reply to a Claude model now carry those marks, so the unchanged front of each request (instructions, character, memory, the chat so far) costs about a tenth on later turns. Connection → Mark prompts for caching turns it off; a proxy that rejects the marks gets plain requests instead."],
      ["Example dialogue retires", "Once a chat has 40 messages, the bot's own replies show its voice, so example dialogue stops being sent. Change the point, or keep sending it, on the Prompt page under Include in the prompt."],
      ["Where the tokens go", "The prompt preview on the Prompt page lists every part of the prompt by size, so you can see what is worth trimming."],
    ],
  },
  {
    version: "2026.10.22.1",
    items: [
      ["Replace a bot from a card", "In a bot's editor, Replace from a character card takes a PNG or JSON card and overwrites the parts you tick: name, definition, scenario, openings, example dialogue, picture, settings, and the card's lorebook. Chats, expressions and the background stay. Pasting card JSON into Paste a definition does the same. Nothing is saved until you press Save bot, and Undo puts it back."],
    ],
  },
  {
    version: "2026.10.05.4",
    items: [
      ["Fewer worn-out descriptions", "The repetition guard now also catches descriptions a bot puts in almost every reply, like \"gray eyes\" or \"his voice a low…\", as long as they are not words you use in your own messages."],
    ],
  },
  {
    version: "2026.10.05.3",
    items: [
      ["Turn up the heat", "With mature content on, the + menu adds Turn up the heat: an idea that moves the story toward romance and intimacy, grown from where it already is. It follows your level: kept implied on Mature, explicit allowed on Explicit. Hidden when content is off or the bot is safe for work."],
    ],
  },
  {
    version: "2026.10.05.2",
    items: [
      ["Cheaper Kimi on OpenRouter", "Connection → Extra request fields sends provider options with every request. With OpenRouter and a Kimi model, one button keeps requests on Moonshot's own servers, where repeated prompt text is cached and costs a tenth."],
      ["Move the plot", "Surprise me is now Move the plot: it suggests what happens next from threads already in the story (a decision, a discovery, a plan, a shift between the characters) instead of random accidents. A lighter moment and Raise the tension sit beside it in the + menu. Re-roll never repeats an idea you just turned down."],
      ["Fewer empty replies", "An empty reply is asked for again once by itself. When a thinking model used the whole length limit on thinking, the second try gets more room, and if it still fails the message says to raise Max reply tokens."],
      ["Catches swapped-word habits", "The repetition guard now also spots a sentence shape that keeps coming back with one word changed, like \"the flat patience of a man…\" and \"the flat disinterest of a man…\"."],
    ],
  },
  {
    version: "2026.10.05.1",
    items: [
      ["Author's note", "A lasting instruction for one chat, like \"slow burn\" or \"keep it in past tense\", sent with every reply until you remove it. ⋯ → Author's note. A small pill above the message box shows it is on; tap it to edit."],
      ["More in Read mode", "Read mode's message box now keeps + (Direct the next reply, Surprise, Dice) and Write my reply, and gains a Regenerate button for the last reply: another version, the nudges, earlier and later versions, and Continue."],
      ["Replies that do not repeat", "Before each reply, MoonPaper looks at the bot's last few replies for habits: the same opening, phrases that keep coming back, always ending on a question. The next reply is asked to vary them, at no extra cost. Replies it helped show \"kept fresh\". Turn it off in Settings → Chat."],
      ["Liked replies", "Tap the heart under a reply that is written just right. A bot's latest liked replies, from any chat, are sent as examples of the style, voice and length you want. See or remove them from ⋯ → Liked replies."],
      ["Phrases to avoid", "Replies are told never to use the phrases models overuse, like \"shivers down\" or \"barely above a whisper\". Any that slip in are marked, and the \"overused phrases\" chip under the reply rewrites only those sentences as a new version. Edit the list in Settings → Phrases to avoid."],
    ],
  },
  {
    version: "2026.10.03.4",
    items: [
      ["Read mode follows your font", "Read mode now uses the chat font, message size and action style you picked in Chat look or Settings → Appearance, instead of always switching to Book."],
    ],
  },
  {
    version: "2026.10.03.3",
    items: [
      ["Read mode", "For reading in company: only the story and the box you type in. No header, chat list, names, pictures, tools or tags, and the tab shows only the chat's name. Turn it on with the scroll button at the top right of a chat, and off with the same button inside the message box. Alt+B does both. Rename the chat to something like \"Chapter 3\" and nothing on screen says it is a chat."],
    ],
  },
  {
    version: "2026.10.03.2",
    items: [
      ["Hide the chat list", "On a wide screen, the button left of the chat name folds the chat list away so the conversation gets the room. Click it again to bring the list back. It stays the way you left it."],
    ],
  },
  {
    version: "2026.10.03.1",
    items: [
      ["Novel layout", "Hide the pictures beside each message and read a chat like a book: names and text only. In a chat, ⋯ → Chat look → Layout → Novel, or in Settings → Appearance."],
    ],
  },
  {
    version: "2026.09.25.1",
    items: [
      ["Journals in the right voice", "The bot now knows who it is when writing its journal, and that \"I\" is always the bot, so entries no longer come out as if you wrote them. Entries are back in the journal's own italic type."],
    ],
  },
  {
    version: "2026.09.24.13",
    items: [
      ["Expressions with more models", "Mood tags written other ways, like (mood: Happy) or a last line \"Mood: happy\", now work and stay hidden. When a model writes no tag at all, the face is picked from how the reply ends: smiles and laughs look happy, glares look angry, blushes look flustered, and your own moods count when their word appears."],
      ["Journals stay journals", "Some models used to continue the story instead of writing a diary entry. Entries are now checked: a story is asked for again as a first-person entry, and if the model still will not, nothing is saved."],
    ],
  },
  {
    version: "2026.09.24.12",
    items: [
      ["Formatted previews", "Recent chats and Pinned moments show *actions* in italics and **bold** in bold, as in the chat, instead of showing the asterisks."],
    ],
  },
  {
    version: "2026.09.24.11",
    items: [
      ["No more half-finished recaps", "When a recap, journal entry, summary or other background task runs out of room mid-sentence, it is asked for again with more room. If it is still cut off, a recap or journal entry ends at its last whole sentence."],
    ],
  },
  {
    version: "2026.09.24.10",
    items: [
      ["Send button centred", "With one line typed, the send button now sits the same distance from the top, right and bottom of the message box."],
      ["Even gaps between sections", "Fold-out sections, like Start from an idea and Paste a definition, have the same space above and below the line between them."],
    ],
  },
  {
    version: "2026.09.24.9",
    items: [
      ["Tries again when the model is busy", "Free and shared models often answer \"overloaded\" or \"try again\". The reply is now asked for again up to 3 times, waiting a little longer each time, and the line under the message box says so. Stop cancels it. Turn it off in Settings, under Chat."],
      ["Delete chats from the list", "A bin button on each chat in the chat list, and on Recent chats on the home page. Undo brings it back."],
      ["Tidier layout", "Controls share one set of sizes, stacked cards sit the same distance apart, and text, icons and labels line up along the same edges. The persona picker is a lighter pill. On phones, buttons no longer stay grey after a tap."],
      ["Unfinished actions", "An action whose closing * never came, such as in a cut-off reply, now shows in italics instead of with a stray *."],
    ],
  },
  {
    version: "2026.09.24.8",
    items: [
      ["Series", "Give each bot a series, like Fate/Grand Order or Honkai: Star Rail, in its editor. The home page gets a Series filter and a heading over each series, with favourites in their own section first. Imported cards join a series you already use when one of their tags names it."],
      ["Group scenes by series", "When adding characters to a chat, bots from the same series come first."],
    ],
  },
  {
    version: "2026.09.24.7",
    items: [
      ["Import from Chub links", "Import on the home page now takes a Chub character link, as well as card files. Paste the page's address and the card comes in with its picture and lorebook."],
      ["Import several cards at once", "Pick several PNG or JSON cards together, or drop them anywhere on the home page. A file that is not a card now says what it is and what to download instead."],
      ["Paste a definition", "For sites with no card download: paste the character text you can see, and it is sorted into the right fields without being rewritten. Under Import, or on a new bot's page."],
      ["Easier reading", "A new Clear font, made for low vision and tired eyes, sits beside Rounded, Book and Plain. Actions can show upright instead of in italics (easier on long passages). Lines stop at about 70 characters, and text is a touch heavier in dark mode. In Chat look or Settings."],
      ["Tidier spacing", "The save status sits under Save bot, Delete bot stands a little apart, the send button sits evenly inside the message box, and renaming a chat no longer cuts off the name field. Selected text uses the theme colour."],
    ],
  },
  {
    version: "2026.09.24.6",
    items: [
      ["Easier to tap on a phone", "Every button is now at least 44 pixels to a finger, the size phones recommend. Buttons look the same; they are only easier to hit."],
      ["Quieter messages on a phone", "Message buttons show on the latest reply. Tap any other message to show its buttons."],
      ["Grouped chat menu", "The ⋯ menu is split into This chat, Story, Behind the scenes and Manage, so it is quicker to scan."],
    ],
  },
  {
    version: "2026.09.24.5",
    items: [
      ["Easier-to-read actions", "Roleplay actions in italics and your own messages use a slightly stronger colour, so long passages are easier to read, especially in dark mode."],
    ],
  },
  {
    version: "2026.09.24.4",
    items: [
      ["Long chats open fast", "A chat shows its latest 100 messages. Press Show earlier at the top for more. The bot still remembers everything."],
    ],
  },
  {
    version: "2026.09.24.3",
    items: [
      ["Stronger, cheaper memory", "Long chats are now remembered as chapters, a story so far and a list of key facts, and old moments come back when they are mentioned. Each reply sends far fewer tokens. See it all from the book button in a chat."],
      ["Cache savings", "When your provider reuses part of a request from its cache, the token count under a reply says how much, and Settings → Usage shows the total."],
    ],
  },
  {
    version: "2026.09.24.2",
    items: [
      ["Your own moods", "In the bot editor, add any mood you like, such as devious, plotting or mocking, and give it a picture. The bot picks from all of them."],
    ],
  },
  {
    version: "2026.09.24",
    items: [
      ["Chat look", "In a chat, ⋯ → Chat look changes the bot's background, how dim it is, the font, the message size, the layout (Chat, or Novel without pictures) and the picture size."],
      ["Bigger faces", "Every picture in a chat is the same large size, faces included. A bot with a Neutral expression shows it whenever a reply has no mood."],
      ["Straight crops", "Cropping no longer squeezes pictures on short screens. Re-crop any that came out stretched."],
      ["Moods from edits", "Editing a reply to end with <mood:happy> changes its expression picture."],
    ],
  },
  {
    version: "2026.09.23.3",
    items: [
      ["Moon Cell colours", "The site is now violet and rose, after BB. The old cream and clay look is still there: Settings → Appearance → Colours → Paper, or type \"paper\" in the search box."],
      ["Moon phases", "While something works in a chat, the line under the message box shows a small moon going through its phases."],
    ],
  },
  {
    version: "2026.09.23.2",
    items: [
      ["A new name: MoonPaper", "Same site, same data. Only the name and icon changed."],
      ["Rename in the header", "Click a chat's name at the top to rename it. Enter saves, Esc cancels."],
      ["Edit your persona in a chat", "The pencil beside \"Speaking as\" edits who you are without leaving the chat."],
    ],
  },
  {
    version: "2026.09.23",
    items: [
      ["Find anything", "Press Ctrl+K, or the search button at the top, and type what you want: a page, a bot, a setting or a chat action."],
      ["Welcome tour", "A short guide to the site. Open it again from the search box: type \"tour\"."],
      ["Backup reminders", "The home page reminds you to back up when your chats have not been saved for a week."],
      ["Dice", "Type /roll d20 in a chat, or use + → Roll dice. The bot has to respect the result."],
      ["Persona per bot", "Each bot remembers who you last were with it, and new chats start that way."],
      ["Favourite bots", "Star a bot on the home page to keep it at the front."],
    ],
  },
];

export const APP_VERSION = NEWS[0]?.version ?? "1";

const STEPS = [
  { icon: "book", title: "Welcome to MoonPaper",
    body: "Write your own characters and talk to them through your own AI connection. Bots, chats and keys stay in this browser; nothing is uploaded." },
  { icon: "info", title: "1. Connect your AI",
    body: "Add your API key or proxy on the Connection page. The dot at the top turns green when replies are working.",
    action: ["Open Connection", "#/connection"] },
  { icon: "users", title: "2. Pick or make a bot",
    body: "Open a bot on the home page, make a new one, start from a one-line idea, or import a character card from another site." },
  { icon: "quill", title: "3. Chat",
    body: "Under the message box: the bulb suggests what to say, the pen writes your reply for you, and + holds directions, surprises, dice and translation. Each message's ⋯ menu has copy, branch, rewind and more." },
  { icon: "map", title: "4. Keep the story straight",
    body: "Memory, Scene and Characters sit at the top of a chat. The bond meter shows how the bot feels about you, and a line under the message box says what is happening." },
  { icon: "search", title: "5. Find anything",
    body: "Press Ctrl+K on a computer, or the search button at the top on a phone, and type what you want. Every page, bot, setting and chat action is there." },
];

export function showTour() {
  let i = 0;
  const dlg = openDialog(`<div class="dialog-body tour">
      <div class="tour-art" id="tour-art" aria-hidden="true"></div>
      <h2 id="tour-title"></h2>
      <p id="tour-body"></p>
      <div id="tour-action"></div>
      <div class="tour-dots" id="tour-dots" aria-hidden="true"></div>
      <p class="sr-only" id="tour-step" aria-live="polite" aria-atomic="true"></p>
      <div class="dialog-actions">
        <button class="btn btn-quiet push" type="button" id="tour-skip">Skip</button>
        <button class="btn btn-ghost" type="button" id="tour-back">Back</button>
        <button class="btn btn-primary" type="button" id="tour-next">Next</button>
      </div>
    </div>`, { onClose: () => setMeta({ tourSeen: true, whatsNewSeen: APP_VERSION }) });
  const paint = () => {
    const s = STEPS[i];
    $("#tour-art", dlg).innerHTML = icon(s.icon);
    $("#tour-title", dlg).textContent = s.title;
    $("#tour-body", dlg).textContent = s.body;
    $("#tour-action", dlg).innerHTML = s.action ? `<a class="btn btn-sm" href="${s.action[1]}" id="tour-go">${esc(s.action[0])}</a>` : "";
    $("#tour-go", dlg)?.addEventListener("click", () => dlg.close());
    $("#tour-dots", dlg).innerHTML = STEPS.map((_, j) => `<span class="${j === i ? "on" : ""}"></span>`).join("");
    $("#tour-step", dlg).textContent = `Step ${i + 1} of ${STEPS.length}`;
    $("#tour-back", dlg).hidden = i === 0;
    $("#tour-skip", dlg).hidden = i === STEPS.length - 1;
    $("#tour-next", dlg).textContent = i === STEPS.length - 1 ? "Start" : "Next";
    $("#tour-next", dlg).focus();
  };
  $("#tour-next", dlg).addEventListener("click", () => { if (i === STEPS.length - 1) dlg.close(); else { i++; paint(); } });
  $("#tour-back", dlg).addEventListener("click", () => { i = Math.max(0, i - 1); paint(); });
  $("#tour-skip", dlg).addEventListener("click", () => dlg.close());
  paint();
}

export function showWhatsNew() {
  openDialog(`<div class="dialog-body">
    <h2>What's new</h2>
    ${NEWS.map((n, i) => `${i === 1 ? `<h3 class="news-earlier">Earlier</h3>` : ""}<ul class="news-list">${n.items.map(([t, d]) => `<li><strong>${esc(t)}</strong><span>${esc(d)}</span></li>`).join("")}</ul>`).join("")}
    <form method="dialog" class="dialog-actions"><button class="btn btn-primary">Close</button></form>
  </div>`, { onClose: () => setMeta({ whatsNewSeen: APP_VERSION }) });
}

// Shows the tour to a first-time visitor. Returns true if it did.
export async function maybeShowTour() {
  const meta = await getMeta();
  if (meta.tourSeen || navigator.webdriver) return false;
  showTour();
  return true;
}

// For the home page: one quiet line while this version's news is unseen.
export async function whatsNewCardHTML() {
  const meta = await getMeta();
  if (!meta.tourSeen || meta.whatsNewSeen === APP_VERSION) return "";
  const latest = NEWS[0];
  const more = latest.items.length - 1;
  return `<section class="news-line" id="news-card" aria-label="What's new">
    <p class="grow"><span class="plate-line">New</span> ${esc(latest.items[0][0])}${more ? `, and ${more} more` : ""}</p>
    <button class="link-btn" type="button" id="news-open">All changes</button>
    <button class="icon-btn" type="button" id="news-close" aria-label="Dismiss what's new" title="Dismiss">${icon("x")}</button>
  </section>`;
}
