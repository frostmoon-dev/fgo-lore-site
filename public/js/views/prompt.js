import {
  getPresets, savePresets, getSettings, saveSettings, bots, personas, loreForBot, bondTier,
  DEFAULT_PRESET, DEFAULT_MAIN_PROMPT, DEFAULT_EXPLICIT_PROMPT, DEFAULT_IMPERSONATE_PROMPT, DEFAULT_DIRECTOR_PROMPT, uid,
} from "../store.js";
import { buildPrompt, generationParams, estimateTokens } from "../prompt.js";
import { defaultSessionMemory } from "../memory.js";
import {
  $, esc, icon, toast, confirmDialog, promptDialog, openDialog, openMenu, debounce, autosize, sliderHTML, wireSlider, download,
} from "../ui.js";

const GEN_CORE = [
  { k: "temperature", label: "Temperature", min: 0, max: 2, step: 0.05, hint: "Higher is more creative and less predictable. 0.7–1.0 suits roleplay." },
  { k: "max_tokens", label: "Max reply tokens", min: 50, max: 4000, step: 50, hint: "Longest reply allowed. About 0.75 words per token." },
  { k: "contextTokens", label: "Context size (tokens)", min: 1000, max: 200000, step: 500, hint: "How much prompt plus history to send. Match your model's limit." },
];
const GEN_ADVANCED = [
  { k: "top_p", label: "Top P", min: 0, max: 1, step: 0.01, hint: "Limits word choice to the most likely options. Leave at 1 unless you know you need it." },
  { k: "frequency_penalty", label: "Frequency penalty", min: -2, max: 2, step: 0.05, hint: "Above 0 discourages repeating the same words." },
  { k: "presence_penalty", label: "Presence penalty", min: -2, max: 2, step: 0.05, hint: "Above 0 nudges the model toward new topics." },
  // Optional: sent only when set, for providers that accept them.
  { k: "top_k", label: "Top K", min: 1, max: 200, step: 1, optional: true, hint: "Only the K most likely words are considered. Empty = not sent. Not every provider supports it." },
  { k: "repetition_penalty", label: "Repetition penalty", min: 1, max: 2, step: 0.01, optional: true, hint: "Above 1 discourages repeating words; 1 is off. Empty = not sent. Not every provider supports it." },
];
const GEN = [...GEN_CORE, ...GEN_ADVANCED];

// A preset as a shareable file: its prompts, switches and sampling, nothing else.
const PRESET_FORMAT = "moonpaper-preset";
const TEXT_FIELDS = ["main", "explicitPrompt", "postHistory", "impersonate", "directorPrompt"];
const FLAG_FIELDS = ["includeExamples", "includeScenario", "includePersona"];
function presetFile(p) {
  const out = { name: p.name };
  for (const k of TEXT_FIELDS) if (typeof p[k] === "string") out[k] = p[k];
  for (const k of FLAG_FIELDS) if (typeof p[k] === "boolean") out[k] = p[k];
  if (Number.isFinite(Number(p.examplesUntil))) out.examplesUntil = Number(p.examplesUntil);
  if (p.gen) out.gen = p.gen;
  return { format: PRESET_FORMAT, version: 1, preset: out };
}
// Reads a preset file, keeping only known fields with sane values.
function presetFromFile(json, existingNames) {
  const src = json?.format === PRESET_FORMAT ? json.preset : json;
  if (!src || typeof src !== "object" || typeof src.main !== "string") throw new Error("That file isn't a MoonPaper prompt preset.");
  const p = { ...structuredClone(DEFAULT_PRESET), id: uid() };
  for (const k of TEXT_FIELDS) if (typeof src[k] === "string") p[k] = src[k].slice(0, 50000);
  for (const k of FLAG_FIELDS) if (typeof src[k] === "boolean") p[k] = src[k];
  if (Number.isFinite(Number(src.examplesUntil))) p.examplesUntil = Math.max(0, Number(src.examplesUntil));
  if (src.gen && typeof src.gen === "object") {
    p.gen = {};
    for (const g of GEN) {
      const v = src.gen[g.k];
      if (v === "" && g.optional) p.gen[g.k] = "";
      else if (v !== undefined && v !== null && v !== "" && Number.isFinite(Number(v))) p.gen[g.k] = Math.min(g.max, Math.max(g.min, Number(v)));
    }
  }
  let name = String(src.name ?? "").trim().slice(0, 80) || "Imported preset";
  for (let n = 2, base = name; existingNames.includes(name); n++) name = `${base} (${n})`;
  p.name = name;
  return p;
}

