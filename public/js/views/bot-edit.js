import { bots, lore, newBot, newLorebook, getSettings, getLorebooks, saveLorebooks, loreForBot, BOND_KINDS, BOND_POINTS, bondLevels, EXPRESSIONS, MOOD_SUGGESTIONS, moodName } from "../store.js";
import { toCard, cardPng, importCardFile, importCardBytes } from "../card.js";
import { estimateTokens } from "../prompt.js";
import { SEASONS, paletteSwatchesHTML, setBotLook, validLook } from "../looks.js";
import { VISUALS } from "../ambience.js";
import { draftBot, sortDefinition, extractVoiceAnchorAI } from "../ai.js";
import { extractVoiceAnchor, normalizeVoiceAnchor } from "../memory.js";
import { openBackgroundGallery, openPortraitGallery } from "../fgo-assets.js";
import {
  $, $$, esc, icon, imagePicker, imagePickerHTML, avatarHTML, toast, confirmDialog, openDialog, cropImage,
  download, slug, parseTags, autosize, sliderHTML, wireSlider,
} from "../ui.js";

const CONTENT_NAMES = { off: "Off", mature: "Mature", explicit: "Explicit" };
const MAX_BACKGROUNDS = 8;

const TEXT_FIELDS = [
  { key: "description", label: "Definition", rows: "tall", required: true,
    hint: "Who they are, how they think, how they talk, and their rules. This is the core of the bot. Use <code>{{char}}</code> and <code>{{user}}</code>." },
  { key: "greeting", label: "First message", hint: "What they say to open a new chat. Leave empty to let the user speak first." },
  { key: "scenario", label: "Scenario", hint: "Where and when the chat starts, and the situation between you." },
  { key: "examples", label: "Example dialogue", rows: "tall", mono: true,
    hint: "Sample exchanges that show their voice. Start each with <code>&lt;START&gt;</code>, then lines like <code>{{user}}: …</code> and <code>{{char}}: …</code>." },
];

// What "Replace from a character card" can overwrite, in the order offered.
// `fields` are the bot keys each part covers; `has` says the card fills it.
const CARD_PARTS = [
  { key: "identity", label: "Name, tagline and tags", fields: ["name", "tagline", "tags", "series"],
    has: (c) => !!(c.tagline || c.tags.length) },
  { key: "description", label: "Definition and personality summary", fields: ["description", "personality"], tokens: true },
  { key: "scenario", label: "Scenario", fields: ["scenario"], tokens: true },
  { key: "greetings", label: "First message and alternate openings", fields: ["greeting", "altGreetings"],
    has: (c) => !!(c.greeting.trim() || c.altGreetings.length) },
  { key: "examples", label: "Example dialogue", fields: ["examples"], tokens: true },
  { key: "prompts", label: "System prompt and post-history overrides", fields: ["systemPrompt", "postHistory"] },
  { key: "creatorNotes", label: "Creator notes", fields: ["creatorNotes"] },
  { key: "avatar", label: "Picture", fields: ["avatar"], only: (c) => !!c.avatar },
  { key: "settings", label: "Model, generation, bond and mature content settings",
    fields: ["model", "gen", "bondKind", "bondLevels", "bondMilestones", "contentMode"], only: (c, r) => r.ownSettings },
];
const partHas = (p, c) => (p.has ? p.has(c) : p.fields.some((f) => String(c[f] ?? "").trim()));

