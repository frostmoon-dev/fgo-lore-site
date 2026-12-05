// Turning Point story cards: a tactile deck of narrative sparks for when a
// scene stalls or you want an unexpected twist. Zero external dependencies.
import { $, $$, esc, openDialog } from "../ui.js";

export const TURNING_CARDS = [
  {
    id: "guest",
    num: "I",
    title: "The Uninvited Guest",
    mood: "Intrigue",
    blurb: "Footsteps at the threshold interrupt a private moment.",
    prompt: "Someone unexpected arrives or knocks at the door, interrupting the current moment with urgent news, an inconvenient favor, or unspoken history.",
    sigil: `<path d="M12 3v18M5 8h14M8 21V9a4 4 0 0 1 8 0v12"/>`,
  },
  {
    id: "confession",
    num: "II",
    title: "A Quiet Confession",
    mood: "Intimacy",
    blurb: "A guarded truth slips out before it can be taken back.",
    prompt: "{{char}} lets their guard slip for a brief, honest beat and reveals a feeling, fear, or secret they had meant to keep hidden.",
    sigil: `<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10Z"/>`,
  },
  {
    id: "storm",
    num: "III",
    title: "A Sudden Storm",
    mood: "Atmosphere",
    blurb: "Rain, wind, or nightfall closes in around the scene.",
    prompt: "The weather or environment shifts abruptly—a sudden downpour, rising gale, flickering lights, or heavy snow—forcing {{char}} and {{user}} to take shelter together.",
    sigil: `<path d="M6 15a4 4 0 0 1 0-8 5 5 0 0 1 9.7-1.2A3.5 3.5 0 0 1 18 15H6Zm5 2-2 4m6-4-2 4"/>`,
  },
  {
    id: "debt",
    num: "IV",
    title: "An Old Debt",
    mood: "Tension",
    blurb: "A promise or consequence from the past catches up.",
    prompt: "A lingering obligation, broken vow, or ghost from the past surfaces in the conversation and demands an answer.",
    sigil: `<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>`,
  },
  {
    id: "warmth",
    num: "V",
    title: "A Lighter Moment",
    mood: "Warmth",
    blurb: "Dry humor, teasing, or unexpected comfort softens the air.",
    prompt: "Break the tension with genuine warmth, dry wit, or playful teasing that feels completely natural to {{char}}'s voice.",
    sigil: `<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>`,
  },
  {
    id: "overheard",
    num: "VI",
    title: "A Whispered Detail",
    mood: "Mystery",
    blurb: "A half-heard rumor or stray object changes the room.",
    prompt: "A small physical detail—an overlooked letter, a familiar emblem, or a half-heard rumor nearby—quietly shifts what this scene is really about.",
    sigil: `<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>`,
  },
  {
    id: "tide",
    num: "VII",
    title: "Turning of the Tide",
    mood: "Drama",
    blurb: "The stakes rise and a choice can no longer wait.",
    prompt: "Introduce a sharp turning point or difficult choice that raises the stakes of the scene and forces {{char}} and {{user}} to react.",
    sigil: `<path d="M3 16c2-3 4-3 6 0s4 3 6 0 4-3 6 0M3 10c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/>`,
  },
  {
    id: "twilight",
    num: "VIII",
    title: "Skip to Twilight",
    mood: "Pacing",
    blurb: "Hours glide past into a quieter, lantern-lit hour.",
    prompt: "Advance the scene smoothly to a later, quieter hour—dusk, midnight, or early dawn—with the conversation picking up in the softer atmosphere.",
    sigil: `<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z"/>`,
  },
  {
    id: "kindness",
    num: "IX",
    title: "A Small Kindness",
    mood: "Bond",
    blurb: "An uncharacteristic, tender gesture speaks louder than words.",
    prompt: "{{char}} offers a small, understated gesture of care—fixing a cloak, pouring tea, shielding {{user}}—that reveals more affection than they would admit aloud.",
    sigil: `<path d="M12 4v16M4 12h16M7 7l10 10M17 7 7 17" stroke-width="1.3"/>`,
  },
  {
    id: "keepsake",
    num: "X",
    title: "A Hidden Keepsake",
    mood: "Discovery",
    blurb: "An unfamiliar room, heirloom, or forgotten token appears.",
    prompt: "Bring an intriguing keepsake, locked box, or quiet forgotten room into the scene—something with personal meaning to {{char}}.",
    sigil: `<circle cx="9" cy="10" r="4"/><path d="m12.2 12.8 7.8 7.2M16 16l2-2M18.5 18.5 20 17"/>`,
  },
  {
    id: "spark",
    num: "XI",
    title: "A Rivalry Sparked",
    mood: "Challenge",
    blurb: "Pride, banter, or a playful wager sharpens the exchange.",
    prompt: "Spark a spirited test of wit, pride, or a playful wager between {{char}} and {{user}} that brings out their sharper edges.",
    sigil: `<path d="M5 19 19 5M14 5h5v5M5 10l4 4"/>`,
  },
  {
    id: "gaze",
    num: "XII",
    title: "A Lingering Silence",
    mood: "Subtext",
    blurb: "What goes unsaid hangs heavier than every word spoken.",
    prompt: "Slow the scene down into a charged, atmospheric beat where body language, silence, and subtext carry the emotional weight.",
    sigil: `<path d="M12 3 14.2 9.8 21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2Z"/>`,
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
          <p class="hint">Draw a narrative spark to nudge the scene when imagination wants a twist.</p>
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

  function paint() {
    const cards = showAll ? TURNING_CARDS : hand;
    if (!cards.some((c) => c.id === selected?.id)) selected = cards[0];
    grid.classList.toggle("is-all", showAll);
    grid.innerHTML = cards.map((c) => `
      <button type="button" class="fate-card${c.id === selected?.id ? " is-selected" : ""}"
        role="option" aria-selected="${c.id === selected?.id}" data-card="${c.id}">
        <span class="fate-top"><span class="fate-num">${esc(c.num)}</span><span class="fate-mood">${esc(c.mood)}</span></span>
        <span class="fate-sigil" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${c.sigil}</svg></span>
        <strong class="fate-title">${esc(c.title)}</strong>
        <span class="fate-blurb">${esc(c.blurb)}</span>
      </button>`).join("");
    preview.innerHTML = selected
      ? `<span class="fate-preview-k">Direction for next reply</span><p>${esc(formatPrompt(selected.prompt))}</p>`
      : "";
    toggleBtn.textContent = showAll ? "Show drawn 3" : "Browse all 12";
  }

  grid.addEventListener("click", (e) => {
    const b = e.target.closest("[data-card]");
    if (!b) return;
    selected = TURNING_CARDS.find((c) => c.id === b.dataset.card) ?? selected;
    paint();
  });

  $("#fate-shuffle", dlg).addEventListener("click", () => {
    showAll = false;
    hand = drawRandom(3, new Set(hand.map((c) => c.id)));
    selected = hand[0];
    paint();
  });

  toggleBtn.addEventListener("click", () => {
    showAll = !showAll;
    paint();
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

  paint();
}
