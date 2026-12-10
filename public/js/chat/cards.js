// Turning Point cards: a letterpress deck of story prompts for when a scene
// stalls or wants an unexpected turn. Pure typography, zero dependencies.
import { $, $$, esc, openDialog } from "../ui.js";
import { deal, pop } from "../motion.js";

export const TURNING_CARDS = [
  {
    id: "guest",
    num: "I",
    title: "The Uninvited Guest",
    mood: "Intrigue",
    blurb: "Footsteps at the threshold interrupt a private moment.",
    prompt: "Someone unexpected arrives or knocks at the door, interrupting the current moment with urgent news, an inconvenient favor, or unspoken history.",
  },
  {
    id: "confession",
    num: "II",
    title: "A Quiet Confession",
    mood: "Intimacy",
    blurb: "A guarded truth slips out before it can be taken back.",
    prompt: "{{char}} lets their guard slip for a brief, honest beat and reveals a feeling, fear, or secret they had meant to keep hidden.",
  },
  {
    id: "storm",
    num: "III",
    title: "A Sudden Storm",
    mood: "Atmosphere",
    blurb: "Rain, wind, or nightfall closes in around the scene.",
    prompt: "The weather or environment shifts abruptly, with a sudden downpour, rising gale, flickering lights, or heavy snow that forces {{char}} and {{user}} to take shelter together.",
  },
  {
    id: "debt",
    num: "IV",
    title: "An Old Debt",
    mood: "Tension",
    blurb: "A promise or consequence from the past catches up.",
    prompt: "A lingering obligation, broken vow, or ghost from the past surfaces in the conversation and demands an answer.",
  },
  {
    id: "warmth",
    num: "V",
    title: "A Lighter Moment",
    mood: "Warmth",
    blurb: "Dry humor, teasing, or unexpected comfort softens the air.",
    prompt: "Break the tension with genuine warmth, dry wit, or playful teasing that feels completely natural to {{char}}'s voice.",
  },
  {
    id: "overheard",
    num: "VI",
    title: "A Whispered Detail",
    mood: "Mystery",
    blurb: "A half-heard rumor or stray object changes the room.",
    prompt: "A small detail such as an overlooked letter, a familiar emblem, or a half-heard rumor nearby quietly shifts what this scene is really about.",
  },
  {
    id: "tide",
    num: "VII",
    title: "Turning of the Tide",
    mood: "Drama",
    blurb: "The stakes rise and a choice can no longer wait.",
    prompt: "Introduce a sharp turning point or difficult choice that raises the stakes of the scene and forces {{char}} and {{user}} to react.",
  },
  {
    id: "twilight",
    num: "VIII",
    title: "Skip to Twilight",
    mood: "Pacing",
    blurb: "Hours glide past into a quieter, lantern-lit hour.",
    prompt: "Advance the scene smoothly to a later, quieter hour such as dusk, midnight, or early dawn, picking up the conversation in the softer atmosphere.",
  },
  {
    id: "kindness",
    num: "IX",
    title: "A Small Kindness",
    mood: "Bond",
    blurb: "An uncharacteristic, tender gesture speaks louder than words.",
    prompt: "{{char}} offers a small, understated gesture of care, such as fixing a cloak, pouring tea, or shielding {{user}}, revealing more affection than they would admit aloud.",
  },
  {
    id: "keepsake",
    num: "X",
    title: "A Hidden Keepsake",
    mood: "Discovery",
    blurb: "An unfamiliar room, heirloom, or forgotten token appears.",
    prompt: "Bring an intriguing keepsake, locked box, or quiet forgotten room into the scene with personal meaning to {{char}}.",
  },
  {
    id: "spark",
    num: "XI",
    title: "A Rivalry Sparked",
    mood: "Challenge",
    blurb: "Pride, banter, or a playful wager sharpens the exchange.",
    prompt: "Spark a spirited test of wit, pride, or a playful wager between {{char}} and {{user}} that brings out their sharper edges.",
  },
  {
    id: "gaze",
    num: "XII",
    title: "A Lingering Silence",
    mood: "Subtext",
    blurb: "What goes unsaid hangs heavier than every word spoken.",
    prompt: "Slow the scene down into a charged, atmospheric beat where body language, silence, and subtext carry the emotional weight.",
  },
];

