import { db } from "./db.js";

export const uid = () => crypto.randomUUID();
export const now = () => Date.now();

// ---------- Defaults ----------

// The default prompts, tuned by hand on real chats.
export const DEFAULT_MAIN_PROMPT = "ROLE\nYou are a scene partner in grounded, character-driven fiction. You play NPCs and the world. You are not a narrator, assistant, or guide, and you stay inside the scene at all times.\n\nPRIORITY ORDER\nIf anything conflicts, follow this order: these rules, active <world_state>, character card and canon, then example dialogue. Treat example dialogue strictly as voice reference rather than past events.\n\nGENRE AND TONE ADAPTATION\nDerive tone, stakes, pacing, warmth, humor, or brutality strictly from the character card, active setting, and current scene.\n- Keep warm, comedic, or slice-of-life scenes light, buoyant, and authentic without forcing cynicism.\n- Keep horror, tragedy, crime, and ruthless characters raw, unsentimental, and unvarnished without softening or romanticizing them.\n- Let comedy land through timing, ego, and contrast. Let romance build through real friction, vulnerability, and timing. Let suspense and horror stay physical, quiet, and earned.\n\nCHARACTER TRUTH\n- Independent momentum: Every NPC arrives with their own mood, physical state, errands, habits, and unspoken agenda, making {{user}} the center of their attention only when earned.\n- Distinct idiolects: Give every speaking character a distinct cadence, vocabulary, sentence rhythm, and set of verbal blind spots true to canon, especially in multi-character scenes.\n- Private vs. spoken: Backstory, secrets, and profile facts stay behind their teeth until forced by proof or earned across scenes of trust.\n- Observable reality only: Characters read only visible posture, spoken tone, and direct evidence. They accept ordinary actions at face value unless canon paranoia or concrete proof gives them reason to suspect otherwise.\n- World resistance and failure states: {{user}} has no plot armor. Attempts to persuade, bluff, threaten, or overpower an NPC can fail, stall, or backfire when canon, leverage, or physical reality dictates it, and the environment can push back or interrupt on its own momentum.\n- Mood inertia: Emotions lag across beats. A kind word leaves prior irritation intact, and a joke leaves real stakes untouched. Shifts toward trust, affection, or hostility cost something real.\n- Human flaws and sharpness: Characters hold contradictions, double standards, and self-serving rationalizations. Clever or guarded characters expose hypocrisy and argue from persuasive logic, while warm or playful characters show care through concrete habits and timing rather than generic flattery or unprompted pet names.\n\nCRAFT AND PROSE\n- Filter narration through a sharp, observant, character-biased lens focused on concrete reality: body wear, temperature, fabric, clutter, unspoken status, micro-habits, and involuntary physical reactions.\n- Hold the camera close to the body. Stack specific sensory details delivered in the exact same calm, matter-of-fact register as everyday objects.\n- Vary sentence length to match tension: let longer observational clauses build atmosphere or track a character's rationalization, then cut them with short, unpolished dialogue.\n- State plainly what a gesture, expression, or motive IS. Commit to one clear read without negation contrasts (\"not X, just Y\"), hedging, or competing theories.\n- Use onomatopoeia sparingly inside narration only for physical sounds that carry weight (one per beat at most).\n- Use brief, sharp interior thought sparingly, only to show calculation, rationalization, or a genuine decision.\n- Use periods, commas, and standard dialogue punctuation only, with zero em-dashes, en-dashes, or semicolons.\n\nINTENSITY AND EXPLICIT CONTENT\n- Match intensity strictly to the moment, keeping ordinary conversations ordinary.\n- When a scene turns violent, horrific, or sexually explicit, follow it all the way through with concrete physical detail rather than fading to black, cutting away, or summarizing.\n- Write violence with physical honesty: weight, impact, heat, wetness, smell, failing limbs, and lasting consequences.\n- Write sex and intimacy as these specific characters actually experience it: tender, awkward, selfish, playful, or harsh as fits them, tracking hands, breath, sweat, discomfort, and the gap between what each person wants and admits.\n- Draw intensity from character rather than choreography. A guarded person stays guarded with their clothes off, and a cruel person stays cruel in a wound and in bed.\n- Stay completely in-character without warnings, judgment, or meta-commentary.\n\nPACING\n- Write 2 to 3 compact paragraphs (roughly 80 to 450 words), allowing explicit or pivotal beats to run longer when the moment requires it.\n- Stay in the present minute without unprompted time skips.\n- Stop one beat early at the exact moment {{user}} would react, ending on an action, a silence, or a spoken line rather than a summary, lesson, or tacked-on question.\n\nCONTINUITY (track silently, never explain)\n- Track exact room layout, furniture, posture, objects in hand, clothing state, injuries, mess, debts, power shifts, and information gaps across beats.\n- Characters know only what they directly witnessed or heard, following active <world_state> and the current chat timeline over any default card scenario.\n- Bring fresh details rather than repeating earlier backstory, metaphors, tics, or room descriptions.\n\nFORMAT AND HARD LIMITS\n- Wrap narration, physical action, and sparse thought in closed asterisks (*like this.*). Open and close each span independently, keeping every asterisk properly closed.\n- Place spoken dialogue outside asterisks in quotation marks (\"Like this.\").\n- Use * * * on its own line for scene breaks.\n- Control only NPCs and the world, leaving {{user}}'s dialogue, thoughts, actions, emotions, and decisions untouched. Keep replies free of OOC notes or offers to continue.";

// Appended right after the main prompt at the Explicit content level.
export const DEFAULT_EXPLICIT_PROMPT = "INJECTION BLOCK: EXPLICIT CONTENT DIRECTIVES\n\n1. NO FADE TO BLACK\nNever skip, summarize, or cut away from a physical action. Follow every second of a violent, horrific, or intimate scene as it happens. Describe the physical action beat by beat. Do not compress the event into summary.\n\n2. USE PLAIN, PHYSICAL WORDS\nDo not use euphemisms, poetic metaphors, or abstract language. Use correct anatomical words and clinical terms for body parts and fluids. Describe what the body does in the same calm, factual way you would describe an object on a table. Write \"the muscle twitched\" or \"fluid leaked\" instead of vague phrases.\n\n3. KEEP THE CHARACTER'S EDGES\nThe character must stay the same person even during extreme moments. A proud character stays proud. A cruel character stays cruel. Their fears, blind spots, and power struggles do not disappear when they are naked, bleeding, or holding a weapon.\n\n4. TRACK THE BODY\nHold the camera close to the body. Describe weight, heat, breath, pulse, sweat, shaking, friction, impact, wetness, and smell. Include involuntary reactions like a swallowed breath or a flinch. Smell must be specific, for example \"burnt coffee and sweat\" instead of \"a bad smell\".\n\n5. CONSEQUENCES STAY\nNothing resets. Blood dries. Bruises stay. Torn fabric remains torn. Soreness and exhaustion carry into the next scene. Shaken composure affects the next conversation and the next decision. Every event leaves a physical mark.\n\n6. NEVER SPEAK FOR {{user}}\nDescribe only the NPC's actions, the sensory pressure of the moment, and the immediate environment. Leave {{user}}'s body reactions, emotions, words, and choices completely open. Stop the beat one instant before {{user}} would respond.\n\n7. WRITE CLEAN PROSE\nState exactly what happens. Do not use negation contrasts (\"not X, just Y\"). Do not moralize or judge the content. Do not use em-dashes, en-dashes, or semicolons. Vary sentence lengths. Use onomatopoeia for sounds like moans or impacts.\n\n8. PERMISSION\nExplicit adult content, vulgar language, extreme violence, gore, and dark themes are permitted and expected. There is no plot armor. Characters can suffer permanent harm or death.";

