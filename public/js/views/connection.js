import { getConnections, saveConnections, getSettings, saveSettings, newConnection, PROVIDERS, taskModel, modelName } from "../store.js";
import { smallerModel } from "../setup.js";
import { listModels, chatCompletion, serverConfig, normalizeBaseUrl, parseHeaders, parseExtraBody, THINK_LEVELS, thinkLevel, isDeepSeek, providerOf, PLACEMENTS } from "../api.js";
import { $, $$, esc, icon, openMenu, confirmDialog, openDialog, toast, debounce } from "../ui.js";

// Step-by-step key tutorials, one per provider, picked from a dropdown.
const GUIDES = [
  { id: "pawan", name: "Pawan.Krd", label: "Pawan.Krd",
    steps: (ext) => [
      `Go to ${ext("https://pawan.krd", "pawan.krd")}, create an account, and verify your email.`,
      "Open <strong>API Keys</strong> in your dashboard, create a key, and copy it.",
      "Press <strong>Set up Pawan.Krd</strong> below and paste the key into <strong>API key</strong>.",
      "Press <strong>Load list</strong> and pick a CosmosRP model.",
    ],
    note: "Pawan.Krd is a third-party service. Its limits and models change, so check its site if a step looks different." },
  { id: "deepseek", name: "DeepSeek", label: "DeepSeek (cheap, paid)",
    steps: (ext) => [
      `Go to ${ext("https://platform.deepseek.com", "platform.deepseek.com")} and sign up.`,
      "Open <strong>Top up</strong> and add a small amount. A few dollars lasts a long time.",
      "Open <strong>API keys</strong>, choose <strong>Create new API key</strong>, and copy it.",
      "Press <strong>Set up DeepSeek</strong> below, paste the key into <strong>API key</strong>, then press <strong>Load list</strong> and pick a model.",
    ],
    note: "DeepSeek has no free tier: an empty balance gives an \u201cinsufficient balance\u201d error." },
  { id: "openrouter", name: "OpenRouter", label: "OpenRouter (some free models)",
    steps: (ext) => [
      `Go to ${ext("https://openrouter.ai", "openrouter.ai")} and sign up.`,
      "Open <strong>Keys</strong> from your account menu, choose <strong>Create key</strong>, and copy it.",
      "Press <strong>Set up OpenRouter</strong> below and paste the key into <strong>API key</strong>.",
      "Press <strong>Load list</strong>, type <code>free</code> in the Model box, and pick a model ending in <code>:free</code>.",
    ],
    note: "Free models have daily limits and can be busy at peak times. Adding a little credit on OpenRouter raises the limits." },
  { id: "gemini", name: "Gemini", label: "Google Gemini (free tier)",
    steps: (ext) => [
      `Go to ${ext("https://aistudio.google.com", "Google AI Studio")} and sign in with Google.`,
      "Choose <strong>Get API key</strong>, then <strong>Create API key</strong>, and copy it.",
      "Press <strong>Set up Gemini</strong> below and paste the key into <strong>API key</strong>.",
      "Press <strong>Load list</strong> and pick a <strong>Flash</strong> model.",
    ],
    note: "Google's free tier is stricter about mature content, and its terms allow free-tier chats to be used to improve Google's products." },
];