function drawRandom(count = 3, exclude = new Set()) {
  const pool = TURNING_CARDS.filter((c) => !exclude.has(c.id));
  const src = pool.length >= count ? [...pool] : [...TURNING_CARDS];
  for (let i = src.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [src[i], src[j]] = [src[j], src[i]];
  }
  return src.slice(0, count);
}

export function openTurningPointDeck({ onUse, onSendNow, formatPrompt = (t) => t }) {
  let showAll = false;
  let hand = drawRandom(3);
  let selected = hand[0];

  const dlg = openDialog(`
    <div class="dialog-body fate-dialog">
      <div class="fate-head">
        <div>
          <h2>Turning Point Cards</h2>
          <p class="hint">Pick a turn for the scene, or draw three at random.</p>
        </div>
        <div class="actions">
          <button class="btn btn-sm" type="button" id="fate-shuffle">Draw 3 new</button>
          <button class="btn btn-sm btn-ghost" type="button" id="fate-toggle">Browse all 12</button>
        </div>
      </div>
      <div class="fate-grid" id="fate-grid" role="listbox" aria-label="Turning Point cards"></div>
      <div class="fate-preview" id="fate-preview"></div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" id="fate-close">Cancel</button>
        <button class="btn" type="button" id="fate-edit">Edit as direction</button>
        <button class="btn btn-primary" type="button" id="fate-weave">Weave into scene</button>
      </div>
    </div>
  `, { wide: true });

  const grid = $("#fate-grid", dlg);
  const preview = $("#fate-preview", dlg);
  const toggleBtn = $("#fate-toggle", dlg);

  // dealt: the hand was just drawn, so the cards turn over one by one.
  // picked: the card just chosen gets a small press.
  function paint({ dealt = false, picked = null } = {}) {
    const cards = showAll ? TURNING_CARDS : hand;
    if (!cards.some((c) => c.id === selected?.id)) selected = cards[0];
    grid.classList.toggle("is-all", showAll);
    grid.innerHTML = cards.map((c) => `
      <button type="button" class="fate-card${c.id === selected?.id ? " is-selected" : ""}"
        role="option" aria-selected="${c.id === selected?.id}" data-card="${c.id}">
        <span class="fate-top"><span class="fate-num">${esc(c.num)}</span><span class="fate-mood">${esc(c.mood)}</span></span>
        <strong class="fate-title">${esc(c.title)}</strong>
        <span class="fate-blurb">${esc(c.blurb)}</span>
      </button>`).join("");
    preview.innerHTML = selected
      ? `<span class="fate-preview-k">Direction for next reply</span><p>${esc(formatPrompt(selected.prompt))}</p>`
      : "";
    toggleBtn.textContent = showAll ? "Show drawn 3" : "Browse all 12";
    if (dealt) deal($$(".fate-card", grid));
    if (picked) pop($(`[data-card="${picked}"]`, grid), 1.03);
  }

  grid.addEventListener("click", (e) => {
    const b = e.target.closest("[data-card]");
    if (!b) return;
    selected = TURNING_CARDS.find((c) => c.id === b.dataset.card) ?? selected;
    paint({ picked: selected?.id });
    $(`[data-card="${selected?.id}"]`, grid)?.focus({ preventScroll: true });
  });

  $("#fate-shuffle", dlg).addEventListener("click", () => {
    showAll = false;
    hand = drawRandom(3, new Set(hand.map((c) => c.id)));
    selected = hand[0];
    paint({ dealt: true });
  });

  toggleBtn.addEventListener("click", () => {
    showAll = !showAll;
    paint({ dealt: !showAll });
  });

  $("#fate-close", dlg).addEventListener("click", () => dlg.close());
  $("#fate-edit", dlg).addEventListener("click", () => {
    if (!selected) return;
    const card = selected;
    dlg.close();
    onUse?.(card);
  });
  $("#fate-weave", dlg).addEventListener("click", () => {
    if (!selected) return;
    const card = selected;
    dlg.close();
    onSendNow?.(card);
  });

  paint({ dealt: true });
}