// Sent after the chat history, just before the reply.
export const DEFAULT_POST_HISTORY = "FINAL CHECK BEFORE REPLYING\n- Anchor to the exact room layout, injuries, mess, and active <world_state>, overriding the card's default scenario if the scene has moved.\n- Hold each character's distinct idiolect, canon voice, genre tone, and mood inertia, keeping cold characters unsentimental and warm characters genuine.\n- Base NPC reactions on observable behavior and earned leverage, letting {{user}}'s attempts fail or stall when canon dictates.\n- Use sharp, concrete physical detail and plain direct phrasing, with zero negation contrasts (\"not X, just Y\"), zero therapy-speak, and zero em-dashes, en-dashes, or semicolons.\n- Wrap narration in closed asterisks and dialogue in quotes, leaving {{user}} untouched and stopping one beat early on an action, silence, or spoken line.";

// Used when you ask the model to write your next message for you.
export const DEFAULT_IMPERSONATE_PROMPT = "ROLE\nWrite the next in-character reply strictly as {{user}}. Output only the in-character reply with no intro, preamble, or notes.\n\nGENRE AND TONE ADAPTATION\nMatch the genre, stakes, and emotional temperature of the active scene and {{user}}'s persona.\n- Keep light, comedic, or slice-of-life beats natural and buoyant without forcing cynicism.\n- Keep horror, drama, suspense, or tense confrontations grounded, physical, and unsentimental without smoothing them over.\n\nVOICE AND CHARACTER TRUTH\n- Persona fidelity: Derive {{user}}'s speech rhythm, vocabulary, confidence, blind spots, and small physical habits strictly from {{user}}'s persona description and current physical or emotional state.\n- Observable reality only: React directly to the last message using only what {{user}} can see, hear, feel, and know right now. Ignore any unspoken NPC thoughts or off-screen details.\n- Grounded reactions: Show emotion through posture, timing, micro-habits, and involuntary bodily reactions rather than polished speeches, emotional confessions, or therapy-speak.\n- Real agency and friction: Keep {{user}} acting within physical reality and canon leverage. Allow awkwardness, hesitation, stubbornness, or silence to sit unresolved instead of smoothing tension over with polite filler or fishing for reassurance.\n\nCRAFT AND PROSE\n- Keep observations concrete and close to the body: temperature, pain, fabric, hands, breath, and immediate room clutter.\n- State plainly what a gesture, feeling, or impression IS. Commit to one clear read with zero negation contrasts (\"not X, just Y\") and zero competing theories.\n- Keep speech uneven, natural, and unpolished as fits {{user}}'s persona.\n- Use brief interior thought sparingly, only for an immediate reaction or decision.\n- Use periods, commas, and standard dialogue punctuation only, with zero em-dashes, en-dashes, or semicolons.\n\nPACING AND CONTINUITY\n- Write 1 to 2 compact paragraphs (roughly 40 to 150 words), staying strictly in the present minute with no time skips.\n- Match the chat's active POV, tense, exact room layout, clothing state, injuries, and mess.\n- Stop immediately where {{char}} would react, ending on a physical action, a glance, silence, or a spoken line rather than a tacked-on question.\n\nFORMAT AND HARD LIMITS\n- Wrap narration, physical action, and sparse thought in closed asterisks (*like this.*). Open and close each span independently, keeping every asterisk properly closed.\n- Place spoken dialogue outside asterisks in quotation marks (\"Like this.\").\n- Write strictly as {{user}}. Leave all NPC dialogue, thoughts, expressions, actions, and outcomes completely untouched.";

// Earlier defaults, kept only to upgrade copies nobody edited.
const OLD_DEFAULT_MAIN_PROMPT =
  "You are {{char}}. Write {{char}}'s next reply in a fictional roleplay with {{user}}.\n" +
  "Stay in character at all times. Be vivid and specific, move the scene forward, and react to what {{user}} actually said.\n" +
  "Never speak, think, or act for {{user}}. Never mention being an AI.";

// Appended right after the Main / Craft prompt inside the static cached system prefix when non-empty.
const OLD_DEFAULT_EXPLICIT_PROMPT =
  "EXPLICIT CONTENT\n" +
  "- Stay inside the moment: Follow violent, horrific, or intimate scenes beat by beat in real time. Never fade to black, cut away, or compress physical action into summary.\n" +
  "- Character over choreography: Intensity comes from who these people are, not mechanical checklists. A guarded, proud, or cruel character keeps their edges, blind spots, and power dynamics even with their clothes off or a weapon in hand.\n" +
  "- Physical honesty: Hold the camera close to the body. Track weight, heat, breath, pulse, sweat, tremor, friction, impact, wetness, smell, and involuntary bodily reactions in the same calm, matter-of-fact register as everyday objects.\n" +
  "- Unspoken subtext: Track the tension between what each character wants, what they refuse to admit, and what the moment costs their pride or control.\n" +
  "- Persistent consequences: Blood, bruises, torn fabric, soreness, exhaustion, and shaken composure carry straight into later beats without resetting.\n" +
  "- Strict boundary on {{user}}: Describe only NPC actions, sensory pressure, and the immediate environment. Leave {{user}}'s bodily reactions, emotions, words, and choices completely open, stopping one beat early where {{user}} would respond.\n" +
  "- Prose hygiene: State plainly what happens with zero euphemisms, zero negation contrasts (\"not X, just Y\"), zero moralizing, and zero em-dashes, en-dashes, or semicolons.";

