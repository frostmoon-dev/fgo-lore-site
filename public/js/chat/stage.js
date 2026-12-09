// Optional Visual Novel Stage panel: displays the active character's live
// mood expression (or portrait), bond tier, and scene whisper beside the chat.
import { $, esc, safeImgSrc } from "../ui.js";

export function stageHTML() {
  return `
    <aside class="chat-stage" id="chat-stage" aria-label="Character stage">
      <div class="stage-portrait-wrap">
        <div class="stage-portrait" id="stage-portrait"></div>
        <span class="stage-mood" id="stage-mood" hidden></span>
      </div>
      <div class="stage-meta">
        <div class="stage-name-row">
          <strong class="stage-name" id="stage-name"></strong>
          <span class="stage-bond" id="stage-bond" hidden></span>
        </div>
        <p class="stage-scene" id="stage-scene" hidden></p>
      </div>
      <button class="icon-btn stage-close" type="button" id="stage-close" aria-label="Hide character stage" title="Hide stage (Alt+V)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </aside>`;
}

export function createStageController({ root, onClose }) {
  const el = $("#chat-stage", root);
  const portrait = $("#stage-portrait", root);
  const moodEl = $("#stage-mood", root);
  const nameEl = $("#stage-name", root);
  const bondEl = $("#stage-bond", root);
  const sceneEl = $("#stage-scene", root);
  $("#stage-close", root)?.addEventListener("click", () => onClose?.());

  let lastSrc = null;

  function update({ speaker, mood = "", bondLabel = "", sceneWhisper = "" }) {
    if (!el || !speaker) return;
    const faceSrc = safeImgSrc((mood && speaker.expressions?.[mood]) || speaker.expressions?.neutral || speaker.avatar || "");
    if (faceSrc !== lastSrc) {
      lastSrc = faceSrc;
      if (faceSrc) {
        portrait.innerHTML = `<img class="stage-img is-entering" src="${esc(faceSrc)}" alt="${esc(speaker.name)}${mood ? ` (${esc(mood)})` : ""}" referrerpolicy="no-referrer">`;
        const img = $("img", portrait);
        requestAnimationFrame(() => img?.classList.remove("is-entering"));
      } else {
        const ch = esc((speaker.name || "?").trim().charAt(0).toUpperCase());
        portrait.innerHTML = `<span class="monogram stage-monogram" aria-hidden="true">${ch}</span>`;
      }
    }
    nameEl.textContent = speaker.name || "Character";
    if (mood) {
      moodEl.textContent = mood.replace(/-/g, " ");
      moodEl.hidden = false;
    } else {
      moodEl.hidden = true;
    }
    if (bondLabel) {
      bondEl.textContent = bondLabel;
      bondEl.hidden = false;
    } else {
      bondEl.hidden = true;
    }
    if (sceneWhisper) {
      sceneEl.textContent = sceneWhisper;
      sceneEl.hidden = false;
    } else {
      sceneEl.hidden = true;
    }
  }

  return { update };
}