export async function render(main, [id]) {
  const existing = id ? await bots.get(id) : null;
  if (id && !existing) {
    main.innerHTML = `<div class="wrap page"><div class="empty"><h1>Not found</h1>
      <p>That bot may have been deleted.</p><div class="actions"><a class="btn btn-primary" href="#/">Back to bots</a></div></div></div>`;
    return;
  }
  const bot = structuredClone(existing ?? newBot());
  bot.lorebookIds ??= [];
  bot.bondKind ??= "affection";
  bot.bondLevels ??= null;
  bot.bondMilestones ??= true;
  bot.contentMode ??= "site";
  bot.expressions ??= {};
  bot.series ??= "";
  bot.realTime ??= false;
  bot.thoughts ??= false;
  bot.trackerLines ??= [];
  bot.character_voice_anchor = normalizeVoiceAnchor(bot.character_voice_anchor ?? []);
  bot.look = validLook(bot.look);
  bot.ambience = bot.ambience?.visual && VISUALS.some((v) => v.key === bot.ambience.visual) ? { visual: bot.ambience.visual } : null;
  bot.backgrounds ??= [];
  const settings = await getSettings();
  // Series already in use come first; tags follow, since many people put the fandom in the tags.
  const others = (await bots.all()).filter((b) => b.id !== bot.id);
  const seriesNames = [...new Map(others.map((b) => (b.series ?? "").trim()).filter(Boolean).map((n) => [n.toLowerCase(), n])).values()];
  const tagNames = others.flatMap((b) => b.tags).filter((t) => !seriesNames.some((n) => n.toLowerCase() === t.toLowerCase()));
  const seriesSuggestions = [...seriesNames.sort((a, b) => a.localeCompare(b)), ...[...new Set(tagNames)].sort((a, b) => a.localeCompare(b))];
  const books = await getLorebooks();
  let saved = JSON.stringify(bot);
  const isNew = !existing;
  const pasting = isNew && /\?paste$/.test(location.hash);

  main.innerHTML = `
    <div class="wrap page">
      <div class="page-head">
        <div>
          <h1 id="title">${esc(bot.name || "Unnamed")}</h1>
        </div>
      </div>
      <form class="editor-layout" id="form" novalidate>
        <div class="form-grid">
          <div class="card">
            <details class="more" id="idea-box" ${isNew && !pasting ? "open" : ""}>
              <summary>Start from an idea</summary>
              <div class="form-grid">
                <p class="hint">Describe the character in a line or two. The model drafts the name, definition, scenario,
                  first message and example dialogue for you to edit. Nothing is saved until you press Save bot.</p>
                <div class="field">
                  <label for="idea">Idea</label>
                  <textarea id="idea" placeholder="A tired knight who guards a cursed library and hates visitors"></textarea>
                </div>
                <div class="actions">
                  <button class="btn btn-primary" type="button" id="draft">Draft the bot</button>
                  <span class="hint" id="draft-state" aria-live="polite"></span>
                </div>
              </div>
            </details>
            <details class="more" id="paste-box" ${pasting ? "open" : ""}>
              <summary>Paste a definition from another site</summary>
              <div class="form-grid">
                <p class="hint">For sites with no card download. Paste the character text you can see on its page.
                  Labelled text (Scenario:, First message:) is split as it is; otherwise the model sorts it into fields,
                  copying rather than rewriting. Nothing is saved until you press Save bot.</p>
                <div class="field">
                  <label for="paste">Character text</label>
                  <textarea id="paste" rows="6" placeholder="Name, description, scenario, first message, example dialogue…"></textarea>
                </div>
                <div class="actions">
                  <button class="btn btn-primary" type="button" id="paste-go">Sort into fields</button>
                  <span class="hint" id="paste-state" aria-live="polite"></span>
                </div>
              </div>
            </details>
            <details class="more" id="card-box">
              <summary>Replace from a character card</summary>
              <div class="form-grid">
                <p class="hint">Overwrite this bot with a PNG or JSON card, from Chub, SillyTavern or an export from here.
                  You choose which parts to replace. Chats, expressions and the chat background stay as they are.
                  Nothing is saved until you press Save bot.</p>
                <button type="button" class="drop-zone" id="card-drop">
                  ${icon("upload")}<span><strong>Choose a card file</strong><span class="drop-hint"> or drop it here</span></span>
                </button>
              </div>
            </details>
          </div>
          <div class="card">
            <h2 class="card-title">Identity</h2>
            <p class="lead">How the bot appears in your library and in chat.</p>
            <div class="form-grid">
              <div id="avatar">${imagePickerHTML("avatar-file", { label: "Upload picture" })}</div>
              <div class="archive-btn-row">
                <button type="button" class="btn btn-sm" id="avatar-archive">FGO portrait archive (12)</button>
              </div>
              <div class="form-row">
                <div class="field">
                  <label for="name">Name <span class="count">required</span></label>
                  <input type="text" id="name" value="${esc(bot.name)}" required autocomplete="off" aria-describedby="name-err">
                  <p class="error-text" id="name-err" role="alert" hidden>Give the bot a name.</p>
                </div>
                <div class="field">
                  <label for="series">Series</label>
                  <input type="text" id="series" value="${esc(bot.series)}" list="series-list" placeholder="Fate/Grand Order, Honkai: Star Rail…" autocomplete="off" aria-describedby="series-hint">
                  <datalist id="series-list">${seriesSuggestions.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
                  <p class="hint" id="series-hint">The fandom or world. Groups bots on the home page. Leave empty for an original character.</p>
                </div>
              </div>
              <div class="field">
                <label for="tags">Tags</label>
                <input type="text" id="tags" value="${esc(bot.tags.join(", "))}" placeholder="fantasy, royalty, slow-burn" autocomplete="off">
              </div>
              <div class="field">
                <label for="tagline">Tagline <span class="count" id="tagline-count"></span></label>
                <input type="text" id="tagline" value="${esc(bot.tagline)}" maxlength="140" placeholder="One line shown on the bot's card" autocomplete="off">
              </div>
            </div>
          </div>

          <div class="card">
            <h2 class="card-title">Expressions</h2>
            <p class="lead">Optional. Upload a face for each mood, and chats show the one that matches each reply.
              Leave any of them empty; the bot only uses the moods you fill in.</p>
            <div class="expr-grid" id="expr-grid"></div>
            <div class="expr-add">
              <div class="field"><label for="mood-new">Add a mood</label>
                <div class="input-group">
                  <input type="text" id="mood-new" placeholder="e.g. devious" maxlength="24" autocomplete="off" spellcheck="false" aria-describedby="mood-hint">
                  <button class="btn" type="button" id="mood-add">Add</button>
                </div>
                <p class="hint" id="mood-hint">One or two words. The bot picks from every mood that has a picture.</p>
              </div>
              <div class="chips" id="mood-suggest" role="group" aria-label="Suggested moods"></div>
            </div>
          </div>

          <div class="card">
            <h2 class="card-title">Character</h2>
            <p class="lead">What the model is told about this bot.</p>
            <div class="form-grid">
              ${TEXT_FIELDS.map((f) => `
                <div class="field">
                  <label for="${f.key}">${f.label} <span class="count" data-count="${f.key}"></span></label>
                  <textarea id="${f.key}" class="${f.rows ?? ""} ${f.mono ? "mono" : ""}" aria-describedby="${f.key}-hint">${esc(bot[f.key])}</textarea>
                  <p class="hint" id="${f.key}-hint">${f.hint}</p>
                </div>`).join("")}

              <div class="field ad-voice-editor">
                <div class="field-head">
                  <span class="field-label">Voice Anchor <span class="count">Anti-Drift · Depth 3</span></span>
                  <div class="actions" style="gap:var(--s2)">
                    <button type="button" class="btn btn-sm btn-quiet" id="va-extract-local">Auto-extract</button>
                    <button type="button" class="btn btn-sm btn-quiet" id="va-extract-ai">Extract with AI</button>
                  </div>
                </div>
                <p class="hint">Optional. Pin 3 peak lines of ${esc(bot.name || "this character")}'s exact cadence. Re-injected at Depth 3 on every turn so Turn 50 matches Turn 1. Leave empty to auto-extract from Example dialogue.</p>
                <div class="form-grid" style="gap:var(--s2)">
                  <input type="text" id="va-0" value="${esc(bot.character_voice_anchor[0] ?? "")}" placeholder="Line 1: Peak deflection or dismissal in their exact cadence" autocomplete="off">
                  <input type="text" id="va-1" value="${esc(bot.character_voice_anchor[1] ?? "")}" placeholder="Line 2: *Grounded physical beat showing guarded pride or tension*" autocomplete="off">
                  <input type="text" id="va-2" value="${esc(bot.character_voice_anchor[2] ?? "")}" placeholder="Line 3: Blunt, unpolished line showing how they speak under pressure" autocomplete="off">
                </div>
              </div>

              <div class="field">
                <span class="field-label">Alternate first messages</span>
                <p class="hint">Extra openings. When starting a chat you can switch between them.</p>
                <div id="alts" class="form-grid" style="gap:var(--s3)"></div>
                <div><button type="button" class="btn btn-sm" id="add-alt">Add another opening</button></div>
              </div>
            </div>
          </div>

          <div class="card">
            <h2 class="card-title">Scene</h2>
            <p class="lead">The backdrop for chats with this bot, and the lore it can draw on.</p>
            <div class="form-grid">
              <div class="field">
                <span class="field-label">Chat background</span>
                <div id="background">${imagePickerHTML("background-file", {
                  label: "Upload background",
                  hint: "Shown behind this bot's chats, dimmed so the text stays readable. Leave empty to use the one in Settings.",
                  cls: "bg-edit",
                })}</div>
                <div class="archive-btn-row">
                  <button type="button" class="btn btn-sm" id="bot-bg-archive">Browse scene archive (261)</button>
                </div>
              </div>
              <div class="field">
                <span class="field-label">Backgrounds for places</span>
                <p class="hint">Optional. Tag each with the places or times it suits (throne room, forest, night). When the scene tracker's
                  location or time names a tag, the chat fades to that background; otherwise the one above shows. Up to ${MAX_BACKGROUNDS}.</p>
                <div class="place-bgs" id="place-bgs"></div>
                <div class="archive-btn-row"><label class="btn btn-sm" for="place-bg-file">Add a background</label>
                  <button type="button" class="btn btn-sm" id="place-bg-archive">Add from scene archive</button>
                  <input type="file" id="place-bg-file" accept="image/*" class="sr-only"></div>
              </div>
              <fieldset class="field">
                <legend class="field-label">Look</legend>
                <p class="hint">Colours of this bot's own, used while you are in its chats. Your own colours come back when you leave.</p>
                ${paletteSwatchesHTML("bot-palette", bot.look?.palette ?? "", { none: "Same as the site" })}
                <div class="field" id="bot-season-field" hidden>
                  <label for="bot-season">Horror Story season</label>
                  <select id="bot-season">
                    ${SEASONS.map((x) => `<option value="${x.key}" ${(bot.look?.season ?? "murder") === x.key ? "selected" : ""}>${esc(x.label)}</option>`).join("")}
                  </select>
                </div>
              </fieldset>
              <div class="field">
                <label for="bot-visual">Default atmosphere</label>
                <select id="bot-visual">
                  ${VISUALS.map((v) => `<option value="${v.key}" ${(bot.ambience?.visual ?? "off") === v.key ? "selected" : ""}>${esc(v.label)}</option>`).join("")}
                </select>
                <p class="hint">Subtle weather or ambient particles behind this bot's chats (can be changed per chat in Chat look &amp; atmosphere).</p>
              </div>
              <fieldset class="field">
                <legend class="field-label">Lorebooks</legend>
                <p class="hint">Which sets of lore this bot can draw on. <a href="#/lore">Manage lorebooks</a>.</p>
                <div id="books">${books.map((bk) => `
                  <label class="check">
                    <input type="checkbox" data-book="${esc(bk.id)}" ${bk.global ? "checked disabled" : (bot.lorebookIds.includes(bk.id) ? "checked" : "")}>
                    <span>${esc(bk.name)}${bk.global ? "<small>Used with every bot.</small>" : (bk.description ? `<small>${esc(bk.description)}</small>` : "")}</span>
                  </label>`).join("")}</div>
              </fieldset>
              <div class="field">
                <label for="content-mode">Mature content</label>
                <select id="content-mode" aria-describedby="content-mode-hint">
                  <option value="site" ${bot.contentMode !== "safe" ? "selected" : ""}>Follow the site setting (${CONTENT_NAMES[settings.content?.adult ? settings.content.level : "off"] ?? "Off"})</option>
                  <option value="safe" ${bot.contentMode === "safe" ? "selected" : ""}>Always safe for work</option>
                </select>
                <p class="hint" id="content-mode-hint">Set the site level in <a href="#/settings">Settings</a>. Safe for work keeps this bot's chats clean whatever the site allows.</p>
              </div>
              <label class="check"><input type="checkbox" id="real-time" ${bot.realTime ? "checked" : ""}>
                <span>Knows the real time<small>Told your local time of day and how long you were away, so it can say “you're up late” or “three days, and not a word?”. For companions who live in your world, not for stories with a clock of their own. About 40 tokens a reply.</small></span></label>
              <label class="check"><input type="checkbox" id="thoughts" ${bot.thoughts ? "checked" : ""}>
                <span>Hidden thoughts<small>May add a private thought after a reply. You only see it if you tap “thought” under the message. A few extra tokens a reply; never sent back to the model.</small></span></label>
              <div class="field">
                <label for="tracker-lines">Extra scene tracker lines</label>
                <input type="text" id="tracker-lines" value="${esc(bot.trackerLines.join(", "))}" placeholder="Sanity, Injuries, Inventory" autocomplete="off" aria-describedby="tracker-lines-hint">
                <p class="hint" id="tracker-lines-hint">Things the scene tracker keeps for this bot besides place, time, mood and so on. Up to six, separated by commas.</p>
              </div>
              <label class="check"><input type="checkbox" id="bond-on" ${bot.bondEnabled === false ? "" : "checked"}>
                <span>Track the bond with this bot<small>Shows a bond meter in the chat header and lets it shape how the bot treats you.</small></span></label>
              <div class="bond-setup form-grid" id="bond-setup">
                <div class="field">
                  <label for="bond-kind">Kind of bond</label>
                  <select id="bond-kind" aria-describedby="bond-kind-about">
                    ${Object.entries(BOND_KINDS).map(([k, v]) => `<option value="${k}" ${bot.bondKind === k ? "selected" : ""}>${esc(v.name)}</option>`).join("")}
                    <option value="custom" ${bot.bondKind === "custom" ? "selected" : ""}>Custom</option>
                  </select>
                  <p class="hint" id="bond-kind-about"></p>
                </div>
                <details class="more">
                  <summary>The six levels</summary>
                  <div class="bond-levels" id="bond-levels">
                    ${BOND_POINTS.map((at, i) => `
                      <div class="bond-level">
                        <span class="bond-at" aria-hidden="true">${at}+</span>
                        <div class="field">
                          <label class="sr-only" for="bl-label-${i}">Name of level ${i + 1}, from ${at}</label>
                          <input type="text" id="bl-label-${i}" data-level-label="${i}" autocomplete="off" maxlength="32">
                          <label class="sr-only" for="bl-behavior-${i}">How the bot acts at level ${i + 1}</label>
                          <textarea id="bl-behavior-${i}" data-level-behavior="${i}" rows="2"></textarea>
                        </div>
                      </div>`).join("")}
                  </div>
                  <p class="hint">What the bond is called at each point on the meter, and how the bot acts there. The bot is told the current level with every reply.
                    Changing any of these makes this bot's bond Custom. Use <code>{{user}}</code> for you.</p>
                </details>
                <label class="check"><input type="checkbox" id="bond-milestones" ${bot.bondMilestones === false ? "" : "checked"}>
                  <span>Mark level changes in the chat<small>Shows a divider when the bond changes level, and asks the next reply to show the change.</small></span></label>
              </div>
            </div>
          </div>

          <div class="card">
            <details class="more">
              <summary>Advanced</summary>
              <div class="form-grid">
                <div class="field">
                  <label for="personality">Personality summary</label>
                  <textarea id="personality" placeholder="Short trait list, e.g. cold, regal, secretly loyal">${esc(bot.personality)}</textarea>
                </div>
                <div class="field">
                  <label for="systemPrompt">System prompt override</label>
                  <textarea id="systemPrompt" class="mono" placeholder="Leave empty to use the Prompt page's main prompt">${esc(bot.systemPrompt)}</textarea>
                  <p class="hint">Replaces the main prompt for this bot only. Put <code>{{original}}</code> in it to include the main prompt as well.</p>
                </div>
                <div class="field">
                  <label for="postHistory">Post-history instructions override</label>
                  <textarea id="postHistory" class="mono" placeholder="Leave empty to use the Prompt page's setting">${esc(bot.postHistory)}</textarea>
                  <p class="hint">Sent after the chat history, so the model gives it the most weight. <code>{{original}}</code> works here too.</p>
                </div>
                <div class="field">
                  <label for="model">Model override</label>
                  <input type="text" id="model" class="mono" value="${esc(bot.model)}" placeholder="Leave empty to use the connection's model" autocomplete="off">
                </div>
                <div class="form-row">
                  ${sliderHTML({ id: "g-temperature", label: "Temperature", min: 0, max: 2, step: 0.05, value: bot.gen.temperature ?? "", allowBlank: true, hint: `Empty = global (${settings.gen.temperature})` })}
                  ${sliderHTML({ id: "g-max_tokens", label: "Max reply tokens", min: 50, max: 4000, step: 50, value: bot.gen.max_tokens ?? "", allowBlank: true, hint: `Empty = global (${settings.gen.max_tokens})` })}
                  ${sliderHTML({ id: "g-top_k", label: "Top K", min: 1, max: 200, step: 1, value: bot.gen.top_k ?? "", allowBlank: true, hint: `Empty = global (${settings.gen.top_k || "not sent"})` })}
                  ${sliderHTML({ id: "g-repetition_penalty", label: "Repetition penalty", min: 1, max: 2, step: 0.01, value: bot.gen.repetition_penalty ?? "", allowBlank: true, hint: `Empty = global (${settings.gen.repetition_penalty || "not sent"})` })}
                </div>
                <div class="field">
                  <label for="creatorNotes">Creator notes</label>
                  <textarea id="creatorNotes" placeholder="Notes for yourself or people you share the card with. Not sent to the model.">${esc(bot.creatorNotes)}</textarea>
                </div>
              </div>
            </details>
          </div>
        </div>

        <aside class="editor-aside" aria-label="Summary and actions">
          <div class="bot-card">
            <div class="portrait" id="preview-portrait"></div>
            <div class="bot-card-body">
              <div class="bot-card-name" id="preview-name"></div>
              <p class="bot-card-tagline" id="preview-tagline"></p>
              <p class="hint" id="token-total"></p>
            </div>
          </div>
          <div class="card card-tight">
            <div class="actions actions-col">
              <button class="btn btn-primary" type="submit">Save bot</button>
              <p class="save-state save-under" id="save-state" aria-live="polite"></p>
              ${isNew ? "" : `<a class="btn" href="#/chat/${bot.id}">Chat</a>`}
              <button class="btn" type="button" id="export-png" ${isNew ? "disabled" : ""}>Export PNG card</button>
              <button class="btn" type="button" id="export-json" ${isNew ? "disabled" : ""}>Export JSON</button>
              ${isNew ? "" : `<button class="btn" type="button" id="duplicate">Duplicate</button>
              <button class="btn btn-danger danger-apart" type="button" id="delete">Delete bot</button>`}
            </div>
          </div>
        </aside>
      </form>
    </div>`;

  const form = $("#form", main);
  const val = (sel) => $(sel, main).value;

  // ---- Alternate greetings ----
  function paintAlts() {
    const box = $("#alts", main);
    box.innerHTML = bot.altGreetings.map((g, i) => `
      <div class="field">
        <div class="field-head">
          <label for="alt-${i}">Opening ${i + 2}</label>
          <button type="button" class="link-btn" data-remove-alt="${i}">Remove</button>
        </div>
        <textarea id="alt-${i}" data-alt="${i}">${esc(g)}</textarea>
      </div>`).join("");
    $$("[data-alt]", box).forEach((t) => { autosize(t); t.addEventListener("input", () => { bot.altGreetings[t.dataset.alt] = t.value; update(); }); });
    $$("[data-remove-alt]", box).forEach((b) => b.addEventListener("click", () => {
      const idx = Number(b.dataset.removeAlt);
      bot.altGreetings.splice(idx, 1);
      paintAlts(); update();
      ($(`#alt-${Math.min(idx, bot.altGreetings.length - 1)}`, main) ?? $("#add-alt", main))?.focus();
    }));
  }
  $("#name", main).addEventListener("input", () => {
    if ($("#name", main).value.trim()) {
      $("#name", main).removeAttribute("aria-invalid");
      $("#name-err", main).hidden = true;
    }
  });
  $("#add-alt", main).addEventListener("click", () => {
    bot.altGreetings.push("");
    paintAlts(); update();
    $(`#alt-${bot.altGreetings.length - 1}`, main).focus();
  });

  // ---- Voice Anchor extraction ----
  const fillVoiceAnchor = (lines) => {
    [0, 1, 2].forEach((i) => { $(`#va-${i}`, main).value = lines[i] ?? ""; });
    update();
  };
  $("#va-extract-local", main).addEventListener("click", () => {
    collect();
    const { lines, source } = extractVoiceAnchor({ ...bot, character_voice_anchor: [] });
    if (!lines.length) {
      toast("Add Example dialogue or a First message first, or use Extract with AI.", "error");
      return;
    }
    fillVoiceAnchor(lines);
    toast(`Extracted ${lines.length} voice line${lines.length === 1 ? "" : "s"} from ${source}. Save bot to keep.`, "ok");
  });
  $("#va-extract-ai", main).addEventListener("click", async (e) => {
    const b = e.currentTarget;
    collect();
    b.classList.add("is-loading");
    b.disabled = true;
    try {
      const lines = await extractVoiceAnchorAI({
        bot,
        model: String(settings.memory?.utilityModel ?? "").trim(),
        names: { char: bot.name || "Character", user: "User" },
      });
      fillVoiceAnchor(lines);
      toast(`Extracted ${lines.length} peak voice lines. Save bot to keep.`, "ok");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      b.classList.remove("is-loading");
      b.disabled = false;
    }
  });

  // ---- Read form into bot ----
  function collect() {
    bot.name = val("#name").trim();
    bot.tagline = val("#tagline").trim();
    bot.tags = parseTags(val("#tags"));
    bot.series = val("#series").trim().replace(/\s+/g, " ").slice(0, 80);
    // "honkai: star rail" joins "Honkai: Star Rail" as it is already spelled.
    bot.series = seriesNames.find((n) => n.toLowerCase() === bot.series.toLowerCase()) ?? bot.series;
    for (const k of ["description", "greeting", "scenario", "examples", "personality", "systemPrompt", "postHistory", "creatorNotes"]) bot[k] = val(`#${k}`);
    bot.character_voice_anchor = normalizeVoiceAnchor([val("#va-0"), val("#va-1"), val("#va-2")]);
    bot.model = val("#model").trim();
    bot.lorebookIds = $$("[data-book]", main).filter((c) => c.checked && !c.disabled).map((c) => c.dataset.book);
    bot.bondEnabled = $("#bond-on", main).checked;
    bot.bondKind = val("#bond-kind");
    bot.bondLevels = bot.bondKind === "custom"
      ? BOND_POINTS.map((_, i) => ({ label: val(`#bl-label-${i}`).trim(), behavior: val(`#bl-behavior-${i}`).trim() }))
      : null;
    bot.bondMilestones = $("#bond-milestones", main).checked;
    bot.contentMode = val("#content-mode");
    const palette = $('input[name="bot-palette"]:checked', main)?.value ?? "";
    bot.look = validLook(palette ? { palette, season: val("#bot-season") } : null);
    const vis = val("#bot-visual");
    bot.ambience = vis && vis !== "off" ? { visual: vis } : null;
    $$("[data-bg-tags]", main).forEach((el) => { const b = bot.backgrounds[Number(el.dataset.bgTags)]; if (b) b.tags = el.value; });
    bot.realTime = $("#real-time", main).checked;
    bot.thoughts = $("#thoughts", main).checked;
    bot.trackerLines = val("#tracker-lines").split(",").map((t) => t.replace(/[:\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 24))
      .filter((t, i, all) => t && all.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i).slice(0, 6);
    bot.gen = {};
    for (const k of ["temperature", "max_tokens", "top_k", "repetition_penalty"]) {
      const v = val(`#g-${k}`);
      if (v !== "") bot.gen[k] = Number(v);
    }
  }

  function paintPreview() {
    $("#preview-portrait", main).innerHTML = avatarHTML(bot.avatar, bot.name, 300, "portrait");
    $("#preview-name", main).textContent = bot.name || "Unnamed";
    $("#preview-tagline", main).textContent = bot.tagline || "Add a tagline to show here.";
    $("#title", main).textContent = bot.name || "Unnamed";
    const perm = [bot.description, bot.personality, bot.scenario, bot.examples, bot.systemPrompt, bot.postHistory].join("");
    $("#token-total", main).textContent = `About ${estimateTokens(perm).toLocaleString()} tokens of definition sent with every message.`;
  }

  let paintAvatar = null;
  function update() {
    collect();
    paintPreview();
    if (!bot.avatar) paintAvatar?.(); // the letter placeholder follows the name
    for (const el of $$("[data-count]", main)) el.textContent = `~${estimateTokens(bot[el.dataset.count]).toLocaleString()} tokens`;
    $("#tagline-count", main).textContent = `${bot.tagline.length}/140`;
    const dirty = isDirty();
    const state = $("#save-state", main);
    state.classList.toggle("dirty", dirty);
    state.textContent = dirty ? "Unsaved changes" : isNew ? "" : "All changes saved";
  }
  let deleted = false;
  // A card's lorebook waits here until Save bot, like every other change.
  let pendingLore = null;
  const isDirty = () => { if (deleted) return false; collect(); return !!pendingLore || JSON.stringify(bot) !== saved; };

  paintAvatar = imagePicker($("#avatar", main), {
    get: () => bot.avatar,
    set: (v) => { bot.avatar = v; update(); },
    name: () => val("#name"),
    crop: { round: true, title: "Crop the bot's picture" },
  });
  // ---------- Expressions ----------
  // The six defaults, then the bot's own moods. A mood added here stays an
  // empty slot until it gets a picture; empty ones are not saved or used.
  const baseKeys = EXPRESSIONS.map((e) => e.key);
  const labelOf = (k) => EXPRESSIONS.find((e) => e.key === k)?.label ?? k.charAt(0).toUpperCase() + k.slice(1).replace(/-/g, " ");
  const pendingMoods = [];
  const customKeys = () => [...new Set([...Object.keys(bot.expressions).filter((k) => !baseKeys.includes(k)), ...pendingMoods])];
  function paintExpressions(focusKey) {
    const keys = [...baseKeys, ...customKeys()];
    $("#expr-grid", main).innerHTML = keys.map((k) => `
      <div class="expr-slot" id="expr-${k}">
        <span class="expr-slot-head"><span class="field-label">${esc(labelOf(k))}</span>
          ${baseKeys.includes(k) || bot.expressions[k] ? "" : `<button class="icon-btn" type="button" data-remove-mood="${k}" aria-label="Remove the ${esc(labelOf(k))} mood" title="Remove mood">${icon("x")}</button>`}</span>
        ${imagePickerHTML(`expr-file-${k}`, { label: "Upload", hint: "", cls: "expr-edit" })}
      </div>`).join("");
    for (const k of keys) {
      imagePicker($(`#expr-${k}`, main), {
        get: () => bot.expressions[k] ?? null,
        set: (v) => {
          if (v) bot.expressions[k] = v; else delete bot.expressions[k];
          // A mood of the bot's own goes when its picture goes; the × only
          // shows while it has none.
          if (!baseKeys.includes(k)) {
            const i = pendingMoods.indexOf(k);
            if (!v && i >= 0) pendingMoods.splice(i, 1);
            paintExpressions();
          }
          update();
        },
        crop: { aspect: 1, outW: 384, outH: 384, title: `${labelOf(k)} expression` },
        preview: (url) => (url
          ? `<span class="expr-thumb"><img src="${esc(url)}" alt="${esc(labelOf(k))} expression"></span>`
          : `<span class="expr-thumb is-empty" aria-hidden="true">${esc(labelOf(k))}</span>`),
      });
    }
    const taken = new Set(keys);
    $("#mood-suggest", main).innerHTML = MOOD_SUGGESTIONS.filter((m) => !taken.has(m))
      .map((m) => `<button type="button" class="chip" data-suggest-mood="${m}">+ ${esc(labelOf(m))}</button>`).join("");
    if (focusKey) $(`#expr-${focusKey} .btn`, main)?.focus();
  }
  function addMood(raw) {
    const k = moodName(raw);
    if (!k) { toast("Give the mood a name, like devious or mocking.", "error"); $("#mood-new", main).focus(); return; }
    if (baseKeys.includes(k) || customKeys().includes(k)) { toast(`${labelOf(k)} is already there.`); $(`#expr-${k} .btn`, main)?.focus(); return; }
    pendingMoods.push(k);
    $("#mood-new", main).value = "";
    paintExpressions(k);
  }
  $("#mood-add", main).addEventListener("click", () => addMood($("#mood-new", main).value));
  $("#mood-new", main).addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); addMood(e.target.value); } });
  $("#mood-suggest", main).addEventListener("click", (e) => {
    const s = e.target.closest("[data-suggest-mood]");
    if (s) addMood(s.dataset.suggestMood);
  });
  $("#expr-grid", main).addEventListener("click", (e) => {
    const r = e.target.closest("[data-remove-mood]");
    if (!r) return;
    const k = r.dataset.removeMood;
    delete bot.expressions[k];
    const i = pendingMoods.indexOf(k);
    if (i >= 0) pendingMoods.splice(i, 1);
    paintExpressions();
    update();
    toast(`${labelOf(k)} removed. Save the bot to keep the change.`);
  });
  paintExpressions();
  const paintBotBg = imagePicker($("#background", main), {
    get: () => bot.background,
    set: (v) => { bot.background = v; update(); },
    crop: { aspect: 16 / 9, outW: 1600, outH: 900, quality: 0.82, title: "Crop the chat background" },
    preview: (url) => (url
      ? `<span class="bg-thumb"><img src="${esc(url)}" alt=""></span>`
      : `<span class="bg-thumb is-empty">No background</span>`),
  });
  $("#avatar-archive", main).addEventListener("click", () => {
    openPortraitGallery({
      currentUrl: bot.avatar ?? "",
      onSelect: ({ url, name }) => {
        bot.avatar = url;
        paintAvatar?.();
        update();
        toast(`Portrait set to ${name}. Save to keep.`, "ok");
      },
    });
  });
  $("#bot-bg-archive", main).addEventListener("click", () => {
    openBackgroundGallery({
      currentUrl: bot.background ?? "",
      title: `Scene for ${bot.name || "this character"}`,
      onSelect: ({ url, label }) => {
        bot.background = url;
        paintBotBg?.();
        update();
        toast(`Scene set to ${label}. Save to keep.`, "ok");
      },
    });
  });
  // ---- Backgrounds for places ----
  function paintPlaceBgs() {
    $("#place-bgs", main).innerHTML = bot.backgrounds.map((b, i) => `
      <div class="place-bg">
        <span class="bg-thumb"><img src="${esc(b.url)}" alt=""></span>
        <div class="field"><label class="sr-only" for="bg-tags-${i}">Places and times for background ${i + 1}</label>
          <input type="text" id="bg-tags-${i}" data-bg-tags="${i}" value="${esc(b.tags ?? "")}" placeholder="throne room, castle, night" autocomplete="off"></div>
        <button class="icon-btn" type="button" data-bg-drop="${i}" aria-label="Take out background ${i + 1}" title="Take out">${icon("x")}</button>
      </div>`).join("");
    const atMax = bot.backgrounds.length >= MAX_BACKGROUNDS;
    $('label[for="place-bg-file"]', main).hidden = atMax;
    const archBtn = $("#place-bg-archive", main);
    if (archBtn) archBtn.hidden = atMax;
  }
  $("#place-bg-archive", main).addEventListener("click", () => {
    if (bot.backgrounds.length >= MAX_BACKGROUNDS) return;
    openBackgroundGallery({
      title: "Add scene for places",
      onSelect: ({ url, label }) => {
        collect();
        const autoTags = label.toLowerCase().replace(/[^a-z0-9\s]+/g, " ").trim().split(/\s+/).filter((w) => w.length > 2).slice(0, 4).join(", ");
        bot.backgrounds.push({ id: crypto.randomUUID(), url, tags: autoTags });
        paintPlaceBgs(); update();
        $(`#bg-tags-${bot.backgrounds.length - 1}`, main)?.focus();
      },
    });
  });
  $("#place-bg-file", main).addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file || bot.backgrounds.length >= MAX_BACKGROUNDS) return;
    try {
      const url = await cropImage(file, { aspect: 16 / 9, outW: 1600, outH: 900, quality: 0.82, title: "Crop the background" });
      if (!url) return;
      collect(); // keep tags typed so far
      bot.backgrounds.push({ id: crypto.randomUUID(), url, tags: "" });
      paintPlaceBgs(); update();
      $(`#bg-tags-${bot.backgrounds.length - 1}`, main)?.focus();
    } catch (err) { toast(err.message, "error"); }
  });
  $("#place-bgs", main).addEventListener("click", (e) => {
    const r = e.target.closest("[data-bg-drop]");
    if (!r) return;
    collect();
    bot.backgrounds.splice(Number(r.dataset.bgDrop), 1);
    paintPlaceBgs(); update();
  });
  paintPlaceBgs();
  // ---- Look ----
  // The editor wears the bot's look while you choose it.
  function paintLook() {
    $("#bot-season-field", main).hidden = $('input[name="bot-palette"]:checked', main)?.value !== "horror";
    setBotLook(bot.look);
  }
  $$('input[name="bot-palette"]', main).forEach((r) => r.addEventListener("change", () => { collect(); paintLook(); }));
  $("#bot-season", main).addEventListener("change", () => { collect(); paintLook(); });
  paintLook();
  // ---- Kind of bond ----
  function paintBondLevels(list) {
    list.forEach((l, i) => {
      $(`#bl-label-${i}`, main).value = l.label;
      const ta = $(`#bl-behavior-${i}`, main);
      ta.value = l.behavior;
      ta.dispatchEvent(new Event("input")); // refit its height
    });
  }
  function paintBondKind() {
    const k = val("#bond-kind");
    $("#bond-kind-about", main).textContent = k === "custom"
      ? "Your own six levels, set below."
      : BOND_KINDS[k].about.replace("{{user}}", "you");
    $("#bond-setup", main).hidden = !$("#bond-on", main).checked;
  }
  $("#bond-kind", main).addEventListener("change", () => {
    const k = val("#bond-kind");
    // Custom starts from whatever the levels said before.
    if (k !== "custom") paintBondLevels(BOND_KINDS[k].levels);
    paintBondKind();
    update();
  });
  // Editing a level makes the bond this bot's own. Runs before the form's
  // own input handler, so the save sees "custom".
  $("#bond-levels", main).addEventListener("input", (e) => {
    if (e.isTrusted && val("#bond-kind") !== "custom") { $("#bond-kind", main).value = "custom"; paintBondKind(); }
  });
  $("#bond-on", main).addEventListener("change", paintBondKind);
  paintBondLevels(bondLevels(bot));
  paintBondKind();

  $$("textarea", main).forEach(autosize);
  wireSlider(main, "g-temperature", update);
  wireSlider(main, "g-max_tokens", update);
  wireSlider(main, "g-top_k", update);
  wireSlider(main, "g-repetition_penalty", update);
  form.addEventListener("input", update);
  paintAlts();
  update();

  async function save() {
    collect();
    const nameInput = $("#name", main);
    const bad = !bot.name;
    nameInput.setAttribute("aria-invalid", String(bad));
    $("#name-err", main).hidden = !bad;
    if (bad) { nameInput.focus(); toast("Give the bot a name before saving.", "error"); return false; }
    bot.altGreetings = bot.altGreetings.filter((g) => g.trim());
    if (pendingLore) {
      const books = await getLorebooks();
      const book = newLorebook({ name: pendingLore.name, description: "Came with a character card." });
      books.push(book);
      await saveLorebooks(books);
      for (const e of pendingLore.entries) await lore.save({ ...e, bookId: book.id });
      // A ticked box, so later reads of the form keep the link.
      $("#books", main).insertAdjacentHTML("beforeend", `<label class="check">
        <input type="checkbox" data-book="${esc(book.id)}" checked><span>${esc(book.name)}<small>${esc(book.description)}</small></span></label>`);
      bot.lorebookIds.push(book.id);
      pendingLore = null;
    }
    await bots.save(bot);
    saved = JSON.stringify(bot);
    toast(`${bot.name} saved.`, "ok");
    // Replace, so Back skips the empty "new bot" form.
    if (isNew) location.replace(`#/bot/${bot.id}`);
    else { paintAlts(); update(); }
    return true;
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); save(); });

  // ---- Draft from an idea ----
  async function draftFromIdea() {
    const idea = val("#idea").trim();
    const btn = $("#draft", main);
    const state = $("#draft-state", main);
    if (!idea) { $("#idea", main).focus(); state.textContent = "Write an idea first."; return; }
    collect();
    if ([bot.description, bot.greeting, bot.scenario, bot.examples].some((v) => v.trim())) {
      const ok = await confirmDialog({
        title: "Replace what is written?",
        body: "The draft fills the definition, scenario, first message and example dialogue, replacing what is there now. You can still leave without saving.",
        confirm: "Replace with a draft",
      });
      if (!ok) return;
    }
    btn.classList.add("is-loading");
    btn.setAttribute("aria-busy", "true");
    state.textContent = "Drafting. This can take a little while.";
    try {
      const d = await draftBot({ idea });
      const set = (id, v) => { if (v) { const el = $(`#${id}`, main); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); } };
      if (!val("#name").trim()) set("name", d.name);
      for (const k of ["tagline", "tags", "description", "personality", "scenario", "greeting", "examples"]) set(k, d[k]);
      if (d.bondKind) { $("#bond-kind", main).value = d.bondKind; $("#bond-kind", main).dispatchEvent(new Event("change")); }
      state.textContent = "Draft ready. Read it through, change anything, then save.";
      $("#name", main).scrollIntoView({ behavior: "smooth", block: "center" });
      toast(`Drafted ${d.name || "a bot"}. Nothing is saved yet.`, "ok");
    } catch (err) {
      state.textContent = "";
      toast(err.message, "error");
    } finally {
      btn.classList.remove("is-loading");
      btn.removeAttribute("aria-busy");
    }
  }
  // ---- Paste a definition ----
  async function sortPasted() {
    const text = val("#paste").trim();
    const btn = $("#paste-go", main);
    const state = $("#paste-state", main);
    if (!text) { $("#paste", main).focus(); state.textContent = "Paste the character text first."; return; }
    if (/^\{[\s\S]*\}$/.test(text)) {
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON after all; the model sorts it */ }
      if (json) {
        state.textContent = "";
        replaceFrom(() => importCardBytes(new TextEncoder().encode(text).buffer, "The pasted JSON", "application/json"));
        return;
      }
    }
    collect();
    if ([bot.description, bot.greeting, bot.scenario, bot.examples].some((v) => v.trim())) {
      const ok = await confirmDialog({
        title: "Replace what is written?",
        body: "The pasted text fills the definition, scenario, first message and example dialogue, replacing what is there now. You can still leave without saving.",
        confirm: "Replace",
      });
      if (!ok) return;
    }
    btn.classList.add("is-loading");
    btn.setAttribute("aria-busy", "true");
    state.textContent = "Sorting the text into fields…";
    try {
      const d = await sortDefinition({ text });
      const set = (id, v) => { const el = $(`#${id}`, main); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
      if (d.name && !val("#name").trim()) set("name", d.name);
      for (const k of ["tagline", "description", "personality", "scenario", "greeting", "examples"]) if (d[k] || k !== "tagline") set(k, k === "tagline" ? d[k].slice(0, 140) : d[k]);
      const names = { description: "definition", personality: "personality", scenario: "scenario", greeting: "first message", examples: "example dialogue", name: "name", tagline: "tagline" };
      state.textContent = d.reworded.length
        ? `Done, but check the ${d.reworded.map((k) => names[k]).join(", ")}: the model may have changed some words.`
        : `Done${d.byModel ? "" : " (split by its labels)"}. Check each field, then save.`;
      $("#name", main).scrollIntoView({ behavior: "smooth", block: "center" });
      toast(`Filled in ${d.name || val("#name") || "the bot"}. Nothing is saved yet.`, "ok");
    } catch (err) {
      state.textContent = "";
      toast(err.message, "error");
    } finally {
      btn.classList.remove("is-loading");
      btn.removeAttribute("aria-busy");
    }
  }
  $("#paste-go", main).addEventListener("click", sortPasted);

  // ---- Replace from a character card ----
  // Puts `src`'s values for the chosen parts into the form, as if typed.
  function fill(src, keys) {
    const set = (id, v) => { const el = $(`#${id}`, main); el.value = v ?? ""; el.dispatchEvent(new Event("input", { bubbles: true })); };
    const on = (k) => keys.includes(k);
    if (on("identity")) {
      set("name", src.name); set("tagline", src.tagline); set("tags", src.tags.join(", ")); set("series", src.series);
    }
    if (on("description")) { set("description", src.description); set("personality", src.personality); }
    for (const k of ["scenario", "examples", "creatorNotes"]) if (on(k)) set(k, src[k]);
    if (on("prompts")) { set("systemPrompt", src.systemPrompt); set("postHistory", src.postHistory); }
    if (on("greetings")) { set("greeting", src.greeting); bot.altGreetings = [...src.altGreetings]; paintAlts(); }
    if (on("avatar")) { bot.avatar = src.avatar; paintAvatar(); }
    if (on("settings")) {
      set("model", src.model);
      for (const k of ["temperature", "max_tokens", "top_k", "repetition_penalty"]) {
        set(`g-${k}`, src.gen?.[k] ?? "");
        $(`#g-${k}-range`, main).value = src.gen?.[k] ?? $(`#g-${k}-range`, main).min;
      }
      $("#content-mode", main).value = src.contentMode === "safe" ? "safe" : "site";
      const kind = src.bondKind === "custom" || BOND_KINDS[src.bondKind] ? src.bondKind : "affection";
      $("#bond-kind", main).value = kind;
      paintBondLevels(bondLevels({ bondKind: kind, bondLevels: src.bondLevels }));
      $("#bond-milestones", main).checked = src.bondMilestones !== false;
      paintBondKind();
    }
    $$("textarea", main).forEach((t) => t.dispatchEvent(new Event("input"))); // refit heights
    update();
  }

  // The card's values as this bot would hold them. A card with no series
  // takes one you use that a tag names (the tag then goes), else keeps the bot's.
  function fromCardBot(card) {
    const named = seriesNames.find((n) => card.tags.some((t) => t.trim().toLowerCase() === n.toLowerCase()));
    const series = card.series || named || bot.series;
    const tags = card.tags.filter((t) => t.trim().toLowerCase() !== series.toLowerCase());
    return { ...card, name: card.name || bot.name, tagline: card.tagline.slice(0, 140), series, tags };
  }

  async function offerCard(result) {
    collect();
    const card = fromCardBot(result.bot);
    const parts = CARD_PARTS.filter((p) => !p.only || p.only(card, result));
    const tok = (v) => `~${estimateTokens(v).toLocaleString()} tokens`;
    const note = (p) => {
      if (!partHas(p, card)) return "Empty in the card. Tick to clear it here.";
      if (p.key === "identity") return `${card.name}${card.tagline ? ` · ${card.tagline}` : ""}`;
      if (p.key === "greetings") return `First message${card.altGreetings.length ? ` and ${card.altGreetings.length} more opening${card.altGreetings.length === 1 ? "" : "s"}` : ""}. Replaces all openings here.`;
      if (p.key === "avatar") return "The card's picture.";
      if (p.tokens) {
        const was = p.fields.map((f) => bot[f]).join("");
        return `${tok(p.fields.map((f) => card[f]).join(""))}${was.trim() ? `, replacing ${tok(was)}` : ""}`;
      }
      return "";
    };
    const loreCount = result.lore.length;
    const dlg = openDialog(`
      <form method="dialog" class="dialog-body">
        <h2>Replace from ${esc(card.name || "this card")}</h2>
        <p class="hint">Ticked parts replace what this bot has now. Nothing is saved until you press Save bot.</p>
        <fieldset class="field">
          <legend class="sr-only">Parts to replace</legend>
          ${parts.map((p) => `
            <label class="check"><input type="checkbox" data-part="${p.key}" ${partHas(p, card) ? "checked" : ""}>
              <span>${esc(p.label)}${note(p) ? `<small>${esc(note(p))}</small>` : ""}</span></label>`).join("")}
          ${loreCount ? `
            <label class="check"><input type="checkbox" data-part="lore" checked>
              <span>Its lorebook<small>Adds the card's ${loreCount} lore ${loreCount === 1 ? "entry" : "entries"} as a new lorebook linked to this bot. Books already linked stay.</small></span></label>` : ""}
        </fieldset>
        <div class="dialog-actions">
          <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
          <button class="btn btn-primary" value="ok" autofocus>Replace</button>
        </div>
      </form>`, {
      onClose: (v) => {
        if (v !== "ok") return;
        const keys = $$("[data-part]", dlg).filter((c) => c.checked).map((c) => c.dataset.part);
        if (!keys.length) return;
        const before = structuredClone(bot);
        const lorebefore = pendingLore;
        fill(card, keys);
        if (keys.includes("lore")) pendingLore = { name: `${card.name || bot.name} lore`, entries: result.lore };
        update(); // shows "Unsaved changes" when only the lorebook was picked
        const n = keys.length;
        toast(`Replaced ${n} part${n === 1 ? "" : "s"} from ${card.name || "the card"}. Nothing is saved yet.`, "ok", {
          action: "Undo", timeout: 10000,
          onAction: () => { fill(before, keys); pendingLore = lorebefore; update(); toast("Put back as it was."); },
        });
      },
    });
    $("[autofocus]", dlg)?.focus();
  }

  async function replaceFrom(load) {
    try { await offerCard(await load()); } catch (err) { toast(err.message, "error"); }
  }
  const cardDrop = $("#card-drop", main);
  cardDrop.addEventListener("click", () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".png,.json,application/json,image/png";
    input.onchange = () => { if (input.files[0]) replaceFrom(() => importCardFile(input.files[0])); };
    input.click();
  });
  cardDrop.addEventListener("dragover", (e) => { e.preventDefault(); cardDrop.classList.add("is-over"); });
  cardDrop.addEventListener("dragleave", () => cardDrop.classList.remove("is-over"));
  cardDrop.addEventListener("drop", (e) => {
    e.preventDefault();
    cardDrop.classList.remove("is-over");
    const file = e.dataTransfer.files[0];
    if (file) replaceFrom(() => importCardFile(file));
  });
  if (pasting) requestAnimationFrame(() => $("#paste", main).focus());

  $("#draft", main).addEventListener("click", draftFromIdea);
  $("#idea", main).addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); draftFromIdea(); }
  });
  const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(); } };
  document.addEventListener("keydown", onKey);

  // Everything the bot can actually draw on, so the card travels complete.
  const loreFor = () => loreForBot(bot);
  $("#export-json", main)?.addEventListener("click", async () => {
    download(`${slug(bot.name)}.json`, toCard(bot, await loreFor()));
  });
  $("#export-png", main)?.addEventListener("click", async () => {
    try { download(`${slug(bot.name)}.png`, await cardPng(bot, await loreFor())); }
    catch (err) { toast(`Could not make the PNG: ${err.message}`, "error"); }
  });
  $("#duplicate", main)?.addEventListener("click", async () => {
    if (isDirty()) { toast("Save your changes first, then duplicate.", "error"); return; }
    const copy = newBot({ ...structuredClone(bot), builtin: false, name: `${bot.name} (copy)`, lastChatAt: 0 });
    copy.id = crypto.randomUUID();
    await bots.save(copy);
    toast("Duplicated. You are now editing the copy.", "ok");
    location.hash = `#/bot/${copy.id}`;
  });
  $("#delete", main)?.addEventListener("click", async () => {
    const ok = await confirmDialog({
      title: `Delete ${bot.name || "this bot"}?`,
      body: "This also deletes every chat with this bot. It cannot be undone.",
      confirm: "Delete bot", danger: true,
    });
    if (!ok) return;
    await bots.remove(bot.id);
    deleted = true; // nothing left to lose; skip the unsaved-changes prompt
    toast(`${bot.name} deleted.`);
    location.hash = "#/";
  });

  return {
    isDirty,
    cleanup: () => { document.removeEventListener("keydown", onKey); setBotLook(null); },
  };
}