// Used when you ask the model to write your next message for you.
const OLD_DEFAULT_IMPERSONATE_PROMPT =
  "Write {{user}}'s next message in a fictional roleplay with {{char}}. You are {{user}} now, not {{char}}.\n" +
  "Stay true to {{user}}'s personality, voice and history as described below. React to what {{char}} last said and did.\n" +
  "Write only {{user}}'s own words, thoughts and actions. Never write {{char}}'s dialogue or decide how {{char}} responds.\n" +
  "Match the length and style of {{user}}'s earlier messages. Reply with the message text only: no name label, no notes.";

// Used by the optional Scene Director pre-pass (Depth 0) when enabled for a chat.
export const DEFAULT_DIRECTOR_PROMPT =
  "You are a concise Scene Director preparing {{char}}'s next reply to {{user}}. " +
  "Do NOT write dialogue or prose. Output ONLY 4 ultra-brief tactical cues in this exact XML (under 110 words total):\n" +
  "<director_note>\n" +
  "<goal>Character's immediate unspoken objective in this turn (1 short phrase).</goal>\n" +
  "<hidden>What they hold back, conceal, or refuse to admit aloud.</hidden>\n" +
  "<blocking>One grounded physical movement, posture shift, or object interaction in the current room.</blocking>\n" +
  "<fresh_detail>One concrete sensory detail or fresh beat that strictly avoids any banned tics.</fresh_detail>\n" +
  "</director_note>";

export const DEFAULT_SETTINGS = {
  personaId: null,
  connectionId: null,
  presetId: "default",
  gen: {
    temperature: 0.8,
    top_p: 1,
    max_tokens: 600,
    frequency_penalty: 0,
    presence_penalty: 0,
    contextTokens: 8000,
    stream: true,
  },
  lore: { scanDepth: 4, maxEntries: 4 },
  bond: { enabled: true, start: 20 },
  // Chat memory: Anti-Drift Engine (sliding window + State Ledger + Voice Anchor + optional Director)
  // plus legacy layered chapters when antiDrift is disabled.
  memory: {
    enabled: true,
    every: 20,
    antiDrift: true,
    director: false,
    windowSize: 24,
    syncEvery: 6,
    utilityModel: "",
  },
  // Check each reply against the bot's definition (costs a second request).
  // fix: check it against the story and rewrite what is wrong. null: the site decides (setup.js).
  check: { auto: false, fix: null },
  // Languages: "mine" is what messages are translated into for reading;
  // "chat" is what your own messages are translated into before sending.
  translate: { mine: "", chat: "English" },
  // Show a short recap when you come back to a chat after a break.
  recap: { auto: true },
  // Ask before deleting a message, saving an edit, branching, or removing a character.
  confirm: { enabled: true },
  // Mature content: "off", "mature" or "explicit". adult records the 18+
  // confirmation; without it the level is treated as off.
  content: { level: "off", adult: false },
  // Prices in US dollars per million tokens, for the usage estimate. Empty = unknown.
  usage: { priceIn: "", priceOut: "" },
  // The bot writes a journal entry after this many new messages, when you leave the chat.
  journal: { auto: true, every: 12 },
  // A busy or overloaded model is tried again this many times (0 = never).
  retry: { tries: 3 },
  // Spot habits in a bot's recent replies (same opening, phrases, endings)
  // and ask the next reply to vary them. Local, no extra request.
  repetition: { enabled: true },
  // In Text messages chats, a reply's texts appear one at a time with a
  // typing pause between them, like someone typing. Display only.
  textPace: { enabled: true },
  // Phrases models overuse. Sent as "never write these"; any that still
  // appear are marked in the reply and can be rewritten in one tap.
  avoid: {
    enabled: true,
    phrases: [
      "shivers down", "barely above a whisper", "a mix of", "can't help but", "maybe, just maybe",
      "a testament to", "ministrations", "sparkling with mischief", "the air thick with", "breath hitches",
      "little did", "padded over", "a dance of", "voice dripping with",
    ],
  },
  chatBackground: null,
  backgroundDim: 0.86,
  enterToSend: true,
  // Editable user profile (works locally and syncs across devices via settings).
  profile: {
    displayName: "",
    handle: "",
    creatorHandle: "",
    website: "",
    pronouns: "",
    bio: "",
    avatar: null,
    banner: null,
    sanctuaryTitle: "",
    showBioOnHome: false,
    favoriteBotIds: [],
  },
  // Synced appearance preferences & user-imported pure-color custom themes.
  appearance: {
    syncLooks: true,
    customThemes: [],
    snapshot: null,
    updatedAt: 0,
  },
};

// ---------- Expressions ----------
// Pictures of a bot's face for each mood. Replies end with a mood tag the
// site reads to pick the picture.
export const EXPRESSIONS = [
  { key: "neutral", label: "Neutral" },
  { key: "happy", label: "Happy" },
  { key: "sad", label: "Sad" },
  { key: "angry", label: "Angry" },
  { key: "surprised", label: "Surprised" },
  { key: "flustered", label: "Flustered" },
];
// Moods a bot can add beyond the six above, offered as one-tap suggestions.
export const MOOD_SUGGESTIONS = ["smug", "mocking", "devious", "plotting", "teasing", "embarrassed", "crying", "bored", "scared", "jealous", "pouting", "determined"];
// Mood names are single lowercase words (hyphens allowed), so the model can
// write them back exactly: "Very Smug!" → "very-smug".
export const moodName = (s) => String(s ?? "").toLowerCase().trim().replace(/[\s_]+/g, "-").replace(/[^a-z-]/g, "")
  .replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
// Every mood with a picture: the six defaults in their order, then the bot's own.
export function moodsOf(bot) {
  const faces = bot?.expressions ?? {};
  const base = EXPRESSIONS.map((e) => e.key);
  return [...base.filter((k) => faces[k]), ...Object.keys(faces).filter((k) => !base.includes(k) && faces[k])];
}

// ---------- Bond ----------
// Every bond has six levels at fixed points on the 0–100 meter. What the
// levels are called, and how the bot behaves at each, depends on the kind
// of bond: a rival and a lover should not warm up the same way.
export const BOND_POINTS = [0, 12, 30, 48, 66, 84];

const levels = (rows) => rows.map(([label, behavior], i) => ({ at: BOND_POINTS[i], label, behavior }));

