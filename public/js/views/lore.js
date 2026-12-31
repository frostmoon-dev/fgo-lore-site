import { lore, newLore, newLorebook, getLorebooks, saveLorebooks, getSettings, pickedModel, taskModel, bots, DEFAULT_BOOK_ID } from "../store.js";
import { estimateTokens, matchLore } from "../prompt.js";
import { renderMarkdown } from "../markdown.js";
import { $, $$, esc, icon, toast, openMenu, openDialog, confirmDialog, promptDialog, parseTags, autosize, download, pickFile, slug } from "../ui.js";
import { writeLoreEntries } from "../ai.js";
import { openSourcePicker } from "../sources.js";
import { stagger } from "../motion.js";
import { importLorebookJson, lorebookSummary, SELECTIVE_LABELS } from "../lorebook-io.js";

export async function render(main, [id]) {
  let entries = await lore.all();
  let books = await getLorebooks();
  let bookId = rememberedBook();
  let entry = id === "new" ? newLore({ bookId }) : entries.find((e) => e.id === id) ?? null;
  if (entry) bookId = entry.bookId ?? DEFAULT_BOOK_ID;

  function rememberedBook() {
    try { return localStorage.getItem("lorebook") || DEFAULT_BOOK_ID; } catch { return DEFAULT_BOOK_ID; }
  }
  const book = () => books.find((b) => b.id === bookId) ?? books[0];
  const rememberBook = () => { try { localStorage.setItem("lorebook", bookId); } catch { /* private mode */ } };
  let saved = entry ? JSON.stringify(entry) : "";
  const isNew = () => !entries.some((e) => e.id === entry?.id);

  main.innerHTML = `
    <div class="wrap page">
      <div class="page-head">
        <div>
          <h1>Worlds</h1>
          <p class="lead">Facts characters recall when a keyword comes up.</p>
        </div>
        <div class="actions">
          <button class="btn" type="button" id="web-build-btn">Build from the web</button>
          <a class="btn${entry ? "" : " btn-primary"}" id="new-entry-btn" href="#/lore/new">New entry</a>
        </div>
      </div>
      <div class="book-bar">
        <div class="form-row form-row-end">
          <div class="field">
            <label for="book-pick">Lorebook</label>
            <select id="book-pick"></select>
          </div>
          <div class="actions">
            <button class="btn btn-sm" type="button" id="book-more" aria-haspopup="menu" aria-expanded="false">Book options ${icon("down")}</button>
          </div>
        </div>
        <div class="book-bar-meta">
          <label class="check"><input type="checkbox" id="book-global">
            <span>Use with every character</span></label>
          <p class="hint" id="book-used"></p>
        </div>
      </div>

      <div class="lore-layout">
        <nav class="lore-nav" aria-label="World entries">
          <label class="field-label" for="lore-q">Find an entry</label>
          <input type="search" id="lore-q" placeholder="Title or keyword" autocomplete="off">
          <p class="sr-only" id="lore-status" aria-live="polite" aria-atomic="true"></p>
          <div id="lore-list"></div>
        </nav>
        <div id="lore-main" class="lore-pane"></div>
      </div>
    </div>`;

  function inBook(e) {
    return (e.bookId ?? DEFAULT_BOOK_ID) === bookId;
  }

  function paintNav() {
    const q = $("#lore-q", main).value.trim().toLowerCase();
    const groups = {};
    const filtered = entries.filter(inBook)
      .filter((e) => !q || [e.title, e.category, ...e.keywords].join(" ").toLowerCase().includes(q));
    filtered.forEach((e) => (groups[e.category || "Other"] ??= []).push(e));
    const cats = Object.keys(groups).sort();
    $("#lore-list", main).innerHTML = cats.length ? cats.map((c) => `
      <h2>${esc(c)}</h2>
      <ul>${groups[c].map((e) => `<li><a href="#/lore/${e.id}" class="${e.enabled === false ? "off" : ""}" ${e.id === entry?.id ? 'aria-current="page"' : ""}>
        ${esc(e.title || "Untitled")}${e.constant ? ` <span class="chip" title="Always included">always</span>` : ""}</a></li>`).join("")}</ul>`).join("")
      : `<p class="hint">${entries.filter(inBook).length ? "Nothing matches." : "This book is empty."}</p>`;
    if (q) $("#lore-status", main).textContent = `${filtered.length} ${filtered.length === 1 ? "entry" : "entries"} shown.`;
    else $("#lore-status", main).textContent = "";
  }

  async function paintBooks() {
    $("#book-pick", main).innerHTML = books
      .map((b) => `<option value="${esc(b.id)}" ${b.id === bookId ? "selected" : ""}>${esc(b.name)}</option>`).join("");
    $("#book-global", main).checked = !!book()?.global;
    const count = entries.filter(inBook).length;
    const users = book()?.global ? [] : (await bots.all()).filter((b) => (b.lorebookIds ?? []).includes(bookId));
    const many = `${count} ${count === 1 ? "entry" : "entries"}`;
    $("#book-used", main).textContent = book()?.global
      ? many
      : `${many}. ${users.length ? `Used by ${users.map((b) => b.name).join(", ")}.` : "No character uses this book yet. Tick it in a chat's Scene settings."}`;
  }
  $("#lore-q", main).addEventListener("input", paintNav);

  function paintMain() {
    const box = $("#lore-main", main);
    const newBtn = $("#new-entry-btn", main);
    if (newBtn) newBtn.classList.toggle("btn-primary", !entry);
    // On a phone the open entry comes before the index, and "Choose an entry" is left out.
    main.querySelector(".lore-layout").classList.toggle("has-entry", !!entry);
    main.querySelector(".lore-layout").classList.toggle("is-choosing", !entry && entries.some(inBook));
    if (!entry) {
      box.innerHTML = entries.filter(inBook).length
        ? `<div class="empty empty-plain"><h2>Choose an entry</h2><p>Pick one from the index to read or edit it.</p></div>`
        : `<div class="empty empty-plain"><h2>This book is empty</h2>
            <p>Add places, factions, people, and rules. Keep each entry to a few lines a character needs to stay true to your world.</p></div>`;
      return;
    }
    const cats = [...new Set(entries.map((e) => e.category))].sort();
    const ruleSummary = () => [
      entry.category || "Other",
      entry.enabled === false ? "disabled" : (entry.constant ? "always on" : `priority ${entry.priority || 0}`),
      ...(entry.secondaryKeywords?.length && !entry.constant ? ["with secondary keywords"] : []),
    ].join(" · ");

    box.innerHTML = `
      <form class="lore-form form-grid" id="lore-form" novalidate>
        <div class="field">
          <label for="l-title">Title</label>
          <input type="text" id="l-title" value="${esc(entry.title)}" required autocomplete="off" aria-describedby="l-title-err">
          <p class="error-text" id="l-title-err" role="alert" hidden>Give the entry a title.</p>
        </div>
        <div class="field">
          <label for="l-keys">Keywords</label>
          <input type="text" id="l-keys" value="${esc(entry.keywords.join(", "))}" placeholder="chaldea, security organization" autocomplete="off" aria-describedby="l-keys-hint">
          <p class="hint" id="l-keys-hint">Comma separated. Whole words only, not case sensitive: <code>art</code> won't match “Artoria”.</p>
        </div>
        <div class="field">
          <label for="l-body">Content <span class="count" id="l-count"></span></label>
          <textarea id="l-body" class="tall" aria-describedby="l-body-hint">${esc(entry.content)}</textarea>
          <p class="hint" id="l-body-hint">Two to six short lines. Markdown works. <code>{{char}}</code> and <code>{{user}}</code> are filled in.</p>
        </div>
        <details class="more">
          <summary>Placement &amp; trigger rules <span class="count" id="l-rule-sum">${esc(ruleSummary())}</span></summary>
          <div class="form-grid" style="margin-top:var(--s3)">
            <div class="form-row">
              <div class="field">
                <label for="l-logic">Only when a keyword matches</label>
                <select id="l-logic" aria-describedby="l-sec-hint">${SELECTIVE_LABELS.map(([v, label]) =>
                  `<option value="${v}" ${(Number(entry.selectiveLogic) || 0) === v ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>
              </div>
              <div class="field">
                <label for="l-sec">Secondary keywords</label>
                <input type="text" id="l-sec" value="${esc((entry.secondaryKeywords ?? []).join(", "))}" placeholder="night, battle" autocomplete="off" aria-describedby="l-sec-hint">
              </div>
            </div>
            <p class="hint" id="l-sec-hint">Optional. Narrows when the entry is added, the same as SillyTavern's optional filter. Leave empty to use the keywords alone.</p>
            <div class="form-row">
              <div class="field">
                <label for="l-book">Move to lorebook</label>
                <select id="l-book">${books.map((b) => `<option value="${esc(b.id)}" ${(entry.bookId ?? DEFAULT_BOOK_ID) === b.id ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select>
              </div>
              <div class="field">
                <label for="l-cat">Category</label>
                <input type="text" id="l-cat" value="${esc(entry.category)}" list="l-cats" autocomplete="off">
                <datalist id="l-cats">${cats.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
              </div>
            </div>
            <div class="form-row">
              <div class="field">
                <label for="l-pri">Priority</label>
                <input type="number" id="l-pri" value="${esc(entry.priority)}" step="1" inputmode="numeric" aria-describedby="l-pri-hint">
                <p class="hint" id="l-pri-hint">Higher wins when more entries match than the limit allows.</p>
              </div>
              <fieldset class="field">
                <legend class="field-label">Behavior</legend>
                <label class="check"><input type="checkbox" id="l-on" ${entry.enabled !== false ? "checked" : ""}><span>Enabled</span></label>
                <label class="check"><input type="checkbox" id="l-const" ${entry.constant ? "checked" : ""}><span>Always include<small>Ignores keywords. Use sparingly.</small></span></label>
              </fieldset>
            </div>
          </div>
        </details>
        <details class="more">
          <summary>Test keywords &amp; preview</summary>
          <div class="form-grid" style="margin-top:var(--s3)">
            <div class="field"><label for="l-test">Sample message</label>
              <input type="text" id="l-test" placeholder="Type a line to see if this entry would trigger" autocomplete="off"></div>
            <p class="hint" id="l-test-out" aria-live="polite"></p>
            <div class="prose" id="l-preview" style="padding-top:var(--s2);border-top:1px solid var(--line)"></div>
          </div>
        </details>
        <div class="save-bar">
          ${isNew() ? "" : `<button class="btn btn-sm btn-quiet btn-danger" type="button" id="l-del">Delete entry</button>`}
          <span class="save-state push" id="l-state" aria-live="polite"></span>
          <button class="btn btn-primary" type="submit">Save entry</button>
        </div>
      </form>`;

    const form = $("#lore-form", box);
    autosize($("#l-body", box));
    const collect = () => {
      entry.title = $("#l-title", box).value.trim();
      entry.category = $("#l-cat", box).value.trim() || "Other";
      entry.bookId = $("#l-book", box).value;
      entry.keywords = parseTags($("#l-keys", box).value);
      // Set only when used, so older entries don't look edited.
      const sec = parseTags($("#l-sec", box).value);
      if (sec.length || "secondaryKeywords" in entry) entry.secondaryKeywords = sec;
      if (sec.length || "selectiveLogic" in entry) entry.selectiveLogic = Number($("#l-logic", box).value) || 0;
      entry.priority = Number($("#l-pri", box).value) || 0;
      entry.enabled = $("#l-on", box).checked;
      entry.constant = $("#l-const", box).checked;
      entry.content = $("#l-body", box).value;
    };
    const update = () => {
      collect();
      if (entry.title) { $("#l-title", box).removeAttribute("aria-invalid"); $("#l-title-err", box).hidden = true; }
      $("#l-count", box).textContent = `~${estimateTokens(entry.content)} tokens`;
      $("#l-rule-sum", box).textContent = ruleSummary();
      $("#l-preview", box).innerHTML = renderMarkdown(entry.content, { quotes: false }) || "<p class='hint'>Nothing written yet.</p>";
      const dirty = isDirty();
      const unsavedNew = isNew();
      $("#l-state", box).classList.toggle("dirty", dirty || unsavedNew);
      $("#l-state", box).textContent = dirty ? "Unsaved changes" : unsavedNew ? "Not saved yet" : "Saved";
      const test = $("#l-test", box).value;
      const hit = test && matchLore([{ ...entry, constant: false, enabled: true }], test, 1).length;
      $("#l-test-out", box).innerHTML = !test ? "" : hit
        ? `${icon("check")} This entry would be added.`
        : `${icon("x")} ${matchLore([{ ...entry, secondaryKeywords: [], constant: false, enabled: true }], test, 1).length ? "A keyword matched, but the secondary keywords rule blocked it." : "No keyword matched."}`;
    };
    form.addEventListener("input", update);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      collect();
      if (!entry.title) {
        $("#l-title", box).setAttribute("aria-invalid", "true");
        $("#l-title-err", box).hidden = false;
        $("#l-title", box).focus();
        return;
      }
      if (!entry.keywords.length && !entry.constant) toast("No keywords, so this entry will never be added. Add some or tick Always include.");
      const wasNew = isNew();
      await lore.save(entry);
      saved = JSON.stringify(entry);
      entries = await lore.all();
      if (entry.bookId !== bookId) { bookId = entry.bookId; rememberBook(); }
      toast(`${entry.title} saved.`, "ok");
      if (wasNew) location.hash = `#/lore/${entry.id}`;
      else { paintNav(); paintBooks(); update(); }
    });
    $("#l-del", box)?.addEventListener("click", async () => {
      const ok = await confirmDialog({ title: `Delete “${entry.title}”?`, confirm: "Delete entry", danger: true });
      if (!ok) return;
      await lore.remove(entry.id);
      saved = JSON.stringify(entry);
      entry = null;
      location.hash = "#/lore";
    });
    update();
    if (isNew()) $("#l-title", box).focus();
  }

  const isDirty = () => {
    if (!entry || !$("#lore-form", main)) return false;
    return JSON.stringify(entry) !== saved;
  };

  // A lorebook file becomes its own book, named as in the file. A book of the
  // same name gets only the entries it lacks, and characters imported from
  // SillyTavern that were linked to that name are linked to it.
  async function importBook() {
    const file = await pickFile(".json,application/json");
    if (!file) return;
    let json;
    try { json = JSON.parse(await file.text()); }
    catch { toast(`${file.name} is not a JSON file.`, "error"); return; }
    try {
      const result = await importLorebookJson(json, file.name);
      books = await getLorebooks();
      entries = await lore.all();
      bookId = result.book.id;
      rememberBook();
      entry = null;
      paintBooks(); paintNav(); paintMain();
      toast(lorebookSummary(result), "ok", { timeout: 8000 });
    } catch (err) {
      toast(err.message, "error");
    }
  }

  function exportBook() {
    download(`${slug(book()?.name ?? "lorebook")}.json`, {
      format: "shirus-garden-lorebook",
      name: book()?.name ?? "Lorebook",
      entries: entries.filter(inBook).map(({ id, builtin, bookId: _b, ...rest }) => rest),
    });
  }

  $("#book-pick", main).addEventListener("change", async (e) => {
    if (isDirty()) {
      const leave = await confirmDialog({
        title: "Switch lorebook without saving?",
        body: "Your unsaved changes to this entry will be lost.",
        confirm: "Discard changes",
        danger: true,
      });
      if (!leave) { e.target.value = bookId; return; }
    }
    bookId = e.target.value;
    rememberBook();
    entry = null;
    saved = "";
    paintBooks();
    paintNav();
    paintMain();
  });
  $("#book-global", main).addEventListener("change", async (e) => {
    book().global = e.target.checked;
    await saveLorebooks(books);
    paintBooks();
    paintNav();
  });
  $("#book-more", main).addEventListener("click", (e) => {
    const count = entries.filter(inBook).length;
    openMenu(e.currentTarget, [
      {
        label: "New lorebook",
        onSelect: async () => {
          const name = await promptDialog({ title: "New lorebook", label: "Name", confirm: "Create" });
          if (!name) return;
          const bk = newLorebook({ name });
          books.push(bk);
          await saveLorebooks(books);
          bookId = bk.id;
          rememberBook();
          entry = null; saved = "";
          paintBooks(); paintNav(); paintMain();
        },
      },
      {
        label: "Rename lorebook",
        onSelect: async () => {
          const name = await promptDialog({ title: "Rename lorebook", label: "Name", value: book().name });
          if (!name) return;
          book().name = name;
          await saveLorebooks(books);
          paintBooks(); paintMain();
        },
      },
      "-",
      { label: "Import a lorebook file", hint: "SillyTavern, NovelAI, Agnai or JSON", onSelect: importBook },
      { label: "Export this lorebook", disabled: count === 0, onSelect: exportBook },
      "-",
      {
        label: "Delete lorebook",
        hint: books.length < 2 ? "Keep at least one lorebook" : (count ? `Deletes ${count} entries too` : undefined),
        danger: true,
        disabled: books.length < 2,
        onSelect: async () => {
          if (books.length < 2) return;
          const ok = await confirmDialog({
            title: `Delete "${book().name}"?`,
            body: count ? `Its ${count} entries are deleted too. This cannot be undone.` : "The book is empty.",
            confirm: "Delete book", danger: true,
          });
          if (!ok) return;
          for (const it of entries.filter(inBook)) await lore.remove(it.id);
          books = books.filter((b) => b.id !== bookId);
          await saveLorebooks(books);
          for (const bot of await bots.all()) {
            if ((bot.lorebookIds ?? []).includes(bookId)) {
              await bots.save({ ...bot, lorebookIds: bot.lorebookIds.filter((x) => x !== bookId) });
            }
          }
          entries = await lore.all();
          bookId = books[0].id;
          rememberBook();
          entry = null; saved = "";
          paintBooks(); paintNav(); paintMain();
        },
      },
    ], { align: "end" });
  });

  // ---- Build a world lorebook from the web ----
  // Search a world, pick pages, then review the entries the model wrote
  // before any of them are saved.
  $("#web-build-btn", main).addEventListener("click", async () => {
    if (isDirty() && !(await confirmDialog({
      title: "Leave this entry without saving?",
      body: "Building from the web opens the new entries when it is done, so your unsaved changes to this entry would be lost.",
      confirm: "Discard changes",
      danger: true,
    }))) return;
    const settings = await getSettings();
    let found = null;
    let world = "";
    await openSourcePicker({
      title: "Build a world lorebook",
      intro: "Search a world or series, then pick pages about its places, groups and rules. You review every entry before it is saved.",
      startWords: "",
      placeholder: "World or series, like Fate/Grand Order",
      focusPlaceholder: "Optional: what to cover, like \"Camelot singularity, no spoilers past it\"",
      writeLabel: "Write entries",
      countLabel: "Write entries", workLabel: "lore entries",
      onClose: () => { if (found) setTimeout(() => reviewEntries(found, world)); },
      onWrite: async (sources, { focus, words, signal }) => {
        world = words.replace(/\b(site|lang|after):\S+/gi, "").replace(/\s+/g, " ").trim().slice(0, 60) || "World";
        found = await writeLoreEntries({
          world, sources, focus, signal,
          existing: entries.map((e) => e.title),
          model: await pickedModel(taskModel),
        });
      },
    });
  });

  function reviewEntries(found, world) {
    const dlg = openDialog(`<div class="dialog-body">
      <h2>Review ${esc(world)} lore</h2>
      <p class="hint">Written from the pages you picked. Edit or untick any before saving. An entry is only sent when its keywords come up.</p>
      <div class="sugg-list" id="web-sugg">${found.map((e, i) => `
        <fieldset class="sugg-item">
          <legend class="sr-only">Entry ${i + 1}</legend>
          <label class="check"><input type="checkbox" data-pick="${i}" checked><span>Save this entry</span></label>
          <div class="form-row">
            <div class="field"><label for="w-title-${i}">Title</label><input type="text" id="w-title-${i}" value="${esc(e.title)}"></div>
            <div class="field"><label for="w-keys-${i}">Keywords</label><input type="text" id="w-keys-${i}" value="${esc(e.keywords.join(", "))}"></div>
          </div>
          <div class="field"><label for="w-body-${i}">${esc(e.category)}</label><textarea id="w-body-${i}">${esc(e.content)}</textarea></div>
        </fieldset>`).join("")}</div>
      <div class="dialog-actions">
        <label class="persona-pick push"><span>Save to</span><select id="web-book">
          <option value="new">New book: ${esc(world)} lore</option>
          ${books.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}${b.global ? " (all characters)" : ""}</option>`).join("")}
        </select></label>
        <button class="btn btn-ghost" type="button" data-close>Cancel</button>
        <button class="btn btn-primary" type="button" id="web-save">Save ${found.length}</button>
      </div>
    </div>`, { wide: true });
    const box = $("#web-sugg", dlg);
    $$("textarea", box).forEach(autosize);
    stagger($$(".sugg-item", box));
    $("[data-close]", dlg).addEventListener("click", () => dlg.close());
    const picks = () => $$("[data-pick]", box).filter((c) => c.checked).map((c) => Number(c.dataset.pick));
    box.addEventListener("change", () => { $("#web-save", dlg).textContent = `Save ${picks().length}`; });
    $("#web-save", dlg).addEventListener("click", async (ev) => {
      const picked = picks();
      if (!picked.length) { toast("Tick at least one entry, or cancel.", "error"); return; }
      ev.currentTarget.classList.add("is-loading");
      let target = $("#web-book", dlg).value;
      if (target === "new") {
        const made = newLorebook({ name: `${world} lore`, description: "Built from web pages." });
        books = [...books, made];
        await saveLorebooks(books);
        target = made.id;
      }
      for (const i of picked) {
        await lore.save(newLore({
          title: $(`#w-title-${i}`, box).value.trim() || found[i].title,
          category: found[i].category,
          keywords: $(`#w-keys-${i}`, box).value.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean),
          content: $(`#w-body-${i}`, box).value.trim(),
          bookId: target,
        }));
      }
      dlg.close();
      entries = await lore.all();
      books = await getLorebooks();
      bookId = target;
      rememberBook();
      entry = null; saved = "";
      if (location.hash !== "#/lore") history.replaceState(null, "", "#/lore");
      paintBooks(); paintNav(); paintMain();
      toast(`Saved ${picked.length} ${picked.length === 1 ? "entry" : "entries"} to ${book()?.name}. Tick the book in a character's Scene settings, or use it with every character.`, "ok");
    });
  }

  paintBooks();
  paintNav();
  paintMain();
  return { isDirty };
}
