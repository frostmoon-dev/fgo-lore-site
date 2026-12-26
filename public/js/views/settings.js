import { getSettings, saveSettings, exportAll, importAll, isBackup, wipeAll, getUsage, clearUsage, dayKey, getMeta, markBackedUp, uid } from "../store.js";
import { usageChartHTML, wireUsageChart, shortNumber } from "../chart.js";
import { installState, promptInstall, onInstallChange } from "../install.js";
import { getSyncState, onSyncChange } from "../sync.js";
import { rollNumber } from "../motion.js";
import {
  CHAT_FONTS, SITE_FONTS, HEAD_FONTS, cornerChoices, SURFACE_STYLES, PALETTES,
  MEASURES, TEXTURES, AVATAR_SHAPES, CHAT_DENSITIES,
  allThemes, getCustomThemes, saveCustomTheme, deleteCustomTheme, parseThemeJSON, exportCurrentThemeJSON, resetLooks,
  getLook, setLook, getPref, setPref, captureLookSnapshot, applyLookSnapshot,
  fontPickerHTML, setFontPickerValue, wireFontPicker, fontShortLabel, preloadFontPreviews,
  paletteSwatchesHTML, contrast, isHex,
} from "../looks.js";
import {
  $, $$, esc, icon, toast, confirmDialog, openDialog, download, pickFile,
  imagePicker, imagePickerHTML, sliderHTML, wireSlider, debounce, timeAgo, safeImgSrc,
} from "../ui.js";

const SIZES = [["sm", "Small"], ["md", "Default"], ["lg", "Large"], ["xl", "Largest"]];