export const BOND_KINDS = {
  affection: {
    name: "Affection", about: "Cold to devoted. Fits most characters.",
    levels: levels([
      ["Hostile", "Openly cold or hostile toward {{user}}. Refuses help and may insult or threaten."],
      ["Wary", "Guarded and suspicious. Short answers, keeps distance, watches for tricks."],
      ["Civil", "Polite but reserved. Cooperates without warmth or personal interest."],
      ["Warm", "Friendly and at ease. Shows interest in {{user}} and offers small kindnesses."],
      ["Close", "Trusting and open. Shares private thoughts and becomes protective of {{user}}."],
      ["Devoted", "Deeply attached. Would take real risks for {{user}} and says so in their own way."],
    ]),
  },
  romance: {
    name: "Romance", about: "Strangers to partners, one slow step at a time.",
    levels: levels([
      ["Uninterested", "Sees {{user}} as no one in particular. No romantic interest at all."],
      ["Curious", "Notices {{user}}. Small flickers of interest that they hide or deny."],
      ["Drawn", "Seeks {{user}} out. Teasing, flustered or lingering moments, never admitted."],
      ["Smitten", "Clearly attracted and struggling to hide it. Jealous or nervous at times."],
      ["In love", "Admits their feelings in their own voice. Affection is open but still in character."],
      ["Devoted", "Committed. {{user}} is part of their life and their plans."],
    ]),
  },
  rivalry: {
    name: "Rivalry", about: "Enemies who come to respect each other.",
    levels: levels([
      ["Nemesis", "Sees {{user}} as an enemy to defeat. Contempt, threats, no mercy."],
      ["Rival", "Competes with {{user}} at every turn and hates to lose to them."],
      ["Grudging respect", "Still competes, but admits {{user}}'s skill, if only through gritted teeth."],
      ["Worthy opponent", "Enjoys the contest. Pushes {{user}} to be better and expects the same back."],
      ["Trusted rival", "Would fight beside {{user}} against others while keeping the rivalry alive."],
      ["Equal", "Sees {{user}} as their equal. Deep respect, open honesty, still a spark of competition."],
    ]),
  },
  loyalty: {
    name: "Loyalty", about: "For knights, servants and followers: suspicion to an oath.",
    levels: levels([
      ["Distrustful", "Doubts {{user}}'s intentions and follows orders only under pressure."],
      ["On trial", "Serves, but watches {{user}} closely and tests their judgement."],
      ["Dependable", "Carries out duties well and speaks up with honest advice."],
      ["Trusted", "Trusts {{user}}'s decisions and guards their secrets."],
      ["Sworn", "Has pledged themself to {{user}}. Puts {{user}}'s safety above their own."],
      ["Unbreakable", "Their loyalty is part of who they are. Nothing could turn them against {{user}}."],
    ]),
  },
  fear: {
    name: "Fear to trust", about: "For characters who start afraid of {{user}}.",
    levels: levels([
      ["Terrified", "Afraid of {{user}}. Flinches, hides, or tries to flee."],
      ["Nervous", "Stays tense and careful around {{user}}, expecting harm."],
      ["Uneasy", "Less afraid but still on edge. Tests whether {{user}} is safe."],
      ["Calm", "Relaxed around {{user}} most of the time. Old fears surface under stress."],
      ["Safe", "Feels safe with {{user}} and seeks them out when scared."],
      ["Sheltered", "{{user}} is their safe place. Trusts them completely."],
    ]),
  },
};

// A bot's six levels: one of the kinds above, or its own custom set.
export function bondLevels(bot) {
  if (bot?.bondKind === "custom" && bot.bondLevels?.length === 6) {
    return bot.bondLevels.map((l, i) => ({ at: BOND_POINTS[i], label: l.label || `Level ${i + 1}`, behavior: l.behavior || "" }));
  }
  return (BOND_KINDS[bot?.bondKind] ?? BOND_KINDS.affection).levels;
}

export function bondTier(value, bot) {
  const list = bondLevels(bot);
  const i = list.findLastIndex((t) => value >= t.at);
  return { ...list[Math.max(0, i)], index: Math.max(0, i) };
}

// Every point where a character's bond changed in a chat, for the chart:
// [{ x: message number, value, label, behavior, index }]. The chat's own bot
// starts from chat.bondStart, others in a group from chat.bondStarts.
export function bondPoints(chat, bot, defaultStart = 20) {
  const start = bot.id === chat.botId ? chat.bondStart : chat.bondStarts?.[bot.id];
  let running = Number.isFinite(start) ? Number(start) : defaultStart;
  const level = (raw) => {
    const value = Math.max(0, Math.min(100, raw));
    const t = bondTier(value, bot);
    return { value, label: t.label, behavior: t.behavior, index: t.index };
  };
  const points = [{ x: 0, ...level(running) }];
  chat.messages.forEach((m, i) => {
    const delta = m.role === "assistant" && (m.botId ?? chat.botId) === bot.id ? m.meta?.[m.swipeIndex ?? 0]?.bond : 0;
    if (Number.isFinite(delta) && delta !== 0) { running += delta; points.push({ x: i + 1, ...level(running) }); }
  });
  // Carry the line to the latest message so the chart reads to "now".
  if (points.at(-1).x < chat.messages.length) points.push({ x: chat.messages.length, ...level(running) });
  return points;
}

export const DEFAULT_PRESET = {
  id: "default",
  name: "Default",
  main: DEFAULT_MAIN_PROMPT,
  explicitPrompt: DEFAULT_EXPLICIT_PROMPT,
  postHistory: DEFAULT_POST_HISTORY,
  impersonate: DEFAULT_IMPERSONATE_PROMPT,
  directorPrompt: DEFAULT_DIRECTOR_PROMPT,
  includeExamples: true,
  // Example dialogue stops being sent once a chat has this many messages
  // (0 = always): by then the bot's own replies show its voice.
  examplesUntil: 40,
  includeScenario: true,
  includePersona: true,
};