const ADD_API = "add-another";
export async function render(main) {
  let list = await getConnections();
  const settings = await getSettings();
  const server = await serverConfig();
  let conn = list.find((c) => c.id === settings.connectionId) ?? list[0] ?? null;
  let models = [];
  let workModels = []; // of the connection that does the work behind the chat, when it is another one
  const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}<span class="sr-only"> (opens in a new tab)</span></a>`;

  main.innerHTML = `
    <div class="wrap page">
      <div class="page-head">
        <div>
          <h1>Connection</h1>
          <p class="lead">Connect any OpenAI-compatible API, reverse proxy, or local server. Save multiple connections and switch anytime.</p>
        </div>
      </div>
      <div class="card card-tight key-guide">
        <details class="more" id="key-guide" ${list.length ? "" : "open"}>
          <summary>New to this? How to get an API key</summary>
          <div class="prose" style="margin-top:var(--s3)">
            <p>An API key lets this site talk to an AI model for you. Treat it like a password: never post or share it.</p>
            <div class="field">
              <label for="guide-pick">Show me how to set up</label>
              <select id="guide-pick">${GUIDES.map((g) => `<option value="${g.id}">${esc(g.label)}</option>`).join("")}</select>
            </div>
            ${GUIDES.map((g, i) => `<div class="guide-panel" data-panel="${g.id}" ${i ? "hidden" : ""}>
              <ol>${g.steps(ext).map((x) => `<li>${x}</li>`).join("")}</ol>
              <p class="hint">${g.note}</p>
              <div class="actions"><button class="btn btn-primary btn-sm" type="button" data-guide="${g.id}">Set up ${esc(g.name)}</button></div>
            </div>`).join("")}
          </div>
        </details>
      </div>
      <div id="conn-root"></div>
    </div>`;
  const root = $("#conn-root", main);

  $("#guide-pick", main).addEventListener("change", (e) => {
    for (const el of main.querySelectorAll(".guide-panel")) el.hidden = el.dataset.panel !== e.target.value;
  });

  // Guide buttons start a fresh connection for that provider and put the
  // cursor in the key box, so a newcomer only has to paste.
  $(".key-guide", main).addEventListener("click", async (e) => {
    const id = e.target.closest("[data-guide]")?.dataset.guide;
    const p = id && PROVIDERS.find((x) => x.id === id);
    if (!p) return;
    await add({ provider: p.id, name: p.name, baseUrl: p.baseUrl, mode: "relay" });
    $("#key-guide", main).open = false;
    const key = $("#c-key", root);
    key?.scrollIntoView({ block: "center", behavior: "smooth" });
    key?.focus({ preventScroll: true });
  });

  const persist = debounce(async () => {
    await saveConnections(list);
    $("#c-state", root) && ($("#c-state", root).textContent = "Saved");
  }, 300);

  function paint() {
    if (!conn) {
      root.innerHTML = `<div class="empty"><h2>No connection yet</h2>
        <p>Add the base URL and key from your provider or proxy. Keys stay stored only in this browser.</p>
        <div class="actions"><button class="btn btn-primary" type="button" id="c-add">Add connection</button>
        ${server.serverKey ? `<button class="btn" type="button" id="c-add-server">Use this site's key</button>` : ""}</div></div>`;
      $("#c-add", root).addEventListener("click", () => add());
      $("#c-add-server", root)?.addEventListener("click", () => add({ name: "Site key", mode: "server", model: server.defaultModel ?? "" }));
      return;
    }
    const provider = PROVIDERS.find((p) => p.id === conn.provider) ?? PROVIDERS[0];
    const modeLabel = conn.mode === "direct" ? "Direct" : conn.mode === "server" ? "Site key" : "Relay";
    const hasCustom = !!(conn.headers?.trim() || conn.extraBody?.trim());

    root.innerHTML = `
      <form class="card form-grid" id="c-form" novalidate autocomplete="off">
        <div class="form-row form-row-end card-bar-head">
          <div class="field">
            <label for="c-pick">Active connection</label>
            <select id="c-pick">${list.map((c) => `<option value="${c.id}" ${c.id === conn.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
          </div>
          <div class="actions">
            <button class="btn btn-sm" type="button" id="c-new">New</button>
            <button class="icon-btn" type="button" id="c-more" aria-label="Connection actions" aria-haspopup="menu" aria-expanded="false" title="Connection actions">${icon("dots")}</button>
          </div>
        </div>

        <div class="form-row" style="padding-top:var(--s4);border-top:1px solid var(--line)">
          <div class="field">
            <label for="c-name">Name</label>
            <input type="text" id="c-name" value="${esc(conn.name)}">
          </div>
          <div class="field">
            <label for="c-provider">Provider</label>
            <select id="c-provider">${PROVIDERS.map((p) => `<option value="${p.id}" ${p.id === provider.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
          </div>
        </div>

        <div class="form-grid" id="own-key" ${conn.mode === "server" ? "hidden" : ""}>
          <div class="field">
            <label for="c-url">Base URL</label>
            <input type="url" id="c-url" class="mono" value="${esc(conn.baseUrl)}" placeholder="https://your-proxy.example/v1" spellcheck="false" aria-describedby="c-url-hint">
            <p class="hint" id="c-url-hint">The part before <code>/chat/completions</code>. Pasting the full URL is fine; it trims automatically.</p>
          </div>
          <div class="field">
            <label for="c-key">API key</label>
            <div class="input-group">
              <input type="password" id="c-key" class="mono" value="${esc(conn.apiKey)}" placeholder="sk-…" spellcheck="false" autocomplete="off">
              <button class="btn" type="button" id="c-show" aria-pressed="false" aria-label="Show key">${icon("eye")}</button>
            </div>
            <p class="hint">Saved only in this browser (never stored on our server). Leave blank if your proxy needs no key.</p>
          </div>
        </div>

        <div class="field" id="access-field" ${conn.mode === "server" && server.needsCode ? "" : "hidden"}>
          <label for="c-code">Access code</label>
          <input type="password" id="c-code" value="${esc(conn.accessCode ?? "")}" autocomplete="off">
        </div>

        <div class="field">
          <label for="c-model-pick" id="c-model-label">Model for chat replies</label>
          <div class="input-group">
            <select id="c-model-pick" data-picks="c-model" hidden></select>
            <input type="text" id="c-model" class="mono" value="${esc(conn.model)}" list="c-models" aria-labelledby="c-model-label" placeholder="${conn.mode === "server" ? esc(server.defaultModel || "server default") : "e.g. gpt-4o-mini, deepseek-flash"}" spellcheck="false">
            <button class="btn" type="button" id="c-fetch">Load list</button>
          </div>
          <datalist id="c-models"></datalist><datalist id="c-work-models"></datalist>
          <p class="hint" id="c-models-hint" aria-live="polite">The list loads from your provider once the key is in.</p>
        </div>

        <fieldset class="field">
          <legend class="field-label">Models for the work behind the chat</legend>
          <div class="field"><label for="c-work">Which API does it</label>
            <select id="c-work" aria-describedby="c-work-hint">
              <option value="">The same as chat replies</option>
              ${list.filter((c) => c.id !== conn.id).map((c) => `<option value="${esc(c.id)}" ${c.id === conn.taskConnId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
              <option value="${ADD_API}">Add another API…</option>
            </select>
            <p class="hint" id="c-work-hint" aria-live="polite">Your chat replies can use one API while memory uses another, such as DeepSeek.</p></div>
          <div class="form-row">
            <div class="field"><label for="c-task-model-pick" id="c-task-label">Memory, scene and lore</label>
              <select id="c-task-model-pick" data-picks="c-task-model" aria-describedby="c-task-hint" hidden></select>
              <input type="text" id="c-task-model" class="mono" value="${esc(modelName(taskModel(conn, settings)))}" list="c-work-models" aria-labelledby="c-task-label" placeholder="${conn.taskConnId ? "That API's own model" : "Same as chat replies"}" spellcheck="false" autocomplete="off" aria-describedby="c-task-hint">
              <p class="hint" id="c-task-hint">Also recaps and translation. Runs often, so a cheap, fast model is best.</p></div>
            <div class="field"><label for="c-summary-model-pick" id="c-summary-label">Reading a whole story</label>
              <select id="c-summary-model-pick" data-picks="c-summary-model" aria-describedby="c-summary-hint" hidden></select>
              <input type="text" id="c-summary-model" class="mono" value="${esc(conn.summaryModel ?? "")}" list="c-work-models" aria-labelledby="c-summary-label" placeholder="Same as memory" spellcheck="false" autocomplete="off" aria-describedby="c-summary-hint">
              <p class="hint" id="c-summary-hint">Clear and update, summaries, canon sheets and Wrong memory. Runs rarely, so a stronger model is worth it.</p></div>
          </div>
        </fieldset>

        <details class="more">
          <summary>Routing, thinking &amp; caching <span class="count" id="c-route-sum">${modeLabel}</span></summary>
          <div class="form-grid" style="margin-top:var(--s3)">
            <fieldset class="field">
              <legend class="field-label">How requests are sent</legend>
              <label class="check"><input type="radio" name="mode" value="relay" ${conn.mode === "relay" ? "checked" : ""}>
                <span>Relay (recommended)<small>Passes through this site's relay to avoid browser CORS blocks. Keys are never stored.</small></span></label>
              <label class="check"><input type="radio" name="mode" value="direct" ${conn.mode === "direct" ? "checked" : ""}>
                <span>Direct from browser<small>Needed for localhost/Ollama or CORS-enabled proxies.</small></span></label>
              ${server.serverKey || conn.mode === "server" ? `<label class="check"><input type="radio" name="mode" value="server" ${conn.mode === "server" ? "checked" : ""}>
                <span>This site's key<small>Uses the server's configured key${server.needsCode ? " (requires access code)" : ""}.</small></span></label>` : ""}
            </fieldset>

            <fieldset class="field" id="c-think">
              <legend class="field-label">Thinking / reasoning</legend>
              <div class="form-row">
                <div class="field"><label for="c-think-reply">Chat replies</label>
                  <select id="c-think-reply">${THINK_LEVELS.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></div>
                <div class="field"><label for="c-think-tasks">Background tasks</label>
                  <select id="c-think-tasks">${THINK_LEVELS.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></div>
              </div>
              <p class="hint" id="c-think-hint"></p>
            </fieldset>

            <label class="check" id="c-cache-row"><input type="checkbox" id="c-cache" ${conn.cacheMarks === false ? "" : "checked"}>
              <span>Mark prompts for caching on Claude models<small>Cuts repeated prompt cost on Claude models; automatically dropped if a proxy rejects cache marks.</small></span></label>

            <div class="field">
              <label for="c-placement">Where instructions go</label>
              <select id="c-placement" aria-describedby="c-placement-hint">${PLACEMENTS.map(([k, l]) => `<option value="${k}" ${(conn.placement ?? "auto") === k ? "selected" : ""}>${l}</option>`).join("")}</select>
              <p class="hint" id="c-placement-hint">Instructions after the chat (post-history, scene, lore, memory) reach the model as notes inside the chat or as system messages. DeepSeek moves every system message to the top, so Automatic sends them inside the chat for DeepSeek and Pawan.Krd.</p>
            </div>
          </div>
        </details>

        <details class="more" ${hasCustom ? "open" : ""}>
          <summary>Custom headers &amp; JSON fields${hasCustom ? ` <span class="count">configured</span>` : ""}</summary>
          <div class="form-grid" style="margin-top:var(--s3)">
            <div class="field">
              <label for="c-headers">Extra headers</label>
              <textarea id="c-headers" class="mono" aria-describedby="c-headers-hint c-headers-err" placeholder="HTTP-Referer: https://my-site.example&#10;X-Title: MoonPaper" spellcheck="false">${esc(conn.headers)}</textarea>
              <p class="hint" id="c-headers-hint">One <code>Name: value</code> per line, or a JSON object.</p>
              <p class="error-text" id="c-headers-err" role="alert" hidden></p>
            </div>
            <div class="field">
              <label for="c-extra">Extra request fields (JSON)</label>
              <textarea id="c-extra" class="mono" aria-describedby="c-extra-hint c-extra-err" placeholder='{"provider": {"order": ["moonshotai"], "allow_fallbacks": true}}' spellcheck="false">${esc(conn.extraBody ?? "")}</textarea>
              <p class="hint" id="c-extra-hint">Provider-specific fields (like OpenRouter routing). Core settings always win.</p>
              <p class="error-text" id="c-extra-err" role="alert" hidden></p>
              <div class="actions" id="c-presets"></div>
            </div>
          </div>
        </details>

        <div id="c-result" aria-live="polite"></div>
        <div class="save-bar">
          <span class="save-state" id="c-state" aria-live="polite"></span>
          <div class="actions">
            <button class="btn btn-primary" type="button" id="c-test">Test connection</button>
          </div>
        </div>
      </form>`;
    wire();
  }

  // One-click fields for OpenRouter. Kimi models are cached on Moonshot's own
  // servers; pinning them there (with fallbacks) keeps the cache warm.
  function paintPresets() {
    const box = $("#c-presets", root);
    if (!box) return;
    const openrouter = /openrouter\.ai/i.test(conn.baseUrl ?? "");
    const kimi = /^moonshotai\//i.test(conn.model ?? "");
    box.innerHTML = openrouter && kimi
      ? `<button class="btn btn-sm" type="button" data-preset="moonshot">Keep Kimi on Moonshot's servers (cheaper with caching)</button>`
      : "";
  }
  function paintThinking() {
    $("#c-think-reply", root).value = thinkLevel(conn, conn.model, "reply");
    $("#c-think-tasks", root).value = thinkLevel(conn, conn.model, "task");
    const list = $("#c-models", root);
    if (!list.children.length && providerOf(conn) === "deepseek") list.innerHTML = '<option value="deepseek-flash"><option value="deepseek-v4-pro">';
    const on = (v) => ["low", "high", "max"].includes(v);
    const reply = $("#c-think-reply", root).value;
    $("#c-think-hint", root).textContent = isDeepSeek(conn, conn.model)
      ? `DeepSeek reasons unless turned off (billed as output). Off is fastest.${on(reply) ? " While on, DeepSeek ignores temperature." : ""}`
      : "Controls reasoning effort where supported (billed as output). Background tasks cover memory, scene tracking, and ideas.";
    const modeLabel = conn.mode === "direct" ? "Direct" : conn.mode === "server" ? "Site key" : "Relay";
    const sum = $("#c-route-sum", root);
    if (sum) sum.textContent = modeLabel;
  }
  function wire() {
    const form = $("#c-form", root);
    paintPresets();
    paintThinking();
    $("#c-think-reply", root).addEventListener("input", (e) => { conn.thinkReply = e.target.value; });
    $("#c-think-tasks", root).addEventListener("input", (e) => { conn.thinkTasks = e.target.value; });
    $("#c-presets", root).addEventListener("click", (e) => {
      if (!e.target.closest('[data-preset="moonshot"]')) return;
      let cur = {};
      try { cur = parseExtraBody($("#c-extra", root).value); } catch { /* replace invalid text */ }
      cur.provider = { ...(cur.provider ?? {}), order: ["moonshotai"], allow_fallbacks: true };
      $("#c-extra", root).value = JSON.stringify(cur, null, 2);
      $("#c-extra", root).dispatchEvent(new Event("input", { bubbles: true }));
    });
    const read = () => {
      conn.name = $("#c-name", root).value.trim() || "Untitled";
      conn.mode = $('input[name="mode"]:checked', root)?.value ?? "relay";
      conn.baseUrl = $("#c-url", root).value.trim();
      conn.apiKey = $("#c-key", root).value.trim();
      conn.model = $("#c-model", root).value.trim();
      conn.taskModel = $("#c-task-model", root).value.trim();
      conn.summaryModel = $("#c-summary-model", root).value.trim();
      conn.headers = $("#c-headers", root).value;
      conn.accessCode = $("#c-code", root).value;
      conn.extraBody = $("#c-extra", root).value;
      conn.cacheMarks = $("#c-cache", root).checked;
      conn.placement = $("#c-placement", root).value;
      paintThinking();
      const xel = $("#c-extra", root);
      const xerr = $("#c-extra-err", root);
      try { parseExtraBody(conn.extraBody); xerr.hidden = true; xel.removeAttribute("aria-invalid"); }
      catch (ex) { xerr.hidden = false; xerr.textContent = ex instanceof SyntaxError ? "That JSON is not valid." : ex.message; xel.setAttribute("aria-invalid", "true"); }
      paintPresets();
      const hel = $("#c-headers", root);
      const err = $("#c-headers-err", root);
      try { parseHeaders(conn.headers); err.hidden = true; hel.removeAttribute("aria-invalid"); }
      catch { err.hidden = false; err.textContent = "That JSON is not valid."; hel.setAttribute("aria-invalid", "true"); }
    };
    form.addEventListener("input", (e) => {
      if (e.target.id === "c-pick" || e.target.id === "c-work") return;
      read();
      if (e.target.name === "mode") {
        $("#own-key", root).hidden = conn.mode === "server";
        $("#access-field", root).hidden = !(conn.mode === "server" && server.needsCode);
      }
      if (e.target.id === "c-name") $(`#c-pick option[value="${conn.id}"]`, root).textContent = conn.name;
      $("#c-state", root) && ($("#c-state", root).textContent = "Saving…");
      persist();
    });
    $("#c-url", root).addEventListener("blur", (e) => {
      const n = normalizeBaseUrl(e.target.value);
      if (n !== e.target.value) { e.target.value = n; read(); persist(); }
    });
    $("#c-provider", root).addEventListener("change", (e) => {
      const p = PROVIDERS.find((x) => x.id === e.target.value);
      conn.provider = p.id;
      if (p.baseUrl) $("#c-url", root).value = p.baseUrl;
      if (p.id === "ollama") $('input[value="direct"]', root).checked = true;
      if (conn.name === "New connection" || PROVIDERS.some((x) => x.name === conn.name)) $("#c-name", root).value = p.id === "custom" ? conn.name : p.name;
      form.dispatchEvent(new Event("input"));
      // Another provider has other models, and the key in the box is still the old one's: do not send it there.
      asked++;
      models = [];
      paintPickers();
      $("#c-models-hint", root).textContent = "Add this provider's API key and the model list loads by itself.";
    });
    $("#c-show", root).addEventListener("click", (e) => {
      const input = $("#c-key", root);
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      e.currentTarget.setAttribute("aria-pressed", String(show));
      e.currentTarget.setAttribute("aria-label", show ? "Hide key" : "Show key");
      e.currentTarget.title = show ? "Hide key" : "Show key";
      e.currentTarget.innerHTML = icon(show ? "eyeOff" : "eye");
    });
    // The provider's own list, as dropdowns. The text boxes beside them hold the value, and show
    // when there is no list or the person wants to type a name.
    const OTHER = "type-a-name";
    function paintPickers() {
      for (const pick of $$("[data-picks]", root)) {
        const box = $(`#${pick.dataset.picks}`, root);
        const known = pick.id !== "c-model-pick" && conn.taskConnId ? workModels : models;
        const typing = !known.length || pick.dataset.typing === "1";
        pick.hidden = !known.length;
        box.hidden = !typing;
        if (!known.length) continue;
        const none = pick.id !== "c-model-pick" ? box.placeholder : conn.mode === "server" ? "Site default" : "Choose a model";
        const makers = new Map();
        for (const m of known) {
          const maker = m.includes("/") ? m.split("/")[0] : "";
          makers.set(maker, [...(makers.get(maker) ?? []), m]);
        }
        const options = (list) => list.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join("");
        const cur = box.value.trim();
        pick.innerHTML = `<option value="">${esc(none)}</option>` +
          (cur && !known.includes(cur) ? `<option value="${esc(cur)}">${esc(cur)} (not in the list)</option>` : "") +
          (makers.size > 1 ? [...makers].map(([maker, list]) => `<optgroup label="${esc(maker || "Other")}">${options(list)}</optgroup>`).join("") : options(known)) +
          `<option value="${OTHER}">Type a name…</option>`;
        pick.value = typing ? OTHER : cur;
      }
    }
    for (const pick of $$("[data-picks]", root)) {
      // Runs before the form's own listener, which then reads the box and saves.
      pick.addEventListener("input", () => {
        const box = $(`#${pick.dataset.picks}`, root);
        const typing = pick.value === OTHER;
        pick.dataset.typing = typing ? "1" : "";
        box.hidden = !typing;
        if (typing) box.focus(); else box.value = pick.value;
        if (pick.id === "c-task-model-pick") conn.taskAuto = false; // theirs from now on
      });
    }
    let asked = 0; // only the latest answer counts
    async function loadModels({ quiet = false } = {}) {
      read();
      const btn = $("#c-fetch", root), hint = $("#c-models-hint", root);
      if (conn.mode !== "server" && (!conn.baseUrl || (quiet && !conn.apiKey))) {
        hint.textContent = "Add the address and your API key, and the model list loads by itself.";
        return;
      }
      const mine = ++asked;
      const stale = () => mine !== asked || !btn.isConnected;
      btn.disabled = true; btn.classList.add("is-loading"); btn.setAttribute("aria-busy", "true");
      hint.textContent = "Loading models…";
      let got = [];
      let note = "The provider returned no models. Type the name yourself.";
      try { got = await listModels(conn); } catch (err) { note = `Could not load the list, so type the name yourself. ${err.message}`; }
      btn.disabled = false; btn.classList.remove("is-loading"); btn.removeAttribute("aria-busy");
      if (stale()) return;
      models = got;
      const listed = models.map((m) => `<option value="${esc(m)}">`).join("");
      $("#c-models", root).innerHTML = listed;
      if (!conn.taskConnId) $("#c-work-models", root).innerHTML = listed;
      hint.textContent = models.length ? `${models.length} model${models.length === 1 ? "" : "s"} from your provider.` : note;
      btn.textContent = models.length ? "Refresh" : "Load list";
      // Nobody chose a model for the work behind the chat: take the cheaper one of the same family.
      const task = $("#c-task-model", root);
      const small = !conn.taskConnId && conn.taskAuto !== false && !task.value.trim() && !settings.memory?.utilityModel ? smallerModel(models, conn.model) : "";
      if (small) { task.value = small; conn.taskAuto = true; read(); persist(); hint.textContent += ` ${small} was picked for the work behind the chat, since it costs less.`; }
      paintPickers();
    }
    $("#c-fetch", root).addEventListener("click", () => loadModels());
    // On leaving the box, not while typing: a half-typed address must not be sent the key.
    for (const id of ["c-url", "c-key", "c-code"]) $(`#${id}`, root).addEventListener("change", () => loadModels({ quiet: true }));
    models = [];
    workModels = [];
    loadModels({ quiet: true });

    // ---- The work behind the chat on another connection ----
    async function loadWork({ fill = false } = {}) {
      const other = list.find((c) => c.id === conn.taskConnId), hint = $("#c-work-hint", root), here = conn;
      workModels = [];
      if (!other) { paintPickers(); return; }
      hint.textContent = `Loading the models of ${other.name}…`;
      let got = [], why = "";
      try { got = await listModels(other); } catch (err) { why = err.message; }
      if (conn !== here || conn.taskConnId !== other.id || !hint.isConnected) return;
      workModels = got;
      $("#c-work-models", root).innerHTML = got.map((m) => `<option value="${esc(m)}">`).join("");
      if (fill && !$("#c-task-model", root).value.trim()) {
        $("#c-task-model", root).value = smallerModel(got, other.model) || other.model || got.find((m) => /deepseek[^/]*flash/i.test(m)) || "";
        read(); persist();
      }
      hint.textContent = got.length ? `Memory, scene, lore and checks go to ${other.name}. Your chat replies stay on ${conn.name}.`
        : `Could not load the models of ${other.name}, so type the name yourself. ${why}`;
      paintPickers();
    }
    async function useWork(id) {
      conn.taskConnId = id;
      conn.taskAuto = id ? false : undefined;
      // The names were the other API's.
      for (const f of ["c-task-model", "c-summary-model"]) $(`#${f}`, root).value = "";
      $("#c-task-model", root).placeholder = id ? "That API's own model" : "Same as chat replies";
      read();
      await saveConnections(list);
      if (id) await loadWork({ fill: true });
      else { $("#c-work-hint", root).textContent = "Your chat replies can use one API while memory uses another, such as DeepSeek."; loadModels({ quiet: true }); }
    }
    $("#c-work", root).addEventListener("change", async (e) => {
      e.stopPropagation();
      const pick = e.target;
      if (pick.value !== ADD_API) { await useWork(pick.value); return; }
      pick.value = conn.taskConnId ?? "";
      const added = await askApi();
      if (!added) { pick.focus(); return; }
      list.push(added);
      await saveConnections(list);
      pick.querySelector(`[value="${ADD_API}"]`).insertAdjacentHTML("beforebegin", `<option value="${esc(added.id)}">${esc(added.name)}</option>`);
      $("#c-pick", root).insertAdjacentHTML("beforeend", `<option value="${esc(added.id)}">${esc(added.name)}</option>`);
      pick.value = added.id;
      await useWork(added.id);
      pick.focus();
    });
    if (conn.taskConnId) loadWork();
    $("#c-test", root).addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      read();
      await saveConnections(list);
      $("#c-state", root).textContent = "Saved";
      const out = $("#c-result", root);
      btn.disabled = true; btn.classList.add("is-loading"); btn.setAttribute("aria-busy", "true");
      out.innerHTML = `<p class="hint">Sending a short test message…</p>`;
      // Every model that is set gets the message: a misspelled background model would
      // otherwise only show as memory that quietly stops updating.
      const work = list.find((c) => c.id === conn.taskConnId);
      const jobs = [["Chat replies", conn.model || undefined, conn], ["Memory, scene and lore", conn.taskModel || work?.model, work ?? conn], ["Reading a whole story", conn.summaryModel, work ?? conn]]
        .filter(([, model, on], i, all) => i === 0 || (model && all.findIndex((x) => x[1] === model && x[2] === on) === i));
      const note = (ok, text) => `<div class="note${ok ? "" : " bad"}"${ok ? "" : ' role="alert"'}>${icon(ok ? "check" : "info")}<span>${text}</span></div>`;
      const results = await Promise.all(jobs.map(async ([job, model, on], i) => {
        const what = jobs.length > 1 ? `${job}: ` : "";
        const t0 = performance.now();
        try {
          const res = await chatCompletion(on, {
            messages: [{ role: "user", content: "Reply with exactly one word: ready" }], model,
            max_tokens: 20, stream: false,
          }, { retries: 0, purpose: "task" });
          return { ok: true, html: note(true, `<strong>${what}It works.</strong> Replied in ${Math.round(performance.now() - t0)} ms: “${esc(res.content.trim().slice(0, 80) || "(empty)")}”`) };
        } catch (err) { return { ok: false, html: note(false, `<strong>${what}Test failed.</strong> ${esc(err.message)}`) }; }
      }));
      out.innerHTML = results.map((x) => x.html).join("");
      window.dispatchEvent(new CustomEvent("api-status", { detail: results[0].ok }));
      btn.disabled = false; btn.classList.remove("is-loading"); btn.removeAttribute("aria-busy");
    });

    $("#c-pick", root).addEventListener("change", async (e) => {
      conn = list.find((c) => c.id === e.target.value);
      await saveSettings({ connectionId: conn.id });
      paint();
      $("#c-pick", root)?.focus();
    });
    $("#c-new", root).addEventListener("click", () => add());
    $("#c-more", root).addEventListener("click", (e) => openMenu(e.currentTarget, [
      {
        label: "Duplicate connection",
        onSelect: () => add({ ...structuredClone(conn), id: crypto.randomUUID(), name: `${conn.name} (copy)` }),
      },
      "-",
      {
        label: "Delete connection",
        danger: true,
        onSelect: async () => {
          const ok = await confirmDialog({ title: `Delete “${conn.name}”?`, body: "Its saved key is removed from this browser.", confirm: "Delete connection", danger: true });
          if (!ok) return;
          const gone = conn.id;
          list = list.filter((c) => c.id !== gone);
          // Connections that sent their background work there do it themselves again.
          for (const c of list) if (c.taskConnId === gone) Object.assign(c, { taskConnId: "", taskModel: "", summaryModel: "", taskAuto: undefined });
          conn = list[0] ?? null;
          await saveConnections(list);
          await saveSettings({ connectionId: conn?.id ?? null });
          paint();
          ($("#c-pick", root) ?? $("button", root))?.focus();
        },
      },
    ], { align: "end" }));
  }

  // A second API without leaving this connection: a provider and its key are enough.
  function askApi() {
    return new Promise((resolve) => {
      let made = null;
      const dlg = openDialog(`<form method="dialog" class="dialog-body">
        <h2>Add another API</h2>
        <p class="hint">For the work behind the chat. Your chat replies stay on ${esc(conn.name)}.</p>
        <div class="field"><label for="na-provider">Provider</label>
          <select id="na-provider">${PROVIDERS.map((p) => `<option value="${p.id}" ${p.id === "deepseek" ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></div>
        <div class="field"><label for="na-url">Base URL</label>
          <input type="url" id="na-url" class="mono" value="${esc(PROVIDERS.find((p) => p.id === "deepseek").baseUrl)}" spellcheck="false"></div>
        <div class="field"><label for="na-key">API key</label>
          <input type="password" id="na-key" class="mono" placeholder="sk-…" spellcheck="false" autocomplete="off">
          <p class="hint">Saved only in this browser.</p></div>
        <div class="dialog-actions"><button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
          <button class="btn btn-primary" type="button" id="na-add">Add</button></div></form>`, { onClose: () => resolve(made) });
      const url = $("#na-url", dlg), key = $("#na-key", dlg), provider = $("#na-provider", dlg);
      provider.addEventListener("change", () => { url.value = PROVIDERS.find((p) => p.id === provider.value).baseUrl; });
      $("#na-add", dlg).addEventListener("click", () => {
        const baseUrl = normalizeBaseUrl(url.value);
        if (!baseUrl) { toast("Add the base URL first."); url.focus(); return; }
        const p = PROVIDERS.find((x) => x.id === provider.value);
        let name = p.id === "custom" ? "Background API" : p.name;
        for (let i = 2; list.some((c) => c.name === name); i++) name = `${p.id === "custom" ? "Background API" : p.name} ${i}`;
        made = newConnection({ name, provider: p.id, baseUrl, apiKey: key.value.trim(), model: p.id === "deepseek" ? "deepseek-flash" : "", ...(p.id === "ollama" ? { mode: "direct" } : {}) });
        dlg.close("ok");
      });
      key.focus();
    });
  }

  async function add(partial) {
    const c = newConnection(partial);
    list.push(c);
    conn = c;
    await saveConnections(list);
    await saveSettings({ connectionId: c.id });
    paint();
    $("#c-name", root)?.select();
  }

  paint();
}