function readPref(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

// A row of radios drawn as one pill.
function segmentedHTML(name, options, value) {
  return `<div class="segmented">${options.map(([v, label]) => `<label><input type="radio" name="${name}" value="${v}" ${value === v ? "checked" : ""}><span>${label}</span></label>`).join("")}</div>`;
}

const LANGUAGES = [
  "English", "Thai", "Japanese", "Korean", "Chinese (Simplified)", "Chinese (Traditional)", "Vietnamese", "Indonesian",
  "Malay", "Filipino", "Hindi", "Spanish", "Portuguese", "French", "German", "Italian", "Dutch", "Polish", "Russian",
  "Ukrainian", "Turkish", "Arabic",
];

function browserLanguage() {
  try { return new Intl.DisplayNames(["en"], { type: "language" }).of(navigator.language.split("-")[0]) || "English"; }
  catch { return "English"; }
}

function bytes(n) {
  if (!n) return "0 KB";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i > 1 ? 1 : 0)} ${units[i]}`;
}

export async function render(main, [tabParam] = []) {
  const settings = await getSettings();
  const themePref = readPref("theme", "dark");
  const contentPref = settings.content.adult ? settings.content.level : "off";
  const textPref = readPref("textSize", "md");
  const chatTextPref = readPref("chatTextSize", "md");

  main.innerHTML = `
    <div class="wrap page">
      <div class="page-head">
        <div>
          <h1>Settings</h1>
        </div>
        <div class="actions">
          <a class="btn" href="#/connection">API Connection</a>
          <a class="btn" href="#/prompt">Prompt Craft</a>
        </div>
      </div>
      <nav class="settings-jump ux-tabbar" role="tablist" aria-label="Settings categories">
        <button type="button" class="chip" role="tab" data-tab="appearance" aria-selected="true" aria-pressed="true">Appearance</button>
        <button type="button" class="chip" role="tab" data-tab="chat" aria-selected="false" aria-pressed="false">Chat</button>
        <button type="button" class="chip" role="tab" data-tab="story" aria-selected="false" aria-pressed="false">Story</button>
        <button type="button" class="chip" role="tab" data-tab="usage" aria-selected="false" aria-pressed="false">Usage</button>
        <button type="button" class="chip" role="tab" data-tab="data" aria-selected="false" aria-pressed="false">Data</button>
      </nav>

      <div class="card" id="set-appearance" data-panel="appearance">
        <h2 class="card-title">Theme and type</h2>
        <div class="form-grid">
          <fieldset class="field">
            <legend class="field-label">Mode</legend>
            ${segmentedHTML("theme", [["system", "System"], ["light", "Light"], ["dark", "Dark"]], themePref)}
          </fieldset>

          <fieldset class="field" id="color-theme-field">
            <div class="field-head">
              <span class="field-label">Color theme</span>
              <div class="actions">
                <button type="button" class="btn btn-sm" id="import-theme-btn">Import theme</button>
                <button type="button" class="btn btn-sm" id="export-theme-btn">Export current</button>
              </div>
            </div>
            <div id="palette-swatches-host">${paletteSwatchesHTML("palette", getLook("palette"), { allowDelete: true })}</div>
            <p class="hint" id="palette-about" aria-live="polite"></p>
          </fieldset>

          <div class="field">
            <label for="accent">Link color</label>
            <div class="accent-row">
              <input type="color" id="accent" value="${isHex(getLook("accent")) ? getLook("accent") : "#c8a668"}" aria-describedby="accent-hint">
              <button class="btn btn-sm" type="button" id="accent-reset">Use theme's own</button>
            </div>
            <p class="hint" id="accent-hint" aria-live="polite"></p>
          </div>

          <div class="text-preview is-sticky-preview" aria-hidden="true">
            <span class="text-preview-folio">Live preview</span>
            <h3 class="text-preview-head">The Lake at Dusk</h3>
            <div class="msg-body"><p>The tea has gone cold. <em>She sets the cup down without drinking.</em> <span class="q">“You came back later than you said.”</span></p></div>
          </div>

          <details class="more" id="acc-type">
            <summary><span class="more-title">Typography</span><span class="more-val" id="sum-type"></span></summary>
            <div class="form-grid" style="margin-top:var(--s3)">
              <div class="field">
                <div class="field-head">
                  <span class="field-label">Display / heading font</span>
                  <span class="field-live" id="head-font-val"></span>
                </div>
                ${fontPickerHTML("head-font", HEAD_FONTS, getLook("headFont"), { label: "Display font" })}
              </div>
              <div class="field">
                <div class="field-head">
                  <span class="field-label">Chat &amp; reading font</span>
                  <span class="field-live" id="chat-font-val"></span>
                </div>
                ${fontPickerHTML("chat-font", CHAT_FONTS, getLook("chatFont"), { label: "Chat and reading font" })}
                <p class="hint">Atkinson Clear is designed for low vision and tired eyes.</p>
              </div>
              <div class="field">
                <div class="field-head">
                  <span class="field-label">Site UI font</span>
                  <span class="field-live" id="site-font-val"></span>
                </div>
                ${fontPickerHTML("site-font", SITE_FONTS, getLook("siteFont"), { label: "Site UI font" })}
              </div>
              <div class="form-row">
                <fieldset class="field">
                  <legend class="field-label">Site text size</legend>
                  ${segmentedHTML("text-size", SIZES, textPref)}
                </fieldset>
                <fieldset class="field">
                  <legend class="field-label">Chat message size</legend>
                  ${segmentedHTML("chat-text-size", SIZES, chatTextPref)}
                </fieldset>
              </div>
              <div class="form-row">
                <fieldset class="field">
                  <legend class="field-label">Action style</legend>
                  ${segmentedHTML("chat-actions", [["italic", "Italic"], ["upright", "Upright"]], readPref("chatActions", "italic"))}
                </fieldset>
                <fieldset class="field">
                  <legend class="field-label">Dialogue tint</legend>
                  ${segmentedHTML("chat-quotes", [["tint", "Tinted"], ["plain", "Plain"]], readPref("chatQuotes", "tint"))}
                </fieldset>
              </div>
            </div>
          </details>

          <details class="more" id="acc-surface">
            <summary><span class="more-title">Layout &amp; surface</span><span class="more-val" id="sum-surface"></span></summary>
            <div class="form-grid" style="margin-top:var(--s3)">
              <div class="form-row">
                <fieldset class="field" id="surface-style-field">
                  <legend class="field-label">Surface depth</legend>
                  ${segmentedHTML("surface-style", SURFACE_STYLES, getPref("surfaceStyle"))}
                </fieldset>
                <fieldset class="field">
                  <legend class="field-label">Surface textures</legend>
                  ${segmentedHTML("textures", TEXTURES, getPref("textures"))}
                </fieldset>
              </div>
              <div class="form-row">
                <fieldset class="field" id="corners-field">
                  <legend class="field-label">Corners</legend>
                  <div id="corners-host">${segmentedHTML("corners", cornerChoices(), getLook("corners"))}</div>
                </fieldset>
                <fieldset class="field">
                  <legend class="field-label">Avatar frame</legend>
                  ${segmentedHTML("avatar-shape", AVATAR_SHAPES, getPref("avatarShape"))}
                </fieldset>
              </div>
              <div class="form-row">
                <fieldset class="field">
                  <legend class="field-label">Reading width</legend>
                  ${segmentedHTML("measure", MEASURES, getPref("measure"))}
                  <p class="hint">On larger screens. Compact keeps lines near 65 letters.</p>
                </fieldset>
                <fieldset class="field">
                  <legend class="field-label">Message spacing</legend>
                  ${segmentedHTML("chat-density", CHAT_DENSITIES, getPref("chatDensity"))}
                </fieldset>
              </div>
              <div class="form-row">
                <fieldset class="field">
                  <legend class="field-label">Chat layout</legend>
                  ${segmentedHTML("chat-layout", [["chat", "Chat"], ["novel", "Novel"], ["messages", "Messages"]], readPref("chatLayout", "chat"))}
                </fieldset>
                <fieldset class="field">
                  <legend class="field-label">Chat narration</legend>
                  ${segmentedHTML("chat-narration", [["show", "Show"], ["hide", "Hide"]], readPref("chatNarration", "show"))}
                </fieldset>
              </div>
              <fieldset class="field">
                <legend class="field-label">Picture size</legend>
                ${segmentedHTML("chat-pic", [["sm", "Small"], ["md", "Medium"], ["lg", "Large"]], readPref("chatPic", "lg"))}
              </fieldset>
            </div>
          </details>

          <label class="check">
            <input type="checkbox" id="sync-looks-set" ${settings.appearance?.syncLooks !== false ? "checked" : ""}>
            <span>Use this look on all my devices<small>When you are signed in.</small></span>
          </label>

          <div class="field">
            <div class="actions"><button type="button" class="btn btn-sm" id="reset-looks">Reset to default look</button></div>
          </div>
        </div>
      </div>

      <div class="card" id="set-background" data-panel="appearance">
        <h2 class="card-title">Default chat background</h2>
        <p class="lead">Used for every character that has no background of its own.</p>
        <div class="form-grid">
          <div id="bg">${imagePickerHTML("bg-file", {
            label: "Upload background",
            hint: "Dimmed behind your chats so the text stays readable.",
            cls: "bg-edit",
          })}</div>
          ${sliderHTML({
            id: "dim", label: "Dim behind the text", min: 0.4, max: 0.98, step: 0.02,
            value: settings.backgroundDim, hint: "Higher hides more of the picture. Keep it high enough to read comfortably.",
          })}
        </div>
      </div>

      <div class="card" id="set-memory" data-panel="chat" hidden>
        <h2 class="card-title">Memory</h2>
        <p class="lead">Keeps long stories consistent by tracking the scene, feelings and lasting facts.</p>
        <div class="form-grid">
          <label class="check"><input type="checkbox" id="mem-antidrift" ${settings.memory.antiDrift !== false ? "checked" : ""}>
            <span>Smart memory for new chats<small>Keeps the scene, feelings and lasting facts. Off: older messages become written chapters instead.</small></span></label>
          <label class="check"><input type="checkbox" id="mem-enabled" ${settings.memory.enabled ? "checked" : ""}>
            <span>Update memory automatically<small>Runs in the background as your story moves along.</small></span></label>
          <label class="check"><input type="checkbox" id="mem-director" ${settings.memory.director ? "checked" : ""}>
            <span>Scene Director on by default<small>Plans the pacing before each reply, with one extra request. Edit its prompt in <a href="#/prompt">Prompt Craft</a>.</small></span></label>
          <details class="more">
            <summary>More settings <span class="count">${settings.memory.windowSize ?? 24} msgs · every ${settings.memory.syncEvery ?? 6} replies</span></summary>
            <div class="form-grid" style="margin-top:var(--s3)">
              ${sliderHTML({
                id: "mem-window", label: "Recent messages sent in full", min: 6, max: 60, step: 1,
                value: settings.memory.windowSize ?? 24, hint: "20 to 30 suits most models, 10 to 16 small ones. Raise Context size on the Prompt page to fit.",
              })}
              ${sliderHTML({
                id: "mem-sync-every", label: "Update memory every N replies", min: 3, max: 12, step: 1,
                value: settings.memory.syncEvery ?? 6, hint: "Default 6. It also updates after the second reply and after a time skip.",
              })}
              <div class="field">
                <label for="mem-utility-model">Model for memory updates <span class="count">optional</span></label>
                <input type="text" id="mem-utility-model" value="${esc(settings.memory.utilityModel ?? "")}" placeholder="e.g. google/gemini-2.5-flash, gpt-4o-mini (leave empty to use active model)" autocomplete="off" spellcheck="false">
                <p class="hint">A cheaper model for memory updates and the Scene Director. Empty uses your chat model.</p>
              </div>
              <div id="mem-classic-wrap" ${settings.memory.antiDrift !== false ? "hidden" : ""}>
                ${sliderHTML({
                  id: "mem-every", label: "Messages per written chapter", min: 6, max: 60, step: 2,
                  value: settings.memory.every, hint: "Used only when smart memory is off for a chat.",
                })}
              </div>
            </div>
          </details>
        </div>
      </div>

      <div class="card" id="set-chat" data-panel="chat" hidden>
        <h2 class="card-title">Chat behavior</h2>
        <p class="lead">How messages send, and optional helpers around each reply.</p>
        <div class="form-grid">
          <fieldset class="field">
            <legend class="field-label">Controls &amp; pacing</legend>
            <label class="check"><input type="checkbox" id="enter" ${settings.enterToSend ? "checked" : ""}>
              <span>Enter sends the message<small>Off: Enter adds a new line and Ctrl+Enter sends. Handy on phones.</small></span></label>
            <label class="check"><input type="checkbox" id="text-pace" ${settings.textPace?.enabled !== false ? "checked" : ""}>
              <span>Chat mode replies arrive beat by beat<small>Spoken lines appear one at a time with a brief pause. Tap dots to show all at once.</small></span></label>
            <label class="check"><input type="checkbox" id="confirm-on" ${settings.confirm.enabled ? "checked" : ""}>
              <span>Ask before changing a chat<small>Before deleting a message, saving an edit, branching, or removing a character.</small></span></label>
            <label class="check"><input type="checkbox" id="retry-on" ${settings.retry.tries > 0 ? "checked" : ""}>
              <span>Retry automatically when the model is busy<small>Retries up to 3 times on busy/overloaded errors; Stop cancels immediately.</small></span></label>
          </fieldset>
          <fieldset class="field">
            <legend class="field-label">Reply helpers</legend>
            <label class="check"><input type="checkbox" id="repetition-on" ${settings.repetition.enabled !== false ? "checked" : ""}>
              <span>Keep replies from repeating themselves <span class="count">free</span><small>Detects repeated openings and phrases locally and asks the model to vary them.</small></span></label>
            <label class="check"><input type="checkbox" id="recap-auto" ${settings.recap.auto ? "checked" : ""}>
              <span>Recap after a 12-hour break <span class="count">1 API call</span><small>Shows a brief summary of where the story left off when you return.</small></span></label>
            <label class="check"><input type="checkbox" id="journal-on" ${settings.journal.auto ? "checked" : ""}>
              <span>Let characters keep a private journal <span class="count">1 API call</span><small>Writes a short diary entry when you leave after ${settings.journal.every}+ new messages.</small></span></label>
            <label class="check"><input type="checkbox" id="check-auto" ${settings.check.auto ? "checked" : ""}>
              <span>Check every reply for staying in character <span class="count">extra API call</span><small>Flags replies that contradict the character's definition.</small></span></label>
          </fieldset>
          <details class="more">
            <summary>Keyboard shortcuts</summary>
            <ul class="hint shortcut-list">
              <li><code>Enter</code> send · <code>Shift+Enter</code> new line</li>
              <li><code>Esc</code> stop the reply being written</li>
              <li><code>Alt+W</code> write my reply · <code>Alt+S</code> ideas for what to say</li>
              <li><code>Alt+D</code> direct the next reply · <code>Alt+T</code> translate my message</li>
              <li><code>Ctrl+Enter</code> save an edited message · <code>Esc</code> cancel editing</li>
              <li><code>Ctrl+S</code> save in the character editor</li>
            </ul>
          </details>
        </div>
      </div>

      <div class="card" id="set-avoid" data-panel="chat" hidden>
        <h2 class="card-title">Phrases to avoid</h2>
        <p class="lead">Words and phrases models overuse. Every reply is told to avoid them, and any that slip in can be rewritten in one click.</p>
        <div class="form-grid">
          <label class="check"><input type="checkbox" id="avoid-on" ${settings.avoid.enabled ? "checked" : ""}>
            <span>Avoid these phrases<small>Adds one concise rule to every request.</small></span></label>
          <details class="more">
            <summary>Edit phrase list <span class="count">${settings.avoid.phrases.length} phrases</span></summary>
            <div class="field" style="margin-top:var(--s3)"><label for="avoid-list">One per line</label>
              <textarea id="avoid-list" class="tall" spellcheck="false" aria-describedby="avoid-hint">${esc(settings.avoid.phrases.join("\n"))}</textarea>
              <p class="hint" id="avoid-hint">Not case-sensitive. Short, distinctive clichés work best.</p></div>
          </details>
        </div>
      </div>

      <div class="card" id="set-content" data-panel="story" hidden>
        <h2 class="card-title">Mature content</h2>
        <p class="lead">What the model may write in your stories. Off by default. Mature and Explicit are for adults only.</p>
        <div class="form-grid">
          <fieldset class="field">
            <legend class="field-label">Level</legend>
            ${segmentedHTML("content-level", [["off", "Off"], ["mature", "Mature"], ["explicit", "Explicit"]], contentPref)}
            <p class="hint" id="content-about"></p>
          </fieldset>
          <p class="note">${icon("info")}<span>Characters in any sexual content are always adults. Provider rules still apply, and individual characters can stay safe for work in their settings.</span></p>
        </div>
      </div>

      <div class="card" id="set-bond" data-panel="story" hidden>
        <h2 class="card-title">Bond</h2>
        <p class="lead">How a character's feelings toward you evolve over a story.</p>
        <div class="form-grid">
          <label class="check"><input type="checkbox" id="bond-enabled" ${settings.bond.enabled ? "checked" : ""}>
            <span>Track bond in stories<small>Moves the bond meter in the chat header and informs the character where you stand.</small></span></label>
          ${sliderHTML({
            id: "bond-start", label: "Starting bond", min: 0, max: 100, step: 1,
            value: settings.bond.start, hint: "0 is lowest, 100 is highest. New stories begin here.",
          })}
        </div>
      </div>

      <div class="card" id="set-languages" data-panel="story" hidden>
        <h2 class="card-title">Languages</h2>
        <p class="lead">Translate messages in stories into your language, or write in your language and send in the story's language.</p>
        <div class="form-row">
          <div class="field">
            <label for="lang-mine">Your language</label>
            <input type="text" id="lang-mine" list="languages" value="${esc(settings.translate.mine)}" placeholder="${esc(browserLanguage())}" autocomplete="off">
            <p class="hint">Empty uses your browser's language (${esc(browserLanguage())}).</p>
          </div>
          <div class="field">
            <label for="lang-chat">Language of your stories</label>
            <input type="text" id="lang-chat" list="languages" value="${esc(settings.translate.chat)}" autocomplete="off">
            <p class="hint">Your outgoing messages are translated into this before sending.</p>
          </div>
        </div>
        <datalist id="languages">${LANGUAGES.map((l) => `<option value="${l}">`).join("")}</datalist>
      </div>

      <div class="card" id="set-usage" data-panel="usage" hidden>
        <h2 class="card-title" id="usage-title">Usage</h2>
        <p class="lead">Tokens sent to and received from your API by this browser across replies and background tasks.</p>
        <div class="form-grid">
          <div id="usage-body"></div>
          <details class="more">
            <summary>Prices, for a cost estimate</summary>
            <div class="form-row" style="margin-top:var(--s3)">
              <div class="field"><label for="price-in">Input, US$ per million tokens</label>
                <input type="number" id="price-in" min="0" step="0.01" inputmode="decimal" value="${esc(settings.usage.priceIn)}" placeholder="e.g. 3"></div>
              <div class="field"><label for="price-out">Output, US$ per million tokens</label>
                <input type="number" id="price-out" min="0" step="0.01" inputmode="decimal" value="${esc(settings.usage.priceOut)}" placeholder="e.g. 15"></div>
              <div class="field"><label for="price-cached">Cached input, US$ per million tokens</label>
                <input type="number" id="price-cached" min="0" step="0.001" inputmode="decimal" value="${esc(settings.usage.priceCached ?? "")}" placeholder="optional"></div>
            </div>
            <p class="hint">Find these on your provider's pricing page. Leave cached input empty to count cached tokens at the input price.</p>
          </details>
        </div>
      </div>

      <div class="card" id="set-data" data-panel="data" hidden>
        <h2 class="card-title">Your data &amp; backups</h2>
        <div class="sync-callout" id="sync-callout"></div>
        <p class="lead" id="usage">Everything lives in this browser's storage.</p>
        <p class="hint" id="last-backup"></p>
        <div class="form-grid">
          <label class="check"><input type="checkbox" id="with-keys">
            <span>Include API keys in the backup<small>Only if you will keep the file private.</small></span></label>
          <div class="field">
            <div class="actions">
              <button class="btn btn-primary" type="button" id="backup">Download backup</button>
              <button class="btn" type="button" id="restore">Restore from backup</button>
              <button class="btn" type="button" id="persist" hidden>Protect from automatic cleanup</button>
            </div>
            <p class="hint">Restoring adds to your library and replaces items it already has. To free space, download a backup, then delete old stories or large pictures.</p>
          </div>
          <details class="more" id="set-danger">
            <summary>Danger zone <span class="count">Reset browser data</span></summary>
            <div class="form-grid" style="margin-top:var(--s3)">
              <p class="hint">Deletes every character, story, persona, lore entry, preset, and saved key on this browser. Built-in characters return on reload.</p>
              <div class="actions"><button class="btn btn-danger" type="button" id="wipe">Delete all data</button></div>
            </div>
          </details>
        </div>
      </div>

      <div class="card" id="set-install" data-panel="data" hidden>
        <h2 class="card-title">Install &amp; help</h2>
        <p class="lead">Install MoonPaper as an app for full-screen offline browsing, or revisit the tour anytime. Press <kbd>Ctrl K</kbd> anywhere to jump to any page or action.</p>
        <div class="form-grid">
          <div id="install-box" aria-live="polite"></div>
          <div class="actions">
            <button class="btn" type="button" id="show-tour">Welcome tour</button>
            <button class="btn" type="button" id="show-news">What's new</button>
            <a class="btn" href="#/account?edit=1">Edit profile</a>
          </div>
        </div>
      </div>
    </div>`;

  // ---------- Category tabs + deep-link focus ----------
  let activeTab = "appearance";
  try {
    const savedTab = sessionStorage.getItem("settingsTab");
    if (savedTab && ["appearance", "chat", "story", "usage", "data"].includes(savedTab)) activeTab = savedTab;
  } catch {}
  if (tabParam) activeTab = tabParam;
  function setTab(tab, { scroll = false } = {}) {
    activeTab = tab;
    try { sessionStorage.setItem("settingsTab", tab); } catch {}
    // The address names the tab, so a reload or a shared link opens it. No new history entry.
    if (location.hash !== `#/settings/${tab}`) history.replaceState(history.state, "", `#/settings/${tab}`);
    $$(".settings-jump [data-tab]", main).forEach((b) => {
      const on = b.dataset.tab === tab;
      b.setAttribute("aria-selected", String(on));
      b.setAttribute("aria-pressed", String(on));
    });
    $$("[data-panel]", main).forEach((card) => {
      card.hidden = card.dataset.panel !== tab;
    });
    if (scroll) window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  setTab(activeTab);

  const focusSection = (el) => {
    if (!el) return;
    const panel = el.dataset.panel || el.closest("[data-panel]")?.dataset.panel;
    if (panel) setTab(panel);
    if (el.tagName === "DETAILS") el.open = true;
    el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    const h = el.querySelector("h2, summary");
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    el.classList.remove("flash-card");
    void el.offsetWidth;
    el.classList.add("flash-card");
  };
  $(".settings-jump", main).addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b) return;
    setTab(b.dataset.tab, { scroll: false });
  });
  $("#mem-antidrift", main).addEventListener("change", (e) => {
    const wrap = $("#mem-classic-wrap", main);
    if (wrap) wrap.hidden = e.target.checked;
  });

  // ---------- Phrases to avoid ----------
  $("#avoid-on", main).addEventListener("change", (e) => saveSettings({ avoid: { enabled: e.target.checked } }));
  const saveAvoid = debounce(() => {
    const phrases = [...new Set($("#avoid-list", main).value.split("\n").map((x) => x.trim()).filter(Boolean))];
    saveSettings({ avoid: { phrases } });
  }, 500);
  $("#avoid-list", main).addEventListener("input", saveAvoid);

  async function paintUsage() {
    if (!navigator.storage?.estimate) return;
    const { usage, quota } = await navigator.storage.estimate();
    const persisted = await navigator.storage.persisted?.();
    $("#usage", main).textContent = `Using ${bytes(usage)} of about ${bytes(quota)} available in this browser.${persisted ? " Protected from automatic cleanup." : ""}`;
    $("#persist", main).hidden = persisted || !navigator.storage.persist;
  }

  const persistAppearanceSnapshot = debounce(async () => {
    if (!$("#sync-looks-set", main)?.checked) return;
    const updatedAt = Date.now();
    try { localStorage.setItem("lookSyncedAt", String(updatedAt)); } catch {}
    await saveSettings({ appearance: { syncLooks: true, snapshot: captureLookSnapshot(), customThemes: getCustomThemes(), updatedAt } });
  }, 350);

  $$('input[name="theme"]', main).forEach((r) => r.addEventListener("change", () => {
    const pref = r.value;
    try { pref === "system" ? localStorage.removeItem("theme") : localStorage.setItem("theme", pref); } catch {}
    const dark = pref === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : pref === "dark";
    const root = document.documentElement;
    root.classList.add("theme-switching");
    root.dataset.theme = dark ? "dark" : "light";
    void root.offsetHeight;
    requestAnimationFrame(() => root.classList.remove("theme-switching"));
    $("#theme-toggle").setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
    paintAccent();
    persistAppearanceSnapshot();
  }));

  const setRadio = (name, val) => {
    const el = $(`input[name="${name}"][value="${CSS.escape(String(val))}"]`, main);
    if (el) el.checked = true;
  };
  const paintSummaries = () => {
    const headName = fontShortLabel(HEAD_FONTS, getLook("headFont"));
    const chatName = fontShortLabel(CHAT_FONTS, getLook("chatFont"));
    const siteName = fontShortLabel(SITE_FONTS, getLook("siteFont"));
    const sumType = $("#sum-type", main);
    if (sumType) sumType.textContent = `${headName} · ${chatName}`;

    const surfaceLabel = SURFACE_STYLES.find(([k]) => k === getPref("surfaceStyle"))?.[1] ?? "Flat";
    const tex = TEXTURES.find(([k]) => k === getPref("textures"))?.[1] ?? "Clean";
    const corner = cornerChoices().find(([k]) => k === getLook("corners"))?.[1] ?? "Stationery";
    const sumSurf = $("#sum-surface", main);
    if (sumSurf) sumSurf.textContent = `${surfaceLabel} · ${tex} · ${corner}`;

    const hv = $("#head-font-val", main);
    if (hv) hv.textContent = headName;
    const cv = $("#chat-font-val", main);
    if (cv) cv.textContent = chatName;
    const sv = $("#site-font-val", main);
    if (sv) sv.textContent = siteName;
  };
  const paintAbout = () => {
    const p = allThemes().find((x) => x.key === getLook("palette"));
    $("#palette-about", main).textContent = p?.about ?? "";
  };
  // A custom accent can vanish into some backgrounds; say so when it does.
  function paintAccent() {
    const own = isHex(getLook("accent"));
    $("#accent-reset", main).hidden = !own;
    const surface = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim();
    // Measured on the color in use: looks.js already moves a pick until it reads in each mode.
    const probe = $("#accent-hint", main);
    probe.style.color = "var(--accent)";
    const used = `#${(getComputedStyle(probe).color.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
    probe.style.color = "";
    if (!own && isHex(used)) $("#accent", main).value = used;
    const weak = own && isHex(surface) && isHex(used) && contrast(used, surface) < 3;
    $("#accent-hint", main).textContent = weak
      ? "This color is hard to see on the current background."
      : own ? "Used in place of the theme's own." : "Using the theme's own.";
    $("#accent-hint", main).classList.toggle("error-text", weak);
  }
  const repaintSwatches = () => {
    const host = $("#palette-swatches-host", main);
    if (!host) return;
    host.innerHTML = paletteSwatchesHTML("palette", getLook("palette"), { allowDelete: true });
  };
  const swatchesHost = $("#palette-swatches-host", main);
  swatchesHost.addEventListener("change", (e) => {
    const r = e.target.closest('input[name="palette"]');
    if (!r) return;
    setLook("palette", r.value);
    // A season can bring its own corners and headings, so show what is on now.
    $("#corners-host", main).innerHTML = segmentedHTML("corners", cornerChoices(), getLook("corners"));
    setFontPickerValue(main, "head-font", getLook("headFont"));
    paintSummaries();
    paintAbout();
    paintAccent();
    persistAppearanceSnapshot();
  });
  swatchesHost.addEventListener("click", async (e) => {
    const del = e.target.closest("[data-del-theme]");
    if (!del) return;
    e.preventDefault();
    e.stopPropagation();
    const id = del.dataset.delTheme;
    const target = getCustomThemes().find((t) => t.id === id);
    if (!target) return;
    const ok = await confirmDialog({
      title: `Remove “${target.name}”?`,
      body: "Deletes this imported color theme from your library. You can always re-import its JSON later.",
      confirm: "Remove",
      danger: true,
    });
    if (!ok) return;
    deleteCustomTheme(id);
    repaintSwatches();
    paintAbout();
    paintAccent();
    persistAppearanceSnapshot();
    toast(`Removed theme “${target.name}”.`);
  });

  $("#reset-looks", main).addEventListener("click", async () => {
    const ok = await confirmDialog({
      title: "Reset to the default look?",
      body: "Color theme, link color, fonts and layout go back to The Night Post. Light or dark mode, imported themes, characters and stories stay.",
      confirm: "Reset look",
    });
    if (!ok) return;
    resetLooks();
    persistAppearanceSnapshot();
    await render(main);
    toast("Back to the default look.", "ok");
  });

  $("#export-theme-btn", main).addEventListener("click", () => {
    const active = allThemes().find((x) => x.key === getLook("palette"));
    const slug = (active?.key === "paper" ? "dark-magic-academia" : active?.key || "theme").replace(/[^a-z0-9_-]+/gi, "-");
    download(`${slug}.moonpaper-theme.json`, exportCurrentThemeJSON());
    toast(`Exported “${active?.label ?? "theme"}” JSON.`, "ok");
  });

  $("#import-theme-btn", main).addEventListener("click", () => {
    const dlg = openDialog(`
      <form class="dialog-body" id="import-theme-form">
        <h2>Import color theme</h2>
        <p class="hint">Upload a <code>moonpaper-theme</code> v1 JSON file or paste JSON below. Custom themes only change colors. Your fonts and layout stay untouched.</p>
        <div class="actions">
          <button type="button" class="btn btn-sm" id="theme-file-btn">Choose JSON file</button>
          <button type="button" class="btn btn-sm btn-quiet" id="theme-sample-btn">Load template</button>
        </div>
        <div class="field">
          <label for="theme-json-input">Theme JSON</label>
          <textarea id="theme-json-input" class="mono tall" spellcheck="false" placeholder='{"format":"moonpaper-theme","version":1,"id":"velvet-nocturne","name":"Velvet Nocturne","modes":{"dark":{...},"light":{...}}}'></textarea>
          <p class="hint" id="theme-json-status" aria-live="polite"></p>
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn" id="theme-import-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="theme-import-apply" disabled>Save &amp; apply theme</button>
        </div>
      </form>`);
    const ta = $("#theme-json-input", dlg);
    const status = $("#theme-json-status", dlg);
    const applyBtn = $("#theme-import-apply", dlg);
    let parsedTheme = null;
    const validateInput = () => {
      const text = ta.value.trim();
      parsedTheme = null;
      if (!text) {
        status.textContent = "Paste a moonpaper-theme JSON object or pick a .json file.";
        status.classList.remove("error-text");
        applyBtn.disabled = true;
        return;
      }
      try {
        parsedTheme = parseThemeJSON(text);
        const modeList = [parsedTheme.modes.dark ? "dark" : "", parsedTheme.modes.light ? "light" : ""].filter(Boolean).join(" & ");
        status.textContent = `Valid theme: “${parsedTheme.name}” (${modeList} mode${parsedTheme.author ? `, by ${parsedTheme.author}` : ""}).`;
        status.classList.remove("error-text");
        applyBtn.disabled = false;
      } catch (err) {
        status.textContent = err.message;
        status.classList.add("error-text");
        applyBtn.disabled = true;
      }
    };
    ta.addEventListener("input", validateInput);
    $("#theme-file-btn", dlg).addEventListener("click", async () => {
      const file = await pickFile(".json,application/json");
      if (!file) return;
      if (file.size > 128_000) {
        status.textContent = "Theme file is too large (max 128 KB).";
        status.classList.add("error-text");
        return;
      }
      ta.value = await file.text();
      validateInput();
    });
    $("#theme-sample-btn", dlg).addEventListener("click", () => {
      ta.value = exportCurrentThemeJSON();
      validateInput();
    });
    $("#theme-import-cancel", dlg).addEventListener("click", () => dlg.close());
    $("#import-theme-form", dlg).addEventListener("submit", (e) => {
      e.preventDefault();
      if (!parsedTheme) return;
      const saved = saveCustomTheme(parsedTheme);
      setLook("palette", saved.id);
      dlg.close();
      repaintSwatches();
      paintAbout();
      paintAccent();
      persistAppearanceSnapshot();
      toast(`Imported and applied “${saved.name}”.`, "ok");
    });
    validateInput();
    setTimeout(() => ta.focus(), 20);
  });

  $("#accent", main).addEventListener("input", (e) => { setLook("accent", e.target.value); paintAccent(); persistAppearanceSnapshot(); });
  $("#accent-reset", main).addEventListener("click", () => { setLook("accent", ""); paintAccent(); persistAppearanceSnapshot(); });
  $("#corners-host", main).addEventListener("change", (e) => { setLook("corners", e.target.value); paintSummaries(); persistAppearanceSnapshot(); });
  wireFontPicker(main, "site-font", (v) => { setLook("siteFont", v); paintSummaries(); persistAppearanceSnapshot(); });
  wireFontPicker(main, "head-font", (v) => { setLook("headFont", v); paintSummaries(); persistAppearanceSnapshot(); });
  wireFontPicker(main, "chat-font", (v) => { setLook("chatFont", v); paintSummaries(); persistAppearanceSnapshot(); });
  let fontsPreloaded = false;
  $("#acc-type", main)?.addEventListener("toggle", (e) => {
    if (e.currentTarget.open && !fontsPreloaded) {
      fontsPreloaded = true;
      preloadFontPreviews([...SITE_FONTS, ...HEAD_FONTS, ...CHAT_FONTS]);
    }
  });
  paintAbout();
  paintAccent();
  paintSummaries();

  const wirePref = (radioName, prefKey) => $$(`input[name="${radioName}"]`, main).forEach((r) => r.addEventListener("change", () => {
    setPref(prefKey, r.value);
    paintSummaries();
    persistAppearanceSnapshot();
  }));
  wirePref("text-size", "textSize");
  wirePref("chat-text-size", "chatTextSize");
  wirePref("chat-narration", "chatNarration");
  wirePref("chat-layout", "chatLayout");
  wirePref("chat-pic", "chatPic");
  wirePref("chat-quotes", "chatQuotes");
  wirePref("chat-actions", "chatActions");
  wirePref("measure", "measure");
  wirePref("textures", "textures");
  wirePref("surface-style", "surfaceStyle");
  wirePref("avatar-shape", "avatarShape");
  wirePref("chat-density", "chatDensity");

  $("#sync-looks-set", main).addEventListener("change", async (e) => {
    const enabled = e.target.checked;
    const patch = enabled
      ? { syncLooks: true, snapshot: captureLookSnapshot(), customThemes: getCustomThemes(), updatedAt: Date.now() }
      : { syncLooks: false };
    await saveSettings({ appearance: patch });
    toast(enabled ? "Appearance preferences will sync across devices." : "Appearance preferences stay on this device only.", "ok");
  });

  $("#enter", main).addEventListener("change", (e) => saveSettings({ enterToSend: e.target.checked }).then(() => toast("Saved.", "ok")));

  imagePicker($("#bg", main), {
    get: () => settings.chatBackground,
    set: (v) => { settings.chatBackground = v; saveSettings({ chatBackground: v }).then(() => toast("Saved.", "ok")); },
    crop: { aspect: 16 / 9, outW: 1600, outH: 900, quality: 0.82, title: "Crop the chat background" },
    preview: (url) => {
      const safe = safeImgSrc(url);
      return safe
        ? `<span class="bg-thumb"><img src="${esc(safe)}" alt="" referrerpolicy="no-referrer"></span>`
        : `<span class="bg-thumb is-empty">No background</span>`;
    },
  });
  const saveDim = debounce(() => saveSettings({ backgroundDim: Number($("#dim", main).value) }), 300);
  wireSlider(main, "dim", saveDim);
  const saveMemPatch = async (patch, silent = false) => {
    settings.memory = (await saveSettings({ memory: { ...settings.memory, ...patch } })).memory;
    if (!silent) toast("Saved.", "ok");
  };
  $("#mem-antidrift", main).addEventListener("change", (e) => saveMemPatch({ antiDrift: e.target.checked }));
  $("#mem-director", main).addEventListener("change", (e) => saveMemPatch({ director: e.target.checked }));
  const saveWindow = debounce(() => {
    const windowSize = Math.min(60, Math.max(6, Number($("#mem-window", main).value) || 24));
    saveMemPatch({ windowSize }, true);
  }, 300);
  wireSlider(main, "mem-window", saveWindow);
  const saveSyncEvery = debounce(() => {
    const syncEvery = Math.min(12, Math.max(3, Number($("#mem-sync-every", main).value) || 6));
    saveMemPatch({ syncEvery }, true);
  }, 300);
  wireSlider(main, "mem-sync-every", saveSyncEvery);
  const saveUtilityModel = debounce(() => {
    saveMemPatch({ utilityModel: $("#mem-utility-model", main).value.trim() });
  }, 500);
  $("#mem-utility-model", main).addEventListener("input", saveUtilityModel);
  $("#mem-enabled", main).addEventListener("change", (e) => saveMemPatch({ enabled: e.target.checked }));
  const saveEvery = debounce(() => {
    const every = Math.min(60, Math.max(6, Number($("#mem-every", main).value) || 20));
    saveMemPatch({ every }, true);
  }, 300);
  wireSlider(main, "mem-every", saveEvery);
  const saveLangs = debounce(async () => {
    settings.translate = (await saveSettings({ translate: {
      mine: $("#lang-mine", main).value.trim(),
      chat: $("#lang-chat", main).value.trim() || "English",
    } })).translate;
    toast("Saved.", "ok");
  }, 500);
  $("#lang-mine", main).addEventListener("input", saveLangs);
  $("#lang-chat", main).addEventListener("input", saveLangs);
  // ---- Usage ----
  async function paintUsageStats() {
    const usage = await getUsage();
    const body = $("#usage-body", main);
    const price = { in: Number(settings.usage.priceIn), out: Number(settings.usage.priceOut), cached: settings.usage.priceCached };
    const priced = price.in > 0 || price.out > 0;
    // Cached input at its own price when one is given (per-model rows have no cached count).
    const hitPrice = price.cached !== "" && price.cached != null && Number(price.cached) >= 0 ? Number(price.cached) : (price.in || 0);
    const cost = (d) => (((d.prompt - (d.cached ?? 0)) * (price.in || 0)) + (d.cached ?? 0) * hitPrice + d.completion * (price.out || 0)) / 1e6;
    const money = (n) => (n < 0.01 && n > 0 ? "under $0.01" : `$${n.toFixed(2)}`);
    const range = (n) => {
      const out = { prompt: 0, completion: 0, requests: 0, estimated: 0, cached: 0, reasoning: 0, models: {} };
      for (let i = 0; i < n; i++) {
        const d = usage.days[dayKey(Date.now() - i * 86400000)];
        if (!d) continue;
        for (const k of ["prompt", "completion", "requests", "estimated", "cached", "reasoning"]) out[k] += d[k] ?? 0;
        for (const [name, m] of Object.entries(d.models ?? {})) {
          const t = (out.models[name] ??= { prompt: 0, completion: 0, requests: 0 });
          t.prompt += m.prompt; t.completion += m.completion; t.requests += m.requests;
        }
      }
      return out;
    };
    const today = range(1);
    const week = range(7);
    const month = range(30);
    if (!month.requests) {
      body.innerHTML = `<p class="note">${icon("info")}<span>Nothing used yet. Numbers appear here after your first chat reply.</span></p>`;
      return;
    }
    const tile = (k, d) => `<div class="usage-tile"><span class="k">${k}</span>
      <span class="v" data-n="${d.prompt + d.completion}">${shortNumber(d.prompt + d.completion)}</span>
      <span class="s">tokens · ${d.requests} request${d.requests === 1 ? "" : "s"}${priced ? ` · ${money(cost(d))}` : ""}</span></div>`;
    const days = Array.from({ length: 14 }, (_, i) => {
      const t = Date.now() - (13 - i) * 86400000;
      const d = usage.days[dayKey(t)] ?? { prompt: 0, completion: 0, requests: 0 };
      return {
        label: new Date(t).toLocaleDateString([], { month: "short", day: "numeric" }),
        prompt: d.prompt, completion: d.completion, requests: d.requests, total: d.prompt + d.completion,
      };
    });
    const models = Object.entries(month.models).sort((a, b) => (b[1].prompt + b[1].completion) - (a[1].prompt + a[1].completion));
    body.innerHTML = `
      <div class="form-grid">
        <div class="usage-tiles">${tile("Today", today)}${tile("Last 7 days", week)}${tile("Last 30 days", month)}</div>
        <div class="field"><h3 class="field-label">Tokens per day, last 14 days</h3>${usageChartHTML(days)}</div>
        <details class="more">
          <summary>By model, last 30 days</summary>
          <div class="usage-table-wrap">
            <table class="usage-table">
              <thead><tr><th scope="col">Model</th><th scope="col" class="num">Requests</th><th scope="col" class="num">In</th><th scope="col" class="num">Out</th>${priced ? '<th scope="col" class="num">Cost</th>' : ""}</tr></thead>
              <tbody>${models.map(([name, m]) => `<tr><td>${esc(name)}</td><td class="num">${m.requests}</td>
                <td class="num">${m.prompt.toLocaleString()}</td><td class="num">${m.completion.toLocaleString()}</td>${priced ? `<td class="num">${money(cost(m))}</td>` : ""}</tr>`).join("")}</tbody>
            </table>
          </div>
        </details>
        ${month.cached ? `<p class="hint">${Math.round((month.cached / Math.max(1, month.prompt)) * 100)}% of input tokens in the last 30 days (${month.cached.toLocaleString()}) were reused from your provider's cache, which most providers charge less for.</p>` : ""}
        ${month.reasoning ? `<p class="hint">${Math.round((month.reasoning / Math.max(1, month.completion)) * 100)}% of output tokens in the last 30 days (${month.reasoning.toLocaleString()}) were the model thinking before it answered, billed as output. Connection → Thinking turns it down or off.</p>` : ""}
        ${month.estimated ? `<p class="hint">${month.estimated} of ${month.requests} requests were estimated at about 4 characters per token, because the provider did not report exact counts.</p>` : ""}
        <div><button class="btn btn-sm btn-quiet btn-danger" type="button" id="usage-clear">Clear usage history</button></div>
      </div>`;
    // The totals count up from zero as the tab opens.
    for (const v of $$(".usage-tile .v[data-n]", body)) {
      v.dataset.value = "0";
      rollNumber(v, Number(v.dataset.n), { format: shortNumber, duration: 800 });
    }
    wireUsageChart($(".usage-chart", body), days);
    $("#usage-clear", body).addEventListener("click", async () => {
      const ok = await confirmDialog({ title: "Clear usage history?", body: "The token counts are removed from this browser. Your chats are not affected.", confirm: "Clear", danger: true });
      if (!ok) return;
      await clearUsage();
      await paintUsageStats();
      $("#usage-title", main).focus?.();
    });
  }
  paintUsageStats();
  const savePrices = debounce(async () => {
    settings.usage = (await saveSettings({ usage: { priceIn: $("#price-in", main).value, priceOut: $("#price-out", main).value, priceCached: $("#price-cached", main).value } })).usage;
    paintUsageStats();
  }, 400);
  $("#price-in", main).addEventListener("input", savePrices);
  $("#price-out", main).addEventListener("input", savePrices);
  $("#price-cached", main).addEventListener("input", savePrices);

  // ---- Install ----
  function paintInstall() {
    const box = $("#install-box", main);
    const state = installState();
    box.innerHTML = {
      installed: `<p class="note">${icon("check")}<span>Installed. You are using MoonPaper as an app.</span></p>`,
      ready: `<button class="btn" type="button" id="install">Install app</button>`,
      ios: `<ol class="steps-list"><li>Tap the <strong>Share</strong> button in Safari's toolbar.</li>
        <li>Choose <strong>Add to Home Screen</strong>.</li><li>Tap <strong>Add</strong>.</li></ol>`,
      manual: `<p class="hint">Open your browser's menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
        If you do not see it, your browser may not support installing sites; Chrome and Edge do.</p>`,
    }[state];
    $("#install", box)?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true; btn.classList.add("is-loading"); btn.setAttribute("aria-busy", "true");
      const ok = await promptInstall();
      toast(ok ? "Installing. Look for MoonPaper on your home screen or app list." : "Not installed. You can install any time from here.", ok ? "ok" : "info");
      paintInstall();
    });
  }
  paintInstall();
  const stopInstall = onInstallChange(paintInstall);

  // ---- Mature content, behind an 18+ check ----
  const CONTENT_ABOUT = {
    off: "No instruction is added. The model follows its own defaults, usually suitable for general audiences.",
    mature: "Violence, dark themes, strong language and romance. Sexual content stays implied, never explicit.",
    explicit: "Explicit sexual content, graphic violence and dark themes, written without censoring or fading to black.",
  };
  const paintContent = (level) => { $("#content-about", main).textContent = CONTENT_ABOUT[level]; };
  paintContent(contentPref);
  $$('input[name="content-level"]', main).forEach((r) => r.addEventListener("change", async () => {
    let level = r.value;
    if (level !== "off" && !settings.content.adult) {
      const adult = await confirmDialog({
        title: "Are you 18 or older?",
        body: "Mature and Explicit content is for adults only. Only continue if you are 18 or older and it is legal for you to view this content where you live.",
        confirm: "I am 18 or older",
      });
      if (!adult) {
        level = "off";
        $('input[name="content-level"][value="off"]', main).checked = true;
      }
    }
    const adult = settings.content.adult || level !== "off";
    settings.content = (await saveSettings({ content: { level, adult } })).content;
    paintContent(level);
    toast(level === "off" ? "Mature content is off." : `Content level: ${level === "mature" ? "Mature" : "Explicit"}.`, "ok");
  }));

  $("#journal-on", main).addEventListener("change", (e) => saveSettings({ journal: { ...settings.journal, auto: e.target.checked } }).then(() => toast("Saved.", "ok")));
  $("#confirm-on", main).addEventListener("change", (e) => saveSettings({ confirm: { enabled: e.target.checked } }).then(() => toast("Saved.", "ok")));
  $("#recap-auto", main).addEventListener("change", (e) => saveSettings({ recap: { auto: e.target.checked } }).then(() => toast("Saved.", "ok")));
  $("#retry-on", main).addEventListener("change", (e) => saveSettings({ retry: { tries: e.target.checked ? 3 : 0 } }).then(() => toast("Saved.", "ok")));
  $("#text-pace", main).addEventListener("change", (e) => saveSettings({ textPace: { enabled: e.target.checked } }).then(() => toast("Saved.", "ok")));
  $("#repetition-on", main).addEventListener("change", (e) => saveSettings({ repetition: { enabled: e.target.checked } }).then(() => toast("Saved.", "ok")));
  $("#check-auto", main).addEventListener("change", (e) => saveSettings({ check: { auto: e.target.checked } }).then(() => toast("Saved.", "ok")));
  $("#bond-enabled", main).addEventListener("change", (e) => saveSettings({ bond: { ...settings.bond, enabled: e.target.checked } }).then(() => toast("Saved.", "ok")));
  const saveStart = debounce(() => saveSettings({ bond: { ...settings.bond, start: Number($("#bond-start", main).value) } }), 300);
  wireSlider(main, "bond-start", saveStart);

  $("#backup", main).addEventListener("click", async () => {
    const withKeys = $("#with-keys", main).checked;
    try {
      download(`moonpaper-backup-${new Date().toISOString().slice(0, 10)}.json`, await exportAll({ includeKeys: withKeys }));
    } catch {
      toast("The backup couldn't be made. Your stories are still here. Reload the page and try again.", "error");
      return;
    }
    await markBackedUp().catch(() => {}); // the file is what matters; the date can wait
    paintLastBackup();
    toast(withKeys ? "Backup downloaded with API keys included. Keep the file private." : "Backup downloaded.", "ok");
  });
  $("#restore", main).addEventListener("click", async () => {
    const file = await pickFile(".json,application/json");
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!isBackup(data)) throw new Error("That file is not a MoonPaper backup. Pick the .json file you downloaded from here.");
      const ok = await confirmDialog({
        title: "Restore this backup?",
        body: `${data.bots?.length ?? 0} bots, ${data.chats?.length ?? 0} chats, ${data.personas?.length ?? 0} personas and ${data.lore?.length ?? 0} lore entries. Items with the same ID are replaced.`,
        confirm: "Restore",
      });
      if (!ok) return;
      await importAll(data);
      toast("Backup restored.", "ok");
      paintUsage();
    } catch (err) {
      toast(err instanceof SyntaxError ? "That file couldn't be read. It may be damaged, or not a backup."
        : err.name === "StorageError" ? `Nothing was restored, and your library is unchanged. ${err.full ? "The backup is too big for the space this browser has left." : "Reload the page and try again."}`
          : err.message, "error");
    }
  });
  $("#persist", main).addEventListener("click", async () => {
    const ok = await navigator.storage.persist();
    toast(ok ? "Your data is now protected from automatic cleanup." : "The browser declined. Keep a backup to be safe.", ok ? "ok" : "error");
    paintUsage();
  });
  $("#wipe", main).addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "Delete all data?", body: "This cannot be undone. Download a backup first if you might want anything back.", confirm: "Delete everything", danger: true });
    if (!ok) return;
    await wipeAll();
    location.hash = "#/";
    location.reload();
  });

  paintUsage();

  async function paintLastBackup() {
    const at = (await getMeta()).lastBackupAt;
    $("#last-backup", main).textContent = at ? `Last backup: ${timeAgo(at)}.` : "No backup downloaded from this browser yet.";
  }
  paintLastBackup();
  $("#show-tour", main).addEventListener("click", async () => (await import("../help.js")).showTour());
  $("#show-news", main).addEventListener("click", async () => (await import("../help.js")).showWhatsNew());

  function paintSyncCallout(st = getSyncState()) {
    const box = $("#sync-callout", main);
    if (!box) return;
    if (st.user) {
      const sub = st.lastSyncedAt ? `Synced ${timeAgo(st.lastSyncedAt)} · ${st.user.email || st.user.name}` : `Signed in as ${st.user.email || st.user.name}`;
      box.innerHTML = `<div><strong>Cloud sync is on</strong><small>${esc(sub)}</small></div><a class="btn" href="#/account">Manage account</a>`;
    } else {
      box.innerHTML = `<div><strong>Sync across devices</strong><small>Sign in to save your characters, personas, stories, and worlds to one account.</small></div><a class="btn" href="#/account">Sign in</a>`;
    }
  }
  paintSyncCallout();
  const stopSync = onSyncChange(paintSyncCallout);

  const themeObserver = new MutationObserver(() => {
    setRadio("theme", readPref("theme", document.documentElement.dataset.theme || "dark"));
  });
  themeObserver.observe(document.documentElement, { attributeFilter: ["data-theme"] });

  // Opened from the command palette or a reminder: go straight to a section.
  let focus = null;
  try { focus = sessionStorage.getItem("settingsFocus"); sessionStorage.removeItem("settingsFocus"); } catch {}
  if (focus) requestAnimationFrame(() => focusSection($(`#set-${focus}`, main)));
  return { cleanup: () => { stopInstall(); stopSync(); themeObserver.disconnect(); } };
}
