import { getConnections, saveConnections, getSettings, saveSettings, newConnection, PROVIDERS } from "../store.js";
import { listModels, chatCompletion, serverConfig, normalizeBaseUrl, parseHeaders, parseExtraBody, THINK_LEVELS, thinkLevel, isDeepSeek, providerOf, PLACEMENTS } from "../api.js";
import { $, esc, icon, openMenu, confirmDialog, debounce } from "../ui.js";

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

export async function render(main) {
  let list = await getConnections();
  const settings = await getSettings();
  const server = await serverConfig();
  let conn = list.find((c) => c.id === settings.connectionId) ?? list[0] ?? null;
  let models = [];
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
          <label for="c-model">Model</label>
          <div class="input-group">
            <input type="text" id="c-model" class="mono" value="${esc(conn.model)}" list="c-models" placeholder="${conn.mode === "server" ? esc(server.defaultModel || "server default") : "e.g. gpt-4o-mini, deepseek-flash"}" spellcheck="false">
            <button class="btn" type="button" id="c-fetch">Load list</button>
          </div>
          <datalist id="c-models"></datalist>
          <p class="hint" id="c-models-hint" aria-live="polite">Type a model name, or load the list your provider offers.</p>
        </div>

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
              <p class="hint" id="c-placement-hint">Instructions after the chat (post-history, scene, lore, Anti-Drift) reach the model as notes inside the chat or as system messages. DeepSeek moves every system message to the top, so Automatic sends them inside the chat for DeepSeek and Pawan.Krd.</p>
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
      if (e.target.id === "c-pick") return;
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
    $("#c-fetch", root).addEventListener("click", async (e) => {
      read();
      const btn = e.currentTarget;
      btn.disabled = true; btn.classList.add("is-loading"); btn.setAttribute("aria-busy", "true");
      $("#c-models-hint", root).textContent = "Loading models…";
      try {
        models = await listModels(conn);
        $("#c-models", root).innerHTML = models.map((m) => `<option value="${esc(m)}">`).join("");
        $("#c-models-hint", root).textContent = models.length
          ? `${models.length} models found. Start typing in the box to pick one.` : "The provider returned no models. Type the name yourself.";
        if (models.length) $("#c-model", root).focus();
      } catch (err) {
        $("#c-models-hint", root).textContent = `Could not load models: ${err.message}`;
      } finally { btn.disabled = false; btn.classList.remove("is-loading"); btn.removeAttribute("aria-busy"); }
    });
    $("#c-test", root).addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      read();
      await saveConnections(list);
      $("#c-state", root).textContent = "Saved";
      const out = $("#c-result", root);
      btn.disabled = true; btn.classList.add("is-loading"); btn.setAttribute("aria-busy", "true");
      out.innerHTML = `<p class="hint">Sending a short test message…</p>`;
      const t0 = performance.now();
      try {
        const res = await chatCompletion(conn, {
          messages: [{ role: "user", content: "Reply with exactly one word: ready" }],
          max_tokens: 20, stream: false,
        }, { retries: 0, purpose: "task" });
        const ms = Math.round(performance.now() - t0);
        out.innerHTML = `<div class="note">${icon("check")}<span><strong>It works.</strong> Replied in ${ms} ms: “${esc(res.content.trim().slice(0, 80) || "(empty)")}”</span></div>`;
        window.dispatchEvent(new CustomEvent("api-status", { detail: true }));
      } catch (err) {
        out.innerHTML = `<div class="note bad" role="alert">${icon("info")}<span><strong>Test failed.</strong> ${esc(err.message)}</span></div>`;
        window.dispatchEvent(new CustomEvent("api-status", { detail: false }));
      } finally { btn.disabled = false; btn.classList.remove("is-loading"); btn.removeAttribute("aria-busy"); }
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
          list = list.filter((c) => c.id !== conn.id);
          conn = list[0] ?? null;
          await saveConnections(list);
          await saveSettings({ connectionId: conn?.id ?? null });
          paint();
          ($("#c-pick", root) ?? $("button", root))?.focus();
        },
      },
    ], { align: "end" }));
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