export async function render(main) {
  let presets = await getPresets();
  let settings = await getSettings();
  let preset = presets.find((p) => p.id === settings.presetId) ?? presets[0];
  // A preset without its own value shows (and keeps) the global one.
  const genVal = (k) => preset.gen?.[k] ?? settings.gen[k] ?? "";

  main.innerHTML = `
    <div class="wrap page">
      <div class="page-head">
        <div>
          <h1>Prompt Craft</h1>
          <p class="lead">What every character is told before your story begins. Changes save automatically as you type.</p>
        </div>
      </div>

      <div class="card">
        <div class="form-row form-row-end card-bar-head">
          <div class="field">
            <label for="preset">Prompt preset</label>
            <select id="preset" aria-describedby="preset-hint"></select>
            <p class="hint" id="preset-hint">Ready-made presets are tuned for DeepSeek, CosmosRP (Pawan.Krd), OpenAI, Gemini, Claude and open models. Pick the one that matches your connection.</p>
          </div>
          <div class="actions preset-actions">
            <button class="btn btn-sm" type="button" id="p-new">New preset</button>
            <button class="icon-btn" type="button" id="p-more" aria-label="Preset actions" aria-haspopup="menu" aria-expanded="false" title="Preset actions">${icon("dots")}</button>
          </div>
        </div>
        <div class="form-grid" id="preset-form" style="margin-top:var(--s4);padding-top:var(--s4);border-top:1px solid var(--line)">
          <div class="field">
            <div class="field-head">
              <label for="main-prompt">Main prompt <span class="count" id="main-count"></span></label>
              <button type="button" class="link-btn" id="reset-main">Reset to default</button>
            </div>
            <textarea id="main-prompt" class="tall mono" aria-describedby="main-hint"></textarea>
            <p class="hint" id="main-hint">Sent first, before the character's definition. A character's own System prompt override replaces this.</p>
          </div>
          <div class="field" id="explicit-field" ${settings.content?.adult && settings.content.level === "explicit" ? "" : "hidden"}>
            <div class="field-head">
              <label for="explicit-prompt">Explicit content prompt <span class="count" id="explicit-count"></span></label>
              <button type="button" class="link-btn" id="reset-explicit">Reset to default</button>
            </div>
            <textarea id="explicit-prompt" class="mono" aria-describedby="explicit-hint"></textarea>
            <p class="hint" id="explicit-hint">Appended right after the Main prompt inside the cached system prefix. Clear this box to omit it; skipped on characters locked to safe-for-work.</p>
          </div>
          ${settings.content?.adult && settings.content.level === "explicit" ? "" : `<p class="hint">An explicit content prompt is sent only when Content is set to Explicit in <a href="#/settings/story">Settings</a>.</p>`}
          <div class="field">
            <label for="post-history">Post-history instructions <span class="count" id="post-count"></span></label>
            <textarea id="post-history" class="mono" placeholder="e.g. Reply in 2–4 paragraphs. Write {{char}}'s actions in *asterisks*." aria-describedby="post-hint"></textarea>
            <p class="hint" id="post-hint">Sent last, after the chat history. Models follow it most closely, so use it for style and length rules.</p>
          </div>
          <fieldset class="field">
            <legend class="field-label">Include in the prompt</legend>
            <label class="check"><input type="checkbox" id="inc-scenario"><span>Scenario<small>The character's scenario field.</small></span></label>
            <label class="check"><input type="checkbox" id="inc-persona"><span>Your persona<small>Your persona's description.</small></span></label>
            <label class="check"><input type="checkbox" id="inc-examples"><span>Example dialogue<small>Helps the voice, but costs tokens on every message.</small></span></label>
            <div class="field">
              <label for="examples-until">Stop sending example dialogue</label>
              <select id="examples-until" aria-describedby="examples-until-hint">
                <option value="0">Never: send it with every message</option>
                <option value="20">Once a chat has 20 messages</option>
                <option value="40">Once a chat has 40 messages</option>
                <option value="80">Once a chat has 80 messages</option>
              </select>
              <p class="hint" id="examples-until-hint">By then the character's own replies carry its voice, and examples only cost tokens.</p>
            </div>
          </fieldset>
          <details class="more">
            <summary>“Write my reply” prompt <span class="count" id="imp-count"></span></summary>
            <div class="field" style="margin-top:var(--s3)">
              <div class="field-head">
                <label for="impersonate-prompt">Instructions</label>
                <button type="button" class="link-btn" id="reset-imp">Reset to default</button>
              </div>
              <textarea id="impersonate-prompt" class="mono" aria-describedby="imp-hint"></textarea>
              <p class="hint" id="imp-hint">Used by the quill button in chat to draft your next message for review. Your persona is always included.</p>
            </div>
          </details>
          <details class="more">
            <summary>“Scene Director” prompt <span class="count" id="dir-count"></span></summary>
            <div class="field" style="margin-top:var(--s3)">
              <div class="field-head">
                <label for="director-prompt">Instructions</label>
                <button type="button" class="link-btn" id="reset-director">Reset to default</button>
              </div>
              <textarea id="director-prompt" class="mono" aria-describedby="dir-hint"></textarea>
              <p class="hint" id="dir-hint">Used when Scene Director is active in a chat's Story Memory, and to guide Move the plot beats. Leave blank to fall back to the built-in default.</p>
            </div>
          </details>
          <details class="more">
            <summary>Macros you can use</summary>
            <div class="form-grid"><p class="hint">
              <code>{{char}}</code> character's name · <code>{{user}}</code> your persona's name ·
              <code>{{date}}</code> · <code>{{time}}</code> · <code>{{weekday}}</code> ·
              <code>{{original}}</code> (in an override: the text from this page).</p></div>
          </details>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title">Generation <span class="count" id="gen-preset-name">${esc(preset.name)}</span></h2>
        <p class="lead">Saved with the selected preset, so each scenario can have its own temperature, length, and context. A character's own temperature and length still win.</p>
        <div class="form-grid">
          <div class="form-row">${GEN_CORE.map((g) => sliderHTML({ id: `gen-${g.k}`, label: g.label, min: g.min, max: g.max, step: g.step, value: genVal(g.k), allowBlank: !!g.optional, hint: g.hint })).join("")}</div>
          <label class="check"><input type="checkbox" id="stream"><span>Stream replies<small>Show words as they arrive. Turn off if your proxy does not support streaming.</small></span></label>
          <details class="more">
            <summary>Advanced sampling <span class="count">Top P, penalties, Top K</span></summary>
            <div class="form-row" style="margin-top:var(--s3)">${GEN_ADVANCED.map((g) => sliderHTML({ id: `gen-${g.k}`, label: g.label, min: g.min, max: g.max, step: g.step, value: genVal(g.k), allowBlank: !!g.optional, hint: g.hint })).join("")}</div>
          </details>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title">Lore matching <span class="count">Global</span></h2>
        <p class="lead">World lore entries are injected when their keywords appear in recent messages. <a href="#/lore">Manage worlds</a>.</p>
        <div class="form-row">
          ${sliderHTML({ id: "lore-scan", label: "Messages to scan", min: 1, max: 20, step: 1, value: settings.lore.scanDepth, hint: "How many recent messages are checked for keywords." })}
          ${sliderHTML({ id: "lore-max", label: "Max entries", min: 0, max: 20, step: 1, value: settings.lore.maxEntries, hint: "Most entries added at once (always-on entries don't count)." })}
        </div>
      </div>

      <div class="card">
        <div class="page-head page-head-tight">
          <div><h2 class="card-title">Preview assembled prompt</h2><p class="lead">Inspect the exact prompt and token breakdown a character receives using all settings above.</p></div>
          <div class="input-group">
            <label class="sr-only" for="preview-bot">Character to preview</label>
            <select id="preview-bot"></select>
            <button class="btn btn-primary" type="button" id="preview">Preview prompt</button>
          </div>
        </div>
      </div>
      <p class="save-state save-pill" id="state" aria-live="polite"></p>
    </div>`;

  const mainTa = $("#main-prompt", main);
  const expTa = $("#explicit-prompt", main);
  const postTa = $("#post-history", main);
  const state = $("#state", main);
  const impTa = $("#impersonate-prompt", main);
  const dirTa = $("#director-prompt", main);
  const fits = [autosize(mainTa), autosize(expTa), autosize(postTa), autosize(impTa), autosize(dirTa)];
  const markSaving = () => { state.classList.add("dirty"); state.textContent = "Saving…"; };
  const flash = () => { state.classList.remove("dirty"); state.textContent = "Saved"; };

  function paintPresets() {
    $("#preset", main).innerHTML = presets.map((p) => `<option value="${p.id}" ${p.id === preset.id ? "selected" : ""}>${esc(p.name)}</option>`).join("");
    mainTa.value = preset.main;
    expTa.value = preset.explicitPrompt ?? DEFAULT_EXPLICIT_PROMPT;
    postTa.value = preset.postHistory;
    impTa.value = preset.impersonate ?? DEFAULT_IMPERSONATE_PROMPT;
    dirTa.value = preset.directorPrompt ?? DEFAULT_DIRECTOR_PROMPT;
    $("#inc-scenario", main).checked = preset.includeScenario !== false;
    $("#inc-persona", main).checked = preset.includePersona !== false;
    $("#inc-examples", main).checked = preset.includeExamples !== false;
    $("#examples-until", main).value = String(preset.examplesUntil ?? 40);
    $("#examples-until", main).disabled = preset.includeExamples === false;
    counts();
    fits.forEach((f) => f());
  }
  function counts() {
    $("#main-count", main).textContent = `~${estimateTokens(mainTa.value)} tokens`;
    $("#explicit-count", main).textContent = `~${estimateTokens(expTa.value)} tokens`;
    $("#post-count", main).textContent = `~${estimateTokens(postTa.value)} tokens`;
    $("#imp-count", main).textContent = `~${estimateTokens(impTa.value)} tokens`;
    $("#dir-count", main).textContent = `~${estimateTokens(dirTa.value)} tokens`;
    $("#gen-preset-name", main).textContent = preset.name;
    for (const g of GEN) {
      const v = genVal(g.k);
      $(`#gen-${g.k}`, main).value = v;
      $(`#gen-${g.k}-range`, main).value = v === "" ? g.min : v;
    }
  }

  const savePreset = debounce(async () => { await savePresets(presets); flash(); }, 350);
  $("#preset-form", main).addEventListener("input", () => {
    preset.main = mainTa.value;
    preset.explicitPrompt = expTa.value;
    preset.postHistory = postTa.value;
    preset.impersonate = impTa.value;
    preset.directorPrompt = dirTa.value;
    preset.includeScenario = $("#inc-scenario", main).checked;
    preset.includePersona = $("#inc-persona", main).checked;
    preset.includeExamples = $("#inc-examples", main).checked;
    preset.examplesUntil = Number($("#examples-until", main).value);
    $("#examples-until", main).disabled = !preset.includeExamples;
    counts();
    markSaving();
    savePreset();
  });
  $("#reset-main", main).addEventListener("click", async () => {
    if (mainTa.value === DEFAULT_MAIN_PROMPT) return;
    const ok = await confirmDialog({ title: "Reset main prompt?", body: "Your changes in this preset will be replaced with the default prompt.", confirm: "Reset", danger: true });
    if (!ok) return;
    mainTa.value = DEFAULT_MAIN_PROMPT;
    mainTa.dispatchEvent(new Event("input", { bubbles: true }));
    mainTa.focus();
  });
  $("#reset-explicit", main).addEventListener("click", async () => {
    if (expTa.value === DEFAULT_EXPLICIT_PROMPT) return;
    const ok = await confirmDialog({ title: "Reset explicit content prompt?", body: "Your changes in this preset will be replaced with the default prompt.", confirm: "Reset", danger: true });
    if (!ok) return;
    expTa.value = DEFAULT_EXPLICIT_PROMPT;
    expTa.dispatchEvent(new Event("input", { bubbles: true }));
    expTa.focus();
  });

  async function selectPreset(id) {
    preset = presets.find((p) => p.id === id) ?? presets[0];
    settings = await saveSettings({ presetId: preset.id });
    paintPresets();
  }
  $("#reset-imp", main).addEventListener("click", async () => {
    if (impTa.value === DEFAULT_IMPERSONATE_PROMPT) return;
    const ok = await confirmDialog({ title: "Reset “Write my reply” prompt?", body: "Your changes in this preset will be replaced with the default prompt.", confirm: "Reset", danger: true });
    if (!ok) return;
    impTa.value = DEFAULT_IMPERSONATE_PROMPT;
    impTa.dispatchEvent(new Event("input", { bubbles: true }));
    impTa.focus();
  });
  $("#reset-director", main).addEventListener("click", async () => {
    if (dirTa.value === DEFAULT_DIRECTOR_PROMPT) return;
    const ok = await confirmDialog({ title: "Reset “Scene Director” prompt?", body: "Your changes in this preset will be replaced with the default prompt.", confirm: "Reset", danger: true });
    if (!ok) return;
    dirTa.value = DEFAULT_DIRECTOR_PROMPT;
    dirTa.dispatchEvent(new Event("input", { bubbles: true }));
    dirTa.focus();
  });
  $("#preset", main).addEventListener("change", (e) => selectPreset(e.target.value));
  $("#p-new", main).addEventListener("click", async () => {
    const name = await promptDialog({ title: "New preset", label: "Preset name", value: "", confirm: "Create" });
    if (!name) return;
    const p = { ...structuredClone(DEFAULT_PRESET), id: uid(), name };
    presets.push(p); await savePresets(presets); selectPreset(p.id);
  });
  $("#p-more", main).addEventListener("click", (e) => openMenu(e.currentTarget, [
    {
      label: "Export preset",
      onSelect: () => {
        const slug = preset.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "preset";
        download(`moonpaper-preset-${slug}.json`, presetFile(preset));
        toast("Preset exported. It holds only this preset's prompts and settings.", "ok");
      },
    },
    {
      label: "Import preset",
      onSelect: () => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".json,application/json";
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return;
          try {
            if (file.size > 500000) throw new Error("That file is too large to be a prompt preset.");
            const p = presetFromFile(JSON.parse(await file.text()), presets.map((x) => x.name));
            presets.push(p); await savePresets(presets); await selectPreset(p.id);
            toast(`Imported \u201c${p.name}\u201d.`, "ok");
          } catch (err) {
            toast(err instanceof SyntaxError ? "That file isn't valid JSON." : err.message, "error");
          }
        };
        input.click();
      },
    },
    "-",
    {
      label: "Duplicate preset",
      onSelect: async () => {
        const p = { ...structuredClone(preset), id: uid(), name: `${preset.name} (copy)` };
        presets.push(p); await savePresets(presets); selectPreset(p.id);
        toast("Preset duplicated.", "ok");
      },
    },
    {
      label: "Rename preset",
      onSelect: async () => {
        const name = await promptDialog({ title: "Rename preset", label: "Preset name", value: preset.name });
        if (!name) return;
        preset.name = name; await savePresets(presets); paintPresets();
      },
    },
    "-",
    {
      label: "Delete preset",
      hint: presets.length < 2 ? "Keep at least one preset" : undefined,
      danger: true,
      disabled: presets.length < 2,
      onSelect: async () => {
        if (presets.length < 2) return;
        const ok = await confirmDialog({ title: `Delete “${preset.name}”?`, confirm: "Delete preset", danger: true });
        if (!ok) return;
        presets = presets.filter((p) => p.id !== preset.id);
        await savePresets(presets);
        await selectPreset(presets[0].id);
        $("#preset", main).focus();
      },
    },
  ], { align: "end" }));

  // ---- Generation + lore settings ----
  const saveGen = debounce(async () => {
    // Sampling belongs to the selected preset; streaming and lore stay global.
    const gen = {};
    for (const g of GEN) {
      const v = $(`#gen-${g.k}`, main).value;
      if (v !== "") gen[g.k] = Math.min(g.max, Math.max(g.min, Number(v)));
      else if (g.optional) gen[g.k] = ""; // cleared: stop sending it
    }
    preset.gen = gen;
    await savePresets(presets);
    const loreSet = { scanDepth: Number($("#lore-scan", main).value) || 1, maxEntries: Number($("#lore-max", main).value) || 0 };
    settings = await saveSettings({ gen: { ...settings.gen, stream: $("#stream", main).checked }, lore: loreSet });
    flash();
  }, 350);
  const triggerGenSave = () => { markSaving(); saveGen(); };
  for (const g of GEN) wireSlider(main, `gen-${g.k}`, triggerGenSave);
  wireSlider(main, "lore-scan", triggerGenSave);
  wireSlider(main, "lore-max", triggerGenSave);
  $("#stream", main).checked = settings.gen.stream;
  $("#stream", main).addEventListener("change", triggerGenSave);

  // ---- Preview ----
  const allBots = await bots.all();
  $("#preview-bot", main).innerHTML = allBots.length
    ? allBots.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join("")
    : `<option value="">No characters yet</option>`;
  $("#preview", main).disabled = !allBots.length;
  $("#preview", main).addEventListener("click", async () => {
    const bot = allBots.find((b) => b.id === $("#preview-bot", main).value);
    if (!bot) return;
    const [persona, entries, s] = await Promise.all([personas.active(), loreForBot(bot), getSettings()]);
    const history = bot.greeting ? [{ role: "assistant", content: bot.greeting }] : [];
    const start = Number(s.bond?.start ?? 20);
    const bondOn = s.bond?.enabled !== false && bot.bondEnabled !== false;
    const p = buildPrompt({
      bot, persona, preset, settings: s, history, loreEntries: entries,
      bond: bondOn ? { value: start, ...bondTier(start, bot) } : null,
      sessionMemory: defaultSessionMemory(s),
    });
    openDialog(`<div class="dialog-body">
      <h2>${esc(bot.name)}'s prompt</h2>
      <p class="hint">About <strong>${p.tokens.toLocaleString()}</strong> tokens before you say anything ·
        ${Object.entries(generationParams(s, bot, preset)).map(([k, v]) => `${k} ${v}`).join(", ")}</p>
      <details class="more token-split">
        <summary>Where the tokens go</summary>
        <table class="token-table"><tbody>${p.breakdown.map((r) => `
          <tr><th scope="row">${esc(r.label)}</th><td>~${r.tokens.toLocaleString()}</td></tr>`).join("")}</tbody></table>
        <p class="hint">Sent with every message. The biggest rows are where trimming saves the most: a shorter definition,
          fewer example lines, or lore entries with tighter keywords.</p>
      </details>
      <div class="prompt-preview" tabindex="0" role="region" aria-label="Prompt preview">${p.messages.map((m) => `<span class="role">${m.role}</span>\n${esc(m.content)}`).join("\n")}</div>
      <form method="dialog" class="dialog-actions"><button class="btn btn-primary">Close</button></form>
    </div>`, { wide: true });
  });

  paintPresets();
}