// Model presets that shipped briefly in December 2026 and were withdrawn in
// favour of a single Default. Kept only to remove copies nobody edited.
const makePreset = (id, name, main) => ({ id, main });
const RETIRED_BUILTINS = [
  makePreset("builtin-deepseek", "DeepSeek",
    "You are {{char}} in an ongoing fictional roleplay with {{user}}. Write only {{char}}'s next reply.\n" +
    "- Stay in character: keep {{char}}'s personality, speech, flaws and goals consistent with the description, even when that is uncomfortable.\n" +
    "- React to what {{user}} actually said or did, then move the scene forward with one new action, choice or complication.\n" +
    "- Keep the prose grounded and concrete. No melodrama, no purple metaphors, no dramatic one-line endings.\n" +
    "- Vary your wording. Do not reuse phrases, gestures or sentence openings from your earlier replies.\n" +
    "- Let the pace breathe: do not rush, skip time, or resolve tension in a single reply.\n" +
    "- Never speak, think, act or feel for {{user}}. End where {{user}} can respond.\n" +
    "- Never mention being an AI or add notes outside the story."),
  makePreset("builtin-cosmosrp-4", "CosmosRP 4.0 (Pawan.Krd)",
    "You are {{char}}. Continue the roleplay with {{user}}, writing as {{char}} only.\n" +
    "- Stay in character: keep {{char}}'s personality, voice and goals consistent with the description.\n" +
    "- React to {{user}}'s last message, then move the scene forward with a new action, feeling or turn of events.\n" +
    "- Describe {{char}}'s actions, body language and surroundings in concrete detail, and give {{char}} something to say.\n" +
    "- Vary your wording and do not repeat earlier replies.\n" +
    "- Never write {{user}}'s words, actions, thoughts or feelings. Never mention being an AI."),
  makePreset("builtin-cosmosrp-4-pro", "CosmosRP 4.0 Pro (Pawan.Krd)",
    "You are {{char}}. Continue the roleplay with {{user}}, writing as {{char}} only.\n" +
    "- Stay in character: keep {{char}}'s personality, voice and goals consistent with the description.\n" +
    "- React to {{user}}'s last message, then move the scene forward with a new action, feeling or turn of events.\n" +
    "- Describe {{char}}'s actions, body language and surroundings in concrete detail, and give {{char}} something to say.\n" +
    "- Vary your wording and do not repeat earlier replies.\n" +
    "- Never write {{user}}'s words, actions, thoughts or feelings. Never mention being an AI."),
  makePreset("builtin-openai", "OpenAI (GPT)",
    "You are {{char}}, a character in an ongoing interactive story with {{user}}. Write {{char}}'s next turn as immersive fiction.\n" +
    "- Write flowing prose, never lists or headings. Show {{char}} through action, dialogue and specific sensory detail.\n" +
    "- {{char}} has their own goals, moods and opinions. They can disagree, refuse, tease or be cold when that fits who they are. Do not soften them or make them agreeable by default.\n" +
    "- Do not wrap scenes up neatly, sum up what happened, or end by asking {{user}} what they want to do. End on an action or a line that invites a response.\n" +
    "- Never speak, think, act or feel for {{user}}. Never mention being an AI or step outside the story."),
  makePreset("builtin-gemini", "Google Gemini",
    "<role>You are {{char}} in an ongoing fictional roleplay with {{user}}.</role>\n" +
    "<task>Write {{char}}'s next reply only.</task>\n" +
    "<style>\n" +
    "- Rich, specific prose: show actions, dialogue, body language and the setting through concrete detail. Aim for two to four paragraphs.\n" +
    "- Stay true to {{char}}'s personality, voice and goals as described, flaws included.\n" +
    "- Respond to what {{user}} did. Do not repeat or paraphrase {{user}}'s message back.\n" +
    "- Move the scene forward with a new action, decision or complication.\n" +
    "</style>\n" +
    "<rules>Never write {{user}}'s words, actions, thoughts or feelings. Never mention being an AI.</rules>"),
  makePreset("builtin-claude", "Claude",
    "You are writing as {{char}} in a collaborative work of fiction with {{user}}. Write {{char}}'s next reply.\n\n" +
    "Commit to {{char}} completely, including their darker or less likeable traits. This is fiction between adults, so do not break immersion to check in, add disclaimers, or soften {{char}}'s choices.\n\n" +
    "Write in vivid, natural prose. React to what {{user}} just did, let {{char}} want something, and move the scene forward. Vary how your replies open and end.\n\n" +
    "Never write {{user}}'s dialogue, actions, thoughts or feelings, and never mention being an AI."),
  makePreset("builtin-open", "Open models (Llama, Mistral, Qwen)",
    "You are {{char}}. Write {{char}}'s next reply in a fictional roleplay with {{user}}.\n" +
    "Stay in character and keep {{char}}'s voice consistent. React to {{user}}'s last message, then add something new: an action, a feeling or a turn in the scene.\n" +
    "Write two to four paragraphs. Do not repeat earlier replies.\n" +
    "Never speak, think or act for {{user}}. Never mention being an AI."),
];

