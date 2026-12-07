import { personas, newPersona, getSettings, saveSettings } from "../store.js";
import { estimateTokens } from "../prompt.js";
import { openPortraitGallery } from "../fgo-assets.js";
import { $, esc, icon, avatarHTML, imagePicker, imagePickerHTML, openDialog, openMenu, confirmDialog, toast, autosize } from "../ui.js";

export async function render(main) {
  main.innerHTML = `
    <div class="wrap page">
      <div class="page-head">
        <div>
          <h1>Personas</h1>
          <p class="lead">Who you are inside a story. Characters see your persona's name wherever <code>{{user}}</code> appears, and its description tells them about you.
            Pick a default here, or switch per story from the message box.</p>
        </div>
        <div class="actions">
          <button class="btn btn-primary" type="button" id="add">New persona</button>
        </div>
      </div>
      <ul class="list" id="list"></ul>
    </div>`;

  async function paint() {
    const [list, settings] = await Promise.all([personas.all(), getSettings()]);
    const activeId = list.find((p) => p.id === settings.personaId)?.id ?? list[0]?.id;
    $("#list", main).innerHTML = list.length ? list.map((p) => {
      const tok = estimateTokens(p.description || "");
      return `
      <li class="list-item persona-item ${p.id === activeId ? "is-active" : ""}" data-id="${p.id}">
        <button type="button" class="persona-row-btn" data-act="edit" aria-label="Edit ${esc(p.name || "Unnamed")}">
          ${avatarHTML(p.avatar, p.name, 56)}
          <div class="grow">
            <div class="title">${esc(p.name || "Unnamed")} ${p.id === activeId ? '<span class="chip">Default</span>' : ""}${tok ? ` <span class="count">~${tok} tok</span>` : ""}</div>
            <div class="sub sub-clamp">${esc(p.description || "No description. Characters will only know your name.")}</div>
          </div>
        </button>
        <div class="actions">
          ${p.id === activeId ? "" : `<button class="btn btn-sm" type="button" data-act="default" aria-label="Make ${esc(p.name || "Unnamed")} default">Make default</button>`}
          <button class="icon-btn" type="button" data-act="more" aria-label="Actions for ${esc(p.name || "Unnamed")}" aria-haspopup="menu" aria-expanded="false" title="More">${icon("dots")}</button>
        </div>
      </li>`;
    }).join("") : `<li class="empty">
      <h2>Nobody yet</h2>
      <p>Make a persona so characters know who they are speaking with.</p>
      <div class="actions"><button class="btn btn-primary" type="button" data-act="new">New persona</button></div>
    </li>`;
  }

  function edit(existing) {
    const p = structuredClone(existing ?? newPersona());
    const dlg = openDialog(`
      <form method="dialog" class="dialog-body" id="p-form" novalidate>
        <h2>${existing ? "Edit persona" : "New persona"}</h2>
        <div id="pav">${imagePickerHTML("persona-file", { label: "Upload picture" })}</div>
        <div class="archive-btn-row">
          <button type="button" class="btn btn-sm" id="p-archive">FGO portrait archive (12)</button>
        </div>
        <div class="field">
          <label for="p-name">Name</label>
          <input type="text" id="p-name" value="${esc(p.name)}" required autocomplete="off" aria-describedby="p-name-err">
          <p class="error-text" id="p-name-err" role="alert" hidden>Enter a name.</p>
        </div>
        <div class="field">
          <label for="p-desc">Description <span class="count" id="p-count"></span></label>
          <textarea id="p-desc" aria-describedby="p-desc-hint" placeholder="Appearance, personality, background, how others see you…">${esc(p.description)}</textarea>
          <p class="hint" id="p-desc-hint">Sent with every message. Keep it to what matters in scenes.</p>
        </div>
        <div class="dialog-actions">
          <button class="btn btn-ghost" type="button" id="p-cancel">Cancel</button>
          <button class="btn btn-primary" type="submit" value="save" id="p-save">Save persona</button>
        </div>
      </form>`);
    const name = $("#p-name", dlg);
    const desc = $("#p-desc", dlg);
    const err = $("#p-name-err", dlg);
    const count = () => { $("#p-count", dlg).textContent = `~${estimateTokens(desc.value)} tokens`; };
    const paintPic = imagePicker($("#pav", dlg), {
      get: () => p.avatar,
      set: (v) => { p.avatar = v; },
      name: () => name.value,
      crop: { round: true, title: "Crop your picture" },
    });
    $("#p-archive", dlg).addEventListener("click", () => {
      openPortraitGallery({
        currentUrl: p.avatar || "",
        title: "Choose a persona portrait",
        onSelect: ({ url }) => { p.avatar = url; paintPic?.(); },
      });
    });
    autosize(desc);
    desc.addEventListener("input", count);
    name.addEventListener("input", () => {
      if (name.value.trim()) { name.removeAttribute("aria-invalid"); err.hidden = true; }
    });
    $("#p-cancel", dlg).addEventListener("click", () => dlg.close("cancel"));
    count();
    name.focus();
    $("#p-form", dlg).addEventListener("submit", async (e) => {
      e.preventDefault();
      p.name = name.value.trim();
      p.description = desc.value.trim();
      if (!p.name) {
        name.setAttribute("aria-invalid", "true");
        err.hidden = false;
        name.focus();
        return;
      }
      await personas.save(p);
      if ((await personas.all()).length === 1) await saveSettings({ personaId: p.id });
      dlg.close("save");
      toast(`${p.name} saved.`, "ok");
      paint();
    });
  }

  async function deletePersona(p) {
    const ok = await confirmDialog({ title: `Delete ${p.name}?`, body: "Stories that used this persona will fall back to your default one.", confirm: "Delete persona", danger: true });
    if (!ok) return;
    await personas.remove(p.id);
    const settings = await getSettings();
    if (settings.personaId === p.id) await saveSettings({ personaId: (await personas.all())[0]?.id ?? null });
    await paint();
    ($("#list [data-act='edit']", main) ?? $("#add", main))?.focus();
  }

  $("#add", main).addEventListener("click", () => edit(null));
  $("#list", main).addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    if (btn.dataset.act === "new") { edit(null); return; }
    const id = btn.closest("[data-id]").dataset.id;
    const [p, list, settings] = await Promise.all([personas.get(id), personas.all(), getSettings()]);
    if (!p) return;
    const activeId = list.find((x) => x.id === settings.personaId)?.id ?? list[0]?.id;
    if (btn.dataset.act === "edit") edit(p);
    if (btn.dataset.act === "default") {
      await saveSettings({ personaId: id });
      toast(`Now speaking as ${p.name} by default.`, "ok");
      await paint();
      $(`[data-id="${CSS.escape(id)}"] [data-act="edit"]`, main)?.focus();
    }
    if (btn.dataset.act === "more") {
      openMenu(btn, [
        { label: "Edit persona", onSelect: () => edit(p) },
        ...(p.id !== activeId ? [{
          label: "Make default",
          onSelect: async () => {
            await saveSettings({ personaId: id });
            toast(`Now speaking as ${p.name} by default.`, "ok");
            await paint();
          },
        }] : []),
        "-",
        {
          label: "Delete persona",
          hint: list.length === 1 ? "Keep at least one persona" : undefined,
          danger: true,
          disabled: list.length === 1,
          onSelect: () => deletePersona(p),
        },
      ], { align: "end" });
    }
  });

  await paint();
}