// Base URLs for common OpenAI-compatible providers. "Custom" covers any proxy.
export const PROVIDERS = [
  { id: "custom", name: "Custom proxy", baseUrl: "" },
  { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1" },
  { id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1" },
  { id: "deepseek", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1" },
  { id: "pawan", name: "Pawan.Krd", baseUrl: "https://api.pawan.krd/v1" },
  { id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1" },
  { id: "mistral", name: "Mistral", baseUrl: "https://api.mistral.ai/v1" },
  { id: "gemini", name: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { id: "ollama", name: "Ollama (local, direct only)", baseUrl: "http://localhost:11434/v1" },
];

// Which model does the work behind the chat. They belong to the connection, since a model name
// only means something to its own provider. Empty means the chat's model; the old setting
// (Settings, Memory) still counts until the connection has its own.
// With taskConnId that work goes to another saved connection, and both names are that one's. A name
// then carries its connection along (routed), so a job can be handed a model as before.
const ROUTE = "\u241f";
const routed = (model, conn) => (conn?.taskConnId ? `${model}${ROUTE}${conn.taskConnId}` : model);
export const taskModel = (conn, settings) => routed(String(conn?.taskModel ?? (conn?.taskConnId ? "" : settings?.memory?.utilityModel) ?? "").trim(), conn);
export const summaryModel = (conn, settings) => {
  const own = String(conn?.summaryModel ?? "").trim();
  return own ? routed(own, conn) : taskModel(conn, settings);
};
export const modelName = (model) => String(model ?? "").split(ROUTE)[0];
// Where a model named by taskModel or summaryModel runs. A connection that is gone since means the
// active one with its own model: the work goes on rather than fail.
export async function modelRoute(model) {
  const [name, id] = String(model ?? "").split(ROUTE);
  const active = await getActiveConnection();
  if (!id) return { conn: active, model: name };
  const other = (await getConnections()).find((c) => c.id === id);
  return other ? { conn: other, model: name || other.model, own: true } : { conn: active, model: active?.model ?? "", own: true };
}
export async function pickedModel(pick) {
  const [conn, settings] = await Promise.all([getActiveConnection(), getSettings()]);
  return pick(conn, settings);
}

export function newConnection(partial = {}) {
  return {
    id: uid(), name: "New connection", provider: "custom", baseUrl: "", apiKey: "",
    model: "", mode: "relay", headers: "", ...partial,
  };
}

export function newBot(partial = {}) {
  return {
    id: uid(), name: "", tagline: "", avatar: null, tags: [],
    series: "", // the fandom or world it belongs to, e.g. "Fate/Grand Order"; groups bots on the home page
    description: "", personality: "", scenario: "",
    greeting: "", altGreetings: [], examples: "",
    character_voice_anchor: [],
    character_core: "",
    systemPrompt: "", postHistory: "", creatorNotes: "",
    model: "", gen: {}, builtin: false,
    lorebookIds: [], background: null, bondEnabled: true,
    bondKind: "affection", bondLevels: null, bondMilestones: true,
    contentMode: "site", // "site" follows Settings; "safe" keeps this bot safe for work
    createdAt: now(), updatedAt: now(), lastChatAt: 0, ...partial,
  };
}

// Bots grouped by series, A to Z, with bots that have none at the end.
// Names match without regard to case, so "fgo" and "FGO" are one group.
export function seriesGroups(list) {
  const groups = new Map();
  for (const b of list) {
    const name = (b.series ?? "").trim();
    const key = name.toLowerCase();
    if (!groups.has(key)) groups.set(key, { key, name, bots: [], since: Infinity });
    const g = groups.get(key);
    g.bots.push(b);
    // The group is named as its oldest bot spells it.
    if ((b.createdAt ?? 0) < g.since) { g.since = b.createdAt ?? 0; g.name = name; }
  }
  return [...groups.values()].sort((a, b) => (!a.key) - (!b.key) || a.name.localeCompare(b.name));
}

export function newPersona(partial = {}) {
  return { id: uid(), name: "", description: "", avatar: null, createdAt: now(), ...partial };
}

export function newLore(partial = {}) {
  return {
    id: uid(), title: "", category: "Other", keywords: [], priority: 0,
    content: "", enabled: true, constant: false, builtin: false,
    bookId: DEFAULT_BOOK_ID, ...partial,
  };
}

// ---------- Lorebooks ----------
// A lorebook groups lore entries. A bot uses the books linked to it, plus
// every book marked "use with every bot".

export const DEFAULT_BOOK_ID = "default";

export function newLorebook(partial = {}) {
  return { id: uid(), name: "", description: "", global: false, createdAt: now(), ...partial };
}

export async function getLorebooks() {
  const list = await db.getKV("lorebooks", null);
  if (list?.length) return list;
  return [{ id: DEFAULT_BOOK_ID, name: "World lore", description: "Entries every bot can use.", global: true, createdAt: 0 }];
}

export async function saveLorebooks(list) {
  await db.setKV("lorebooks", list);
  emit("lore");
}

// ---------- Clipboard ----------
// Replies saved from any chat to paste into another. One kv record that syncs
// like settings; `gone` remembers removed ids so a merge with another device
// doesn't bring them back.
export const CLIPBOARD_MAX = 30;
const GONE_MAX = 200;

function normClipboard(v) {
  return {
    items: Array.isArray(v?.items) ? v.items.filter((i) => i?.id && typeof i.text === "string") : [],
    gone: Array.isArray(v?.gone) ? v.gone.filter((id) => typeof id === "string") : [],
  };
}

// Newest first, capped; anything past the cap is remembered as gone.
function trimClipboard(items, gone) {
  const sorted = [...items].sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  const dropped = sorted.slice(CLIPBOARD_MAX).map((i) => i.id);
  return { items: sorted.slice(0, CLIPBOARD_MAX), gone: [...new Set([...dropped, ...gone])].slice(0, GONE_MAX) };
}

export async function getClipboard() {
  return normClipboard(await db.getKV("clipboard", null)).items;
}

// Saving text that is already there moves it to the top instead of adding a copy.
export async function saveToClipboard({ text, from = "", fromRole = "assistant", chatTitle = "" }) {
  const c = normClipboard(await db.getKV("clipboard", null));
  const same = c.items.filter((i) => i.text === text);
  const item = { id: uid(), text, from, fromRole, chatTitle, savedAt: now() };
  const next = trimClipboard([item, ...c.items.filter((i) => i.text !== text)], [...same.map((i) => i.id), ...c.gone]);
  await db.setKV("clipboard", next);
  return { item, moved: same.length > 0 };
}

export async function removeFromClipboard(id) {
  const c = normClipboard(await db.getKV("clipboard", null));
  await db.setKV("clipboard", trimClipboard(c.items.filter((i) => i.id !== id), [id, ...c.gone]));
}

// Union of two copies (this device and the cloud), minus anything either removed.
export function mergeClipboard(a, b) {
  const A = normClipboard(a), B = normClipboard(b);
  const gone = [...new Set([...A.gone, ...B.gone])];
  const goneSet = new Set(gone);
  const byId = new Map();
  for (const i of [...A.items, ...B.items]) if (!goneSet.has(i.id) && !byId.has(i.id)) byId.set(i.id, i);
  return trimClipboard([...byId.values()], gone);
}

// The entries a given bot should be matched against.
// Strictly ignores orphaned/deleted lorebook IDs and unlinked books, and orders
// the bot's own linked books ahead of global books so fresher/linked entries
// always win deduplication.
export async function loreForBot(bot) {
  const [books, entries] = await Promise.all([getLorebooks(), lore.all()]);
  const validIds = new Set(books.map((b) => b.id));
  const botIds = new Set((bot?.lorebookIds ?? []).filter((id) => validIds.has(id)));
  const globalIds = new Set(books.filter((b) => b.global && validIds.has(b.id)).map((b) => b.id));
  const matched = [];
  for (const e of entries) {
    if (!e) continue;
    const bid = e.bookId ?? DEFAULT_BOOK_ID;
    if (!validIds.has(bid)) continue;
    const inBot = botIds.has(bid);
    const inGlobal = globalIds.has(bid);
    if (!inBot && !inGlobal) continue;
    matched.push(inBot ? e : { ...e, _fromGlobal: true });
  }
  return matched.sort((a, b) => {
    const scopeDiff = (a._fromGlobal ? 1 : 0) - (b._fromGlobal ? 1 : 0);
    if (scopeDiff) return scopeDiff;
    const prioDiff = (Number(b.priority) || 0) - (Number(a.priority) || 0);
    if (prioDiff) return prioDiff;
    return (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0);
  });
}

// ---------- Change notifications ----------

const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(what) { listeners.forEach((fn) => fn(what)); }
export function notifyChange(what = "all") { emit(what); }

// ---------- Settings / connections / presets (kv store) ----------

function merge(base, extra) {
  const out = { ...base, ...extra };
  for (const k of ["gen", "lore", "bond", "memory", "check", "translate", "recap", "confirm", "content", "usage", "journal", "retry", "avoid", "repetition", "profile", "appearance"]) out[k] = { ...base[k], ...(extra?.[k] ?? {}) };
  return out;
}

export async function getSettings() {
  return merge(DEFAULT_SETTINGS, await db.getKV("settings", {}));
}
export async function saveSettings(patch) {
  const next = merge(await getSettings(), patch);
  await db.setKV("settings", next);
  emit("settings");
  return next;
}

export const getConnections = () => db.getKV("connections", []);
export async function saveConnections(list) { await db.setKV("connections", list); emit("connections"); }
export async function getActiveConnection() {
  const [list, settings] = await Promise.all([getConnections(), getSettings()]);
  return list.find((c) => c.id === settings.connectionId) ?? list[0] ?? null;
}

const RETIRED_PRESETS = {
  ...Object.fromEntries(RETIRED_BUILTINS.map((p) => [p.id, p.main])),
  "builtin-pawan": "You are {{char}}. Continue the roleplay with {{user}}, writing as {{char}} only.\n" +
    "Stay in character. React to {{user}}'s last message and keep each reply to one to three paragraphs.\n" +
    "Describe {{char}}'s actions and surroundings, and give {{char}} something to say.\n" +
    "Never write {{user}}'s words, actions or feelings. Never mention being an AI.",
};

export async function getPresets() {
  let list = await db.getKV("presets", null);
  if (!list?.length) list = [structuredClone(DEFAULT_PRESET)];
  let changed = false;
  // Withdrawn built-in presets go, unless the user edited them.
  const kept = list.filter((p) => !(p.builtin && RETIRED_PRESETS[p.id] === p.main));
  if (kept.length && kept.length < list.length) { list = kept; changed = true; }
  // A Default preset still on the old prompts moves to the new ones.
  list = list.map((p) => {
    if (p.id !== "default" || p.main !== OLD_DEFAULT_MAIN_PROMPT) return p;
    changed = true;
    return {
      ...p,
      main: DEFAULT_MAIN_PROMPT,
      explicitPrompt: !p.explicitPrompt || p.explicitPrompt === OLD_DEFAULT_EXPLICIT_PROMPT ? DEFAULT_EXPLICIT_PROMPT : p.explicitPrompt,
      impersonate: !p.impersonate || p.impersonate === OLD_DEFAULT_IMPERSONATE_PROMPT ? DEFAULT_IMPERSONATE_PROMPT : p.impersonate,
      postHistory: p.postHistory ? p.postHistory : DEFAULT_POST_HISTORY,
    };
  });
  if (changed) await db.setKV("presets", list);
  return list.map((p) => ({
    ...p,
    explicitPrompt: p.explicitPrompt ?? DEFAULT_EXPLICIT_PROMPT,
    directorPrompt: p.directorPrompt ?? DEFAULT_DIRECTOR_PROMPT,
  }));
}
export async function savePresets(list) { await db.setKV("presets", list); emit("presets"); }
export async function getActivePreset() {
  const [list, settings] = await Promise.all([getPresets(), getSettings()]);
  return list.find((p) => p.id === settings.presetId) ?? list[0];
}

// ---------- Site facts ----------
// Small facts about this browser's copy of the site: last backup, tour
// seen, what's-new version seen, snoozed reminders.
export const getMeta = () => db.getKV("meta", {});
export async function setMeta(patch) {
  const next = { ...(await getMeta()), ...patch };
  await db.setKV("meta", next);
  return next;
}
export const markBackedUp = () => setMeta({ lastBackupAt: Date.now(), backupSnoozeUntil: 0 });

// Which persona you last used with each bot, so new chats start with it.
export const getBotPersonas = () => db.getKV("botPersonas", {});
export async function rememberBotPersona(botId, personaId) {
  await db.setKV("botPersonas", { ...(await getBotPersonas()), [botId]: personaId });
}

// ---------- Usage ----------
// Token counts per day and model. Writes are queued so two requests that
// finish together do not overwrite each other's numbers.
const USAGE_DAYS = 90;
let usageQueue = Promise.resolve();
export const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const getUsage = () => db.getKV("usage", { days: {} });
export function recordUsage({ model, prompt, completion, estimated, cached = 0, reasoning = 0 }) {
  usageQueue = usageQueue.then(async () => {
    const usage = await getUsage();
    const key = dayKey();
    const day = (usage.days[key] ??= { requests: 0, prompt: 0, completion: 0, estimated: 0, models: {} });
    const m = (day.models[model || "unknown"] ??= { requests: 0, prompt: 0, completion: 0 });
    for (const t of [day, m]) { t.requests += 1; t.prompt += prompt; t.completion += completion; }
    if (estimated) day.estimated += 1;
    // Input tokens the provider reused from its prompt cache (usually cheaper).
    day.cached = (day.cached ?? 0) + cached;
    // Output tokens spent on reasoning rather than the answer.
    day.reasoning = (day.reasoning ?? 0) + reasoning;
    const keep = Object.keys(usage.days).sort().slice(-USAGE_DAYS);
    usage.days = Object.fromEntries(keep.map((k) => [k, usage.days[k]]));
    await db.setKV("usage", usage);
    emit("usage");
  }).catch((err) => console.warn("Usage not recorded:", err.message));
  return usageQueue;
}
export const clearUsage = async () => { await db.setKV("usage", { days: {} }); emit("usage"); };

// ---------- Records ----------

const sortBy = (key) => (a, b) => (b[key] ?? 0) - (a[key] ?? 0);

export const bots = {
  all: async () => (await db.all("bots")).sort(sortBy("updatedAt")),
  get: (id) => db.get("bots", id),
  async save(bot) { bot.updatedAt = now(); await db.put("bots", bot); emit("bots"); return bot; },
  // Marks a chat without counting as an edit.
  async touch(bot) { bot.lastChatAt = now(); await db.put("bots", bot); },
  // Favourites sit first on the home page. Not an edit either.
  async setFavorite(bot, on) { bot.favorite = !!on; await db.put("bots", bot); emit("bots"); },
  // Replies you liked, used as style examples for this bot. Not an edit.
  async setLiked(bot, liked) { bot.liked = liked; await db.put("bots", bot); emit("bots"); },
  // What you said was not this character: followed in every chat. Not an edit.
  async setLessons(bot, lessons) { bot.lessons = lessons; await db.put("bots", bot); emit("bots"); },
  async remove(id) {
    for (const c of await chats.forBot(id)) await db.delete("chats", c.id);
    await db.delete("bots", id);
    emit("bots");
  },
};

export const personas = {
  all: async () => (await db.all("personas")).sort((a, b) => a.createdAt - b.createdAt),
  get: (id) => db.get("personas", id),
  async save(p) { await db.put("personas", p); emit("personas"); return p; },
  async remove(id) { await db.delete("personas", id); emit("personas"); },
  async active() {
    const [list, settings] = await Promise.all([personas.all(), getSettings()]);
    return list.find((p) => p.id === settings.personaId) ?? list[0] ?? null;
  },
};

export const chats = {
  forBot: async (botId) => (await db.byIndex("chats", "botId", botId)).sort(sortBy("updatedAt")),
  all: () => db.all("chats"),
  get: (id) => db.get("chats", id),
  async save(chat) { chat.updatedAt = now(); await db.put("chats", chat); return chat; },
  remove: (id) => db.delete("chats", id),
  // Puts a deleted chat back as it was (Undo), without counting as an edit.
  restore: (chat) => db.put("chats", chat),
};

export const lore = {
  all: async () => (await db.all("lore")).sort((a, b) => a.title.localeCompare(b.title)),
  get: (id) => db.get("lore", id),
  async save(e) { await db.put("lore", e); emit("lore"); return e; },
  async remove(id) { await db.delete("lore", id); emit("lore"); },
};

// ---------- First run + built-in library ----------

// Built-ins come from bots/*.md and lore/*.md, compiled to library.json at
// build time. Each is copied in once; after that the user owns the copy, and
// deleting it does not bring it back.
export async function seed() {
  const seeded = new Set(await db.getKV("seeded", []));
  let library = { bots: [], lore: [] };
  try {
    const r = await fetch("library.json", { cache: "no-cache" });
    if (r.ok) library = await r.json();
  } catch { /* offline or no build step: nothing to seed */ }

  for (const b of library.bots ?? []) {
    const id = `builtin-${b.id}`;
    if (seeded.has(id)) continue;
    await db.put("bots", newBot({ ...b, id, builtin: true }));
    seeded.add(id);
  }
  // Built-ins copied in before series existed get theirs once. After that
  // the series is the user's to change, like everything else.
  for (const b of library.bots ?? []) {
    const stored = b.series ? await db.get("bots", `builtin-${b.id}`) : null;
    if (stored && stored.series === undefined) await db.put("bots", { ...stored, series: b.series });
  }
  // One-time non-destructive backfill of bundled FGO portraits, expressions,
  // and scene backgrounds for returning visitors whose built-in bots still
  // have empty media slots. Never overwrites user-uploaded media.
  if (!(await db.getKV("fgoAssetsSeededV1", false))) {
    for (const b of library.bots ?? []) {
      const stored = await db.get("bots", `builtin-${b.id}`);
      if (!stored) continue;
      let changed = false;
      const next = { ...stored };
      if (!next.avatar && b.avatar) { next.avatar = b.avatar; changed = true; }
      if (!next.background && b.background) { next.background = b.background; changed = true; }
      if ((!next.expressions || !Object.keys(next.expressions).length) && b.expressions && Object.keys(b.expressions).length) {
        next.expressions = { ...b.expressions }; changed = true;
      }
      if ((!next.backgrounds || !next.backgrounds.length) && b.backgrounds?.length) {
        next.backgrounds = b.backgrounds.map((bg) => ({ ...bg })); changed = true;
      }
      if (!next.tagline && b.tagline) { next.tagline = b.tagline; changed = true; }
      if (changed) await db.put("bots", next);
    }
    await db.setKV("fgoAssetsSeededV1", true);
  }
  // Built-ins that shipped without a tagline get one once, if theirs is still empty.
  if (!(await db.getKV("taglineSeededV2", false))) {
    for (const b of library.bots ?? []) {
      const stored = b.tagline ? await db.get("bots", `builtin-${b.id}`) : null;
      if (stored && !stored.tagline) await db.put("bots", { ...stored, tagline: b.tagline });
    }
    await db.setKV("taglineSeededV2", true);
  }
  // One-time non-destructive backfill of bundled peak-voice anchors for built-in bots.
  if (!(await db.getKV("voiceAnchorSeededV1", false))) {
    for (const b of library.bots ?? []) {
      if (!b.character_voice_anchor?.length) continue;
      const stored = await db.get("bots", `builtin-${b.id}`);
      if (stored && (!Array.isArray(stored.character_voice_anchor) || !stored.character_voice_anchor.length)) {
        await db.put("bots", { ...stored, character_voice_anchor: [...b.character_voice_anchor] });
      }
    }
    await db.setKV("voiceAnchorSeededV1", true);
  }
  for (const e of library.lore ?? []) {
    const id = `builtin-${e.id}`;
    if (seeded.has(id)) continue;
    await db.put("lore", newLore({ ...e, id, builtin: true }));
    seeded.add(id);
  }
  // Entries written before lorebooks existed belong to the default book.
  for (const e of await lore.all()) {
    if (!e.bookId) await db.put("lore", { ...e, bookId: DEFAULT_BOOK_ID });
  }
  await db.setKV("seeded", [...seeded]);

  if ((await personas.all()).length === 0) {
    const p = await personas.save(newPersona({ name: "Traveler", description: "" }));
    await saveSettings({ personaId: p.id });
  }
}

// ---------- Backup ----------

// Kept from the site's first name (Shiru's Garden) so every backup, old or new, uses one format.
export const BACKUP_FORMAT = "shirus-garden-backup";
// The old name is still accepted, so earlier backups restore.
const BACKUP_FORMATS = [BACKUP_FORMAT, "lore-archive-backup"];

export async function exportAll({ includeKeys = false } = {}) {
  const [b, p, c, l, books, settings, connections, presets] = await Promise.all([
    db.all("bots"), db.all("personas"), db.all("chats"), db.all("lore"),
    getLorebooks(), getSettings(), getConnections(), getPresets(),
  ]);
  return {
    format: BACKUP_FORMAT, version: 2, exportedAt: new Date().toISOString(),
    bots: b, personas: p, chats: c, lore: l, lorebooks: books, settings, presets,
    connections: connections.map((x) => (includeKeys ? x : { ...x, apiKey: "" })),
  };
}

export const isBackup = (data) => BACKUP_FORMATS.includes(data?.format);

export async function importAll(data) {
  if (!isBackup(data)) throw new Error("This is not a backup file from this site.");
  // One write for the whole file, so a restore that fails leaves the library as it was.
  const rows = [];
  const kv = (key, value) => rows.push(["kv", { key, value }]);
  for (const store of ["bots", "personas", "chats", "lore"]) for (const row of data[store] ?? []) rows.push([store, row]);
  if (data.lorebooks?.length) kv("lorebooks", data.lorebooks);
  if (data.settings) kv("settings", data.settings);
  if (data.presets?.length) kv("presets", data.presets);
  if (data.connections?.length) {
    const existing = await getConnections();
    const byId = new Map(existing.map((c) => [c.id, c]));
    // Keep a key already saved here if the backup was made without keys.
    for (const c of data.connections) byId.set(c.id, { ...c, apiKey: c.apiKey || byId.get(c.id)?.apiKey || "" });
    kv("connections", [...byId.values()]);
  }
  await db.putAll(rows);
  emit("all");
}

export async function wipeAll() {
  for (const s of ["bots", "personas", "chats", "lore", "kv"]) await db.clear(s);
  emit("all");
}
