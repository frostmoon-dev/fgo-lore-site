import {
  bots, chats, lore, personas, getSettings, saveSettings, getActiveConnection, getActivePreset,
  getLorebooks, saveLorebooks, newLorebook, newLore, loreForBot, bondTier, bondLevels, BOND_KINDS, moodsOf, uid, now,
  getBotPersonas, rememberBotPersona, seriesGroups, bondPoints, saveToClipboard, taskModel, summaryModel, modelName,
} from "../store.js";
import { registerCommands } from "../palette.js";
import { chatCompletion, listModels } from "../api.js";
import {
  LESSONS_IN_PROMPT, buildPrompt, buildAntiDriftContextSlice, generationParams, currentText, applyMacros, readBond, readMood, guessMood, stripBond, stripNarration, stripReplyNarration, cleanImpersonation, contentLevel,
  readThought, readChoices, clockNote, sanitizeDashes,
  avoidedIn, markAvoided, repetitionHints,
} from "../prompt.js";
import {
  summarize, suggestLore, checkCharacter, transcript, suggestReplies, translate, updateScene, recap, storyFrom, nameChat,
  journalEntry, surpriseEvent, writeChapter, rewriteAvoiding, syncWorldState, runSceneDirector, checkMemory, pickStoryLines, summarizePart, checkStory, confirmMistakes, fixStory,
} from "../ai.js";
import {
  memoryContext, liveChapters, windowStart as memoryWindowStart, autoChapters, pendingChapters,
  chaptersToFold, recallFor, parseChapter, cachedTokens, reasoningTokens, trimMemory, clearSessionMemory, rebuildParts, keepMemory, trimKept, activeMemories, recallMemoryBank, pinnedMemories, findLines, coveredUpTo,
  storyParts, storyUpTo, storyNext, storyOutline, storyDetail, storyPartText, parseStoryPart, storyWithout, trimStory, STORY_PART, WINDOW_STEP, KEEP_RECENT,
  normalizeSessionMemory, hasWorldState, countAssistantRepliesSince, shouldSyncStateLedger,
  extractVoiceAnchor, normalizeVoiceAnchor, parseBannedTics,
  clampWindowSize, detectTimeSkip, detectStructuralSlop, normalizeMemoryItem, standingChanges, applyChangeDecision,
  DEFAULT_LEDGER_SYNC_EVERY, MIN_SLIDING_WINDOW, MAX_SLIDING_WINDOW,
} from "../memory.js";
import { CHAT_FONTS, allThemes, getLook, setLook, setBotLook, validLook, fontPickerHTML, setFontPickerValue, wireFontPicker, fontShortLabel, preloadFontPreviews, paletteSwatchesHTML } from "../looks.js";
import { VISUALS, SOUNDS, detectVisualFromScene, createVisualLayer, createSoundscape } from "../ambience.js";
import { bondChartHTML, wireBondChart } from "../chart.js";
import { renderMarkdown, previewHTML } from "../markdown.js";
import {
  $, $$, esc, icon, avatarHTML, toast, storageToast, confirmDialog, promptDialog, openDialog, openMenu,
  download, slug, timeAgo, clock, autosize, sliderHTML, wireSlider, imagePicker, imagePickerHTML, debounce,
  safeImgSrc, safeCssUrl, lookMarkHTML,
} from "../ui.js";
import {
  NUDGES, nextBranchTitle, parseRoll, rollDice, rollText, newChat, directionOf,
  loadDraft, saveDraft, clearDraft, orderChatsWithBranches, branchesAtMessage, buildStoryHTML,
} from "../chat/utils.js";
import { createScrollAnchor } from "../chat/scroll.js";
import { createChatFind } from "../chat/find.js";
import { openTurningPointDeck } from "../chat/cards.js";
import { openClipboard } from "../chat/clipboard.js";
import { tidyReply, isReplyRefusal } from "../guard.js";
import { pickTaskModel, storyFixMode } from "../setup.js";
import { parseChatFile, gatherEvidence, storyEvidence, lineText, parseMemoryCheck } from "../chat/evidence.js";
import { animate, burst, lift, pop, rubberband, settle, flingOut, spring, rollNumber, glow } from "../motion.js";
import { stageHTML, createStageController } from "../chat/stage.js";

export { parseRoll, rollDice };

export async function render(main, [botId, chatId, jumpTo]) {
  const bot = await bots.get(botId);
  if (!bot) {
    main.innerHTML = `<div class="wrap page"><div class="empty"><h1>Not found</h1>
      <p>That bot may have been deleted.</p><div class="actions"><a class="btn btn-primary" href="#/">Back to bots</a></div></div></div>`;
    return;
  }
  document.body.classList.add("in-chat");
  setBotLook(bot.look); // the bot's own colours, if it has any, until you leave

  const [settings, allPersonas, activePersona, allBots, botPersonas] = await Promise.all([getSettings(), personas.all(), personas.active(), bots.all(), getBotPersonas()]);
  // New chats start as whoever you last were with this bot.
  let startPersonaId = allPersonas.some((p) => p.id === botPersonas[bot.id]) ? botPersonas[bot.id] : activePersona?.id ?? null;
  let list = await chats.forBot(bot.id);
  let chat = (chatId && list.find((c) => c.id === chatId)) || (!chatId && list[0]) || null;
  if (!chat) {
    chat = newChat(bot, startPersonaId, list, settings);
    await chats.save(chat);
    list = await chats.forBot(bot.id);
  }
  chat.castIds ??= [];
  chat.journal ??= [];
  chat.session_memory = normalizeSessionMemory(chat.session_memory, settings);
  let activeConn = await getActiveConnection();
  const lastVisit = chat.updatedAt ?? 0;
  history.replaceState(history.state, "", `#/chat/${bot.id}/${chat.id}`);

  let busy = false;
  let controller = null;
  let pendingError = null; // shown under the log, not saved
  let left = false; // set when the page is left; late results then draw nothing
  let editingId = null;
  let memoryBusy = false;
  let ledgerBusy = false;
  let sceneBusy = false;
  const checking = new Set();    // message ids being checked
  const translating = new Set(); // message ids being translated

  const persona = () => allPersonas.find((p) => p.id === chat.personaId) ?? activePersona;

  // ---------- Who is in the scene ----------
  const botById = new Map(allBots.map((b) => [b.id, b]));
  botById.set(bot.id, bot); // one object for this chat's bot, so a change through either is never lost
  const cast = () => chat.castIds.map((id) => botById.get(id)).filter(Boolean);
  const group = () => cast().length > 0;
  const everyone = () => [bot, ...cast()];
  // Replies written before group scenes existed belong to the chat's own bot.
  const speakerOf = (m) => (m.role === "assistant" ? botById.get(m.botId ?? bot.id) ?? (m.botId === bot.id || !m.botId ? bot : { id: m.botId, name: "Someone", avatar: null }) : null);
  const withSpeakers = (msgs) => msgs.map((m) => (m.role === "assistant" && !m.botId ? { ...m, botId: bot.id } : m));
  const others = (speaker) => everyone().filter((b) => b.id !== speaker.id);
  const userName = () => persona()?.name || "You";
  const namesFor = (speaker = bot) => ({ char: speaker.name, user: userName() });
  const nameOf = (m) => (m.role === "user" ? userName() : m.role === "narrator" ? "Narrator" : m.role === "chapter" ? "Chapter" : speakerOf(m).name);

  // Auto: the character the message names, otherwise whoever has been
  // quiet the longest.
  function pickSpeaker(text = "") {
    const chosen = $("#speaker", main)?.value;
    if (chosen && chosen !== "auto") return botById.get(chosen) ?? bot;
    if (!group()) return bot;
    const lower = text.toLowerCase();
    const named = everyone()
      .map((b) => ({ b, at: lower.search(new RegExp(`\\b${b.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`)) }))
      .filter((x) => x.at !== -1).sort((a, b) => a.at - b.at)[0];
    if (named) return named.b;
    const lastSpoke = (b) => chat.messages.findLastIndex((m) => m.role === "assistant" && (m.botId ?? bot.id) === b.id);
    return [...everyone()].sort((a, b) => lastSpoke(a) - lastSpoke(b))[0];
  }

  // ---------- Bonds ----------
  // The chat's own bot keeps chat.bondStart; in a group scene every other
  // character has a bond of its own, started from chat.bondStarts[id].
  // A bond is its start plus the changes in that character's replies now on
  // screen, so swiping, editing or deleting a reply keeps it honest.
  chat.bondStarts ??= {};
  chat.pendingMilestones ??= chat.pendingMilestone ? { [bot.id]: chat.pendingMilestone } : {};
  delete chat.pendingMilestone;
  const bondOnFor = (b) => settings.bond?.enabled !== false && b?.bondEnabled !== false && botById.has(b?.id);
  const milestonesFor = (b) => b.bondMilestones !== false;
  const bondDefault = () => Number(settings.bond?.start ?? 20);
  const bondStartFor = (b) => {
    const v = b.id === bot.id ? chat.bondStart : chat.bondStarts[b.id];
    return Number.isFinite(v) ? Number(v) : bondDefault();
  };
  const spokeBy = (m, b) => m.role === "assistant" && (m.botId ?? bot.id) === b.id;
  function bondEarnedFor(b, upTo = chat.messages.length) {
    return chat.messages.slice(0, upTo).reduce((total, m) => {
      const delta = spokeBy(m, b) ? m.meta?.[m.swipeIndex ?? 0]?.bond : 0;
      return total + (Number.isFinite(delta) ? delta : 0);
    }, 0);
  }
  const kindName = (b) => (b.bondKind === "custom" ? "" : (BOND_KINDS[b.bondKind] ?? BOND_KINDS.affection).name);
  const levelOf = (b, raw) => {
    const value = Math.max(0, Math.min(100, raw));
    const t = bondTier(value, b);
    return { value, label: t.label, behavior: t.behavior, index: t.index, kind: kindName(b) };
  };
  const bondFor = (b, start = bondStartFor(b)) => levelOf(b, start + bondEarnedFor(b));
  // Every point where this character's bond changed, for the chart.
  const bondHistory = (b) => bondPoints(chat, b, bondDefault());
  const bondTarget = () => everyone().find(bondOnFor) ?? null;

  const readOn = () => document.documentElement.dataset.chatRead === "on";
  const stageOn = () => document.documentElement.dataset.chatStage === "on";

  // A bot's picture always opens its editor.
  const botAvatar = (b, size, extra = "") =>
    `<a class="avatar-link${extra}" href="#/bot/${b.id}" aria-label="Edit ${esc(b.name)}" title="Edit ${esc(b.name)}">${avatarHTML(b.avatar, b.name, size)}</a>`;

  main.innerHTML = `
    <div class="chat-layout">
      <h1 class="sr-only" id="chat-heading">Conversation with ${esc(bot.name)}</h1>
      <aside class="chat-sidebar" id="sidebar" aria-label="Chats with ${esc(bot.name)}">
        <div class="chat-sidebar-head">
          <div class="chat-sidebar-bot">
            ${botAvatar(bot, 48)}
            <div class="grow"><div class="name">${esc(bot.name)}</div>
              <a href="#/bot/${bot.id}" class="link-btn">Edit</a> · <a href="#/scrapbook/${bot.id}" class="link-btn">Dossier</a></div>
            <button class="icon-btn sidebar-close" type="button" id="close-sidebar" aria-label="Close chat list" title="Close">${icon("x")}</button>
          </div>
          <button class="btn btn-primary" type="button" id="new-chat">New chat</button>
        </div>
        <h2 class="sr-only">Chat history</h2>
        <ul class="chat-list" id="chat-list"></ul>
      </aside>
      <div class="scrim" id="scrim" hidden></div>

      <section class="chat-main" aria-label="Conversation">
        <div class="chat-bg" aria-hidden="true" hidden></div>
        <canvas class="chat-ambience" id="ambience" aria-hidden="true" hidden></canvas>
        <div class="chat-topbar">
          <button class="icon-btn only-desktop" type="button" id="toggle-sidebar" aria-label="Hide chats" aria-controls="sidebar" aria-expanded="true">${icon("sidebar")}</button>
          <button class="icon-btn only-mobile" type="button" id="open-sidebar" aria-label="Show chats" aria-controls="sidebar" aria-expanded="false">${icon("menu")}</button>
          ${botAvatar(bot, 36, " only-mobile")}
          <div class="title"><span class="title-line"><button class="title-edit" type="button" id="chat-title" title="Rename this chat"></button><input type="text" class="title-input" id="title-input" aria-label="Chat name" maxlength="80" autocomplete="off" hidden><span class="content-tag" id="content-tag" hidden></span></span><small id="chat-sub"></small></div>
          <button class="bond" type="button" id="bond" title="Bonds · set where they start" hidden>
            <span class="bond-label" id="bond-label"></span>
            <span class="bond-num" id="bond-num" aria-hidden="true"></span>
            <span class="bond-bar"><span class="bond-fill" id="bond-fill"></span></span>
          </button>
          <button class="model-chip hide-narrow" type="button" id="model-chip" aria-haspopup="menu" aria-expanded="false"></button>
          <button class="icon-btn tool-btn hide-narrow" type="button" id="memory" aria-label="Memory" title="Memory">${icon("book")}<span class="tool-label">Memory</span></button>
          <button class="icon-btn tool-btn hide-narrow" type="button" id="scene" aria-label="Scene tracker" title="Scene tracker">${icon("map")}<span class="tool-label">Scene</span></button>
          <button class="icon-btn tool-btn hide-narrow" type="button" id="cast" aria-label="Characters in this chat" title="Characters in this chat" hidden>${icon("users")}<span class="tool-label">Characters</span></button>
          <button class="icon-btn" type="button" id="sound-toggle" aria-label="Mute ambient sound" title="Ambient sound" hidden>${icon("volume")}</button>
          <button class="icon-btn${stageOn() ? " is-on" : ""}" type="button" id="stage-toggle" aria-pressed="${stageOn() ? "true" : "false"}" aria-label="Character stage: live portrait beside the story (Alt+V)" title="Character stage (Alt+V)">${icon("stage")}</button>
          <button class="icon-btn" type="button" id="more" aria-label="More chat actions" aria-haspopup="menu" aria-expanded="false" title="More">${icon("dots")}</button>
        </div>

        <button class="scene-strip" type="button" id="scene-strip" hidden>${icon("map")}<span class="scene-strip-main" id="scene-strip-text"></span><span class="scene-chips" id="scene-chips"></span></button>
        <a class="branch-strip" id="branch-strip" hidden></a>
        <div class="chat-find" id="chat-find" role="search" aria-label="Find in this chat" hidden>
          <label for="find-input">Find</label>
          <input type="search" id="find-input" autocomplete="off">
          <span class="find-count" id="find-count" aria-live="polite"></span>
          <button class="icon-btn" type="button" id="find-prev" aria-label="Previous match" title="Previous match (Shift+Enter)" disabled>${icon("left")}</button>
          <button class="icon-btn" type="button" id="find-next" aria-label="Next match" title="Next match (Enter)" disabled>${icon("right")}</button>
          <button class="icon-btn" type="button" id="find-close" aria-label="Close find bar" title="Close (Esc)">${icon("x")}</button>
        </div>
        <div class="chat-log-wrap">
          <div class="chat-log" id="log" tabindex="0" aria-label="Messages">
            <div class="chat-log-inner" id="log-inner"></div>
          </div>
          <button class="jump-bottom" type="button" id="jump-bottom" aria-label="Jump to latest message" hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>
            <span>Jump to latest</span>
          </button>
        </div>
        <p class="sr-only" id="announce" aria-live="polite"></p>

        <form class="composer" id="composer">
          <div class="composer-inner">
            <div class="note bad" id="no-conn" hidden>
              ${icon("info")}<span>No API connection yet. <a href="#/connection">Set one up</a> to start talking.</span>
            </div>
            <section class="recap-card" id="recap" hidden aria-labelledby="recap-title">
              <div class="recap-head"><h2 id="recap-title">Previously…</h2>
                <button class="icon-btn" type="button" id="recap-close" aria-label="Dismiss recap" title="Dismiss">${icon("x")}</button></div>
              <div class="recap-body" id="recap-body" aria-live="polite"></div>
            </section>
            <section class="recap-card offer-card" id="offer" hidden aria-labelledby="offer-title">
              <div class="recap-head"><h2 id="offer-title"></h2>
                <button class="icon-btn" type="button" id="offer-close" aria-label="Not now" title="Not now">${icon("x")}</button></div>
              <p class="hint" id="offer-text"></p>
              <button class="btn btn-sm btn-primary" type="button" id="offer-go"></button>
            </section>
            <div class="draft-bar reply-bar" id="reply-bar" hidden>
              ${icon("reply")}<span class="grow" id="reply-text"></span>
              <button class="icon-btn" type="button" id="reply-close" aria-label="Cancel the reply" title="Cancel (Esc)">${icon("x")}</button>
            </div>
            <div class="draft-bar away-bar" id="away-bar" hidden>
              <span class="grow" id="away-text"></span>
              <button class="btn btn-sm btn-primary" type="button" id="away-go"></button>
              <button class="icon-btn" type="button" id="away-close" aria-label="Dismiss" title="Dismiss">${icon("x")}</button>
            </div>
            <div class="draft-bar" id="draft-bar" hidden>
              <span class="grow" id="draft-status" aria-live="polite"></span>
              <button class="btn btn-quiet btn-sm" type="button" id="draft-retry">Try again</button>
              <button class="btn btn-quiet btn-sm" type="button" id="draft-undo">Undo</button>
            </div>
            <div class="direct-bar" id="direct-bar" hidden>
              <label for="direction" class="direct-label" id="direct-label">Direction</label>
              <input type="text" id="direction" autocomplete="off"
                placeholder="For the next reply only, e.g. time skip to nightfall" aria-describedby="direct-hint">
              <button class="icon-btn" type="button" id="direct-reroll" aria-label="Another idea" title="Another idea" hidden>${icon("refresh")}</button>
              <button class="icon-btn" type="button" id="direct-clear" aria-label="Remove direction" title="Remove">${icon("x")}</button>
              <span class="sr-only" id="direct-hint">Sent to the model with the next reply, then cleared. It does not appear in the chat.</span>
            </div>
            <div class="suggest-bar" id="suggest-bar" hidden>
              <span class="suggest-title" id="suggest-title">Ideas</span>
              <div class="suggest-list" id="suggest-list" aria-live="polite"></div>
              <button class="icon-btn" type="button" id="suggest-more" aria-label="Other ideas" title="Other ideas">${icon("refresh")}</button>
              <button class="icon-btn" type="button" id="suggest-close" aria-label="Close ideas" title="Close">${icon("x")}</button>
            </div>
            <button class="note-pill" type="button" id="note-pill" hidden></button>
            <div class="slash-menu" id="slash-menu" role="listbox" aria-label="Story commands" hidden></div>
            <div class="composer-box">
              <label for="input" class="composer-label" id="input-label">Message ${esc(bot.name)}</label>
              <textarea id="input" rows="1" placeholder="What do you say or do?" enterkeyhint="send" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="slash-menu"></textarea>
              <button class="icon-btn composer-tool" type="button" id="composer-more" aria-label="More tools: direct the next reply, translate your message" aria-haspopup="menu" aria-expanded="false" title="More tools">${icon("plus")}</button>
              <button class="icon-btn composer-tool hide-narrow" type="button" id="suggest" aria-label="Ideas for what to say next" title="Ideas for what to say (Alt+S)">${icon("bulb")}</button>
              <button class="icon-btn composer-tool" type="button" id="impersonate"
                aria-label="Write my reply. Uses what you typed as the idea." title="Write my reply (Alt+W)">${icon("quill")}</button>
              <button class="icon-btn" type="button" id="read-regen" aria-label="Regenerate the last reply, or switch between its versions" aria-haspopup="menu" aria-expanded="false" title="Regenerate">${icon("refresh")}</button>
              <button class="icon-btn" type="button" id="read-exit" aria-label="Leave read mode (Alt+B)" title="Leave read mode (Alt+B)">${icon("scroll")}</button>
              <button class="send-btn" type="submit" id="send" aria-label="Send message">${icon("send")}</button>
            </div>
            <div class="composer-foot">
              <span class="persona-group">
              <label class="persona-pick"><span><span class="pick-long">Speaking </span>as</span>
                <select id="persona">${allPersonas.map((p) => `<option value="${p.id}">${esc(p.name || "Unnamed")}</option>`).join("")}</select>
              </label>
              <button class="icon-btn persona-edit" type="button" id="persona-edit" aria-label="Edit this persona" title="Edit this persona" ${allPersonas.length ? "" : "hidden"}>${icon("edit")}</button>
              </span>
              <div class="mode-switch" id="mode-switch" role="group" aria-label="Conversation mode">
                <button type="button" data-mode="story" aria-pressed="true" title="Story mode: full narration, actions, and plot">Story</button>
                <button type="button" data-mode="chat" aria-pressed="false" title="Chat mode: in-scene dialogue only, no narration">Chat</button>
              </div>
              <label class="persona-pick" id="speaker-pick" hidden><span>Next to reply</span>
                <select id="speaker"></select>
              </label>
              <span class="activity" id="activity" role="status" hidden></span>
              <span id="composer-hint">${settings.enterToSend ? "Enter to send · Shift+Enter: new line" : "Ctrl+Enter to send"}</span>
            </div>
          </div>
        </form>
      </section>
      ${stageHTML()}
    </div>`;

  const log = $("#log", main);
  const logInner = $("#log-inner", main);
  // The page may have been replaced (left while a reply or task finished,
  // even before it was fully open); then there is nothing to draw into.
  const gone = () => { if (!left && !logInner.isConnected) left = true; return left; };
  const input = $("#input", main);
  const sendBtn = $("#send", main);
  const sidebar = $("#sidebar", main);
  const scrim = $("#scrim", main);
  const fitInput = autosize(input);
  const narrow = matchMedia("(max-width: 600px)"); // phones: rarer tools move into menus

  // ---------- Sidebar ----------
  function paintList() {
    if (!$("#chat-list", main)) return; // the chat was left while a task finished
    $("#chat-list", main).innerHTML = orderChatsWithBranches(list).map(({ chat: c, depth, childCount }) => {
      const extra = [
        c.castIds?.length ? `group of ${c.castIds.length + 1}` : "",
        childCount ? `${childCount} branch${childCount === 1 ? "" : "es"}` : "",
        depth === 0 && c.branchOf ? "branch" : "",
      ].filter(Boolean);
      const cls = [c.id === chat.id ? "is-active" : "", depth > 0 ? "is-branch" : ""].filter(Boolean).join(" ");
      return `<li class="${cls}"${depth > 0 ? ` data-depth="${depth}"` : ""}>
        <a href="#/chat/${bot.id}/${c.id}" ${c.id === chat.id ? 'aria-current="page"' : ""}>
          <span class="t">${esc(c.title)}</span>
          <span class="d">${c.messages.length} message${c.messages.length === 1 ? "" : "s"} · ${timeAgo(c.updatedAt)}${extra.length ? ` · ${extra.join(" · ")}` : ""}</span>
        </a>
        <button class="icon-btn chat-del" type="button" data-del="${c.id}" aria-label="Delete ${esc(c.title)}" title="Delete chat">${icon("trash")}</button></li>`;
    }).join("");
  }
  // Deleting from the list is immediate, with Undo, like clearing a notification.
  $("#chat-list", main).addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-del]");
    if (!btn || busy) return;
    const gone = list.find((c) => c.id === btn.dataset.del);
    if (!gone) return;
    await chats.remove(gone.id);
    const current = gone.id === chat.id;
    toast(`Deleted “${gone.title}”.`, "info", {
      action: "Undo", timeout: 8000,
      onAction: async () => {
        await chats.restore(gone);
        if (current) location.hash = `#/chat/${bot.id}/${gone.id}`;
        else if ($("#chat-list", main)) { list = [...list, gone].sort((a, b) => b.updatedAt - a.updatedAt); paintList(); }
      },
    });
    if (current) {
      const rest = list.filter((c) => c.id !== gone.id);
      location.hash = rest[0] ? `#/chat/${bot.id}/${rest[0].id}` : `#/chat/${bot.id}`;
    } else {
      list = list.filter((c) => c.id !== gone.id);
      paintList();
      $("#chat-list [data-del]", main)?.focus();
    }
  });
  const chatMain = $(".chat-main", main);
  const mobileDrawer = matchMedia("(max-width: 860px)");
  const syncDrawerInert = () => {
    const open = sidebar.classList.contains("is-open");
    if (mobileDrawer.matches) {
      sidebar.inert = !open;
      chatMain.inert = open;
    } else {
      sidebar.inert = false;
      chatMain.inert = false;
    }
  };
  const setSidebar = (open, restoreFocus = false) => {
    sidebar.classList.toggle("is-open", open);
    scrim.hidden = !open;
    $("#open-sidebar", main).setAttribute("aria-expanded", String(open));
    syncDrawerInert();
    if (open) ($("#close-sidebar", main) ?? $("#new-chat", main)).focus();
    else if (restoreFocus) $("#open-sidebar", main).focus();
  };
  mobileDrawer.addEventListener("change", syncDrawerInert);
  syncDrawerInert();
  $("#open-sidebar", main).addEventListener("click", () => setSidebar(true));
  $("#close-sidebar", main)?.addEventListener("click", () => setSidebar(false, true));
  // Wide screens: fold the chat list away. Remembered on this device, like Chat look.
  const toggleBtn = $("#toggle-sidebar", main);
  const sidebarHidden = () => document.documentElement.dataset.chatSidebar === "hidden";
  const paintToggle = () => {
    const label = sidebarHidden() ? "Show chats" : "Hide chats";
    toggleBtn.setAttribute("aria-label", label);
    toggleBtn.title = label;
    toggleBtn.setAttribute("aria-expanded", String(!sidebarHidden()));
  };
  // ---------- Scroll anchor & bottom pin ----------
  const jumpBottomBtn = $("#jump-bottom", main);
  const scroller = createScrollAnchor({
    log,
    logInner,
    getMessages: () => chat.messages,
    isGone: gone,
    isEditing: () => !!editingId,
    onScrollState: ({ distFromBottom }) => {
      if (jumpBottomBtn) jumpBottomBtn.hidden = !!editingId || distFromBottom < 360;
    },
  });
  const {
    nearBottom, syncScrollMetrics, captureAnchor, capturePlace, applyScroll,
    toBottom, restorePlace, scheduleRestore, keepPlace, cancelSettle, settlePage, scrollEditingIntoView,
  } = scroller;
  jumpBottomBtn?.addEventListener("click", () => toBottom({ smooth: true }));

  const chatFind = createChatFind({
    bar: $("#chat-find", main),
    input: $("#find-input", main),
    countEl: $("#find-count", main),
    prevBtn: $("#find-prev", main),
    nextBtn: $("#find-next", main),
    closeBtn: $("#find-close", main),
    getMessages: () => chat.messages,
    textOf: (m) => applyMacros(currentText(m), namesFor(speakerOf(m) ?? bot)),
    onJump: (id) => scrollToMessage(id),
    onClose: () => input.focus(),
  });

  function toggleChats() {
    const hide = !sidebarHidden();
    try { hide ? localStorage.setItem("chatSidebar", "hidden") : localStorage.removeItem("chatSidebar"); } catch { /* private mode */ }
    keepPlace(() => {
      if (hide) document.documentElement.dataset.chatSidebar = "hidden";
      else delete document.documentElement.dataset.chatSidebar;
      paintToggle();
    });
  }
  toggleBtn.addEventListener("click", toggleChats);
  paintToggle();

  // Read mode: only the story and the message box, for privacy. Remembered on this device.
  function toggleRead() {
    const on = !readOn();
    try { on ? localStorage.setItem("chatRead", "on") : localStorage.removeItem("chatRead"); } catch { /* private mode */ }
    keepPlace(() => {
      if (on) document.documentElement.dataset.chatRead = "on";
      else delete document.documentElement.dataset.chatRead;
      $("#read-enter", main)?.setAttribute("aria-pressed", String(on));
      paintHeader();
    });
    (on ? input : ($("#read-enter", main) ?? $("#more", main)))?.focus({ preventScroll: true });
  }
  $("#read-enter", main)?.addEventListener("click", toggleRead);
  $("#read-exit", main).addEventListener("click", toggleRead);

  // Optional Visual Novel Stage: live portrait beside the story. Remembered on this device.
  const stage = createStageController({ root: main, onClose: () => { if (stageOn()) toggleStage(); } });
  function paintStage() {
    if (gone()) return;
    const lastIdx = chat.messages.findLastIndex((m) => m.role === "assistant");
    const last = lastIdx >= 0 ? chat.messages[lastIdx] : null;
    const speaker = (last ? speakerOf(last) : null) ?? bot;
    const mood = (last ? meta0(last).mood : null) || (speaker.expressions?.neutral ? "neutral" : "");
    const bondLabel = bondOnFor(speaker) ? `${bondFor(speaker).label} · ${bondFor(speaker).value}` : "";
    const whisper = [sceneLine("Location"), sceneLine("Time"), sceneLine("Mood")].filter(Boolean).join(" · ")
      || speaker.tagline || "";
    stage.update({ speaker, mood, bondLabel, sceneWhisper: whisper });
  }
  function toggleStage() {
    const on = !stageOn();
    try { on ? localStorage.setItem("chatStage", "on") : localStorage.removeItem("chatStage"); } catch { /* private mode */ }
    keepPlace(() => {
      if (on) document.documentElement.dataset.chatStage = "on";
      else delete document.documentElement.dataset.chatStage;
      const btn = $("#stage-toggle", main);
      if (btn) {
        btn.setAttribute("aria-pressed", String(on));
        btn.classList.toggle("is-on", on);
      }
      paintStage();
    });
  }
  $("#stage-toggle", main).addEventListener("click", toggleStage);

  scrim.addEventListener("click", () => setSidebar(false, true));
  sidebar.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); setSidebar(false, true); } });

  $("#new-chat", main).addEventListener("click", async () => {
    if (busy) return;
    const c = newChat(bot, startPersonaId, list, await getSettings());
    await chats.save(c);
    location.hash = `#/chat/${bot.id}/${c.id}`;
  });

  function paintBond() {
    if (gone()) return;
    const target = bondTarget();
    const btn = $("#bond", main);
    if (!btn) return;
    btn.hidden = !target;
    if (!target) return;
    const { value, label, index } = bondFor(target);
    $("#bond-label", main).textContent = label;
    // The number rolls only for a change to the same person's bond; switching
    // whose bond is shown just sets it.
    const num = $("#bond-num", main);
    if (num.dataset.who !== target.id) { delete num.dataset.value; num.dataset.who = target.id; }
    rollNumber(num, value);
    $("#bond-fill", main).style.transform = `translateX(${value - 100}%)`;
    btn.title = `Bond with ${target.name} · set where it starts`;
    btn.setAttribute("aria-label",
      `Bond with ${target.name}: ${label}, ${value} of 100. Open bonds, history and starting points.`);
    btn.dataset.level = String(index);
  }

  // A level gained gets a spring and a burst of sparks; a level lost sinks a
  // little. Only when the meter shows the person whose bond changed.
  function flourishBond(who, up) {
    paintBond();
    const btn = $("#bond", main);
    if (!btn || btn.hidden || bondTarget()?.id !== who.id) return;
    if (up) { pop(btn, 1.08); burst(btn); }
    else animate(btn, [{ transform: "none" }, { transform: "translateY(2px)", opacity: .7, offset: .4 }, { transform: "none" }], { duration: 520, easing: "ease-in-out" });
  }

  // The meter opens every bond in the chat: where it stands, how it moved,
  // and where it starts. Existing replies keep their changes on top.
  function openBonds() {
    const people = everyone().filter(bondOnFor);
    if (!people.length) return;
    const dlg = openDialog(`
      <form method="dialog" class="dialog-body">
        <h2>${people.length > 1 ? "Bonds in this chat" : `Bond with ${esc(people[0].name)}`}</h2>
        <p class="hint">Each reply can move a bond up or down. Set where a bond starts before the first line of this chat.</p>
        <div class="bond-rows">${people.map((b, i) => {
          const now = bondFor(b);
          return `<section class="bond-row" aria-labelledby="bh-${i}">
            <div class="bond-row-head">
              ${avatarHTML(b.avatar, b.name, 36)}
              <div class="grow"><h3 id="bh-${i}">${esc(b.name)}</h3>
                <small>${now.kind ? `${esc(now.kind)} · ` : ""}${esc(now.label)}, ${now.value} of 100</small></div>
            </div>
            ${bondChartHTML({ id: b.id, name: b.name, points: bondHistory(b), levels: bondLevels(b) })}
            ${sliderHTML({ id: `bs-${i}`, label: "Starts at", min: 0, max: 100, step: 1, value: bondStartFor(b) })}
            <p class="hint" id="bs-read-${i}"></p>
          </section>`;
        }).join("")}</div>
        <div class="dialog-actions">
          <button class="btn btn-quiet push" type="button" id="bs-default">Use the default start (${bondDefault()})</button>
          <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
          <button class="btn btn-primary" value="ok">Save</button>
        </div>
      </form>`, {
      wide: true,
      onClose: async (v) => {
        if (v !== "ok") return;
        people.forEach((b, i) => {
          const start = Number($(`#bs-${i}`, dlg).value);
          if (b.id === bot.id) chat.bondStart = start;
          else chat.bondStarts[b.id] = start;
        });
        await persist();
        paintBond();
        toast("Bond starting points saved.", "ok");
      },
    });
    people.forEach((b, i) => {
      wireBondChart($(`[data-chart="${CSS.escape(b.id)}"]`, dlg) ?? dlg, bondHistory(b));
      const read = () => {
        const next = bondFor(b, Number($(`#bs-${i}`, dlg).value || 0));
        $(`#bs-read-${i}`, dlg).textContent = `With this start the meter reads ${next.label}, ${next.value} of 100.`;
      };
      wireSlider(dlg, `bs-${i}`, read);
      read();
    });
    $("#bs-default", dlg).addEventListener("click", () => {
      people.forEach((_, i) => {
        $(`#bs-${i}`, dlg).value = String(bondDefault());
        $(`#bs-${i}-range`, dlg).value = String(bondDefault());
        $(`#bs-${i}`, dlg).dispatchEvent(new Event("input"));
      });
    });
  }

  const isTextingMode = () => !!chat.texting || document.documentElement.dataset.chatLayout === "messages";
  const isNoNarration = () => isTextingMode() || document.documentElement.dataset.chatNarration === "hide";

  // In a Text messages chat, the bot is "online", "typing…" or "last seen".
  function presence() {
    if (group()) return "texting";
    if (busy || pace) return "typing…";
    const last = chat.messages.findLast((m) => m.role === "assistant");
    if (!last?.at) return "texting";
    return Date.now() - last.at < 10 * 60 * 1000 ? "online" : `last seen ${timeAgo(last.at)}`;
  }

  function paintHeader() {
    if (gone()) return;
    $("#chat-title", main).innerHTML = `<span>${esc(chat.title)}</span>${icon("edit")}`;
    $("#chat-title", main).setAttribute("aria-label", `Chat name: ${chat.title}. Rename`);
    const p = persona();
    const chatModeOn = isTextingMode();
    $("#chat-sub", main).textContent = `with ${everyone().map((b) => b.name).join(", ")}${p ? ` · as ${p.name}` : ""}${chatModeOn ? " · Chat mode" : ""}`;
    // Chat (dialogue-only) mode shows as message bubbles without narration.
    $(".chat-main", main).classList.toggle("is-texting", !!chat.texting);
    const modeSwitch = $("#mode-switch", main);
    if (modeSwitch) {
      $('[data-mode="story"]', modeSwitch).setAttribute("aria-pressed", String(!chatModeOn));
      $('[data-mode="chat"]', modeSwitch).setAttribute("aria-pressed", String(chatModeOn));
    }
    paintModelChip();
    const level = contentLevel(settings, bot);
    const tag = $("#content-tag", main);
    tag.hidden = level === "off";
    tag.textContent = level === "explicit" ? "18+ explicit" : "18+";
    tag.title = level === "explicit" ? "Explicit content is on for this chat (Settings)" : "Mature content is on for this chat (Settings)";
    $("#persona", main).value = p?.id ?? "";
    document.title = readOn() ? chat.title : `${bot.name} · MoonPaper`;
    // Speaker picker only matters when more than one bot can answer.
    const pick = $("#speaker-pick", main);
    const select = $("#speaker", main);
    const prev = select.value || "auto";
    pick.hidden = !group();
    select.innerHTML = `<option value="auto">Auto</option>` + everyone().map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join("");
    select.value = [...select.options].some((o) => o.value === prev) ? prev : "auto";
    select.title = "Auto picks the character your message names, otherwise whoever has been quiet longest.";
    input.placeholder = placeholderText();
    const mem = $("#memory", main);
    const remembered = !!(hasWorldState(chat.session_memory) || chat.memory?.text?.trim() || chat.memory?.facts?.trim() || liveChapters(chat).length);
    const memLoading = memoryBusy || ledgerBusy;
    mem.classList.toggle("has-dot", remembered);
    mem.classList.toggle("is-loading", memLoading);
    // Memory updates on its own in the background: a glow when it finishes,
    // so the change is noticed without a message.
    if (memWasLoading && !memLoading && remembered) glow(mem);
    memWasLoading = memLoading;
    mem.setAttribute("aria-label", memLoading ? "Memory, updating" : remembered ? "Memory" : "Memory, empty");
    const castBtn = $("#cast", main);
    castBtn.hidden = !group();
    castBtn.classList.toggle("has-dot", group());
    const sc = $("#scene", main);
    sc.classList.toggle("has-dot", !!chat.scene?.text?.trim());
    sc.classList.toggle("is-loading", sceneBusy);
    paintSceneStrip();
    paintBranchStrip();
  }

  function paintBranchStrip() {
    const strip = $("#branch-strip", main);
    if (!strip) return;
    const parent = chat.branchOf?.chatId ? list.find((c) => c.id === chat.branchOf.chatId) : null;
    if (!parent) { strip.hidden = true; return; }
    const q = chat.branchOf.messageId ? `?m=${encodeURIComponent(chat.branchOf.messageId)}` : "";
    strip.href = `#/chat/${bot.id}/${parent.id}${q}`;
    strip.innerHTML = `${icon("branch", "branch-strip-ico")}<span>Branched from <strong>${esc(parent.title)}</strong></span><span class="branch-strip-go">Return to fork</span>`;
    strip.hidden = false;
  }

  // One line of the scene tracker, by its label; empty when unknown.
  function sceneLine(label) {
    const safe = String(label).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const v = new RegExp(`^\\s*${safe}\\s*:\\s*(.+)$`, "im").exec(chat.scene?.text ?? "")?.[1].trim() ?? "";
    return /^(unknown|n\/a|none|-)?$/i.test(v) ? "" : v;
  }

  // ---------- Ambient atmosphere & offline procedural soundscapes ----------
  const visualLayer = createVisualLayer($("#ambience", main));
  const soundscape = createSoundscape();
  let soundMuted = false;
  const visualPref = () => chat.ambience?.visual ?? bot.ambience?.visual ?? "off";
  const soundPref = () => chat.ambience?.sound ?? "off";
  function paintSoundButton() {
    const btn = $("#sound-toggle", main);
    if (!btn) return;
    const sMode = soundPref();
    const hasAudio = sMode !== "off";
    btn.hidden = !hasAudio;
    if (!hasAudio) return;
    const label = SOUNDS.find((s) => s.key === sMode)?.label ?? "Sound";
    const playing = !soundMuted;
    btn.innerHTML = icon(playing ? "volume" : "volumeOff");
    btn.classList.toggle("is-on", playing);
    btn.setAttribute("aria-pressed", String(playing));
    btn.setAttribute("aria-label", playing ? `Mute ${label}` : `Play ${label}`);
    btn.title = playing ? `${label} · click to mute` : `${label} (paused) · click to play`;
  }
  function paintAmbience() {
    if (gone()) return;
    const v = visualPref();
    visualLayer.set(v === "auto" ? detectVisualFromScene(chat.scene?.text ?? "") : v);
    paintSoundButton();
  }
  $("#sound-toggle", main).addEventListener("click", () => {
    soundMuted = !soundMuted;
    soundscape.set(soundMuted ? "off" : soundPref());
    paintSoundButton();
  });

  // Where and when the scene is, plus live Mood and custom tracker pills, under the header.
  let memWasLoading = false;
  let lastSceneShown = null;
  function paintSceneStrip() {
    const strip = $("#scene-strip", main);
    const line = sceneLine;
    const parts = [line("Location"), line("Time")].filter(Boolean);
    const mood = line("Mood");
    const extras = (bot.trackerLines ?? [])
      .map((label) => ({ label, value: line(label) }))
      .filter((x) => x.value);
    strip.hidden = !parts.length && !mood && !extras.length;
    $("#scene-strip-text", main).textContent = parts.join(" · ");
    const chips = [
      ...(mood ? [`<span class="scene-chip is-mood">${esc(mood)}</span>`] : []),
      ...extras.map((x) => `<span class="scene-chip"><strong>${esc(x.label)}:</strong> ${esc(x.value)}</span>`),
    ];
    $("#scene-chips", main).innerHTML = chips.join("");
    // The scene line changes by itself as the story moves; a glow points it
    // out. Not on the first paint, and not when it only went away.
    const shown = strip.hidden ? "" : `${parts.join("|")}|${mood}|${extras.map((x) => x.value).join("|")}`;
    if (lastSceneShown !== null && shown && shown !== lastSceneShown) glow(strip);
    lastSceneShown = shown;
    strip.title = mood ? `Mood: ${mood}. Open the scene tracker.` : "Open the scene tracker.";
    paintBackground(); // the place may have its own background
    paintAmbience(); // auto atmosphere follows the scene too
    paintStage();
  }

  // How long the chat had been quiet before the message now being answered
  // (or before now, when the character speaks first).
  function gapBefore(hist) {
    const last = hist.at(-1);
    if (!last) return 0;
    return last.role === "user" ? (last.at ?? 0) - (hist.at(-2)?.at ?? last.at ?? 0) : Date.now() - (last.at ?? Date.now());
  }
  const awayText = (ms) => {
    const h = ms / 3600000;
    return h < 36 ? `${Math.round(h)} hours` : `${Math.round(h / 24)} days`;
  };

  // ---------- Messages ----------
  const lastAssistantIndex = () => chat.messages.findLastIndex((m) => m.role === "assistant");

  // ---------- Texts that arrive one at a time ----------
  // In a Text messages chat, the reply being written shows one text (one
  // paragraph) at a time, with typing dots and a pause sized to the next
  // text. The whole reply is saved as soon as it arrives; this is display only.
  let pace = null;       // { id, shown, done } for the reply on screen
  let paceTimer = 0;
  const textsOf = (text) => stripBond(text).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const TYPING = '<span class="typing" aria-hidden="true"><i></i><i></i><i></i></span>';
  function startPace(m) {
    clearTimeout(paceTimer); paceTimer = 0;
    pace = isTextingMode() && settings.textPace?.enabled !== false ? { id: m.id, shown: 0, done: false } : null;
  }
  function repaintPaced() {
    const m = chat.messages.find((x) => x.id === pace?.id);
    const el = m && $(`[data-id="${m.id}"] .msg-body`, logInner);
    if (el) el.innerHTML = bodyHTML(m, currentText(m), busy);
    if (scroller.isPinned()) toBottom();
    else syncScrollMetrics();
  }
  function endPace() {
    clearTimeout(paceTimer); paceTimer = 0;
    if (!pace) return;
    pace = null;
    if (!busy && !gone()) { paintLog({ scroll: scroller.isPinned() }); paintHeader(); }
  }
  // The next text shows once it is complete: followed by a new paragraph, or
  // the reply has finished.
  function stepPace() {
    if (!pace || paceTimer || gone()) return;
    const m = chat.messages.find((x) => x.id === pace.id);
    if (!m) { endPace(); return; }
    const texts = textsOf(currentText(m));
    const ready = pace.done ? texts.length : Math.max(0, texts.length - 1);
    if (pace.shown >= texts.length && pace.done) { endPace(); return; }
    if (pace.shown >= ready) return;
    const wait = Math.max(500, Math.min(2000, texts[pace.shown].length * 30));
    paceTimer = setTimeout(() => {
      paceTimer = 0;
      if (!pace) return;
      pace.shown += 1;
      repaintPaced();
      stepPace();
    }, wait);
  }
  function finishPace() { if (pace) { pace.done = true; stepPace(); } }

  function bodyHTML(m, text, streaming = false) {
    const meta = m.meta?.[m.swipeIndex ?? 0] ?? {};
    const think = meta.reasoning
      ? `<details class="thinking"><summary>Model's reasoning</summary><div>${esc(meta.reasoning)}</div></details>` : "";
    if (pace?.id === m.id) {
      const texts = textsOf(text);
      const shown = texts.slice(0, pace.shown);
      const more = pace.shown < texts.length || !pace.done;
      return think + (shown.length ? renderMarkdown(applyMacros(shown.join("\n\n"), namesFor(speakerOf(m) ?? bot)), { quotes: true }) : "") +
        (more ? '<button type="button" class="typing" data-action="show-texts" aria-label="Show the whole reply" title="Show the whole reply"><i aria-hidden="true"></i><i aria-hidden="true"></i><i aria-hidden="true"></i></button>' : "");
    }
    const clean = stripBond(text);
    let content = clean.trim()
      ? renderMarkdown(applyMacros(clean, namesFor(speakerOf(m) ?? bot)), { quotes: true })
      : (streaming ? "" : "<p><em>(empty)</em></p>");
    if (m.role === "assistant" && !streaming) content = markAvoided(content, settings);
    // Before the first word arrives, three dots; then the caret follows the text.
    const waiting = streaming && !clean.trim();
    return think + content + (waiting ? '<span class="typing" aria-hidden="true"><i></i><i></i><i></i></span>'
      : streaming ? '<span class="caret" aria-hidden="true"></span>' : "");
  }

  const meta0 = (m) => m.meta?.[m.swipeIndex ?? 0] ?? {};
  const peeked = new Set(); // messages whose hidden thought is open, for this visit
  // Messages and faces already on screen. A message drawn for the first time
  // after the chat opened eases in; a face that changes fades across. The log
  // is often redrawn a moment later, so a redraw resumes the animation where
  // it was (a negative delay) instead of restarting or cutting it.
  const drawnAt = new Map();
  const faces = new Map(); // id → { src, at }
  let opened = false;
  const ANIM_MS = 560; // matches .msg.is-arriving in style.css
  const animStyle = (at) => (at && performance.now() - at < ANIM_MS ? `--anim-delay:-${Math.round(performance.now() - at)}ms` : "");

  function messageHTML(m, i) {
    if (!drawnAt.has(m.id)) drawnAt.set(m.id, opened ? performance.now() : 0);
    const arriving = animStyle(drawnAt.get(m.id));

    // Chapter break / time skip divider.
    if (m.role === "chapter") {
      return `<div class="story-chapter${arriving ? " is-arriving" : ""}${m.id === toolsFor ? " tools-open" : ""}" data-id="${m.id}" role="region" aria-label="${esc(m.title || "Chapter break")}"${arriving ? ` style="${arriving}"` : ""}>
        ${lookMarkHTML(m.at)}<div class="chapter-rule" aria-hidden="true"><span></span><span></span></div>
        <div class="chapter-inner">
          <div class="chapter-title">${esc(applyMacros(m.title || "New chapter", namesFor(bot)))}</div>
          ${m.subtitle ? `<p class="chapter-sub">${esc(applyMacros(m.subtitle, namesFor(bot)))}</p>` : ""}
        </div>
        <div class="chapter-tools">
          <button class="icon-btn" type="button" data-action="edit-chapter" aria-label="Edit chapter break" title="Edit" ${busy ? "disabled" : ""}>${icon("edit")}</button>
          <button class="icon-btn" type="button" data-action="delete-beat" aria-label="Delete chapter break" title="Delete" ${busy ? "disabled" : ""}>${icon("trash")}</button>
        </div>
      </div>`;
    }

    // Narrator / world event beat (3rd-person, not spoken by the persona).
    if (m.role === "narrator") {
      const text = currentText(m);
      if (editingId === m.id) {
        return `<article class="msg narrator" data-id="${m.id}"><div class="msg-edit">
          <div class="msg-head"><label class="msg-name" for="edit-box">Editing narrator beat</label></div>
          <textarea id="edit-box">${esc(text)}</textarea>
          <div class="actions"><span class="hint">Ctrl+Enter to save · Esc to cancel</span>
            <button class="btn btn-ghost btn-sm" type="button" data-action="cancel-edit">Cancel</button>
            <button class="btn btn-primary btn-sm" type="button" data-action="save-edit">Save</button></div>
        </div></article>`;
      }
      return `<article class="msg narrator${arriving ? " is-arriving" : ""}${m.id === toolsFor ? " tools-open" : ""}" data-id="${m.id}" aria-label="Narrator"${arriving ? ` style="${arriving}"` : ""}>
        <div class="narrator-card">
          <div class="msg-head"><span class="msg-name">Narrator</span><time class="msg-time" datetime="${new Date(m.at).toISOString()}">${clock(m.at)}</time></div>
          <div class="msg-body">${renderMarkdown(applyMacros(text, namesFor(bot)), { quotes: true })}</div>
          <div class="msg-foot">
            <span class="msg-tools">
              <button class="icon-btn" type="button" data-action="edit" aria-label="Edit narrator beat" title="Edit" ${busy ? "disabled" : ""}>${icon("edit")}</button>
              <button class="icon-btn${m.pinned ? " is-on" : ""}" type="button" data-action="pin" aria-pressed="${m.pinned ? "true" : "false"}"
                aria-label="${m.pinned ? "Unpin" : "Pin this moment so it is always remembered"}" title="${m.pinned ? "Unpin" : "Pin"}">${icon("pin")}</button>
              <button class="icon-btn" type="button" data-action="msg-menu" aria-label="More message actions" aria-haspopup="menu" aria-expanded="false" title="More">${icon("dots")}</button>
            </span>
            ${m.pinned ? `<span class="msg-meta"><span class="chip pinned-chip">pinned</span></span>` : ""}
          </div>
        </div>
      </article>`;
    }

    const isBot = m.role === "assistant";
    const p = persona();
    const speaker = speakerOf(m);
    const name = isBot ? speaker.name : userName();
    // A reply without a mood (the model skipped the tag, or it came before
    // the pictures) falls back to the Neutral face when there is one.
    const moodKey = isBot ? meta0(m).mood ?? (speaker.expressions?.neutral ? "neutral" : null) : null;
    const face = moodKey && speaker.expressions?.[moodKey];
    const av = !isBot ? avatarHTML(p?.avatar, name, 96)
      : face ? `<a class="avatar-link" href="#/bot/${speaker.id}" aria-label="Edit ${esc(speaker.name)}" title="${esc(speaker.name)}, ${esc(moodKey)}"><span class="expr-face"><img src="${esc(face)}" alt=""></span></a>`
      : botById.has(speaker.id) ? botAvatar(speaker, 96) : avatarHTML(null, name, 96);
    const text = currentText(m);
    if (face && faces.get(m.id)?.src !== face) faces.set(m.id, { src: face, at: opened ? performance.now() : 0 });
    const faceChanged = face ? animStyle(faces.get(m.id).at) : "";
    const isLastBot = isBot && i === lastAssistantIndex() && i === chat.messages.length - 1;
    const streaming = busy && isLastBot;
    const meta = isBot ? m.meta?.[m.swipeIndex ?? 0] ?? {} : {};
    const count = m.swipes?.length ?? 1;
    const idx = (m.swipeIndex ?? 0) + 1;

    if (editingId === m.id) {
      return `<article class="msg ${m.role}" data-id="${m.id}">${av}<div class="msg-edit">
        <div class="msg-head"><label class="msg-name" for="edit-box">Editing ${esc(name)}'s message</label></div>
        <textarea id="edit-box">${esc(text)}</textarea>
        <div class="actions"><span class="hint">Ctrl+Enter to save · Esc to cancel</span>
          <button class="btn btn-ghost btn-sm" type="button" data-action="cancel-edit">Cancel</button>
          <button class="btn btn-primary btn-sm" type="button" data-action="save-edit">Save</button></div>
      </div></article>`;
    }

    const swipeNav = isBot && (isLastBot || count > 1) ? `<span class="swipes">
        <button class="icon-btn" type="button" data-action="swipe-prev" aria-label="Previous version" ${idx <= 1 || busy ? "disabled" : ""}>${icon("left")}</button>
        <span aria-hidden="true">${idx}/${count}</span><span class="sr-only">Version ${idx} of ${count}</span>
        <button class="icon-btn" type="button" data-action="swipe-next" aria-label="${idx >= count ? "Write another version" : "Next version"}" ${(!isLastBot && idx >= count) || busy ? "disabled" : ""}>${icon("right")}</button>
      </span>` : "";

    const info = [];
    const tech = [];
    if (meta.check) {
      if (meta.check.ok) tech.push(`<span class="check-chip ok" title="Checked against ${esc(name)}'s definition">In character</span>`);
      else info.push(`<button type="button" class="check-chip bad" data-action="show-check">Out of character?</button>`);
    }
    if (meta.fixed?.length) info.push(`<button type="button" class="chip fixed-chip" data-action="show-fixed" title="See what was wrong">story fixed</button>`);
    if (meta.note) tech.push(`<span class="chip" title="${esc(meta.note)}">directed</span>`);
    if (meta.corrected) tech.push(`<span class="chip" title="${esc(applyMacros(meta.corrected.join(" "), namesFor(speaker ?? bot)) || "Written again after you rejected the last version")}">corrected</span>`);
    if (meta.varied?.length) tech.push(`<span class="chip" title="Asked to vary: ${esc(meta.varied.join(" "))}">kept fresh</span>`);
    const avoided = isBot && !streaming ? avoidedIn(stripBond(text), settings) : [];
    if (avoided.length) {
      info.push(`<button type="button" class="chip avoid-chip" data-action="fix-avoided" title="${esc(avoided.join(", "))}">${avoided.length} overused phrase${avoided.length === 1 ? "" : "s"}</button>`);
    }
    if (meta.lore?.length) {
      const counts = meta.lore.reduce((c, t) => c.set(t, (c.get(t) ?? 0) + 1), new Map());
      for (const [t, n] of counts) {
        tech.push(`<span class="chip" title="Lore used">${esc(applyMacros(t, namesFor(speaker ?? bot)))}${n > 1 ? ` ×${n}` : ""}</span>`);
      }
    }
    if (meta.usage) {
      const cached = cachedTokens(meta.usage);
      const thought = reasoningTokens(meta.usage);
      tech.push(`<span title="Tokens in / out${thought ? "; part of the output was the model thinking, which is billed too" : ""}${cached ? "; reused from the provider's cache" : ""}">${meta.usage.prompt_tokens ?? "?"} → ${meta.usage.completion_tokens ?? "?"} tokens${thought ? ` (${thought} thinking)` : ""}${cached ? ` · ${cached} cached` : ""}</span>`);
    }
    if (meta.finish === "length" && !isLastBot) info.push(`<span title="The reply hit the max reply tokens limit">cut off</span>`);
    if (meta.mood) tech.unshift(`<span class="chip mood-chip" title="${esc(name)}'s expression">${esc(meta.mood)}</span>`);
    const peeking = !!meta.thought && peeked.has(m.id);
    if (meta.thought) info.unshift(`<button type="button" class="chip thought-chip" data-action="peek" aria-expanded="${peeking}" title="${peeking ? "Hide" : "Peek at"} what ${esc(name)} did not say">${peeking ? "hide thought" : "thought"}</button>`);
    const speakerBond = isBot && bondOnFor(speaker);
    if (speakerBond && Number.isFinite(meta.bond) && meta.bond !== 0) {
      info.push(`<span class="bond-chip ${meta.bond > 0 ? "up" : "down"}" title="Bond change">${meta.bond > 0 ? "+" : "−"}${Math.abs(meta.bond)} bond</span>`);
    }
    if (isLastBot && !busy && !meta.greeting && text.trim()) {
      info.push(`<button type="button" class="chip not-chip" data-action="not-them" title="Say what is off and get a new version"><span>Not ${esc(name)}</span></button>`);
    }
    const isChecking = checking.has(m.id);
    if (isChecking) info.unshift(`<span class="chip">checking character…</span>`);
    if (m.pinned) info.unshift(`<span class="chip pinned-chip">pinned</span>`);
    if (m.roll) info.unshift(`<span class="chip dice-chip" title="${esc(`Rolled ${m.roll.rolls.join(", ")}${m.roll.mod ? `, ${m.roll.mod > 0 ? "+" : ""}${m.roll.mod}` : ""}`)}">${icon("dice")}${esc(m.roll.expr)} → ${m.roll.total}</span>`);
    if (tech.length) {
      info.push(`<details class="msg-tech"><summary>Details</summary><span class="msg-tech-body">${tech.join("")}</span></details>`);
    }
    const tr = isBot ? meta.translation : m.translation;
    const translation = translating.has(m.id)
      ? `<div class="translation" aria-busy="true"><span class="skeleton skeleton-line"></span><span class="skeleton skeleton-line"></span></div>`
      : tr?.text ? `<div class="translation">
          <div class="translation-head"><span>${esc(tr.lang)}</span>
            <button type="button" class="link-btn" data-action="hide-translation">Hide</button></div>
          ${renderMarkdown(applyMacros(tr.text, namesFor(speaker ?? bot)))}</div>` : "";
    const milestone = speakerBond && milestonesFor(speaker) && meta.milestone
      ? `<div class="milestone ${meta.milestone.up ? "up" : "down"}" role="note">
          <span>Bond with ${esc(speaker.name)}: ${esc(meta.milestone.from)} → ${esc(meta.milestone.to)}</span></div>` : "";

    const cutOff = isLastBot && !busy && meta.finish === "length";
    // Options for your next move: under the latest reply only, once it has fully arrived.
    const options = isLastBot && !busy && !pace && meta.choices?.length ? meta.choices : [];
    const forks = branchesAtMessage(list, chat.id, m.id);
    const forkPill = forks.length
      ? `<button class="branch-pill" type="button" data-action="open-branches" aria-label="${forks.length} branch${forks.length === 1 ? "" : "es"} from this message" title="Open branch${forks.length === 1 ? "" : "es"} from here">${icon("branch")}${forks.length} branch${forks.length === 1 ? "" : "es"}</button>`
      : "";
    return `<article class="msg ${m.role} ${isLastBot ? "is-last" : ""}${face ? " has-face" : ""}${faceChanged ? " face-changed" : ""}${arriving ? " is-arriving" : ""}${m.id === toolsFor ? " tools-open" : ""}" data-id="${m.id}" aria-label="${esc(name)}"${arriving || faceChanged ? ` style="${arriving || faceChanged}"` : ""}>
      ${av}
      <div style="min-width:0">
        <div class="msg-head"><span class="msg-name">${esc(name)}</span><time class="msg-time" datetime="${new Date(m.at).toISOString()}">${clock(m.at)}</time></div>
        ${m.replyTo?.text ? `<button type="button" class="reply-quote" data-action="jump-reply" title="Show the message this answers">
          <span class="reply-name">${esc(m.replyTo.name)}</span><span class="reply-snippet">${esc(m.replyTo.text)}</span></button>` : ""}
        <div class="msg-body">${bodyHTML(m, text, streaming)}</div>
        ${peeking ? `<p class="thought" role="note"><span class="thought-label">${esc(name)} thinks</span>${esc(applyMacros(meta.thought, namesFor(speaker ?? bot)))}</p>` : ""}
        ${translation}
        ${cutOff ? `<div class="cutoff-bar"><span>This reply was cut off by the length limit.</span>
          <button class="btn btn-sm btn-primary" type="button" data-action="continue">Continue writing</button></div>` : ""}
        ${options.length ? `<div class="choice-row" role="group" aria-label="What you could do next">
          ${options.map((c, k) => `<button type="button" class="btn btn-sm choice-btn" data-action="choose" data-choice="${k}">${esc(applyMacros(c, namesFor(speaker ?? bot)))}</button>`).join("")}
          <span class="choice-hint">or type your own</span></div>` : ""}
        <div class="msg-foot">
          ${swipeNav}
          ${forkPill}
          <span class="msg-tools">
            <button class="icon-btn" type="button" data-action="reply" aria-label="Reply to this message" title="Reply">${icon("reply")}</button>
            <button class="icon-btn" type="button" data-action="edit" aria-label="Edit message" title="Edit" ${busy ? "disabled" : ""}>${icon("edit")}</button>
            ${isLastBot ? `<button class="icon-btn" type="button" data-action="regenerate" aria-label="Regenerate reply, with options" aria-haspopup="menu" aria-expanded="false" title="Regenerate" ${busy ? "disabled" : ""}>${icon("refresh")}</button>` : ""}
            ${isBot ? `<button class="icon-btn${isLiked(m) ? " is-on" : ""}" type="button" data-action="like" aria-pressed="${isLiked(m)}"
              aria-label="${isLiked(m) ? "Unlike" : "Like: use this reply as an example of the style you want"}" title="${isLiked(m) ? "Liked: a style example" : "Like this reply"}" ${streaming ? "disabled" : ""}>${icon("heart")}</button>` : ""}
            <button class="icon-btn${m.pinned ? " is-on" : ""}" type="button" data-action="pin" aria-pressed="${m.pinned ? "true" : "false"}"
              aria-label="${m.pinned ? "Unpin" : "Pin this moment so it is always remembered"}" title="${m.pinned ? "Unpin" : "Pin"}">${icon("pin")}</button>
            <button class="icon-btn" type="button" data-action="msg-menu" aria-label="More message actions" aria-haspopup="menu" aria-expanded="false" title="More" ${streaming ? "disabled" : ""}>${icon("dots")}</button>
          </span>
          ${info.length ? `<span class="msg-meta">${info.join("")}</span>` : ""}
        </div>
      </div>
    </article>${milestone}`;
  }

  // Only the latest PAGE messages are drawn, so a long chat opens quickly.
  // "Show earlier" adds a page at a time; jumping to an old message (search,
  // pinned) draws back to it first.
  const PAGE = 100;
  let toolsFor = null; // the message whose tools a touch screen shows (see showToolsOn)
  let shownFrom = Math.max(0, chat.messages.length - PAGE);
  let expanded = false;
  const earlierHTML = () => (shownFrom > 0 ? `<div class="earlier">
      <button class="btn btn-sm" type="button" data-action="show-earlier">Show ${Math.min(PAGE, shownFrom)} earlier message${Math.min(PAGE, shownFrom) === 1 ? "" : "s"}</button>
      <span class="hint">${shownFrom.toLocaleString()} not shown. ${esc(bot.name)} still remembers them.</span>
    </div>` : "");
  function showEarlier(to = shownFrom - PAGE) {
    const fromBottom = log.scrollHeight - log.scrollTop;
    shownFrom = Math.max(0, to);
    expanded = true;
    scroller.setAnchor(null);
    paintLog({ scroll: false });
    applyScroll(() => { log.scrollTop = log.scrollHeight - fromBottom; }); // keep your place
    scroller.setAnchor(captureAnchor());
  }

  // Marks where the sent messages begin. Gone once the story has moved on so far that they would not be sent anyway.
  function cutHTML(m, i) {
    if (m.id !== chat.sendFrom || i < 1) return "";
    const sm = chat.session_memory;
    if (sm?.anti_drift_enabled && chat.messages.length - i >= (sm.sliding_window_size ?? 0) + 10) return "";
    return `<div class="milestone context-cut"><div><span>${esc(bot.name)} goes by memory for everything above.</span>
      <button type="button" class="link-btn" data-action="send-again">Send those messages again</button></div></div>`;
  }

  function paintLog({ scroll = true } = {}) {
    if (gone()) return;
    // Without "Show earlier", the page follows the newest messages; after a
    // rewind there may be fewer than before.
    const latest = Math.max(0, chat.messages.length - PAGE);
    shownFrom = expanded ? Math.min(shownFrom, latest) : latest;
    if (!chat.messages.length && !pendingError) {
      logInner.innerHTML = `<div class="empty"><h2>A quiet room</h2>
        <p>${esc(bot.name)} has no opening line. Say something to begin.</p></div>`;
    } else {
      const changes = changesHere();
      logInner.innerHTML = earlierHTML() + chat.messages.slice(shownFrom).map((m, i) => cutHTML(m, shownFrom + i) + messageHTML(m, shownFrom + i) + changeHTML(m, changes)).join("") + (pendingError ? `
        <div class="msg"><span></span><div>
          <div class="msg-body error" role="alert">${esc(pendingError)}</div>
          <div class="msg-foot"><button class="btn btn-sm" type="button" data-action="retry">Try again</button>
          <a class="btn btn-ghost btn-sm" href="#/connection">Connection settings</a></div>
        </div></div>` : "");
    }
    opened = true;
    document.body.classList.toggle("is-editing-msg", !!editingId);
    paintBond();
    paintStage();
    const box = $("#edit-box", logInner);
    if (box) {
      autosize(box);
      box.focus({ preventScroll: true });
      box.setSelectionRange(box.value.length, box.value.length);
      scrollEditingIntoView();
      requestAnimationFrame(() => scrollEditingIntoView());
      syncScrollMetrics();
    } else if (scroll || scroller.isPinned()) {
      toBottom();
    } else {
      syncScrollMetrics();
    }
    chatFind.refresh();
  }

  // False if the browser could not save. The story stays on screen either way.
  async function persist() {
    try { await chats.save(chat); } catch (err) { storageToast(err); return false; }
    list = await chats.forBot(bot.id);
    paintList();
    return true;
  }

  function setBusy(on) {
    busy = on;
    if (chat.messages.length) paintLog({ scroll: false });
    sendBtn.classList.toggle("stop", on);
    sendBtn.innerHTML = icon(on ? "stop" : "send");
    sendBtn.setAttribute("aria-label", on ? "Stop generating" : "Send message");
    logInner.setAttribute("aria-busy", String(on));
    $("#impersonate", main).disabled = on;
    if (chat.texting) paintHeader();
  }

  // ---------- Scene direction ----------
  // A hidden instruction for the next reply only. It is sent with that
  // reply and then cleared; it never appears in the chat.
  const directBar = $("#direct-bar", main);
  const directInput = $("#direction", main);
  const direction = () => (directBar.hidden ? "" : directInput.value.trim());
  // With a direction waiting, an empty send lets the bot go ahead with it.
  const placeholderText = () => {
    $("#input-label", main).textContent = readOn() ? "Continue the story" : `Message ${group() ? "the scene" : bot.name}`;
    return !readOn() && !directBar.hidden ? `Press send to let ${group() ? "the scene" : bot.name} react` : "What do you say or do?";
  };
  function setDirecting(open, { surprise = false } = {}) {
    directBar.hidden = !open;
    $("#composer-more", main).classList.toggle("has-dot", open);
    $("#direct-label", main).textContent = surprise ? "Next" : "Direction";
    $("#direct-reroll", main).hidden = !surprise;
    input.placeholder = placeholderText();
    if (open) directInput.focus();
    else { directInput.value = ""; }
  }

  // ---------- Move the story ----------
  // An idea for what happens next, placed in the direction bar to check,
  // edit or re-roll before it shapes the next reply. Re-rolls remember the
  // ideas turned down, so the next one is different.
  let storyKind = "plot";
  let turnedDown = [];
  async function surprise(kind) {
    if (busy) return;
    const reroll = typeof kind !== "string";
    if (!reroll) { storyKind = kind; turnedDown = []; }
    else if (directInput.value.trim()) turnedDown = [...turnedDown, directInput.value.trim()].slice(-5);
    setDirecting(true, { surprise: true });
    directInput.value = "";
    directInput.placeholder = "Thinking of what happens next…";
    setActivity("surprise", "Thinking of what happens next…");
    $("#direct-reroll", main).classList.add("is-loading");
    try {
      const [freshSettings, activePreset, loreEntries] = await Promise.all([getSettings(), getActivePreset(), loreForBot(bot)]);
      const sm = normalizeSessionMemory(chat.session_memory, freshSettings);
      chat.session_memory = sm;
      if (sm.anti_drift_enabled && !sm.world_state?.era_and_place?.trim() && chat.messages.length >= 2) {
        // Non-blocking background sync to populate <world_state> while last 3 messages anchor this beat.
        syncLedger({ quiet: true, force: true, s: freshSettings });
      }
      const text = await surpriseEvent({
        bot, model: chat.model, names: namesFor(),
        chat, persona: persona(), settings: freshSettings, loreEntries, sessionMemory: sm, nameOf,
        scene: chat.scene?.text ?? "", kind: storyKind, avoid: turnedDown, level: contentLevel(freshSettings, bot),
        note: chat.authorNote ?? "", facts: memoryContext(chat).facts ?? "",
        lines: transcript(chat.messages.slice(-10), nameOf, namesFor()),
        directorPrompt: activePreset?.directorPrompt ?? "",
      });
      if (!text) throw new Error("No idea came back. Try again.");
      directInput.value = sanitizeDashes(text);
      input.focus();
    } catch (err) {
      toast(err.message, "error");
      setDirecting(false);
    } finally {
      directInput.placeholder = "For the next reply only, e.g. time skip to nightfall";
      setActivity("surprise", null);
      $("#direct-reroll", main).classList.remove("is-loading");
    }
  }
  $("#direct-reroll", main).addEventListener("click", () => surprise());
  $("#direct-clear", main).addEventListener("click", () => { setDirecting(false); input.focus(); });
  directInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); setDirecting(false); input.focus(); }
    if (e.key === "Enter") { e.preventDefault(); if (!input.value.trim() && direction()) send(); else input.focus(); }
  });

  // ---------- Generation ----------
  async function generate(kind = "new", { note = "", correction = null, speaker: chosen = null, keepDirection = true, continuation = false } = {}) {
    if (busy) return;
    const conn = await getActiveConnection();
    if (!conn) {
      toast("Set up an API connection first.", "error", { action: "Open", onAction: () => { location.hash = "#/connection"; } });
      return;
    }
    pendingError = null;
    let target;
    let prevIndex = 0;
    let base = "";
    if (kind === "continue") {
      target = chat.messages.at(-1);
      if (target?.role !== "assistant") return;
      base = target.swipes[target.swipeIndex ?? 0] ?? "";
    } else if (kind === "swipe") {
      target = chat.messages.at(-1);
      prevIndex = target.swipeIndex ?? 0;
      target.swipes.push("");
      target.meta.push({});
      target.swipeIndex = target.swipes.length - 1;
    } else {
      const who = chosen ?? pickSpeaker(chat.messages.at(-1)?.role === "user" ? chat.messages.at(-1).content : "");
      target = { id: uid(), role: "assistant", botId: who.id, swipes: [""], swipeIndex: 0, meta: [{}], at: now() };
      chat.messages.push(target);
    }
    const si = target.swipeIndex;
    const speaker = speakerOf(target);
    const withBond = bondOnFor(speaker);
    // The bar is cleared once a directed reply arrives, so another version of
    // that reply reuses the direction it was written with (unless asked not to).
    const typed = direction();
    const directed = typed || (kind === "swipe" && keepDirection ? directionOf(target.meta?.[prevIndex]) : "");
    // After the bond changes level, the next reply is asked to show it.
    const shift = withBond && milestonesFor(speaker) && kind === "new" ? chat.pendingMilestones[speaker.id] ?? null : null;
    const shiftNote = shift
      ? `The bond has just moved ${shift.up ? "up" : "down"} from ${shift.from} to ${shift.to}. Let this change show clearly in this reply, in character, without naming it.`
      : "";
    const continueNote = kind === "continue"
      ? "Your last reply was cut off. Continue it exactly where it stopped, mid-sentence if needed. Do not repeat or summarize anything already written; write only the rest."
      : "";
    // A dice roll in the message being answered is binding.
    const before = chat.messages[chat.messages.indexOf(target) - 1];
    const r = before?.role === "user" ? before.roll : null;
    const rollNote = r
      ? `${userName()} rolled ${r.expr}${r.label ? ` to ${r.label}` : ""} and got ${r.total} (lowest possible ${r.n + r.mod}, highest ${r.n * r.sides + r.mod}). Respect this result: the outcome must match how good or bad the roll was. Do not reroll or ignore it.`
      : "";
    // "Not <name>": the rejected version is shown so the new one can differ from it.
    const correctionNote = correction
      ? `${userName()} rejected your last version of this reply as not true to ${speaker.name}.${correction.said.length ? ` What was wrong: ${correction.said.join(" ")}` : ""} ` +
        `Write it again as ${speaker.name} would really act and speak, without reusing its wording or mentioning this.${correction.rejected ? ` The rejected version: "${correction.rejected.slice(0, 1500)}"` : ""}`
      : "";
    const fullNote = [directed, note, correctionNote, shiftNote, continueNote, rollNote].filter(Boolean).join(" ");

    const [freshSettings, preset, loreEntries] = await Promise.all([getSettings(), getActivePreset(), loreForBot(speaker)]);
    const textingOn = isTextingMode();
    const noNarrationOn = isNoNarration();
    // Habits in this character's last replies, to vary this time. Not for
    // "continue", which finishes the same reply.
    const cleanForRep = (t) => (noNarrationOn ? stripNarration(t, { unwrapQuotes: textingOn }) : t);
    const varied = kind !== "continue" && freshSettings.repetition?.enabled !== false
      ? repetitionHints(chat.messages.filter((x) => x !== target && spokeBy(x, speaker)).slice(-6).map((x) => cleanForRep(currentText(x))),
        { userTexts: chat.messages.filter((x) => x.role === "user").slice(-10).map((x) => cleanForRep(currentText(x))) })
      : [];
    const beforeBond = bondFor(speaker);
    const hist = withSpeakers(chat.messages.slice(0, chat.messages.indexOf(target) + (kind === "continue" ? 1 : 0)));
    const sm = normalizeSessionMemory(chat.session_memory, freshSettings);
    chat.session_memory = sm;

    // A continuation joins the cut-off text; add a space only where a new word starts.
    const join = (more) => base + (/\S$/.test(base) && /^[A-Z"“*]/.test(more) ? " " : "") + more;

    paintLog();
    setBusy(true);
    controller = new AbortController();

    // Optional Transient Scene Director (Depth 0): lightweight tactical pre-pass
    // injected for this single reply and immediately discarded (never saved).
    let directorNote = null;
    if (sm.director_enabled && kind !== "continue") {
      setActivity("reply", "Directing scene…");
      try {
        const lastUser = hist.findLast((x) => x.role === "user");
        directorNote = await runSceneDirector({
          bot: speaker,
          model: utilityModel(freshSettings),
          names: namesFor(speaker),
          sessionMemory: sm,
          voiceAnchor: extractVoiceAnchor(speaker).lines,
          recentLines: transcript(hist.slice(Math.max(0, hist.length - 6, cutAt())), nameOf, namesFor(speaker)),
          userMessage: lastUser ? stripBond(currentText(lastUser)) : "",
          texting: textingOn,
          directorPrompt: preset?.directorPrompt ?? "",
          signal: controller.signal,
        });
      } catch (err) {
        if (err.name === "AbortError") {
          if (kind === "swipe") { target.swipes.pop(); target.meta.pop(); target.swipeIndex = prevIndex; }
          else chat.messages.pop();
          controller = null;
          setActivity("reply", null);
          setBusy(false);
          if (!gone()) paintLog({ scroll: false });
          return;
        }
        console.warn("Scene Director skipped:", err.message);
      }
    }

    const prompt = buildPrompt({
      bot: speaker, persona: persona(), preset, settings: freshSettings, loreEntries, history: hist,
      bond: withBond ? beforeBond : null,
      ...memoryArgs(hist, freshSettings), directorNote,
      // The private mind and its changes are this chat's own bot's, not another speaker's.
      ...(speaker.id !== bot.id ? { sessionMemory: { ...sm, character_mind: {}, changes: [] } } : {}),
      continuation: continuation || kind === "continue",
      scene: chat.scene?.text ?? "", authorNote: chat.authorNote ?? "", note: fullNote, cast: group() ? others(speaker) : [],
      texting: textingOn, noNarration: noNarrationOn, choices: !!chat.choices,
      liked: likedFor(speaker, target.id), repetition: varied,
      clock: speaker.realTime ? clockNote({ gapMs: gapBefore(hist), user: userName(), char: speaker.name }) : "",
    });
    directorNote = null; // strictly transient: never persisted to chat or IndexedDB
    const body = {
      model: chat.model || speaker.model || conn.model || undefined,
      messages: prompt.messages,
      stream: freshSettings.gen.stream,
      ...generationParams(freshSettings, speaker, preset),
    };

    setActivity("reply", kind === "continue" ? `${speaker.name} is finishing the reply…` : `${speaker.name} is writing…`);
    const node = () => $(`[data-id="${target.id}"] .msg-body`, logInner);
    let frame = 0;
    if (kind === "continue") endPace(); else startPace(target);
    const paintStream = () => {
      frame = 0;
      if (pace?.id === target.id) { stepPace(); return; } // texts appear on their own clock
      const stick = scroller.isPinned();
      const el = node();
      if (el) el.innerHTML = bodyHTML(target, target.swipes[si], true);
      if (stick) toBottom();
      else syncScrollMetrics();
    };
    let ok = false;
    const checksStory = kind !== "continue" && storyFixOn(freshSettings, hist);
    const holding = checksStory && storyFixMode(activeConn, freshSettings) === "hold";
    let held = "", fixed = null;
    if (holding) endPace();

    try {
      const cleanLive = (raw) => sanitizeDashes(noNarrationOn ? stripReplyNarration(raw, { unwrapQuotes: textingOn }) : raw);
      const ask = (b) => chatCompletion(conn, b, {
        signal: controller.signal, cache: true, purpose: "reply",
        onRetry: ({ attempt, max }) => setActivity("reply", `The model is busy. Trying again (${attempt} of ${max})…`),
        onDelta: (r) => {
          if (r.content && /^The (model is busy|reply came back empty)/.test(activity.get("reply") ?? "")) setActivity("reply", `${speaker.name} is writing…`);
          const nextText = cleanLive(r.content);
          // Held back until it has been checked; Stop still keeps what was written.
          if (holding) { held = nextText; if (r.content) setActivity("reply", `${speaker.name} is writing…`); return; }
          target.swipes[si] = kind === "continue" ? join(nextText) : nextText;
          if (kind !== "continue") target.meta[si].reasoning = r.reasoning;
          frame ||= requestAnimationFrame(paintStream);
        },
      });
      let res = await ask(body);
      // An empty reply is asked for once more. Thinking models can spend the
      // whole length limit thinking (finish "length", no text): that retry
      // gets more room. Otherwise it is usually a one-off from the host.
      let roomy = false;
      if (!stripBond(res.content).trim() && !controller.signal.aborted) {
        roomy = res.finishReason === "length";
        const more = roomy ? { max_tokens: Math.min(8000, Math.ceil((Number(body.max_tokens) || 600) * 2.5)) } : {};
        setActivity("reply", roomy ? `The reply ran out of room while thinking. Asking again with more…` : "The reply came back empty. Asking again…");
        res = await ask({ ...body, ...more });
      }
      if (!stripBond(res.content).trim()) {
        throw new Error(res.finishReason === "length"
          ? `The model used its whole reply length thinking and wrote nothing${roomy ? ", even with more room" : ""}. Raise Max reply tokens on the Prompt page (thinking models need 1500 or more), then try again.`
          : "The model sent back an empty reply twice. Try again in a moment, or pick another model or provider on the Connection page.");
      }
      // A model talking about its rules is not the character: it never becomes part of the story.
      if (isReplyRefusal(stripBond(res.content))) {
        target.swipes[si] = kind === "continue" ? join("") : "";
        throw new Error("The model answered about its own rules instead of playing the scene, so that answer was thrown away. Try again, or pick another model on the Connection page.");
      }
      const mood = readMood(res.content, moodsOf(speaker)) ?? guessMood(res.content, moodsOf(speaker));
      const parsed = withBond ? readBond(res.content) : { text: stripBond(res.content), delta: 0 };
      if (noNarrationOn) {
        const stripped = stripNarration(parsed.text, { unwrapQuotes: textingOn });
        if (stripped) parsed.text = stripped;
      }
      parsed.text = tidyReply(sanitizeDashes(parsed.text), { char: speaker.name, user: userName(), group: group() });
      // Kept beside the reply, not in it, so it is never sent back as history.
      const thought = speaker.thoughts ? sanitizeDashes(readThought(res.content)) : "";
      const options = chat.choices ? readChoices(res.content).map(sanitizeDashes) : [];
      // In a group scene models sometimes label their own line.
      if (group()) parsed.text = sanitizeDashes(cleanImpersonation(parsed.text, speaker.name));
      if (checksStory && parsed.text.trim()) {
        held = parsed.text;
        fixed = await fixedReply(speaker, parsed.text, hist, { model: body.model, loreEntries, signal: controller.signal });
      }
      if (kind === "continue") {
        const before = target.meta[si] ?? {};
        target.swipes[si] = sanitizeDashes(join(parsed.text));
        target.meta[si] = {
          ...before, finish: res.finishReason, model: body.model,
          usage: sumUsage(before.usage, res.usage),
          ...(withBond ? { bond: (Number(before.bond) || 0) + parsed.delta } : {}),
          ...(mood ? { mood } : {}),
          ...(thought ? { thought } : {}),
          ...(options.length ? { choices: options } : {}),
        };
      } else {
        target.swipes[si] = parsed.text;
        target.meta[si] = {
          lore: prompt.loreUsed, usage: res.usage, model: body.model,
          reasoning: res.reasoning, finish: res.finishReason,
          ...(withBond ? { bond: parsed.delta } : {}),
          ...(mood ? { mood } : {}),
          ...(thought ? { thought } : {}),
          ...(options.length ? { choices: options } : {}),
          // Only the person's own direction or nudge earns the "directed" label.
          ...(directed || note ? { note: [directed, note].filter(Boolean).join(" ") } : {}),
          ...(directed ? { direction: directed } : {}),
          ...(correction ? { corrected: correction.said } : {}),
          ...(varied.length ? { varied } : {}),
        };
      }
      if (!parsed.text.trim()) throw new Error("The model sent back an empty reply. Try again, or check the model name on the Connection page.");
      if (shift) delete chat.pendingMilestones[speaker.id];
      const afterBond = bondFor(speaker);
      if (withBond && afterBond.index !== beforeBond.index) {
        const change = { from: beforeBond.label, to: afterBond.label, up: afterBond.index > beforeBond.index };
        target.meta[si].milestone = change;
        chat.pendingMilestones[speaker.id] = change;
        toast(`${speaker.name}: ${change.from} \u2192 ${change.to}`);
        flourishBond(speaker, change.up);
      } else if (withBond && kind === "swipe") {
        // A new version that no longer crosses a level takes the milestone back.
        delete chat.pendingMilestones[speaker.id];
      }
      window.dispatchEvent(new CustomEvent("api-status", { detail: true }));
      if (prompt.dropped > 0 && !chat.warnedTrim && !chat.session_memory?.anti_drift_enabled && !chat.memory?.text && !liveChapters(chat).length) {
        chat.warnedTrim = true;
        toast(`The chat is longer than the context size, so the oldest ${prompt.dropped} messages were left out. Memory keeps a summary of them.`);
      }
      if (typed) setDirecting(false);
      // The first version stays one swipe back, so a wrong fix can be undone.
      if (fixed) {
        target.swipes.push(fixed.text);
        target.meta.push({ ...target.meta[si], fixed: fixed.mistakes });
        target.swipeIndex = target.swipes.length - 1;
      }
      if (holding) startPace(target);
      ok = true;
    } catch (err) {
      const aborted = err.name === "AbortError";
      if (held && !target.swipes[si]) target.swipes[si] = held;
      const partial = sanitizeDashes(stripBond(target.swipes[si] ?? "").trim());
      if (kind === "continue") {
        // Keep whatever was added before the stop; the reply was never empty.
        if (partial) target.swipes[si] = partial;
      } else if (!partial) {
        if (kind === "swipe") { target.swipes.pop(); target.meta.pop(); target.swipeIndex = prevIndex; }
        else chat.messages.pop();
      } else {
        target.swipes[si] = partial;
        target.meta[si] = { ...target.meta[si], lore: prompt.loreUsed, model: body.model };
      }
      if (!aborted) {
        pendingError = err.message;
        window.dispatchEvent(new CustomEvent("api-status", { detail: false }));
      }
    } finally {
      cancelAnimationFrame(frame);
      controller = null;
      if (pace?.id === target.id) { if (ok) finishPace(); else endPace(); }
      // Left the chat while the reply was coming in: keep what arrived, draw nothing.
      const touch = () => bots.touch(bot).catch(() => {}); // only the "last visited" time: never lose a reply over it
      if (gone()) { await touch(); await persist(); return; }
      const shouldStick = scroller.isPinned() || nearBottom() || !!pendingError;
      setActivity("reply", null);
      setBusy(false);
      await touch();
      if (!pendingError && target.swipes[si]) $("#announce", main).textContent = `${speaker.name}: ${currentText(target)}`;
      await persist();
      paintLog({ scroll: shouldStick });
    }
    if (ok) {
      if (freshSettings.check?.auto) runCheck(target, { quiet: true });
      if (chat.scene?.auto) refreshScene({ quiet: true });
      maybeRemember(freshSettings, { kind });
    }
  }

  // ---------- Memory & Anti-Drift Engine ----------
  function memoryLines(from, to = chat.messages.length) {
    return transcript(chat.messages.slice(from, to), nameOf, namesFor());
  }

  // Two models work behind the chat (Connection page): one for the small, frequent jobs, and
  // one for reading a lot at once, where a miss is lasting.
  const utilityModel = (s = settings) => taskModel(activeConn, s) || chat.model || "";
  const readerModel = (s = settings) => summaryModel(activeConn, s) || chat.model || "";
  let memoryError = ""; // why the last automatic update failed, shown in Memory
  const ledgerSyncEvery = (s = settings) => Math.max(2, Math.min(20, Math.floor(Number(s?.memory?.syncEvery) || DEFAULT_LEDGER_SYNC_EVERY)));

  // What buildPrompt needs from Anti-Drift v2 session_memory + legacy layered recall.
  function memoryArgs(hist, s = settings) {
    const sm = normalizeSessionMemory(chat.session_memory, s);
    chat.session_memory = sm;
    const ctx = memoryContext(chat);
    const smart = sm.anti_drift_enabled;
    // Old lines that match what is being talked about. With smart memory only those from before the
    // messages being sent, and never the ones just before a cut: those were set aside as wrong.
    const sent = Math.floor(Math.max(0, hist.length - sm.sliding_window_size) / WINDOW_STEP) * WINDOW_STEP;
    const start = smart
      ? Math.min(sent, cutAt() >= 0 ? Math.max(0, cutAt() - sm.sliding_window_size) : sent)
      : Math.max(ctx.windowStart, cutAt());
    const query = hist.slice(-2).map((m) => stripBond(currentText(m))).join("\n");
    const mine = hist.at(-1)?.role === "user" ? stripBond(currentText(hist.at(-1))) : "";
    const asked = smart && /\?|\bremember\b/i.test(mine) ? mine : "";
    const recalled = recallFor(chat, { query, asked, nameOf, textOf: (m) => stripBond(currentText(m)), start });
    // The summary may take up to an eighth of the context, so it never crowds out the chat itself.
    const room = Math.min(12000, Math.max(1600, (Number(s.gen?.contextTokens) || 8000) / 2));
    return {
      story: smart ? storyOutline(chat, { maxChars: room, sentFrom: sent }) : "",
      sceneFresh: (chat.scene?.updatedAt ?? 0) > (sm.updatedAt ?? 0),
      memory: ctx.story, facts: ctx.facts, chapters: ctx.chapters, windowStart: ctx.windowStart, recalled, sessionMemory: sm, sendFrom: chat.sendFrom ?? null,
    };
  }
  // The whole story for a check or a recap: every part in one line, in full where it matters to `query`.
  const wholeStory = (query = "") => (smartMemory() ? storyDetail(chat, { query })
    : [chat.memory?.text, chat.memory?.facts, ...memoryContext(chat).chapters].filter(Boolean).join("\n\n"));
  // Where the sent messages begin after "Stop sending the recent messages", or -1.
  function cutAt() { return chat.sendFrom ? chat.messages.findIndex((m) => m.id === chat.sendFrom) : -1; }

  const memoryEvery = (s = settings) => Math.max(4, Number(s.memory?.every) || 20);

  // The chat as a memory update reads it: numbered, so the update can name the message that caused a change.
  function ledgerLines(from = 0, to = chat.messages.length) {
    const causes = new Map();
    const lines = chat.messages.slice(from, to).map((m, k) => {
      const at = from + k + 1;
      const line = transcript([m], nameOf, namesFor());
      if (line && m.role !== "chapter" && !m.error) causes.set(at, { messageId: m.id, version: m.swipeIndex ?? 0, at_msg: at });
      return line && { at, text: `#${at} ${line}` };
    }).filter(Boolean);
    return { lines, causes };
  }

  // Both repeated phrases and structural LLM habits in the latest replies, for <banned_tics>.
  function recentTics() {
    const replies = chat.messages.filter((m) => m.role === "assistant").slice(-8).map((m) => stripBond(currentText(m)));
    const userTexts = chat.messages.filter((m) => m.role === "user").slice(-10).map((m) => stripBond(currentText(m)));
    return [...new Set([...repetitionHints(replies, { userTexts }), ...detectStructuralSlop(replies)])].slice(0, 8);
  }

  // Non-blocking background sync of the Dual-Stream Living State Ledger (<world_state>,
  // <character_mind>, and non-destructive Bi-Temporal <memory_ops>) every 6 assistant
  // replies (plus an initial Turn-2 bootstrap and immediate time-skip syncs).
  async function syncLedger({ quiet = false, force = false, until = null, s = settings } = {}) {
    if (ledgerBusy) return false;
    const sm = normalizeSessionMemory(chat.session_memory, s);
    chat.session_memory = sm;
    if (!chat.messages.length) {
      if (!quiet) toast("Send a few messages first.");
      return false;
    }
    const syncEvery = ledgerSyncEvery(s);
    if (!force && !shouldSyncStateLedger(chat, { syncEvery })) {
      if (!quiet) toast("Memory is already up to date.");
      return false;
    }
    const span = Math.min(40, Math.max(sm.sliding_window_size * 2, 16));
    const syncAt = until ?? chat.messages.length;
    const recent = Math.max(0, syncAt - span);
    // Messages set aside as wrong are not read into memory again.
    const from = Math.max(force ? recent : Math.min(sm.last_synced_message_index, recent), Math.min(cutAt(), syncAt - 1), 0);
    const { lines: numbered, causes } = ledgerLines(from, syncAt);
    const lines = numbered.map((l) => l.text).join("\n\n");
    if (!lines) return false;
    const detectedTics = recentTics();
    const edits = memoryEdits;

    ledgerBusy = true;
    setActivity("memory", "Updating memory…");
    paintHeader();
    try {
      const updated = await syncWorldState({
        bot, model: utilityModel(s), names: namesFor(), sessionMemory: sm, lines, detectedTics, atMessageIndex: syncAt,
        causeOf: (n) => causes.get(n) ?? null,
      });
      // The person edited memory meanwhile: theirs wins, so read the chat again from it.
      if (edits !== memoryEdits) {
        ledgerBusy = false;
        return await syncLedger({ quiet, force: true, until, s });
      }
      chat.session_memory = {
        ...updated,
        anti_drift_enabled: sm.anti_drift_enabled,
        director_enabled: sm.director_enabled,
        explicit_enabled: sm.explicit_enabled,
        sliding_window_size: sm.sliding_window_size,
        last_synced_message_index: syncAt,
        updatedAt: now(),
      };
      await persist();
      memoryError = "";
      if (!quiet) toast("Memory updated.", "ok");
      const seen = new Set(sm.changes.map((c) => c.id));
      const fresh = heldChanges().find((c) => !seen.has(c.id));
      // Shown by its mark alone: a pop-up here would cover the Send button mid-story.
      if (fresh && !gone()) {
        paintLog({ scroll: false });
        $(`[data-change="${fresh.id}"]`, logInner)?.classList.add("is-new");
      }
      return true;
    } catch (err) {
      if (!quiet) toast(`Memory was not updated. ${err.message}`, "error");
      else console.warn("Memory update failed:", err.message);
      memoryError = err.message;
      return false;
    } finally {
      ledgerBusy = false;
      setActivity("memory", null);
      paintHeader();
    }
  }

  // ---------- Clear and update ----------
  // Update now reads only the newest messages, so a cleared memory would lose the start of a
  // long story. This reads the whole chat again in parts, oldest first. The old memory stays in
  // use until the new one is complete, so a failed request loses nothing.
  let rebuild = null; // the AbortController of a rebuild that is running
  const memoryState = () => structuredClone({ session_memory: chat.session_memory ?? null, memory: chat.memory ?? null, chapters: chat.chapters ?? [], memoryKept: chat.memoryKept ?? [], story: chat.story ?? null });
  const keepOld = (was) => { chat.memoryKept = keepMemory(chat.memoryKept, was, { id: uid(), at: now(), upTo: chat.messages.length }); };
  async function restoreMemory(was) {
    Object.assign(chat, structuredClone(was));
    memoryEdits++;
    await persist();
    if (!gone()) { paintLog({ scroll: false }); paintHeader(); }
  }
  const REBUILT = "Memory was rebuilt from the whole story. The old one is kept in Memory, under Start over.";
  const undoClear = (was) => ({ action: "Undo", timeout: 8000, onAction: async () => { rebuild?.abort(); await restoreMemory(was); toast("Memory is back as it was.", "ok"); } });

  const smartMemory = () => normalizeSessionMemory(chat.session_memory, settings).anti_drift_enabled;
  const emptyChapters = () => ({ chapters: [], memory: { ...(chat.memory ?? { auto: true }), text: "", facts: "", folded: 0, upTo: 0 } });
  const rebuildRequests = () => (smartMemory()
    ? rebuildParts(ledgerLines().lines).length
    : pendingChapters({ ...chat, ...emptyChapters() }, memoryEvery(), { all: true }).length);

  async function clearMemory({ keepPinned }) {
    const was = memoryState();
    memoryEdits++;
    if (smartMemory()) {
      // Counted from here, so the next automatic update waits for new replies.
      chat.session_memory = { ...clearSessionMemory(chat.session_memory, { keepPinned, settings }), last_synced_message_index: chat.messages.length };
      chat.story = { auto: chat.story?.auto !== false, parts: [] };
    } else Object.assign(chat, emptyChapters());
    keepOld(was);
    await persist();
    paintLog({ scroll: false }); paintHeader();
    toast("Memory cleared. The old one is kept in Memory, under Start over.", "ok", undoClear(was));
  }

  // upgrade: a chat on written chapters moves to smart memory, and back if that fails.
  async function clearAndUpdate({ keepPinned, upgrade = false }) {
    if (ledgerBusy || memoryBusy || storyRun) { toast("Memory is already updating. Try again when it is done."); return; }
    const was = memoryState();
    if (upgrade) chat.session_memory = { ...normalizeSessionMemory(chat.session_memory, settings), anti_drift_enabled: true };
    let built = false;
    if (!smartMemory()) {
      Object.assign(chat, emptyChapters());
      if (await updateMemory({ all: true, quiet: true })) {
        keepOld(was);
        await persist();
        toast(REBUILT, "ok", undoClear(was));
      } else await restoreMemory(was);
      return;
    }
    const { lines, causes } = ledgerLines();
    const parts = rebuildParts(lines);
    if (!parts.length) { if (upgrade) chat.session_memory = was.session_memory; toast("Send a few messages first."); return; }
    const last = chat.messages.length, lastId = chat.messages[last - 1].id;
    const edits = memoryEdits, stop = new AbortController();
    const problem = () => (stop.signal.aborted ? "stopped"
      : gone() ? "left"
      : edits !== memoryEdits ? "edited"
      : chat.messages[last - 1]?.id !== lastId ? "rewound" : "");
    const why = { stopped: "Stopped. Your old memory was kept.", left: "The memory rebuild stopped because you left the chat. The old memory was kept.",
      edited: "You changed memory while it was being rebuilt, so yours was kept.", rewound: "The chat changed while memory was being rebuilt, so the old memory was kept." };
    rebuild = stop;
    ledgerBusy = true;
    paintHeader();
    try {
      let fresh = clearSessionMemory(chat.session_memory, { keepPinned, settings });
      const kept = new Set(fresh.memory_bank.map((x) => x.id));
      const told = []; // the summary of the story, written from the same requests
      let whole = true;
      for (const [i, part] of parts.entries()) {
        setActivity("memory", `Rebuilding memory… ${i + 1} of ${parts.length}`);
        const upTo = i === parts.length - 1 ? last : part.at(-1).at;
        const from = i ? parts[i - 1].at(-1).at : 0, text = part.map((l) => l.text).join("\n\n");
        const got = await syncWorldState({
          bot, model: readerModel(), names: namesFor(), sessionMemory: fresh, lines: text, part: { from: from + 1, to: upTo },
          detectedTics: i === parts.length - 1 ? recentTics() : [], atMessageIndex: upTo, causeOf: (n) => causes.get(n) ?? null, maxAdds: 8, signal: stop.signal,
        });
        fresh = got.memory;
        if (problem()) break;
        // A part without a usable summary is asked for alone. If that fails too the summary ends there,
        // and Memory says which messages it lacks.
        const told1 = !whole ? null : got.part ?? await summarizePart({
          bot, model: readerModel(), names: namesFor(), lines: text, from: from + 1, to: upTo, before: storySoFar(told), truths: pinnedTexts(), signal: stop.signal,
        }).catch((err) => { console.warn("Story summary stopped:", err.message); return null; });
        whole = !!told1;
        if (told1) told.push({ from, to: upTo, ...told1, open: isOpenPart(part, i === parts.length - 1) });
        if (problem()) break;
      }
      if (problem()) { toast(why[problem()]); return; }
      if (!hasWorldState(fresh) && fresh.memory_bank.every((x) => kept.has(x.id))) throw new Error("The model sent back nothing usable.");
      chat.session_memory = { ...fresh, last_synced_message_index: last, updatedAt: now() };
      if (whole || (told.at(-1)?.to ?? 0) >= storyUpTo(chat)) chat.story = { auto: chat.story?.auto !== false, parts: told };
      built = true;
      keepOld(was);
      await persist();
      paintLog({ scroll: false });
      toast(REBUILT, "ok", undoClear(was));
    } catch (err) {
      const p = problem();
      toast(p ? why[p] : `Memory was not rebuilt, so the old one was kept. ${err.message}`, p ? "info" : "error");
    } finally {
      if (upgrade && !built) { chat.session_memory = was.session_memory; persist(); }
      rebuild = null;
      ledgerBusy = false;
      setActivity("memory", null);
      paintHeader();
    }
  }

  // ---------- The story summary ----------
  // The whole chat in parts (see storyParts in memory.js). One part is added in the background as
  // messages leave the recent ones; the button in Memory reads whatever is not in it yet.
  let storyRun = null;  // the AbortController of a summary being written
  let storyWait = 0;    // after a failure in the background: not before the chat is this long
  const pinnedTexts = () => activeMemories(normalizeSessionMemory(chat.session_memory, settings)).filter((x) => x.pinned).slice(0, 30).map((x) => x.text);
  const storySoFar = (parts) => parts.slice(-3).map((p) => `- ${p.title}`).join("\n");
  // Cut short by the end of the chat, so the next run writes it again with what follows.
  const isOpenPart = (lines, isLast) => isLast && lines.length < 20 && lines.reduce((n, l) => n + l.text.length, 0) < 5500;
  const storyRequests = (again = false) => rebuildParts(ledgerLines(again || storyUpTo(chat) >= chat.messages.length ? 0 : storyNext(chat)).lines).length;
  async function writeStory({ again = false, quiet = false, upTo = chat.messages.length } = {}) {
    if (storyRun || rebuild) { if (!quiet) toast("The story is already being read. Try again when it is done."); return false; }
    const start = again ? 0 : storyNext(chat);
    const all = rebuildParts(ledgerLines(start, upTo).lines);
    const parts = quiet ? all.slice(0, 1) : all;
    if (!parts.length) { if (!quiet) toast("Send a few messages first."); return false; }
    const stop = storyRun = new AbortController();
    let done = again ? [] : storyParts(chat).filter((p) => p.to <= start);
    let from = start;
    try {
      for (const [i, part] of parts.entries()) {
        setActivity("story", quiet ? "Adding to the story summary…" : `Summarizing the story… ${i + 1} of ${parts.length}`);
        const end = i === all.length - 1 ? upTo : part.at(-1).at;
        const ids = [chat.messages[from]?.id, chat.messages[end - 1]?.id];
        const told = await summarizePart({
          bot, model: quiet ? utilityModel() : readerModel(), names: namesFor(), lines: part.map((l) => l.text).join("\n\n"),
          from: from + 1, to: end, before: storySoFar(done), truths: pinnedTexts(), signal: stop.signal,
        });
        if (stop.signal.aborted || gone()) return false;
        // Messages were deleted or rewound while this was written: its numbers no longer fit.
        if (chat.messages[from]?.id !== ids[0] || chat.messages[end - 1]?.id !== ids[1]) throw new Error("The chat changed while it was being read.");
        done = [...done, { from, to: end, ...told, open: isOpenPart(part, i === all.length - 1) }];
        from = end;
        // Written again from the start: the old one stays until the new one is complete.
        if (!again || i === parts.length - 1) { chat.story = { auto: chat.story?.auto !== false, parts: done }; await persist(); }
      }
      if (!quiet) toast("The story summary is ready. Read it in Memory.", "ok", { action: "Open", onAction: () => openMemory({ show: "story" }) });
      return true;
    } catch (err) {
      if (stop.signal.aborted) { if (!gone()) toast(again ? "Stopped. Your old summary was kept." : "Stopped. The parts already written were kept."); }
      else if (quiet) { storyWait = chat.messages.length + 10; console.warn("Story summary skipped:", err.message); }
      else toast(`The summary is not complete. ${err.message}`, "error");
      return false;
    } finally {
      storyRun = null;
      setActivity("story", null);
    }
  }
  // A long chat without a summary waits for the button: reading it all is the person's call.
  function maybeStory() {
    if (chat.story?.auto === false || chat.messages.length < storyWait) return;
    const edge = Math.max(0, chat.messages.length - normalizeSessionMemory(chat.session_memory, settings).sliding_window_size);
    const waiting = edge - storyUpTo(chat);
    if (waiting >= STORY_PART && waiting <= STORY_PART * 3) writeStory({ quiet: true, upTo: edge });
  }

  // Puts a kept memory back in use. The one in use now takes its place in the list, so
  // the two can be compared as often as needed. The chat's own settings stay as they are.
  async function bringBack(id) {
    const old = (chat.memoryKept ?? []).find((k) => k.id === id);
    if (!old) return;
    const was = memoryState(), cur = normalizeSessionMemory(chat.session_memory, settings);
    const sm = normalizeSessionMemory(old.session_memory, settings);
    chat.session_memory = { ...sm, director_enabled: cur.director_enabled, explicit_enabled: cur.explicit_enabled, sliding_window_size: cur.sliding_window_size };
    chat.memory = structuredClone(old.memory);
    chat.chapters = structuredClone(old.chapters);
    if (old.story?.parts?.length) chat.story = structuredClone(old.story);
    chat.memoryKept = chat.memoryKept.filter((k) => k.id !== id);
    keepOld(was);
    memoryEdits++;
    await persist();
    paintLog({ scroll: false }); paintHeader();
    toast("The old memory is back. The one it replaced is kept.", "ok");
  }

  // Asks how much to clear. Resolves to { update, keepPinned }, or null on Cancel.
  function askClear() {
    const sm = normalizeSessionMemory(chat.session_memory, settings);
    const smart = sm.anti_drift_enabled;
    const marked = smart ? sm.memory_bank.filter((x) => x.pinned && x.superseded_at_msg == null).length + sm.changes.filter((c) => c.kept && !c.rejected).length : 0;
    const n = rebuildRequests();
    // What is read, plus the instructions and the answer of each request, to the nearest thousand.
    const tokens = Math.max(1000, Math.round((ledgerLines().lines.reduce((sum, l) => sum + l.text.length, 0) / 4 + n * 3300) / 1000) * 1000);
    return new Promise((resolve) => {
      const dlg = openDialog(`
        <form method="dialog" class="dialog-body">
          <h2>Clear what ${esc(bot.name)} remembers?</h2>
          <p>This is for this chat only. Your messages stay, and so does everything you have corrected.</p>
          <p class="hint">${n ? `Clear and update reads the whole story again. It takes about ${n} request${n === 1 ? "" : "s"} and ${tokens.toLocaleString()} tokens${modelName(readerModel()) ? ` with ${esc(modelName(readerModel()))}` : ""}${smart ? ", and the old memory is used until the new one is ready. Stay in this chat until then" : ""}. The old memory is kept, so you can bring it back.`
            : "There are no messages to read yet."}</p>
          ${marked ? `<label class="check"><input type="checkbox" id="clr-keep" checked>
            <span>Keep what I pinned or kept<small>${marked} item${marked === 1 ? "" : "s"} you marked yourself.</small></span></label>` : ""}
          <div class="dialog-actions">
            <button class="btn btn-quiet push" value="clear">Only clear</button>
            <button class="btn btn-ghost" value="cancel" autofocus>Cancel</button>
            <button class="btn btn-danger" value="update" ${n ? "" : "disabled"}>Clear and update</button>
          </div>
        </form>`, { onClose: (v) => resolve(v === "clear" || v === "update" ? { update: v === "update", keepPinned: $("#clr-keep", dlg)?.checked ?? true } : null) });
      $("[autofocus]", dlg)?.focus();
    });
  }

  // Writes chapters for messages that have left the recent part, then folds
  // old chapters into the story once enough have piled up. `all` also
  // covers the newest messages (Update now).
  async function updateMemory({ quiet = false, all = false, every = memoryEvery() } = {}) {
    if (memoryBusy) return false;
    chat.chapters = liveChapters(chat);
    const ranges = all ? pendingChapters(chat, every, { all: true }) : autoChapters(chat, every);
    if (!ranges.length && !chaptersToFold(chat).length) {
      if (!quiet) toast("Memory already covers every message.");
      return false;
    }
    memoryBusy = true;
    setActivity("memory", "Updating memory…");
    paintHeader();
    try {
      for (const r of ranges) {
        const { chapter, facts } = parseChapter(await writeChapter({
          bot, model: all ? readerModel() : utilityModel(), names: namesFor(), facts: chat.memory?.facts ?? "", lines: memoryLines(r.from, r.to),
        }));
        if (!chapter) throw new Error("The model sent back an empty chapter.");
        const nextFacts = facts || chat.memory?.facts || "";
        chat.chapters.push({ id: uid(), from: r.from, to: r.to, text: chapter, factsAfter: nextFacts, at: now() });
        chat.memory = { auto: true, text: "", folded: 0, ...chat.memory, facts: nextFacts, updatedAt: now() };
        await persist();
      }
      const fold = chaptersToFold(chat);
      if (fold.length) {
        const text = await summarize({
          bot, model: readerModel(), names: namesFor(), previous: chat.memory?.text ?? "",
          lines: fold.map((c) => `Messages ${c.from + 1}–${c.to}:\n${c.text}`).join("\n\n"),
        });
        if (!text) throw new Error("The model sent back an empty summary.");
        chat.memory = { ...chat.memory, text, folded: Math.min(chat.memory?.folded ?? 0, chat.chapters.length) + fold.length, updatedAt: now() };
        await persist();
      }
      if (!quiet) toast("Memory updated.", "ok");
      return true;
    } catch (err) {
      toast(`Memory was not updated. ${err.message}`, "error");
      return false;
    } finally {
      memoryBusy = false;
      setActivity("memory", null);
      paintHeader();
    }
  }

  function maybeRemember(s, { kind = "new" } = {}) {
    if (kind !== "new" || s.memory?.enabled === false) return;
    const sm = normalizeSessionMemory(chat.session_memory, s);
    chat.session_memory = sm;
    if (sm.anti_drift_enabled) {
      // Bootstrap initial Dual-Stream memory after 2 assistant replies so the first
      // 6 turns aren't flying blind, then keep the normal 6-reply cadence afterward.
      const needsBootstrap = sm.last_synced_message_index === 0 && !hasWorldState(sm) && countAssistantRepliesSince(chat, 0) >= 2;
      if (needsBootstrap) {
        syncLedger({ quiet: true, force: true, s });
      } else if (shouldSyncStateLedger(chat, { syncEvery: ledgerSyncEvery(s) })) {
        syncLedger({ quiet: true, s });
      }
      maybeStory();
      return;
    }
    if (chat.memory?.auto === false) return;
    const every = memoryEvery(s);
    if (autoChapters(chat, every).length || chaptersToFold(chat).length) updateMemory({ quiet: true, every });
  }

  // ---------- What changed them ----------
  // A memory update may report one lasting change in the character, and must name
  // the message that caused it (see parseChange in memory.js). It shows under that
  // message. Keep holds it for the whole chat; Not <name> undoes it.
  const shortText = (t, n) => { const x = String(t).replace(/\s+/g, " ").trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
  function heldChanges() { return standingChanges(chat.session_memory, chat.messages); }
  function changesHere() { return chat.session_memory?.anti_drift_enabled ? heldChanges() : []; }
  function changeHTML(m, changes) {
    const c = changes.find((x) => x.messageId === m.id);
    return c ? `<div class="milestone change-mark"><button type="button" data-change="${esc(c.id)}" title="${esc(c.text)}">This changed ${esc(bot.name)}</button></div>` : "";
  }
  logInner.addEventListener("click", (e) => {
    const b = e.target.closest("[data-change]");
    if (b) openChange(b.dataset.change);
  });
  function openChange(id, { panel = null, onDecide } = {}) {
    const c = heldChanges().find((x) => x.id === id);
    const cause = c && chat.messages.find((x) => x.id === c.messageId);
    if (!cause) { toast("That change is no longer part of this chat."); return; }
    const name = esc(bot.name);
    const said = shortText(applyMacros(stripBond(currentText(cause)), namesFor()), 320);
    const dlg = openDialog(`<div class="dialog-body">
      <h2>What changed ${name}</h2>
      <p>${esc(c.text)}</p>
      <div class="field"><span class="field-label">Because of this</span>
        <blockquote class="change-quote"><strong>${esc(cause.role === "narrator" ? "Narrator" : nameOf(cause))}</strong> ${esc(said)}</blockquote>
        <button type="button" class="link-btn" id="chg-show">Show in chat</button></div>
      ${c.to && c.to !== c.from ? `<div class="field"><span class="field-label">Before</span><p class="hint">${esc(c.from)}</p></div>
      <div class="field"><span class="field-label">After</span><p class="hint">${esc(c.to)}</p></div>` : ""}
      <p class="hint">${c.kept ? `You kept this. ${name} holds on to it for the whole chat.` : `Keep it and ${name} holds on to it for the whole chat. Choose Not ${name} to undo it.`}</p>
      <div class="dialog-actions">
        <button type="button" class="btn btn-ghost push" id="chg-no">Not ${name}</button>
        <button type="button" class="btn ${c.kept ? "btn-primary" : "btn-ghost"}" id="chg-close">Close</button>
        ${c.kept ? "" : `<button type="button" class="btn btn-primary" id="chg-keep">Keep</button>`}
      </div></div>`);
    $("#chg-close", dlg).addEventListener("click", () => dlg.close());
    $("#chg-show", dlg).addEventListener("click", () => {
      dlg.close();
      panel?.close("ok"); // saves what was typed there
      if (!scrollToMessage(cause.id)) toast("That message is no longer in this chat.");
    });
    const decide = async (kept) => {
      dlg.close();
      await setChange(c.id, { kept, rejected: !kept });
      onDecide?.();
      toast(kept ? `Kept. ${bot.name} holds on to this.` : `Undone. ${bot.name} never changed that way.`, "ok", {
        action: "Undo", onAction: async () => { await setChange(c.id, { kept: c.kept, rejected: false }); onDecide?.(); },
      });
    };
    $("#chg-keep", dlg)?.addEventListener("click", () => decide(true));
    $("#chg-no", dlg).addEventListener("click", () => decide(false));
  }
  async function setChange(id, state) {
    chat.session_memory = applyChangeDecision(normalizeSessionMemory(chat.session_memory, settings), id, state);
    memoryEdits++; // an update running now starts over from this
    await persist();
    paintLog({ scroll: false });
  }

  // "What <name> remembers": the readable parts first (now, feelings, memories),
  // spoilers folded away, and every technical control under More settings.
  // Only fields the person changed are saved, so a background update that lands
  // while this is open is kept.
  let memoryEdits = 0;
  function openMemory({ show = "" } = {}) {
    const sm = normalizeSessionMemory(chat.session_memory, settings);
    chat.session_memory = sm;
    const ws = sm.world_state;
    const cm = sm.character_mind;
    const added = [];             // memories written by hand here, newest first
    const touched = new Map();    // memory id -> the fields changed here
    const removed = new Set();    // memory ids deleted here
    let showForgotten = false;
    const mem = chat.memory ?? { text: "", facts: "", auto: true };
    const live = liveChapters(chat);
    const folded = Math.min(mem.folded ?? 0, live.length);
    const anchorInfo = extractVoiceAnchor(bot);
    const anchorSlots = [0, 1, 2].map((i) => (bot.character_voice_anchor?.[i] ?? anchorInfo.lines[i] ?? ""));
    const initialAnchorJson = JSON.stringify(anchorSlots.map((s) => s.trim()));
    const lessons = bot.lessons ?? [];
    const name = esc(bot.name);
    const you = esc(userName());

    const chapterHTML = (c, i) => `
      <details class="more chapter"${i >= folded ? " open" : ""}>
        <summary>Messages ${c.from + 1}–${c.to} <span class="count">${i < folded ? "folded into the story" : "sent with every reply"}</span></summary>
        <label class="field-label" for="ch-${c.id}">What happened</label>
        <textarea id="ch-${c.id}" data-chapter="${c.id}">${esc(c.text)}</textarea>
      </details>`;
    const area = (id, label, value, placeholder, max) => `
      <div class="field">
        <label for="${id}">${label}</label>
        <textarea id="${id}" rows="1" maxlength="${max}" placeholder="${placeholder}">${esc(value)}</textarea>
      </div>`;

    const dlg = openDialog(`
      <form method="dialog" class="dialog-body memory-dialog">
        <h2>What ${name} remembers</h2>
        <p class="hint">Fills in by itself as you chat. If something is wrong, change it here.</p>
        <p class="hint" id="mem-status"></p>

        <div class="mem-smart" id="mem-smart" ${sm.anti_drift_enabled ? "" : "hidden"}>
          <section class="ad-section">
            <h3>Right now</h3>
            ${area("ws-era", "Where and when", ws.era_and_place, "The throne room, late at night", 220)}
            ${area("ws-phys", "How everyone is", ws.physical_state, "Injuries, clothes, what they are holding", 260)}
            ${area("ws-fric", "What's at stake", ws.active_friction, "The argument, danger or tension in this scene", 260)}
            ${area("ws-threads", "Unfinished business", ws.open_threads, "Promises, debts, plans", 220)}
          </section>

          <section class="ad-section">
            <h3><label for="cm-stance">How ${name} feels about ${you}</label></h3>
            <div class="field">
              <textarea id="cm-stance" rows="1" maxlength="220" placeholder="Trust, doubt, fondness, a grudge">${esc(cm.stance_toward_user)}</textarea>
            </div>
            <div id="mem-changes" class="mem-fields"></div>
            <details class="more">
              <summary>${name}'s secrets <span class="count">spoilers</span></summary>
              <div class="mem-fields">
                ${area("cm-agenda", `What ${name} wants but won't say`, cm.private_agenda, "Their private goal", 220)}
                ${area("cm-anchors", `Moments ${name} can't forget`, cm.emotional_anchors, "The night at the bridge", 260)}
                ${area("ws-know", "Who knows what", ws.knowledge_and_secrets, "Secrets, and who is hiding them", 280)}
              </div>
            </details>
          </section>

          <section class="ad-section">
            <h3>Memories <span class="count" id="ad-bank-count"></span></h3>
            <div class="ad-bank-list" id="ad-bank-list"></div>
            <div class="ad-bank-add">
              <label class="field-label" for="ad-add-text">Add a memory</label>
              <input type="text" id="ad-add-text" placeholder="Something ${name} should remember" maxlength="220">
              <button type="button" class="btn btn-sm" id="ad-add-btn">Add</button>
            </div>
            <button type="button" class="link-btn" id="ad-bank-archived" aria-pressed="false" hidden></button>
          </section>

          <section class="ad-section" id="mem-story"></section>
        </div>

        ${lessons.length ? `<section class="ad-section" id="mem-lessons">
          <h3>What you've corrected</h3>
          <p class="hint">Followed in every chat with ${name}.${lessons.length > LESSONS_IN_PROMPT ? ` The latest ${LESSONS_IN_PROMPT} are used.` : ""}</p>
          <div class="ad-bank-list">${[...lessons].reverse().map((x) => `<div class="ad-mem-row">
            <p class="ad-mem-text">${esc(applyMacros(x.text, namesFor()))}</p>
            <div class="ad-mem-acts"><button type="button" class="btn btn-sm btn-quiet" data-unlearn="${esc(x.id)}" aria-pressed="false">Forget</button></div></div>`).join("")}</div>
        </section>` : ""}

        <section class="ad-section" id="mem-legacy" ${sm.anti_drift_enabled ? "hidden" : ""}>
          <h3>Written chapters</h3>
          <p class="hint">Messages older than the newest ${KEEP_RECENT} are kept as short chapters.</p>
          <div class="field">
            <label for="mem-facts">Key facts</label>
            <textarea id="mem-facts" placeholder="Names, promises, secrets, injuries, what people own…">${esc(mem.facts ?? "")}</textarea>
          </div>
          <div class="field">
            <label for="mem-text">Story so far</label>
            <textarea id="mem-text" placeholder="Older chapters are folded in here once a few have piled up.">${esc(mem.text ?? "")}</textarea>
          </div>
          <div class="field">
            <span class="field-label">Chapters <span class="count">${live.length ? `${live.length} so far` : "none yet"}</span></span>
            <div class="chapters">${live.length ? live.map(chapterHTML).reverse().join("") : `<p class="hint">The first chapter is written after ${memoryEvery() + KEEP_RECENT} messages, or press Update chapters.</p>`}</div>
          </div>
          <label class="check"><input type="checkbox" id="mem-auto" ${mem.auto !== false ? "checked" : ""}>
            <span>Update chapters automatically<small>A chapter every ${memoryEvery()} messages.</small></span></label>
          <div class="actions">
            <button class="btn btn-sm btn-quiet" type="button" id="mem-now">Update chapters now</button>
          </div>
        </section>

        <details class="more" id="mem-more">
          <summary>More settings</summary>
          <div class="mem-fields">
            <label class="check"><input type="checkbox" id="ad-enabled" ${sm.anti_drift_enabled ? "checked" : ""}>
              <span>Smart memory<small>Keeps the scene, feelings and memories above. Off: older messages become written chapters instead.</small></span></label>
            ${sliderHTML({
              id: "ad-window", label: "Recent messages sent in full", min: MIN_SLIDING_WINDOW, max: MAX_SLIDING_WINDOW, step: 1,
              value: sm.sliding_window_size, hint: "20 to 30 suits most models, 10 to 16 small ones. Higher costs more per reply.",
            })}
            <label class="check"><input type="checkbox" id="ad-director" ${sm.director_enabled ? "checked" : ""}>
              <span>Scene Director<small>Plans the pacing before each reply. Uses one extra request per reply.</small></span></label>
            <label class="check"><input type="checkbox" id="ad-explicit" ${sm.explicit_enabled ? "checked" : ""}>
              <span>Explicit Scene Craft<small>Adds the explicit scene instructions to this chat only.</small></span></label>
            <div id="mem-smart-more" class="mem-fields" ${sm.anti_drift_enabled ? "" : "hidden"}>
              ${area("ws-arc", "Earlier in the story", sm.arc_history, "One or two lines on what is already over", 360)}
              ${area("ws-tics", "Habits to avoid <span class=\"count\">separate with ;</span>", ws.banned_tics.join("; "), "narrows eyes; smirks; sighs softly", 600)}
              <p class="hint">Lines that show how ${name} talks. They are sent with every reply and saved to ${name} for all chats.</p>
              <div class="field"><label for="va-0">A typical line</label><input type="text" id="va-0" value="${esc(anchorSlots[0])}"></div>
              <div class="field"><label for="va-1">A typical gesture</label><input type="text" id="va-1" value="${esc(anchorSlots[1])}"></div>
              <div class="field"><label for="va-2">A line under pressure</label><input type="text" id="va-2" value="${esc(anchorSlots[2])}"></div>
            </div>
          </div>
        </details>

        <section class="ad-section">
          <h3>Start over</h3>
          <p class="hint">${rebuild ? "Memory is being rebuilt from the whole story. The old one is used until it is ready." : `If ${name} has the story wrong, clear this chat's memory and build it again from your messages.`}</p>
          <button type="button" class="btn btn-sm" id="mem-clear">${rebuild ? "Stop rebuilding" : "Clear and update"}</button>
          <div id="mem-kept"></div>
        </section>

        <div class="dialog-actions">
          <button class="btn btn-quiet push" type="button" id="ad-sync-now" ${sm.anti_drift_enabled ? "" : "hidden"}>Update now</button>
          <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
          <button class="btn btn-primary" value="ok">Save</button>
        </div>
      </form>`, {
      wide: true,
      onClose: async (v) => {
        if (v !== "ok") return;
        chat.session_memory = readMemoryFields();
        memoryEdits++;
        for (const ta of $$("[data-chapter]", dlg)) {
          const c = (chat.chapters ?? []).find((x) => x.id === ta.dataset.chapter);
          if (c && ta.value.trim()) c.text = ta.value.trim();
        }
        chat.memory = {
          folded: 0, ...(chat.memory ?? {}),
          text: $("#mem-text", dlg).value.trim(), facts: $("#mem-facts", dlg).value.trim(),
          auto: $("#mem-auto", dlg).checked, updatedAt: now(),
        };
        const editedAnchor = [0, 1, 2].map((i) => $(`#va-${i}`, dlg).value.trim());
        if (JSON.stringify(editedAnchor) !== initialAnchorJson) {
          bot.character_voice_anchor = normalizeVoiceAnchor(editedAnchor);
          await bots.save(bot);
        }
        const unlearn = new Set($$('[data-unlearn][aria-pressed="true"]', dlg).map((b) => b.dataset.unlearn));
        if (unlearn.size) await bots.setLessons(bot, (bot.lessons ?? []).filter((x) => !unlearn.has(x.id)));
        await persist(); paintHeader();
        toast("Memory saved.", "ok");
      },
    });

    // Memories as they stand: the chat's own, plus what was changed here.
    const bankNow = () => [
      ...added,
      ...(chat.session_memory?.memory_bank ?? []).filter((x) => !added.some((a) => a.id === x.id)),
    ].filter((x) => !removed.has(x.id)).map((x) => ({ ...x, ...touched.get(x.id) }));

    const FIELDS = ["ws-era", "ws-phys", "ws-know", "ws-fric", "ws-threads", "ws-tics", "ws-arc", "cm-stance", "cm-agenda", "cm-anchors"];
    const opened = Object.fromEntries(FIELDS.map((id) => [id, $(`#${id}`, dlg).value]));

    function readMemoryFields() {
      const cur = normalizeSessionMemory(chat.session_memory, settings);
      const val = (id, current) => {
        const v = $(`#${id}`, dlg).value;
        return v === opened[id] ? current : v.trim();
      };
      // A part changed here counts, unless it was written again meanwhile.
      const edited = new Map($$("[data-story-part]", dlg).filter((ta) => ta.value !== ta.defaultValue).map((ta) => [ta.dataset.storyPart, ta.value]));
      if (edited.size) chat.story = { ...chat.story, parts: (chat.story?.parts ?? []).map((p) => (edited.get(`${p.from}-${p.to}`)?.trim() ? parseStoryPart(edited.get(`${p.from}-${p.to}`), p) : p)) };
      const w = cur.world_state, c = cur.character_mind;
      return normalizeSessionMemory({
        ...cur,
        anti_drift_enabled: $("#ad-enabled", dlg).checked,
        director_enabled: $("#ad-director", dlg).checked,
        explicit_enabled: $("#ad-explicit", dlg).checked,
        sliding_window_size: clampWindowSize($("#ad-window", dlg).value),
        arc_history: val("ws-arc", cur.arc_history),
        world_state: {
          era_and_place: val("ws-era", w.era_and_place),
          physical_state: val("ws-phys", w.physical_state),
          knowledge_and_secrets: val("ws-know", w.knowledge_and_secrets),
          active_friction: val("ws-fric", w.active_friction),
          open_threads: val("ws-threads", w.open_threads),
          banned_tics: parseBannedTics(val("ws-tics", w.banned_tics.join("; "))),
        },
        character_mind: {
          stance_toward_user: val("cm-stance", c.stance_toward_user),
          private_agenda: val("cm-agenda", c.private_agenda),
          emotional_anchors: val("cm-anchors", c.emotional_anchors),
        },
        memory_bank: bankNow(),
      }, settings);
    }

    function paintBank() {
      const bank = bankNow();
      const forgotten = bank.filter((x) => x.superseded_at_msg != null).length;
      $("#ad-bank-count", dlg).textContent = bank.length - forgotten || "";
      const toggle = $("#ad-bank-archived", dlg);
      toggle.hidden = !forgotten;
      toggle.textContent = showForgotten ? "Hide forgotten" : `Show forgotten (${forgotten})`;
      toggle.setAttribute("aria-pressed", String(showForgotten));
      const visible = bank.filter((x) => showForgotten || x.superseded_at_msg == null)
        .sort((a, b) => (a.superseded_at_msg != null) - (b.superseded_at_msg != null) || (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.created_at_msg - a.created_at_msg);
      const listEl = $("#ad-bank-list", dlg);
      listEl.innerHTML = visible.length ? visible.map((x, i) => {
        const gone = x.superseded_at_msg != null;
        const act = (a, label, title) => `<button type="button" class="btn btn-sm btn-quiet" data-mem-act="${a}" title="${title}"${a === "pin" ? ` aria-pressed="${!!x.pinned}"` : ""}>${label}</button>`;
        return `<div class="ad-mem-row${gone ? " is-superseded" : ""}${x.pinned && !gone ? " is-pinned" : ""}" data-mem-id="${esc(x.id)}">
          ${gone ? `<p class="ad-mem-text">${esc(x.text)}</p>`
            : `<label class="ad-mem-num" for="mem-row-${i}"><span class="mem-word">Memory </span>${i + 1}</label>
              <textarea class="ad-mem-text" id="mem-row-${i}" rows="1" maxlength="220">${esc(x.text)}</textarea>`}
          <div class="ad-mem-acts">${gone
            ? act("restore", "Restore", "Remember this again") + act("del", "Delete", "Delete for good")
            : act("pin", x.pinned ? "Pinned" : "Pin", x.pinned ? "Unpin" : "Always keep this in mind") + act("forget", "Forget", "Stop using this memory")}</div>
        </div>`;
      }).join("") : `<p class="hint">Nothing yet. Memories appear as your story moves along.</p>`;
      $$("textarea", listEl).forEach((ta) => autosize(ta));
    }

    function paintStatus() {
      const on = $("#ad-enabled", dlg).checked;
      for (const id of ["mem-smart", "mem-smart-more", "ad-sync-now"]) $(`#${id}`, dlg).hidden = !on;
      $("#mem-legacy", dlg).hidden = on;
      const at = chat.session_memory?.updatedAt;
      $("#mem-status", dlg).textContent = !on ? "" : memoryError ? `The last update failed, so this may be behind. ${memoryError}` : at ? `Last updated ${timeAgo(at)}.` : chat.session_memory?.last_synced_message_index ? "Cleared. It fills in again as you chat." : "Not filled in yet. The first update comes after two replies.";
    }

    // Struck through until Save, so a slip can be taken back.
    $("#mem-lessons", dlg)?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-unlearn]");
      if (!b) return;
      const off = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", String(off));
      b.textContent = off ? "Restore" : "Forget";
      b.closest(".ad-mem-row").classList.toggle("is-superseded", off);
    });

    function paintChanges() {
      const list = heldChanges().slice(-6).reverse();
      $("#mem-changes", dlg).innerHTML = list.length ? `<span class="field-label">What changed ${name}</span>
        <div class="ad-bank-list">${list.map((c) => `<div class="ad-mem-row${c.kept ? " is-pinned" : ""}"><p class="ad-mem-text">${esc(c.text)}</p>
          <div class="ad-mem-acts"><button type="button" class="btn btn-sm btn-quiet" data-why="${esc(c.id)}">${c.kept ? "Kept" : "See why"}</button></div></div>`).join("")}</div>` : "";
    }
    $("#mem-changes", dlg).addEventListener("click", (e) => {
      const b = e.target.closest("[data-why]");
      if (!b) return;
      openChange(b.dataset.why, { panel: dlg, onDecide: () => {
        if (!dlg.open) return;
        paintChanges();
        // The feeling may have gone back with it: show that, unless it was edited here.
        const field = $("#cm-stance", dlg);
        if (field.value !== opened["cm-stance"]) return;
        field.value = chat.session_memory.character_mind.stance_toward_user;
        opened["cm-stance"] = field.value;
        refit();
      } });
    });
    paintChanges();

    const touch = (id, change) => touched.set(id, { ...touched.get(id), ...change });
    $("#ad-bank-archived", dlg).addEventListener("click", () => { showForgotten = !showForgotten; paintBank(); });
    $("#ad-bank-list", dlg).addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mem-act]");
      const item = btn && bankNow().find((x) => x.id === btn.closest("[data-mem-id]").dataset.memId);
      if (!item) return;
      const act = btn.dataset.memAct;
      if (act === "pin") touch(item.id, { pinned: !item.pinned });
      // Forgotten as of the message that made it, so a rewind does not bring it back.
      else if (act === "forget") touch(item.id, { superseded_at_msg: item.created_at_msg });
      else if (act === "restore") touch(item.id, { superseded_at_msg: null, superseded_by: null });
      else if (act === "del") removed.add(item.id);
      paintBank();
      // The buttons were redrawn: keep the keyboard in the list.
      const row = $$("[data-mem-id]", dlg).find((el) => el.dataset.memId === item.id);
      ($("[data-mem-act]", row ?? dlg) ?? $("#ad-add-text", dlg)).focus({ preventScroll: true });
    });
    $("#ad-bank-list", dlg).addEventListener("input", (e) => {
      const id = e.target.closest("[data-mem-id]")?.dataset.memId;
      const text = e.target.value.trim();
      // Too short to be a memory (it would be dropped): keep the last good text.
      if (id && text.length >= 6) touch(id, { text, entities: [] });
    });
    const addManualMemory = () => {
      const inp = $("#ad-add-text", dlg);
      const text = inp.value.trim();
      if (!text) return;
      const item = normalizeMemoryItem({
        kind: "fact", text, era: $("#ws-era", dlg).value.trim(), importance: 4,
        created_at_msg: chat.messages.length, pinned: true,
      }, chat.messages.length);
      if (!item) { toast("Write a few more words, so it makes sense later."); return; }
      added.unshift(item);
      inp.value = "";
      paintBank();
    };
    $("#ad-add-btn", dlg).addEventListener("click", addManualMemory);
    $("#ad-add-text", dlg).addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); addManualMemory(); }
    });

    function paintStory() {
      const parts = storyParts(chat), upTo = storyUpTo(chat), left = chat.messages.length - upTo;
      const n = storyRequests(), asks = (k) => `${k} request${k === 1 ? "" : "s"}`;
      const model = modelName(readerModel()) ? ` with ${esc(modelName(readerModel()))}` : "";
      $("#mem-story", dlg).innerHTML = `
        <h3>The whole story</h3>
        <p class="hint">${storyRun ? "The story is being read. You can close this and keep chatting."
          : !parts.length ? `A summary of the whole chat, in order. ${name} gets it with every reply, shortened when it grows long, and the character and memory checks use it too.${n ? ` Takes ${asks(n)}${model}.` : ""}`
          : left > 0 ? `Covers messages 1 to ${upTo}. Adding the other ${left} takes ${asks(n)}${model}.` : `Covers all ${upTo} messages.`}</p>
        ${parts.length ? `<details class="more" ${show === "story" ? "open" : ""}><summary>Read or change it <span class="count">${parts.length} part${parts.length === 1 ? "" : "s"}</span></summary>
          <div class="chapters">${parts.map((p) => `<details class="more chapter">
            <summary><span>${esc(p.title)}</span> <span class="count">${p.from + 1} to ${p.to}</span></summary>
            <label class="field-label" for="st-part-${p.from}">What it comes down to, then one point per line with its message number</label>
            <textarea id="st-part-${p.from}" data-story-part="${p.from}-${p.to}">${esc(storyPartText(p))}</textarea></details>`).join("")}</div></details>` : ""}
        <label class="check"><input type="checkbox" id="st-auto" ${chat.story?.auto !== false ? "checked" : ""}>
          <span>Keep it going as I chat<small>About one small request for every ${STORY_PART} messages.</small></span></label>
        <div class="actions">
          ${storyRun ? `<button type="button" class="btn btn-sm" data-story="stop">Stop</button>`
            : left > 0 && n ? `<button type="button" class="btn btn-sm" data-story="write">${parts.length ? "Add the newest messages" : "Summarize the story"}</button>` : ""}
          ${parts.length && !storyRun ? `<button type="button" class="btn btn-sm btn-quiet" data-story="again">Write it again</button>
            <button type="button" class="btn btn-sm btn-quiet" data-story="save">Save as a file</button>` : ""}
        </div>`;
    }
    paintStory();
    $("#mem-story", dlg).addEventListener("change", async (e) => {
      if (e.target.id !== "st-auto") return;
      chat.story = { parts: [], ...chat.story, auto: e.target.checked };
      await persist();
    });
    $("#mem-story", dlg).addEventListener("click", async (e) => {
      const act = e.target.closest("[data-story]")?.dataset.story;
      if (!act) return;
      if (act === "stop") { storyRun?.abort(); dlg.close("cancel"); return; }
      if (act === "save") {
        const text = storyParts(chat).map((p) => `## Messages ${p.from + 1} to ${p.to}\n\n${p.title}\n\n${p.points.map((x) => `- #${x.at} ${x.text}`).join("\n")}`).join("\n\n");
        download(`${slug(`${bot.name} ${chat.title}`)}-summary.md`, `# ${chat.title}\n\n${text}\n`, "text/markdown");
        return;
      }
      if (ledgerBusy && rebuild) { toast("The story is already being read. Try again when it is done."); return; }
      if (act === "again" && !await askFirst({ title: "Write the summary again?", body: `The whole story is read from the start: ${storyRequests(true)} requests. Anything you changed in the summary is replaced. The old one stays until the new one is ready.`, confirm: "Write it again" })) return;
      if (!dlg.open) return;
      chat.session_memory = readMemoryFields();
      memoryEdits++;
      await persist();
      dlg.close("cancel");
      writeStory({ again: act === "again" });
    });

    // Text in a hidden or folded part has no height until it is shown.
    const fits = $$("textarea", dlg).map((ta) => autosize(ta));
    const refit = () => fits.forEach((fit) => fit());
    $$("details", dlg).forEach((d) => d.addEventListener("toggle", refit));
    wireSlider(dlg, "ad-window");
    $("#ad-enabled", dlg).addEventListener("change", () => { paintStatus(); refit(); });
    paintBank();
    paintStatus();
    if (show === "story") $("#mem-story", dlg).scrollIntoView({ block: "start" });

    function paintKept() {
      const kept = rebuild ? [] : chat.memoryKept ?? [];
      $("#mem-kept", dlg).innerHTML = kept.length ? `<span class="field-label">Old memories you can bring back</span>
        <div class="ad-bank-list">${kept.map((k) => {
          const n = (k.session_memory?.memory_bank ?? []).filter((x) => x.superseded_at_msg == null).length || (k.chapters ?? []).length;
          const what = k.session_memory?.anti_drift_enabled === false ? "chapter" : n === 1 ? "memory" : "memories";
          const place = k.session_memory?.world_state?.era_and_place;
          return `<div class="ad-mem-row" data-kept="${esc(k.id)}">
            <p class="ad-mem-text">Replaced ${esc(timeAgo(k.at))}, at message ${k.upTo}. ${n} ${what}${what === "chapter" && n !== 1 ? "s" : ""}.${place ? ` ${esc(shortText(place, 90))}` : ""}</p>
            <div class="ad-mem-acts"><button type="button" class="btn btn-sm btn-quiet" data-kept-act="back">Bring back</button>
              <button type="button" class="btn btn-sm btn-quiet" data-kept-act="del">Delete</button></div></div>`;
        }).join("")}</div>` : "";
    }
    paintKept();
    $("#mem-kept", dlg).addEventListener("click", async (e) => {
      const b = e.target.closest("[data-kept-act]");
      if (!b) return;
      const id = b.closest("[data-kept]").dataset.kept;
      if (b.dataset.keptAct === "del") {
        const before = chat.memoryKept;
        chat.memoryKept = before.filter((k) => k.id !== id);
        await persist();
        paintKept();
        $("#mem-clear", dlg).focus({ preventScroll: true }); // its button is gone
        toast("Old memory deleted.", "info", { action: "Undo", onAction: async () => { chat.memoryKept = before; await persist(); if (dlg.open) paintKept(); } });
        return;
      }
      if (ledgerBusy || memoryBusy) { toast("Memory is already updating. Try again when it is done."); return; }
      if (busy) { toast("Wait for the reply to finish first."); return; }
      chat.session_memory = readMemoryFields(); // what was typed here goes with the memory being replaced
      dlg.close("cancel");
      await bringBack(id);
      openMemory();
    });

    $("#mem-clear", dlg).addEventListener("click", async () => {
      if (rebuild) { rebuild.abort(); dlg.close("cancel"); return; }
      if (ledgerBusy || memoryBusy) { toast("Memory is already updating. Try again when it is done."); return; }
      if (busy) { toast("Wait for the reply to finish first."); return; }
      const choice = await askClear();
      if (!choice || !dlg.open) return;
      // What was changed here counts, down to a memory pinned a second ago.
      chat.session_memory = readMemoryFields();
      memoryEdits++;
      dlg.close("cancel");
      if (choice.update) await clearAndUpdate(choice); else await clearMemory(choice);
    });

    $("#ad-sync-now", dlg).addEventListener("click", async (e) => {
      const b = e.currentTarget;
      if (ledgerBusy) { toast("Memory is already updating."); return; }
      chat.session_memory = readMemoryFields();
      memoryEdits++;
      b.classList.add("is-loading");
      b.setAttribute("aria-busy", "true");
      const done = await syncLedger({ force: true });
      b.classList.remove("is-loading");
      b.removeAttribute("aria-busy");
      if (done && dlg.open) { dlg.close("cancel"); openMemory(); }
    });

    $("#mem-now", dlg).addEventListener("click", async (e) => {
      const b = e.currentTarget;
      chat.memory = { folded: 0, auto: true, ...(chat.memory ?? {}), text: $("#mem-text", dlg).value.trim(), facts: $("#mem-facts", dlg).value.trim() };
      b.classList.add("is-loading");
      b.setAttribute("aria-busy", "true");
      const done = await updateMemory({ all: true });
      b.classList.remove("is-loading");
      b.removeAttribute("aria-busy");
      if (done && dlg.open) { dlg.close("cancel"); openMemory(); }
    });
  }

  // ---------- Story check, before a reply is shown ----------
  // Only once there is a past the model is no longer sent word for word.
  function storyFixOn(s, hist) {
    if (storyFixMode(activeConn, s) === "off" || !smartMemory()) return false;
    return storyParts(chat).length > 0 || hist.length > normalizeSessionMemory(chat.session_memory, s).sliding_window_size + WINDOW_STEP;
  }
  // Resolves to { text, mistakes } when something was wrong and put right, else null. A check that
  // fails or is stopped never costs the reply: it is then shown as it was written.
  async function fixedReply(speaker, reply, hist, { model, loreEntries = [], signal }) {
    const names = namesFor(speaker);
    setActivity("reply", "Checking the story…");
    try {
      const lines = hist.map((m, i) => ({
        ref: `#${i + 1}`, at: i + 1, who: m.role === "narrator" || m.role === "chapter" ? "Narrator" : nameOf(m),
        text: m.error ? "" : applyMacros(stripBond(currentText(m)), namesFor(speakerOf(m) ?? bot)).trim(),
      })).filter((l) => l.text);
      const asked = hist.at(-1)?.role === "user" ? lines.at(-1)?.text ?? "" : "";
      const sm = normalizeSessionMemory(chat.session_memory, settings), query = `${asked}\n${reply}`;
      const evidence = storyEvidence(lines, {
        reply, asked, memories: [...pinnedMemories(sm), ...recallMemoryBank(sm, query, { limit: 20, pinned: false, fill: true })],
        story: storyDetail(chat, { query, maxChars: 5000 }),
      });
      const known = [...lines.map((l) => `${l.who} ${l.text}`), ...loreEntries.map((e) => `${e.title} ${e.content}`), persona()?.description ?? "", chat.authorNote ?? "", names.user, names.char].join("\n");
      const small = { bot: speaker, model: utilityModel(), names, signal };
      let mistakes = await checkStory({ ...small, reply: applyMacros(reply, names), asked, evidence, known });
      if (mistakes.length) mistakes = await confirmMistakes({ ...small, mistakes, evidence });
      if (!mistakes.length) return null;
      setActivity("reply", "Fixing a story mistake…");
      const text = sanitizeDashes(await fixStory({ ...small, model, reply: applyMacros(reply, names), mistakes })).trim();
      return text && text !== reply ? { text, mistakes: mistakes.map(({ quote, truth, proof }) => ({ quote, truth, proof })) } : null;
    } catch (err) {
      if (err.name !== "AbortError") console.warn("Story check skipped:", err.message);
      return null;
    }
  }
  function showFixed(m) {
    const list = m.meta?.[m.swipeIndex ?? 0]?.fixed;
    if (!list?.length) return;
    const speaker = speakerOf(m), first = m.swipeIndex - 1;
    const dlg = openDialog(`<div class="dialog-body">
      <h2>What was fixed</h2>
      <p class="hint">This reply got the story wrong, so that part was rewritten.</p>
      ${list.map((x) => `<div class="field"><span class="field-label">${esc(speaker.name)} first wrote</span>
        <blockquote class="change-quote">${esc(x.quote)}</blockquote>
        <p><strong>What the story says:</strong> ${esc(x.truth)}${x.proof?.some((p) => /^#\d+$/.test(p)) ? ` <span class="hint">Message ${x.proof.filter((p) => /^#\d+$/.test(p)).map((p) => p.slice(1)).join(", ")}</span>` : ""}</p></div>`).join("")}
      <div class="dialog-actions">
        ${first >= 0 && chat.messages.at(-1) === m ? `<button class="btn btn-ghost" type="button" id="fx-first">Use the first version</button>` : ""}
        <button class="btn btn-primary" type="button" data-close>Keep the fix</button>
      </div></div>`);
    $("[data-close]", dlg).addEventListener("click", () => dlg.close());
    $("#fx-first", dlg)?.addEventListener("click", async () => {
      dlg.close();
      if (busy) return;
      m.swipeIndex = first;
      await persist(); paintLog({ scroll: false });
    });
  }

  // ---------- Character check ----------
  async function runCheck(m, { quiet = false } = {}) {
    if (checking.has(m.id)) return;
    const speaker = speakerOf(m);
    const i = chat.messages.indexOf(m);
    const si = m.swipeIndex ?? 0;
    checking.add(m.id);
    setActivity(`check-${m.id}`, "Checking character…");
    paintLog({ scroll: false });
    try {
      const slice = buildAntiDriftContextSlice(chat, speaker, {
        settings, persona: persona(), history: chat.messages.slice(0, i), mode: "helper",
      });
      const result = await checkCharacter({
        bot: speaker, model: utilityModel(), names: namesFor(speaker),
        reply: applyMacros(stripBond(currentText(m)), namesFor(speaker)),
        context: transcript(chat.messages.slice(Math.max(0, i - 4), i), nameOf, namesFor(speaker)),
        worldStateXml: slice.worldStateXml,
        voiceAnchorXml: slice.voiceAnchorXml,
        // What the reply talks about, looked up in the whole story and in memory.
        story: wholeStory(stripBond(currentText(m))),
        told: recallFor(chat, { query: stripBond(currentText(m)), nameOf, textOf: (x) => stripBond(currentText(x)), start: Math.max(0, i - 4), limit: 5, clipTo: 320 }).map((r) => `- ${r.label}: ${r.text}`).join("\n"),
        memories: slice.antiDrift ? [...slice.pinnedNodes, ...recallMemoryBank(slice.sessionMemory, stripBond(currentText(m)), { limit: 20, pinned: false })] : [],
      });
      m.meta[si] = { ...m.meta[si], check: { ...result, at: now() } };
      await persist();
      if (!quiet) {
        if (result.ok) toast(`${speaker.name} stays in character here.`, "ok");
        else showCheck(m);
      }
    } catch (err) {
      if (!quiet) toast(`Could not check. ${err.message}`, "error");
    } finally {
      checking.delete(m.id);
      setActivity(`check-${m.id}`, null);
      paintLog({ scroll: false });
    }
  }

  function showCheck(m) {
    const c = m.meta?.[m.swipeIndex ?? 0]?.check;
    if (!c) return;
    const speaker = speakerOf(m);
    const isLast = chat.messages.at(-1) === m;
    const dlg = openDialog(`<div class="dialog-body">
      <h2>Out of character?</h2>
      <p class="hint">What the check found in this reply from ${esc(speaker.name)}. It can be wrong; you decide.</p>
      <ul class="issue-list">${c.issues.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      ${c.fix ? `<p><strong>Suggested fix:</strong> ${esc(c.fix)}</p>` : ""}
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" data-close>Keep it</button>
        ${isLast ? `<button class="btn btn-primary" type="button" id="redo">Write a new version with the fix</button>` : ""}
      </div></div>`);
    $("[data-close]", dlg).addEventListener("click", () => dlg.close());
    $("#redo", dlg)?.addEventListener("click", () => {
      dlg.close();
      generate("swipe", { note: `Stay true to ${speaker.name}'s character. Avoid these problems from the last attempt: ${c.issues.join("; ")}. ${c.fix}` });
    });
  }

  // ---------- Choices ----------
  // After each reply the bot offers a few options for your next move, as
  // buttons under it. A few tokens a reply; you can always type instead.
  async function toggleChoices() {
    if (chat.choices) delete chat.choices; else chat.choices = true;
    await persist();
    paintLog({ scroll: false });
    toast(chat.choices
      ? `Choices on. From the next reply, ${bot.name} offers a few options for what you do next. Tap one, or type your own.`
      : "Choices off.");
  }

  // ---------- Chat mode (in-scene dialogue only) ----------
  // Switches between Story mode (full narrative prose & plot) and Chat mode
  // (pure spoken dialogue in the current scene, shown as bubbles without
  // narration). Kept per chat; branches keep it; switchable anytime.
  async function setChatMode(on, { silent = false } = {}) {
    const currentlyOn = isTextingMode();
    const hiddenNarration = document.documentElement.dataset.chatNarration === "hide";
    if (on === currentlyOn && (on || !hiddenNarration)) return;
    const place = capturePlace();
    scroller.setPlace(place);
    if (on) chat.texting = true;
    else delete chat.texting;
    await persist();
    if (gone()) return;
    // If global Layout was locked to Messages or Narration was hidden, restore both so Story mode shows full narration.
    if (!on && document.documentElement.dataset.chatLayout === "messages") {
      try { localStorage.removeItem("chatLayout"); } catch {}
      delete document.documentElement.dataset.chatLayout;
    }
    if (!on && document.documentElement.dataset.chatNarration === "hide") {
      try { localStorage.removeItem("chatNarration"); } catch {}
      delete document.documentElement.dataset.chatNarration;
    }
    paintHeader();
    paintLog({ scroll: false });
    scroller.takeAttrRecords();
    restorePlace(place);
    if (!silent) {
      toast(on
        ? `Chat mode on. ${bot.name} replies in dialogue only inside this scene. Switch back to Story anytime.`
        : "Story mode on. Replies include full narration and plot prose again.");
    }
  }
  const toggleTexting = () => setChatMode(!isTextingMode());
  $("#mode-switch", main).addEventListener("click", (e) => {
    const b = e.target.closest("[data-mode]");
    if (!b) return;
    setChatMode(b.dataset.mode === "chat");
  });

  // ---------- Author's note ----------
  // A lasting instruction for this chat, sent with every reply until removed.
  // The pill above the message box shows it is on and opens it.
  const clipText = (t, n) => { const x = String(t).replace(/\s+/g, " ").trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
  const notePill = $("#note-pill", main);
  function paintNotePill() {
    const t = chat.authorNote?.trim();
    notePill.hidden = !t;
    if (!t) return;
    notePill.innerHTML = `<span class="note-pill-label">Author's note</span> <span class="note-pill-text">${esc(clipText(t, 80))}</span>`;
    notePill.title = `Author's note, sent with every reply: ${t}`;
  }
  notePill.addEventListener("click", () => openAuthorNote());
  paintNotePill();
  function openAuthorNote() {
    const dlg = openDialog(`<form method="dialog" class="dialog-body">
      <h2>Author's note</h2>
      <p class="hint">A lasting instruction for this chat, sent with every reply until you remove it. For one reply only, use Direct the next reply (Alt+D) instead.</p>
      <div class="field"><label for="an-text">Note</label>
        <textarea id="an-text" class="tall" placeholder="e.g. Slow burn: no romance before chapter 5. Keep replies under 200 words. Write in past tense.">${esc(chat.authorNote ?? "")}</textarea></div>
      <div class="dialog-actions">
        ${chat.authorNote?.trim() ? `<button class="btn btn-ghost push" value="remove" formnovalidate>Remove</button>` : ""}
        <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
        <button class="btn btn-primary" value="ok">Save</button>
      </div></form>`, {
      onClose: async (v) => {
        if (v !== "ok" && v !== "remove") return;
        const text = v === "remove" ? "" : $("#an-text", dlg).value.trim();
        if (text === (chat.authorNote ?? "").trim()) return;
        if (text) chat.authorNote = text; else delete chat.authorNote;
        await persist();
        paintNotePill();
        toast(text ? "Author's note saved. Every reply follows it." : "Author's note removed.");
      },
    });
    const ta = $("#an-text", dlg);
    autosize(ta);
    ta.focus();
  }

  // ---------- Phrases to avoid ----------
  // Rewrites only the sentences with a listed phrase, as a new version of
  // the reply; the old version stays one swipe back.
  async function fixAvoided(m) {
    if (busy) return;
    const idx = m.swipeIndex ?? 0;
    const text = stripBond(currentText(m));
    const phrases = avoidedIn(text, settings);
    if (!phrases.length) return;
    const ok = await confirmDialog({
      title: "Rewrite the overused phrases?",
      body: `Found: ${phrases.join(", ")}. Only those sentences are rewritten, as a new version of this reply. The current version stays one swipe back. One request.`,
      confirm: "Rewrite",
    });
    if (!ok) return;
    const speaker = speakerOf(m);
    setActivity(`avoid-${m.id}`, "Rewriting overused phrases");
    try {
      const fresh = (await rewriteAvoiding({ bot: speaker, model: chat.model, text, phrases })).trim();
      if (!fresh) throw new Error("The model returned nothing.");
      if (!m.swipes) { m.swipes = [currentText(m)]; m.meta = [{}]; delete m.content; }
      const { check, fixed, usage, reasoning, ...keep } = m.meta?.[idx] ?? {};
      m.swipes.push(fresh);
      m.meta = m.meta ?? [];
      while (m.meta.length < m.swipes.length - 1) m.meta.push({});
      m.meta.push({ ...keep, rewrote: phrases });
      m.swipeIndex = m.swipes.length - 1;
      await persist();
      paintLog({ scroll: false });
      const left = avoidedIn(fresh, settings);
      toast(left.length ? `Rewritten, but ${left.join(", ")} is still there. Try again or edit it.` : "Rewritten. Swipe back for the old version.");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setActivity(`avoid-${m.id}`, null);
    }
  }

  // ---------- Rewind ----------
  // Deletes everything after message i. Memory and the scene would still
  // describe what was removed, so the dialog offers to rebuild them.
  function askRewind(later) {
    const stale = !!(hasWorldState(chat.session_memory) || chat.memory?.text || chat.memory?.facts || liveChapters(chat).length || chat.scene?.text);
    if (settings.confirm?.enabled === false) return Promise.resolve({ ok: true, refresh: stale });
    return new Promise((resolve) => {
      const dlg = openDialog(`
        <form method="dialog" class="dialog-body">
          <h2>Rewind to this message?</h2>
          <p>The ${later} message${later === 1 ? "" : "s"} after it will be deleted, and the chat continues from here. You can undo right after.</p>
          ${stale ? `<label class="check"><input type="checkbox" id="rw-refresh" checked>
            <span>Update memory and the scene to match<small>They may describe events that are being removed. Uses one or two requests.</small></span></label>` : ""}
          <div class="dialog-actions">
            <button class="btn btn-ghost" value="cancel">Cancel</button>
            <button class="btn btn-danger" value="ok" autofocus>Rewind</button>
          </div>
        </form>`, { onClose: (v) => resolve({ ok: v === "ok", refresh: !!$("#rw-refresh", dlg)?.checked }) });
    });
  }

  async function rewindTo(i) {
    if (busy) return;
    const upTo = i + 1;
    const later = chat.messages.length - upTo;
    if (later < 1) return;
    const { ok, refresh } = await askRewind(later);
    if (!ok || busy) return;
    const saved = {
      removed: chat.messages.slice(upTo),
      memory: structuredClone(chat.memory ?? null),
      session_memory: structuredClone(chat.session_memory ?? null),
      chapters: structuredClone(chat.chapters ?? []),
      scene: structuredClone(chat.scene ?? null),
      pending: structuredClone(chat.pendingMilestones ?? {}),
      kept: chat.memoryKept,
      story: chat.story,
    };
    chat.messages = chat.messages.slice(0, upTo);
    if (chat.memoryKept?.length) chat.memoryKept = trimKept(chat, upTo);
    if (chat.story) chat.story = trimStory(chat.story, upTo);
    chat.pendingMilestones = {};
    pendingError = null;
    // Chapters past the cut go; facts go back to how they stood after the
    // last chapter that stays; Anti-Drift last_synced_message_index clamps to upTo.
    const trimmed = trimMemory(chat, upTo);
    const memoryStale = trimmed.changed;
    chat.chapters = trimmed.chapters;
    chat.memory = trimmed.memory;
    if (trimmed.session_memory) chat.session_memory = trimmed.session_memory;
    await persist();
    paintLog();
    toast(`Rewound. ${later} message${later === 1 ? "" : "s"} removed.`, "info", {
      action: "Undo",
      onAction: async () => {
        chat.messages = [...chat.messages, ...saved.removed];
        chat.memory = saved.memory;
        chat.session_memory = saved.session_memory;
        chat.memoryKept = saved.kept;
        chat.story = saved.story;
        chat.chapters = saved.chapters;
        chat.scene = saved.scene;
        chat.pendingMilestones = saved.pending;
        await persist(); paintLog(); paintHeader();
      },
    });
    if (refresh) {
      if (chat.session_memory?.anti_drift_enabled && (trimmed.sessionMemoryStale || hasWorldState(chat.session_memory))) {
        syncLedger({ quiet: true, force: true });
      } else if (memoryStale) {
        updateMemory({ quiet: true });
      }
      if (chat.scene?.text) { chat.scene = { ...chat.scene, text: "" }; refreshScene({ quiet: true }); }
    }
  }

  // ---------- Activity ----------
  // One line under the message box says what is happening in the
  // background, so nothing works silently.
  const activity = new Map();
  function setActivity(key, label) {
    if (label) activity.set(key, label); else activity.delete(key);
    const el = $("#activity", main);
    if (!el) return;
    const items = [...new Set(activity.values())];
    el.hidden = !items.length;
    el.innerHTML = items.length ? `<span class="moon-phase" aria-hidden="true"></span>${esc(items.join(" · "))}` : "";
    $("#composer-hint", main).hidden = items.length > 0;
  }

  const sumUsage = (a, b) => (a || b ? {
    prompt_tokens: (a?.prompt_tokens ?? 0) + (b?.prompt_tokens ?? 0),
    completion_tokens: (a?.completion_tokens ?? 0) + (b?.completion_tokens ?? 0),
  } : undefined);

  // ---------- Model ----------
  // The model for this chat: its own override, else the bot's, else the connection's.
  const currentModel = () => chat.model || bot.model || activeConn?.model || "no model set";
  let modelList = null;
  function recentModels() { try { return JSON.parse(localStorage.getItem("recentModels") || "[]"); } catch { return []; } }
  function rememberModel(name) {
    try { localStorage.setItem("recentModels", JSON.stringify([name, ...recentModels().filter((m) => m !== name)].slice(0, 5))); } catch {}
  }
  async function setChatModel(name) {
    chat.model = name || null;
    if (name) rememberModel(name);
    await persist(); paintHeader();
    toast(name ? `This chat now uses ${name}.` : `Back to the default model (${currentModel()}).`, "ok");
  }
  async function openModelMenu(anchor) {
    if (!activeConn) { toast("Set up a connection first.", "error", { action: "Open", onAction: () => { location.hash = "#/connection"; } }); return; }
    if (!modelList) {
      anchor.classList.add("is-loading");
      try { modelList = await listModels(activeConn); } catch { modelList = []; }
      anchor.classList.remove("is-loading");
    }
    const def = bot.model || activeConn.model || "";
    const inUse = currentModel();
    const pick = (name) => ({ label: name, hint: name === inUse ? "In use" : "", onSelect: () => setChatModel(name === def ? null : name) });
    const recent = recentModels().filter((m) => m !== def);
    openMenu(anchor, [
      { label: `Default: ${def || "none set"}`, hint: chat.model ? "From the bot or the connection" : "In use", onSelect: () => setChatModel(null) },
      ...(recent.length ? ["-", ...recent.map(pick)] : []),
      ...(modelList.length ? ["-", ...modelList.filter((m) => m !== def && !recent.includes(m)).slice(0, 40).map(pick)] : []),
      "-",
      { label: "Type a model name…", hint: modelList.length ? "" : "The model list could not be loaded", onSelect: async () => {
        const name = await promptDialog({ title: "Model for this chat", label: "Model name", value: chat.model ?? "", confirm: "Use" });
        if (name) setChatModel(name);
      } },
    ]);
  }

  function paintModelChip() {
    const chip = $("#model-chip", main);
    chip.innerHTML = `<span class="model-name">${esc(currentModel())}</span>${icon("left", "chev")}`;
    chip.classList.toggle("is-custom", !!chat.model);
    chip.setAttribute("aria-label", `Model: ${currentModel()}${chat.model ? ", chosen for this chat" : ""}. Change it.`);
    chip.title = chat.model ? "Model chosen for this chat. Click to change." : "Model for this chat. Click to change.";
  }

  // ---------- Usage in this chat ----------
  function openChatUsage() {
    let prompt = 0; let completion = 0; let cached = 0; let counted = 0; let missing = 0;
    for (const m of chat.messages) {
      if (m.role !== "assistant") continue;
      for (const meta of m.meta ?? []) {
        if (meta?.greeting) continue;
        if (meta?.usage) { prompt += meta.usage.prompt_tokens ?? 0; completion += meta.usage.completion_tokens ?? 0; cached += cachedTokens(meta.usage); counted++; }
        else missing++;
      }
    }
    openDialog(`<div class="dialog-body">
      <h2>Usage in this chat</h2>
      <div class="usage-tiles">
        <div class="usage-tile"><span class="k">Sent to the model</span><span class="v">${prompt.toLocaleString()}</span><span class="s">input tokens</span></div>
        <div class="usage-tile"><span class="k">Written by the model</span><span class="v">${completion.toLocaleString()}</span><span class="s">output tokens</span></div>
        ${cached ? `<div class="usage-tile"><span class="k">Reused from cache</span><span class="v">${Math.round((cached / Math.max(1, prompt)) * 100)}%</span><span class="s">${cached.toLocaleString()} input tokens</span></div>` : ""}
      </div>
      <p class="hint">Counted from ${counted} repl${counted === 1 ? "y" : "ies"}, every version included.${missing ? ` ${missing} had no count from your provider and are left out.` : ""}
        Extra tasks like memory and ideas are not included here. See all usage in <a href="#/settings">Settings</a>.</p>
      <form method="dialog" class="dialog-actions"><button class="btn btn-primary">Close</button></form>
    </div>`);
  }

  // ---------- Journal ----------
  // The bot's private diary about you, one entry per stretch of chat.
  const journalFrom = () => chat.journal.at(-1)?.upTo ?? 0;
  async function writeJournal({ quiet = false } = {}) {
    const from = Math.min(journalFrom(), chat.messages.length);
    if (chat.messages.length - from < 2) { if (!quiet) toast("Not much has happened since the last entry."); return false; }
    setActivity("journal", `${bot.name} is writing in their journal…`);
    try {
      const slice = buildAntiDriftContextSlice(chat, bot, { settings, persona: persona(), mode: "helper" });
      const journalMsgs = slice.antiDrift
        ? chat.messages.slice(Math.max(from, chat.messages.length - Math.max(slice.slidingSize, 12)))
        : chat.messages.slice(Math.max(from, chat.messages.length - 40));
      const text = await journalEntry({
        bot, model: chat.model, names: namesFor(), previous: chat.journal.at(-1)?.text ?? "",
        worldStateXml: slice.worldStateXml, voiceAnchorXml: slice.voiceAnchorXml, characterMindXml: slice.characterMindXml,
        lines: transcript(journalMsgs, nameOf, namesFor()),
      });
      if (!text) throw new Error("The model sent back an empty entry.");
      chat.journal.push({ id: uid(), at: now(), text, upTo: chat.messages.length });
      await persist();
      return true;
    } catch (err) {
      if (!quiet) toast(`No journal entry. ${err.message}`, "error");
      return false;
    } finally {
      setActivity("journal", null);
    }
  }

  // After leaving the chat the page is gone, so this saves straight to the
  // stored chat (read fresh, in case it changed or was deleted meanwhile).
  async function journalInBackground() {
    try {
      const upTo = chat.messages.length;
      const slice = buildAntiDriftContextSlice(chat, bot, { settings, persona: persona(), mode: "helper" });
      const journalMsgs = slice.antiDrift
        ? chat.messages.slice(Math.max(journalFrom(), upTo - Math.max(slice.slidingSize, 12)))
        : chat.messages.slice(Math.max(journalFrom(), upTo - 40));
      const text = await journalEntry({
        bot, model: chat.model, names: namesFor(), previous: chat.journal.at(-1)?.text ?? "",
        worldStateXml: slice.worldStateXml, voiceAnchorXml: slice.voiceAnchorXml, characterMindXml: slice.characterMindXml,
        lines: transcript(journalMsgs, nameOf, namesFor()),
      });
      const fresh = text && await chats.get(chat.id);
      if (!fresh) return;
      fresh.journal = [...(fresh.journal ?? []), { id: uid(), at: now(), text, upTo }];
      await chats.save(fresh);
      toast(`${bot.name} wrote in their journal. Read it from the chat's ⋯ menu.`);
    } catch { /* a missed entry is not worth an error message */ }
  }

  function openJournal() {
    const paint = (dlg) => {
      $("#jr-list", dlg).innerHTML = chat.journal.length
        ? [...chat.journal].reverse().map((e) => `<article class="journal-entry">
            <header><time datetime="${new Date(e.at).toISOString()}">${new Date(e.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</time>
              <button class="link-btn" type="button" data-del="${e.id}">Delete</button></header>
            <div class="prose">${renderMarkdown(e.text)}</div></article>`).join("")
        : `<p class="note">${icon("info")}<span>No entries yet. ${esc(bot.name)} writes one when you leave after ${settings.journal?.every ?? 12} or more new messages, or press Write an entry now.</span></p>`;
    };
    const dlg = openDialog(`<div class="dialog-body">
      <h2>${esc(bot.name)}'s journal</h2>
      <p class="hint">What ${esc(bot.name)} writes privately about this chat, in their own voice. The model does not see these entries in the chat.</p>
      <div id="jr-list" class="journal-list"></div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" data-close>Close</button>
        <button class="btn btn-primary" type="button" id="jr-write">Write an entry now</button>
      </div></div>`, { wide: true });
    paint(dlg);
    $("[data-close]", dlg).addEventListener("click", () => dlg.close());
    $("#jr-write", dlg).addEventListener("click", async (e) => {
      const b = e.currentTarget;
      b.classList.add("is-loading"); b.setAttribute("aria-busy", "true");
      if (await writeJournal()) paint(dlg);
      b.classList.remove("is-loading"); b.removeAttribute("aria-busy");
    });
    dlg.addEventListener("click", async (e) => {
      const del = e.target.closest("[data-del]");
      if (!del) return;
      if (!(await askFirst({ title: "Delete this journal entry?", confirm: "Delete", danger: true }))) return;
      chat.journal = chat.journal.filter((x) => x.id !== del.dataset.del);
      await persist(); paint(dlg);
    });
  }

  // ---------- Swipe between versions (touch) ----------
  // The reply follows the finger. Where there is another version (or a new one
  // to write) it moves freely up to a point; past the first or last version it
  // stretches and pulls back like a rubber band. A quick flick counts as much as
  // a long drag, and a release springs back from wherever it is, even mid-way.
  let swipe = null;
  const SWIPE_DIST = 72, FLICK_SPEED = .45, FLICK_MIN = 24;
  logInner.addEventListener("touchstart", (e) => {
    const art = e.target.closest(".msg.assistant");
    if (!art || busy || e.touches.length > 1 || e.target.closest("button, a, textarea, details")) return;
    const m = chat.messages.find((x) => x.id === art.dataset.id);
    if (!m?.swipes) return;
    art.getAnimations?.().forEach((a) => a.cancel());
    const t = e.touches[0];
    swipe = { art, m, x: t.clientX, y: t.clientY, dx: 0, shown: 0, axis: null, trail: [{ x: t.clientX, at: e.timeStamp }] };
  }, { passive: true });
  const canGo = (m, dir) => {
    const idx = m.swipeIndex ?? 0;
    if (dir > 0) return idx > 0;
    return idx < m.swipes.length - 1 || chat.messages.at(-1) === m;
  };
  logInner.addEventListener("touchmove", (e) => {
    if (!swipe) return;
    const t = e.touches[0];
    const dx = t.clientX - swipe.x;
    const dy = t.clientY - swipe.y;
    if (!swipe.axis && Math.hypot(dx, dy) > 10) swipe.axis = Math.abs(dx) > Math.abs(dy) * 1.5 ? "x" : "y";
    if (swipe.axis !== "x") return;
    swipe.dx = dx;
    swipe.trail.push({ x: t.clientX, at: e.timeStamp });
    if (swipe.trail.length > 6) swipe.trail.shift();
    // Free travel at half speed toward a version that exists; resistance past
    // that point, and from the start toward an edge with nothing beyond it.
    const free = canGo(swipe.m, Math.sign(dx));
    const half = dx / 2;
    swipe.shown = free
      ? (Math.abs(half) <= 56 ? half : Math.sign(dx) * (56 + rubberband(Math.abs(half) - 56, 40)))
      : rubberband(dx, 44);
    swipe.art.style.transform = `translateX(${swipe.shown}px)`;
  }, { passive: true });
  const endSwipe = async () => {
    if (!swipe) return;
    const { art, m, dx, axis, shown, trail } = swipe;
    swipe = null;
    art.style.transform = "";
    const first = trail[0], last = trail.at(-1);
    const speed = last && first && last.at > first.at ? (last.x - first.x) / (last.at - first.at) : 0;
    const dir = dx > 0 ? 1 : -1;
    const flick = Math.abs(speed) >= FLICK_SPEED && Math.abs(dx) >= FLICK_MIN && Math.sign(speed) === dir;
    const go = axis === "x" && !busy && (Math.abs(dx) >= SWIPE_DIST || flick) && canGo(m, dir);
    if (!go) { settle(art, shown); return; }
    const idx = m.swipeIndex ?? 0;
    const out = flingOut(art, shown, dir);
    if (out) await out.finished.catch(() => {});
    if (dir > 0) m.swipeIndex = idx - 1;
    else if (idx < m.swipes.length - 1) m.swipeIndex = idx + 1;
    else { out?.cancel(); generate("swipe"); return; }
    await persist(); paintLog({ scroll: false });
    out?.cancel();
    const fresh = logInner.querySelector(`.msg[data-id="${CSS.escape(m.id)}"]`);
    animate(fresh, [{ transform: `translateX(${-dir * 36}px)`, opacity: 0 }, { transform: "translateX(0)", opacity: 1 }], { duration: 300, easing: spring() });
  };
  logInner.addEventListener("touchend", endSwipe);
  logInner.addEventListener("touchcancel", endSwipe);

  // ---------- Branches ----------
  async function branchFrom(i) {
    if (busy) return;
    const upTo = i + 1;
    const suggested = nextBranchTitle(chat.title, list);
    const chosenTitle = await new Promise((resolve) => {
      const dlg = openDialog(`
        <form method="dialog" class="dialog-body">
          <h2>Branch from message ${upTo}</h2>
          <p class="hint">A new timeline starts with the first ${upTo} message${upTo === 1 ? "" : "s"} of “${esc(chat.title)}”. The original chat stays unchanged.</p>
          <div class="field">
            <label for="br-title">Branch name</label>
            <input type="text" id="br-title" value="${esc(suggested)}" maxlength="80" autocomplete="off">
          </div>
          <div class="dialog-actions">
            <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
            <button class="btn btn-primary" value="ok">Create branch</button>
          </div>
        </form>`, {
        onClose: (v) => resolve(v === "ok" ? ($("#br-title", dlg).value.trim() || suggested) : null),
      });
      const field = $("#br-title", dlg);
      field.focus();
      field.select();
      field.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); dlg.close("ok"); }
      });
    });
    if (!chosenTitle || busy) return;
    const copy = {
      ...structuredClone(chat),
      id: uid(),
      title: chosenTitle,
      messages: structuredClone(chat.messages.slice(0, upTo)),
      // Memory of later messages would leak events that have not happened here.
      ...(({ chapters, memory, session_memory }) => ({
        chapters: structuredClone(chapters),
        memory: structuredClone(memory),
        ...(session_memory ? { session_memory: structuredClone(session_memory) } : {}),
      }))(trimMemory(chat, upTo)),
      ...(chat.story ? { story: structuredClone(trimStory(chat.story, upTo)) } : {}),
      branchOf: { chatId: chat.id, messageId: chat.messages[i].id },
      warnedTrim: false,
      createdAt: now(),
    };
    await chats.save(copy);
    toast(`Created branch “${copy.title}” at message ${upTo}.`, "ok");
    location.hash = `#/chat/${bot.id}/${copy.id}`;
  }

  // ---------- Scene tracker ----------
  // Where everyone is and what they have on them, right now. Updated after
  // each reply when switched on, and sent with every reply.
  async function refreshScene({ quiet = false } = {}) {
    if (sceneBusy || !chat.messages.length) return false;
    sceneBusy = true;
    setActivity("scene", "Updating the scene…");
    paintHeader();
    try {
      const slice = buildAntiDriftContextSlice(chat, bot, { settings, persona: persona(), mode: "helper" });
      const sceneMsgs = slice.antiDrift
        ? slice.recentMessages.slice(chat.scene?.text ? -4 : -slice.slidingSize)
        : chat.messages.slice(chat.scene?.text ? -2 : -12);
      const text = await updateScene({
        bot, model: utilityModel(), names: namesFor(), previous: chat.scene?.text ?? "",
        worldStateXml: slice.worldStateXml, extra: bot.trackerLines ?? [],
        lines: transcript(sceneMsgs, nameOf, namesFor()),
      });
      if (!text) throw new Error("The model sent back an empty scene.");
      chat.scene = { auto: chat.scene?.auto ?? false, text, updatedAt: now() };
      await persist();
      if (!quiet) toast("Scene updated.", "ok");
      return true;
    } catch (err) {
      toast(`The scene was not updated. ${err.message}`, "error");
      return false;
    } finally {
      sceneBusy = false;
      setActivity("scene", null);
      paintHeader();
    }
  }

  function openScene() {
    const sc = chat.scene ?? { text: "", auto: false };
    const dlg = openDialog(`
      <form method="dialog" class="dialog-body">
        <h2>Scene tracker</h2>
        <p class="hint">Where everyone is, the time, the mood and what they hold. Sent with every reply. Edit it freely.</p>
        <div class="field">
          <label for="sc-text">Right now <span class="count" id="sc-status"></span></label>
          <textarea id="sc-text" class="tall" placeholder="Location: …&#10;Time: …&#10;Present: …&#10;Mood: …&#10;Appearance: …&#10;Holding: …${(bot.trackerLines ?? []).map((l) => `&#10;${esc(l)}: …`).join("")}">${esc(sc.text ?? "")}</textarea>
        </div>
        <label class="check"><input type="checkbox" id="sc-auto" ${sc.auto ? "checked" : ""}>
          <span>Update after every reply<small>One extra request per reply.</small></span></label>
        <div class="dialog-actions">
          <button class="btn btn-quiet push" type="button" id="sc-now">Update now</button>
          <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
          <button class="btn btn-primary" value="ok">Save</button>
        </div>
      </form>`, {
      wide: true,
      onClose: async (v) => {
        if (v !== "ok") return;
        chat.scene = { ...(chat.scene ?? {}), text: $("#sc-text", dlg).value.trim(), auto: $("#sc-auto", dlg).checked, updatedAt: now() };
        await persist(); paintHeader();
        toast("Scene saved.", "ok");
      },
    });
    const ta = $("#sc-text", dlg);
    autosize(ta);
    const status = () => { $("#sc-status", dlg).textContent = chat.scene?.text ? `updated ${timeAgo(chat.scene.updatedAt)}` : "empty"; };
    status();
    $("#sc-now", dlg).addEventListener("click", async (e) => {
      const b = e.currentTarget;
      chat.scene = { ...(chat.scene ?? { auto: false }), text: ta.value.trim() };
      b.classList.add("is-loading"); b.setAttribute("aria-busy", "true"); ta.readOnly = true;
      if (await refreshScene({ quiet: true })) ta.value = chat.scene.text;
      b.classList.remove("is-loading"); b.removeAttribute("aria-busy"); ta.readOnly = false;
      ta.dispatchEvent(new Event("input"));
      status();
    });
  }

  // ---------- Pinned moments ----------
  function scrollToMessage(id) {
    const at = chat.messages.findIndex((m) => m.id === id);
    if (at >= 0 && at < shownFrom) showEarlier(at - 10);
    const el = $(`[data-id="${CSS.escape(id)}"]`, logInner);
    if (!el) return false;
    cancelSettle();
    scroller.setAnchor({ id, index: at, share: 0 });
    el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    el.classList.remove("flash");
    void el.offsetWidth; // restart the highlight
    el.classList.add("flash");
    return true;
  }

  // The Regenerate menu: another version, with or without the direction, or nudged.
  // Read mode adds moving between versions, since the arrows under the reply are hidden there.
  function regenItems(m, { versions = false } = {}) {
    const count = m.swipes?.length ?? 1;
    const at = (m.swipeIndex ?? 0) + 1;
    const go = async (i) => { m.swipeIndex = i; await persist(); paintLog({ scroll: false }); };
    return [
      { label: "Regenerate", hint: directionOf(m.meta?.[m.swipeIndex ?? 0]) ? "Another version, with the same direction" : "Another version, same instructions", onSelect: () => generate("swipe") },
      ...(directionOf(m.meta?.[m.swipeIndex ?? 0]) ? [{ label: "Regenerate without the direction", hint: "A plain new version", onSelect: () => generate("swipe", { keepDirection: false }) }] : []),
      { label: `Not ${speakerOf(m).name}`, hint: "Say what is off and get a new version", onSelect: () => openNotThem(m) },
      "-",
      ...NUDGES.map((n) => ({ label: n.label, onSelect: () => generate("swipe", { note: n.note }) })),
      ...(versions && count > 1 ? [
        "-",
        { label: "Previous version", hint: `${at} of ${count}`, disabled: at <= 1, onSelect: () => go(at - 2) },
        { label: "Next version", hint: `${at} of ${count}`, disabled: at >= count, onSelect: () => go(at) },
      ] : []),
      ...(versions ? ["-", { label: "Continue this reply", hint: "Write more from where it ends", onSelect: () => generate("continue") }] : []),
    ];
  }
  // Read mode's own Regenerate button, for the last reply.
  $("#read-regen", main).addEventListener("click", (e) => {
    const last = chat.messages.at(-1);
    if (busy) return;
    if (last?.role !== "assistant") { toast("There is no reply to regenerate yet. Send a message first."); return; }
    openMenu(e.currentTarget, regenItems(last, { versions: true }), { align: "end" });
  });

  // ---------- "Not <name>" ----------
  // You say what was off in a reply. What you say is kept on the character that
  // wrote it and sent with every later reply, in every chat (see lessonsFor in
  // prompt.js); the last reply is also written again. The old version stays a
  // swipe back. No extra request is spent on working out the lesson.
  const NOT_THEM = [
    { label: "Too nice", lesson: "Never make {{char}} softer, kinder or more agreeable than the story has earned." },
    { label: "Too harsh", lesson: "Never make {{char}} colder or crueler than the story has earned." },
    { label: "Too open", lesson: "{{char}} does not explain their feelings outright. Let actions and what goes unsaid show them." },
    { label: "Wrong voice", lesson: "Keep to {{char}}'s own way of talking, never a generic one and never {{user}}'s." },
    { label: "Spoke for me", lesson: "Never write what {{user}} says, does, thinks or feels." },
  ];
  function openNotThem(m) {
    const who = speakerOf(m);
    const text = stripBond(currentText(m)).trim();
    if (!who || !text || !botById.has(who.id)) return;
    const isLast = chat.messages.at(-1) === m;
    const name = esc(who.name);
    const where = who.id === bot.id ? "" : ` in a chat with ${name}`; // Memory shows this chat's own bot
    const dlg = openDialog(`<form method="dialog" class="dialog-body">
      <h2>Not ${name}?</h2>
      <fieldset class="field">
        <legend class="field-label">What was off?</legend>
        <div class="chips">${NOT_THEM.map((x, i) => `<button type="button" class="chip" data-off="${i}" aria-pressed="false">${x.label}</button>`).join("")}</div>
      </fieldset>
      <button type="button" class="link-btn" id="not-memory">Wrong memory? Check it against the story</button>
      <div class="field"><label for="not-text">In your own words <span class="count">optional</span></label>
        <textarea id="not-text" rows="2" maxlength="${LESSON_MAX}" placeholder="e.g. ${name} would never apologise first"></textarea></div>
      ${isLast ? `<label class="check"><input type="checkbox" id="not-keep" checked>
        <span>Remember this<small>${name} follows it in every chat. Remove it any time under Memory${where}.</small></span></label>`
        : `<p class="hint">${name} follows this in every chat from the next reply. Remove it any time under Memory${where}.</p>`}
      <div class="dialog-actions">
        <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
        <button class="btn btn-primary" value="ok" id="not-go">${isLast ? "Rewrite" : "Remember"}</button>
      </div></form>`, {
      onClose: async (v) => {
        if (v !== "ok") return;
        const said = picked();
        if (said.length && (!isLast || $("#not-keep", dlg).checked)) await learn(who, said);
        // A rejected reply is no longer an example of the style to aim for.
        if (isLiked(m)) await bots.setLiked(who, who.liked.filter((e) => e.key !== likeKey(m)));
        paintLog({ scroll: false });
        if (!isLast || chat.messages.at(-1) !== m) return;
        await generate("swipe", { correction: { said, rejected: text } });
      },
    });
    const picked = () => [
      ...$$('[data-off][aria-pressed="true"]', dlg).map((b) => NOT_THEM[b.dataset.off].lesson),
      $("#not-text", dlg).value.replace(/\s+/g, " ").trim(),
    ].filter(Boolean);
    // An older reply is not rewritten, so there must be something to remember.
    const sync = () => { $("#not-go", dlg).disabled = !isLast && !picked().length; };
    dlg.addEventListener("click", (e) => {
      const b = e.target.closest("[data-off]");
      if (!b) return;
      b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
      sync();
    });
    $("#not-text", dlg).addEventListener("input", sync);
    $("#not-memory", dlg).addEventListener("click", () => {
      const said = $("#not-text", dlg).value.trim();
      dlg.close("cancel");
      openWrongMemory(m, said);
    });
    sync();
  }

  // ---------- "Wrong memory" ----------
  // The reply got the story wrong. The whole chat (and an exported one, if added) is searched
  // here, the model reads only the matching lines, and what it finds is shown with those lines.
  // Nothing changes until Fix it: then the wrong memory goes, the right one is pinned, the state
  // is brought in line, and the last reply is written again.
  function openWrongMemory(m, said = "") {
    const who = speakerOf(m);
    const rejected = stripBond(currentText(m)).trim();
    const at = chat.messages.indexOf(m);
    if (!who || at < 0) return;
    const isLast = at === chat.messages.length - 1;
    const name = esc(who.name);
    const smart = smartMemory();
    const story = chat.messages.map((x, i) => (x === m || x.error ? null : {
      ref: `#${i + 1}`, at: i + 1, who: x.role === "narrator" || x.role === "chapter" ? "Narrator" : nameOf(x),
      text: applyMacros(stripBond(currentText(x)), namesFor(speakerOf(x) ?? bot)).trim(),
    })).filter((l) => l?.text);
    let file = [], result = null, work = null;
    const fullParts = () => rebuildParts([...file, ...story].map((l) => ({ at: 0, line: l, text: lineText(l) })), { maxMessages: 60 });

    const dlg = openDialog(`<form method="dialog" class="dialog-body">
      <h2>What does ${name} have wrong?</h2>
      <div id="wm-ask" class="mem-fields">
        <div class="field"><label for="wm-text">What is wrong, or what really happened</label>
          <textarea id="wm-text" rows="2" maxlength="400" placeholder="e.g. ${name} already knows about the ring">${esc(said)}</textarea></div>
        <div class="wm-file"><label class="btn btn-sm" for="wm-file">Add an exported chat</label>
          <input type="file" id="wm-file" accept=".json,.txt,.md,application/json,text/plain,text/markdown" class="sr-only">
          <p class="hint" id="wm-file-note">Only needed if it happened in another chat. This one is searched already.</p></div>
      </div>
      <div id="wm-found" class="mem-fields" aria-live="polite" hidden></div>
      <div class="dialog-actions" id="wm-actions"></div>
    </form>`, { wide: true, onClose: () => work?.abort() });
    const claim = () => $("#wm-text", dlg).value.replace(/\s+/g, " ").trim();

    function paintActions() {
      const n = fullParts().length + 1;
      $("#wm-actions", dlg).innerHTML = work
        ? `<button class="btn btn-ghost" value="cancel" formnovalidate>Stop</button><button class="btn btn-primary is-loading" type="button" aria-busy="true" disabled>Checking</button>`
        : result
          ? `<button class="btn btn-quiet push" type="button" data-wm="full">Read the whole story (${n} requests)</button>
             <button class="btn btn-ghost" type="button" data-wm="back">Back</button><button class="btn btn-primary" type="button" data-wm="fix">Fix it</button>`
          : `<button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button><button class="btn btn-primary" type="button" data-wm="check">Check the story</button>`;
    }

    async function look(full) {
      const text = claim();
      if (text.length < 4) { toast("Say what is wrong first."); $("#wm-text", dlg).focus(); return; }
      const stop = work = new AbortController();
      paintActions();
      try {
        let evidence;
        if (full) {
          const refs = new Set(), parts = fullParts();
          for (const [i, part] of parts.entries()) {
            $("#wm-found", dlg).hidden = false;
            $("#wm-found", dlg).innerHTML = `<p class="hint">Reading the story, part ${i + 1} of ${parts.length}…</p>`;
            for (const r of await pickStoryLines({ bot: who, model: utilityModel(), names: namesFor(who), claim: text, lines: part.map((l) => l.text).join("\n\n"), signal: stop.signal })) refs.add(r);
          }
          // The last ones win if there are too many: later lines outrank earlier ones.
          evidence = rebuildParts([...file, ...story].filter((l) => refs.has(l.ref)).slice(-30).map((l) => ({ line: l, text: lineText(l) }))).at(-1)?.map((l) => l.line) ?? [];
        } else {
          // The summary points to lines that say it in other words.
          const points = smart ? storyParts(chat).flatMap((p) => p.points.map((x) => ({ at: x.at, text: x.text }))) : [];
          const named = new Set(findLines(points, text, { limit: 6 }).map((x) => x.at));
          const first = story.filter((l) => named.has(l.at));
          const rest = gatherEvidence([file, story], { claim: text, reply: rejected, maxChars: 11000 - Math.min(5000, first.reduce((n, l) => n + lineText(l).length + 2, 0)) });
          const picked = new Set([...rest, ...first]);
          evidence = [...file, ...story].filter((l) => picked.has(l));
        }
        const sm = normalizeSessionMemory(chat.session_memory, settings);
        // A long list is cut to the ones this could be about.
        const memories = !smart ? [] : activeMemories(sm).length <= 80 ? activeMemories(sm) : recallMemoryBank(sm, `${text}\n${rejected}`, { limit: 60 });
        const answer = evidence.length ? parseMemoryCheck(await checkMemory({
          bot: who, model: readerModel(), names: namesFor(who), claim: text, reply: rejected, memories, story: wholeStory(`${text}\n${rejected}`),
          evidence: evidence.map((l) => lineText(l)).join("\n\n"), signal: stop.signal,
        }), { evidence, memoryIds: memories.map((x) => x.id) }) : { found: false, facts: [], wrongIds: [], note: "" };
        if (stop.signal.aborted || !dlg.open) return;
        result = { ...answer, wrong: memories.filter((x) => answer.wrongIds.includes(x.id)), full };
      } catch (err) {
        if (stop.signal.aborted || !dlg.open) return;
        result = null;
        $("#wm-found", dlg).hidden = true;
        toast(`Could not check the story. ${err.message}`, "error");
      } finally {
        if (work === stop) work = null;
        if (dlg.open) { if (result) paintFound(); paintActions(); }
      }
    }

    function paintFound() {
      // How many of the messages now being sent would be left out.
      const auto = smart ? Math.max(0, chat.messages.length - (normalizeSessionMemory(chat.session_memory, settings).sliding_window_size + 9)) : memoryWindowStart(chat);
      const drop = cutTarget() - Math.max(auto, cutAt(), 0);
      const facts = result.found ? result.facts : [{ text: claim().slice(0, 220), proof: [] }];
      $("#wm-ask", dlg).hidden = true;
      const box = $("#wm-found", dlg);
      box.hidden = false;
      box.innerHTML = `
        <p>${result.found ? esc(result.note || "This is what the story says.") : `No line in the story settles this.${result.note ? ` ${esc(result.note)}` : ""} You can still tell ${name} yourself.`}</p>
        ${facts.map((f, i) => `<div class="field"><label for="wm-fact-${i}">${facts.length > 1 ? `What is true, ${i + 1}` : "What is true"}</label>
          <textarea id="wm-fact-${i}" data-fact="${i}" rows="1" maxlength="220">${esc(f.text)}</textarea>
          ${f.proof.map((p) => `<blockquote class="change-quote"><strong>${esc(p.ref[0] === "F" ? `Added chat, message ${p.ref.slice(1)}` : `Message ${p.ref.slice(1)}`)}${p.who ? `, ${esc(p.who)}` : ""}</strong> ${esc(shortText(p.text, 320))}</blockquote>`).join("")}</div>`).join("")}
        ${result.wrong.length ? `<fieldset class="field"><legend class="field-label">Wrong memories to forget</legend>
          ${result.wrong.map((x) => `<label class="check"><input type="checkbox" data-wrong="${esc(x.id)}" checked><span>${esc(x.text)}</span></label>`).join("")}</fieldset>` : ""}
        ${drop > 0 ? `<label class="check"><input type="checkbox" id="wm-clear">
          <span>Stop sending the recent messages<small>${drop} message${drop === 1 ? "" : "s"} may still carry the mistake. They stay in the chat, but ${name} goes by memory and your last message. You can turn this back.</small></span></label>` : ""}
        <p class="hint">${smart ? `Fix it uses ${isLast ? "two more requests: one to correct the memory and one to rewrite the reply" : "one more request to correct the memory"}.` : `The correction is added to the key facts.${isLast ? " The reply is then written again." : ""}`}</p>`;
      $$("textarea", box).forEach((ta) => autosize(ta));
      $("textarea", box)?.focus({ preventScroll: true });
    }

    // The last message of the person's own: the reply still needs something to answer.
    function cutTarget() {
      const end = isLast ? at : chat.messages.length;
      const i = chat.messages.slice(0, end).findLastIndex((x) => x.role === "user");
      return i >= 0 ? i : Math.max(0, end - 1);
    }

    async function fix() {
      const facts = $$("[data-fact]", dlg).map((ta) => ({ text: ta.value.replace(/\s+/g, " ").trim(), proof: result.found ? result.facts[ta.dataset.fact].proof : [] })).filter((f) => f.text.length >= 6);
      const drop = new Set($$("[data-wrong]:checked", dlg).map((b) => b.dataset.wrong));
      if (!facts.length) { toast("Write what is true first."); return; }
      if (busy) { toast("Wait for the reply to finish first."); return; }
      if (ledgerBusy || memoryBusy) { toast("Memory is already updating. Try again when it is done."); return; }
      const clear = !!$("#wm-clear", dlg)?.checked, cut = chat.messages[cutTarget()]?.id;
      const was = { ...memoryState(), sendFrom: chat.sendFrom ?? null };
      dlg.close();
      memoryEdits++;
      let current = true; // memory covers what would be cut away
      if (smart) {
        const sm = normalizeSessionMemory(chat.session_memory, settings);
        const end = isLast ? at : chat.messages.length;
        const right = facts.map((f) => {
          const known = f.proof.map((p) => p.at).filter(Boolean);
          // Dated by the line that proves it, so a rewind to after that line keeps it.
          return normalizeMemoryItem({ kind: "fact", text: f.text, importance: 5, pinned: true, era: "", created_at_msg: known.length ? Math.max(...known) : end });
        }).filter(Boolean);
        chat.session_memory = { ...sm, memory_bank: [...right, ...sm.memory_bank.map((x) => (drop.has(x.id) ? { ...x, pinned: false, superseded_at_msg: x.created_at_msg } : x))] };
        await persist();
        current = await syncLedger({ quiet: true, force: true, until: Math.max(1, end) });
      } else {
        const lines = facts.map((f) => `- ${f.text}`).join("\n");
        chat.memory = { auto: true, text: "", folded: 0, ...(chat.memory ?? {}), facts: [chat.memory?.facts?.trim(), lines].filter(Boolean).join("\n"), updatedAt: now() };
        await persist();
        if (clear) { await updateMemory({ all: true, quiet: true }); current = coveredUpTo(chat) >= cutTarget() - 1; }
      }
      if (clear && current) chat.sendFrom = cut;
      await persist();
      if (gone()) return;
      paintLog({ scroll: false }); paintHeader();
      const undo = { action: "Undo", timeout: 10000, onAction: async () => { const { sendFrom, ...rest } = was; chat.sendFrom = sendFrom; await restoreMemory(rest); toast("Memory is back as it was.", "ok"); } };
      if (current) toast(clear ? "Memory fixed. The recent messages are no longer sent." : "Memory fixed.", "ok", undo);
      else toast(`The right memory is saved, but the rest could not be updated${clear ? ", so the recent messages are still sent" : ""}.`, "info", undo);
      if (!isLast || chat.messages.at(-1) !== m) return;
      await generate("swipe", { correction: { said: [`It got the story wrong. What is true: ${facts.map((f) => f.text).join(" ")}`], rejected: clear && current ? "" : rejected } });
    }

    dlg.addEventListener("click", (e) => {
      const act = e.target.closest("[data-wm]")?.dataset.wm;
      if (act === "check") look(false);
      else if (act === "full") look(true);
      else if (act === "fix") fix();
      else if (act === "back") { result = null; $("#wm-found", dlg).hidden = true; $("#wm-ask", dlg).hidden = false; paintActions(); $("#wm-text", dlg).focus(); }
    });
    $("#wm-file", dlg).addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const note = $("#wm-file-note", dlg);
      try {
        if (f.size > 12e6) throw new Error("That file is too large. 12 MB is the most.");
        file = parseChatFile(await f.text());
        note.textContent = `Added ${f.name}: ${file.length.toLocaleString()} messages. It is only read for this check, not saved.`;
      } catch (err) { file = []; note.textContent = err.message; }
      e.target.value = "";
      paintActions();
    });
    paintActions();
    autosize($("#wm-text", dlg));
    $("#wm-text", dlg).focus();
  }
  async function learn(who, said) {
    const before = who.lessons ?? [];
    const same = (a, b) => a.toLowerCase() === b.toLowerCase();
    // Said again: it moves to the newest place instead of standing twice.
    const kept = before.filter((x) => !said.some((t) => same(t, x.text)));
    await bots.setLessons(who, [...kept, ...said.map((text) => ({ id: uid(), text, at: now() }))].slice(-LESSONS_KEPT));
    toast(`${who.name} will remember that.`, "ok", {
      action: "Undo", onAction: async () => { await bots.setLessons(who, before); toast("Forgotten."); },
    });
  }

  // ---------- Liked replies ----------
  // Liking a reply saves a copy on the bot that wrote it. Its latest liked
  // replies, from any chat, go into the prompt as examples of the style you want.
  const LIKED_IN_PROMPT = 3;
  const LIKED_KEPT = 30;
  const LESSONS_KEPT = 30;
  const LESSON_MAX = 240;
  const likeKey = (m) => `${m.id}:${m.swipeIndex ?? 0}`;
  function isLiked(m) {
    const who = speakerOf(m);
    return !!who?.liked?.some((e) => e.key === likeKey(m));
  }
  function likedFor(who, exceptMsg = null) {
    return (who?.liked ?? []).filter((e) => !exceptMsg || !e.key.startsWith(`${exceptMsg}:`)).slice(-LIKED_IN_PROMPT).map((e) => e.text);
  }
  async function toggleLike(m) {
    const who = speakerOf(m);
    if (!who || !botById.has(who.id)) return;
    const key = likeKey(m);
    const list = who.liked ?? [];
    const on = !list.some((e) => e.key === key);
    const next = on
      ? [...list, { key, chatId: chat.id, text: stripBond(currentText(m)), at: now() }].slice(-LIKED_KEPT)
      : list.filter((e) => e.key !== key);
    await bots.setLiked(who, next);
    paintLog({ scroll: false });
    toast(on ? `Liked. ${who.name}'s next replies use your latest ${Math.min(next.length, LIKED_IN_PROMPT)} liked repl${Math.min(next.length, LIKED_IN_PROMPT) === 1 ? "y" : "ies"} as a style example.` : "Unliked.");
  }
  function openLiked() {
    const dlg = openDialog(`<div class="dialog-body">
      <h2>Liked replies</h2>
      <p class="hint">Replies you liked, from any chat with ${esc(bot.name)}. The latest ${LIKED_IN_PROMPT} are sent as style examples. Like a reply with the heart under it.</p>
      <div id="liked-list"></div>
      <form method="dialog" class="dialog-actions"><button class="btn btn-primary">Close</button></form>
    </div>`, { wide: true });
    const paint = () => {
      const list = [...(bot.liked ?? [])].reverse();
      $("#liked-list", dlg).innerHTML = list.length ? `<ul class="pin-list">${list.map((e, i) => `
        <li class="pin-row">
          <div class="grow">${i < LIKED_IN_PROMPT ? `<span class="chip">sent</span> ` : ""}<p>${previewHTML(e.text, 220)}</p></div>
          <button class="btn btn-sm btn-quiet" type="button" data-unlike="${esc(e.key)}">Remove</button>
        </li>`).join("")}</ul>`
        : `<p class="note">${icon("info")}<span>Nothing liked yet. Tap the heart under a reply you think is written just right.</span></p>`;
    };
    paint();
    dlg.addEventListener("click", async (e) => {
      const un = e.target.closest("[data-unlike]");
      if (!un) return;
      await bots.setLiked(bot, (bot.liked ?? []).filter((x) => x.key !== un.dataset.unlike));
      paint();
      paintLog({ scroll: false });
    });
  }

  function openPinned() {
    const pins = chat.messages.filter((m) => m.pinned);
    const dlg = openDialog(`<div class="dialog-body">
      <h2>Pinned moments</h2>
      <p class="hint">Pinned messages are always sent to the model, even after they fall out of the context. Pin or unpin from any message.</p>
      ${pins.length ? `<ul class="pin-list">${pins.map((m) => `
        <li class="pin-row">
          <div class="grow"><strong>${esc(nameOf(m))}</strong>
            <p>${previewHTML(stripBond(currentText(m)), 180)}</p></div>
          <button class="btn btn-sm" type="button" data-go="${m.id}">Go to</button>
          <button class="btn btn-sm btn-quiet" type="button" data-unpin="${m.id}">Unpin</button>
        </li>`).join("")}</ul>`
      : `<p class="note">${icon("info")}<span>Nothing pinned yet. Use the pin button on a message that matters, like a promise or a confession.</span></p>`}
      <form method="dialog" class="dialog-actions"><button class="btn btn-primary">Close</button></form>
    </div>`);
    dlg.addEventListener("click", async (e) => {
      const go = e.target.closest("[data-go]");
      const un = e.target.closest("[data-unpin]");
      if (go) { dlg.close(); scrollToMessage(go.dataset.go); }
      if (un) {
        const m = chat.messages.find((x) => x.id === un.dataset.unpin);
        if (m) { m.pinned = false; await persist(); paintLog({ scroll: false }); }
        un.closest("li").remove();
      }
    });
  }

  // ---------- Recap ----------
  const recapCard = $("#recap", main);
  async function showRecap() {
    if (chat.messages.length < 2) { toast("There is not much to recap yet."); return; }
    recapCard.hidden = false;
    const body = $("#recap-body", main);
    body.setAttribute("aria-busy", "true");
    body.innerHTML = '<span class="skeleton skeleton-line"></span><span class="skeleton skeleton-line"></span>';
    try {
      const text = await recap({
        bot, model: utilityModel(), names: namesFor(), memory: wholeStory(),
        worldStateXml: smartMemory() ? buildAntiDriftContextSlice(chat, bot, { settings, persona: persona(), mode: "helper" }).worldStateXml : "",
        lines: transcript(chat.messages.slice(-16), nameOf, namesFor()),
      });
      if (!text) throw new Error("The model sent back an empty recap.");
      body.innerHTML = renderMarkdown(text);
    } catch (err) {
      recapCard.hidden = true;
      toast(`No recap. ${err.message}`, "error");
    } finally {
      body.removeAttribute("aria-busy");
    }
  }
  $("#recap-close", main).addEventListener("click", () => { recapCard.hidden = true; input.focus(); });

  // ---------- Story ----------
  function openStory() {
    const dlg = openDialog(`<div class="dialog-body">
      <h2>Turn this chat into a story</h2>
      <p class="hint">Rewrites the chat as prose, keeping every event and choice. Nothing in the chat changes.</p>
      <div class="form-row">
        <div class="field"><label for="st-range">Which part</label>
          <select id="st-range">
            <option value="20">The last 20 messages</option>
            <option value="50" selected>The last 50 messages</option>
            <option value="all">The whole chat (${chat.messages.length} messages)</option>
          </select></div>
        <div class="field"><label for="st-pov">Told as</label>
          <select id="st-pov">
            <option value="third">Third person</option>
            <option value="char">First person, by ${esc(bot.name)}</option>
          </select></div>
      </div>
      <div id="st-out" class="story-out" hidden></div>
      <div class="dialog-actions">
        <button class="btn btn-quiet push" type="button" id="st-copy" hidden>Copy</button>
        <button class="btn" type="button" id="st-download" hidden>Download</button>
        <button class="btn btn-ghost" type="button" data-close>Close</button>
        <button class="btn btn-primary" type="button" id="st-write">Write the story</button>
      </div>
    </div>`, { wide: true });
    $("[data-close]", dlg).addEventListener("click", () => dlg.close());
    const out = $("#st-out", dlg);
    let story = "";
    const aborter = new AbortController();
    dlg.addEventListener("close", () => aborter.abort());
    $("#st-write", dlg).addEventListener("click", async (e) => {
      const b = e.currentTarget;
      const range = $("#st-range", dlg).value;
      const msgs = range === "all" ? chat.messages : chat.messages.slice(-Number(range));
      b.classList.add("is-loading"); b.setAttribute("aria-busy", "true");
      out.hidden = false;
      out.innerHTML = '<span class="skeleton skeleton-title"></span>' + '<span class="skeleton skeleton-line"></span>'.repeat(5);
      try {
        story = await storyFrom({
          bot, model: chat.model, names: namesFor(), pov: $("#st-pov", dlg).value,
          lines: transcript(msgs, nameOf, namesFor()), signal: aborter.signal,
        });
        if (!story) throw new Error("The model sent back an empty story.");
        out.innerHTML = `<div class="prose">${renderMarkdown(story)}</div>`;
        $("#st-copy", dlg).hidden = false;
        $("#st-download", dlg).hidden = false;
        b.textContent = "Write it again";
      } catch (err) {
        if (err.name === "AbortError") return;
        out.innerHTML = `<p class="note bad">${icon("info")}<span>${esc(err.message)}</span></p>`;
      } finally {
        b.classList.remove("is-loading"); b.removeAttribute("aria-busy");
      }
    });
    $("#st-copy", dlg).addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(story); toast("Story copied."); }
      catch { toast("Could not copy. Your browser blocked clipboard access.", "error"); }
    });
    $("#st-download", dlg).addEventListener("click", () => download(`${slug(bot.name)}-${slug(chat.title)}-story.md`, story, "text/markdown"));
  }

  // ---------- Cast (group scenes) ----------
  // Candidates grouped by series: this bot's own series first, then A to Z,
  // bots with no series last. No headings when nobody has a series.
  function castGroups(list) {
    const groups = seriesGroups(list);
    if (!groups.some((g) => g.key)) return [{ title: "", bots: list }];
    const own = (bot.series ?? "").trim().toLowerCase();
    groups.sort((a, b) => (b.key === own && !!own) - (a.key === own && !!own));
    return groups.map((g) => ({ title: g.key ? (g.key === own ? `From ${g.name}` : g.name) : "No series", bots: g.bots }));
  }

  function openCast() {
    const candidates = allBots.filter((b) => b.id !== bot.id);
    const dlg = openDialog(`
      <form method="dialog" class="dialog-body">
        <h2>Characters in this chat</h2>
        <p class="hint">Add characters to make this a group scene. Each keeps their own bond. Pick who replies next under the message box, or leave it on Auto.</p>
        ${candidates.length ? `<div class="cast-scroll">${castGroups(candidates).map((g) => `
          ${g.title ? `<h3 class="cast-group">${esc(g.title)}</h3>` : ""}
          <div class="pick-list">${g.bots.map((b) => `
          <label class="pick-card">
            <input type="checkbox" value="${b.id}" ${chat.castIds.includes(b.id) ? "checked" : ""}>
            ${avatarHTML(b.avatar, b.name, 36)}
            <span class="grow"><span class="t">${esc(b.name)}</span>${b.tagline ? `<small class="clip">${esc(b.tagline)}</small>` : ""}</span>
          </label>`).join("")}</div>`).join("")}</div>` : `<p class="note">${icon("info")}<span>There are no other bots yet. <a href="#/bot/new">Make one</a> first.</span></p>`}
        <div class="dialog-actions">
          <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
          <button class="btn btn-primary" value="ok" ${candidates.length ? "" : "disabled"}>Save</button>
        </div>
      </form>`, {
      onClose: async (v) => {
        if (v !== "ok") return;
        const before = chat.castIds.length;
        const next = $$('input[type="checkbox"]', dlg).filter((c) => c.checked).map((c) => c.value);
        const leaving = chat.castIds.filter((id) => !next.includes(id)).map((id) => botById.get(id)?.name).filter(Boolean);
        if (leaving.length && !(await askFirst({
          title: `Remove ${leaving.join(" and ")} from this scene?`,
          body: `${leaving.length > 1 ? "They" : leaving[0]} will stop replying here. Messages already written stay in the chat.`,
          confirm: "Remove", danger: true,
        }))) return;
        chat.castIds = next;
        await persist(); paintHeader(); paintLog({ scroll: false });
        if (chat.castIds.length !== before) {
          toast(chat.castIds.length ? `Now a group scene with ${everyone().map((b) => b.name).join(", ")}.` : `Back to just ${bot.name}.`, "ok");
        }
      },
    });
  }

  // ---------- Lore suggestions ----------
  async function openLoreSuggestions() {
    const dlg = openDialog(`<div class="dialog-body">
      <h2>Suggest lore from this chat</h2>
      <p class="hint">The model reads the last 30 messages and proposes entries for lasting facts. Edit or untick any before saving.</p>
      <div id="sugg" aria-busy="true" aria-live="polite">
        <span class="skeleton skeleton-line"></span><span class="skeleton skeleton-line"></span><span class="skeleton skeleton-line"></span>
      </div>
      <div class="dialog-actions" id="sugg-actions">
        <label class="persona-pick push" id="sugg-book-wrap" hidden><span>Save to</span><select id="sugg-book"></select></label>
        <button class="btn btn-ghost" type="button" data-close>Close</button>
        <button class="btn btn-primary" type="button" id="sugg-save" hidden>Save selected</button>
      </div>
    </div>`, { wide: true });
    $("[data-close]", dlg).addEventListener("click", () => dlg.close());
    const box = $("#sugg", dlg);
    const aborter = new AbortController();
    dlg.addEventListener("close", () => aborter.abort());

    let found;
    let books;
    try {
      const [entries, allBooks] = await Promise.all([loreForBot(bot), getLorebooks()]);
      books = allBooks;
      found = await suggestLore({
        bot, model: utilityModel(), names: namesFor(), existing: entries.map((e) => e.title),
        lines: transcript(chat.messages.slice(-30), nameOf, namesFor()), signal: aborter.signal,
      });
    } catch (err) {
      if (err.name === "AbortError") return;
      box.removeAttribute("aria-busy");
      box.innerHTML = `<p class="note bad" role="alert">${icon("info")}<span>${esc(err.message)}</span></p>`;
      return;
    }
    box.removeAttribute("aria-busy");
    if (!found.length) {
      box.innerHTML = `<p class="note">${icon("info")}<span>Nothing new worth saving yet. Try again after more of the story has happened.</span></p>`;
      return;
    }
    $("#sugg-book-wrap", dlg).hidden = false;
    $("#sugg-save", dlg).hidden = false;
    $("[data-close]", dlg).textContent = "Cancel";
    box.innerHTML = `<div class="sugg-list">${found.map((e, i) => `
      <fieldset class="sugg-item">
        <legend class="sr-only">Suggestion ${i + 1}</legend>
        <label class="check"><input type="checkbox" data-pick="${i}" checked><span>Save this entry</span></label>
        <div class="form-row">
          <div class="field"><label for="s-title-${i}">Title</label><input type="text" id="s-title-${i}" value="${esc(e.title)}"></div>
          <div class="field"><label for="s-keys-${i}">Keywords</label><input type="text" id="s-keys-${i}" value="${esc(e.keywords.join(", "))}"></div>
        </div>
        <div class="field"><label for="s-body-${i}">${esc(e.category)}</label><textarea id="s-body-${i}">${esc(e.content)}</textarea></div>
      </fieldset>`).join("")}</div>`;
    $$("textarea", box).forEach(autosize);

    const linked = books.filter((b) => !b.global && bot.lorebookIds?.includes(b.id));
    const rest = books.filter((b) => !linked.includes(b));
    $("#sugg-book", dlg).innerHTML = [
      ...linked.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`),
      `<option value="new">New book: ${esc(bot.name)} lore</option>`,
      ...rest.map((b) => `<option value="${b.id}">${esc(b.name)}${b.global ? " (every bot)" : ""}</option>`),
    ].join("");
    $("#sugg-actions", dlg).hidden = false;

    $("#sugg-save", dlg).addEventListener("click", async (ev) => {
      const picked = $$("[data-pick]", box).filter((c) => c.checked).map((c) => Number(c.dataset.pick));
      if (!picked.length) { toast("Tick at least one entry, or cancel.", "error"); return; }
      ev.currentTarget.classList.add("is-loading");
      let bookId = $("#sugg-book", dlg).value;
      if (bookId === "new") {
        const book = newLorebook({ name: `${bot.name} lore`, description: "Suggested from chats." });
        await saveLorebooks([...(await getLorebooks()), book]);
        bot.lorebookIds = [...(bot.lorebookIds ?? []), book.id];
        await bots.save(bot);
        bookId = book.id;
      }
      for (const i of picked) {
        await lore.save(newLore({
          title: $(`#s-title-${i}`, box).value.trim() || found[i].title,
          category: found[i].category,
          keywords: $(`#s-keys-${i}`, box).value.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean),
          content: $(`#s-body-${i}`, box).value.trim(),
          bookId,
        }));
      }
      dlg.close();
      toast(`Saved ${picked.length} lore ${picked.length === 1 ? "entry" : "entries"}.`, "ok", {
        action: "Open lore", onAction: () => { location.hash = "#/lore"; },
      });
    });
  }

  // ---------- Write my reply (impersonation) ----------
  // The model writes {{user}}'s next message into the box. Nothing is sent
  // until the person reviews it and presses Send.
  let drafting = null;    // AbortController while a draft is being written
  let draftSource = null; // what was in the box before, for Undo and Try again
  const draftBar = $("#draft-bar", main);
  const draftBtn = $("#impersonate", main);

  // The bar above the box after something was written into it for you:
  // a draft, an idea, or a translation. Undo puts back what was there.
  function showDraftBar(text, { tools = true, retry = true } = {}) {
    draftBar.hidden = false;
    $("#draft-status", main).textContent = text;
    $("#draft-retry", main).hidden = !tools || !retry;
    $("#draft-undo", main).hidden = !tools;
  }
  function hideDraftBar() { draftBar.hidden = true; draftSource = null; }

  function setDrafting(on) {
    draftBtn.innerHTML = icon(on ? "stop" : "quill");
    draftBtn.setAttribute("aria-label", on ? "Stop writing" : "Write my reply. Uses what you typed as the idea.");
    draftBtn.classList.toggle("is-active", on);
    input.readOnly = on;
    sendBtn.disabled = on;
  }

  async function impersonate({ retry = false } = {}) {
    if (drafting) { drafting.abort(); return; }
    if (busy) return;
    const conn = await getActiveConnection();
    if (!conn) {
      toast("Set up an API connection first.", "error", { action: "Open", onAction: () => { location.hash = "#/connection"; } });
      return;
    }
    const hint = retry ? draftSource ?? "" : input.value.trim();
    draftSource = hint;
    const who = userName();
    // Reply to whoever spoke last.
    const last = chat.messages.findLast((m) => m.role === "assistant");
    const partner = last ? speakerOf(last) : bot;

    const [freshSettings, preset, loreEntries] = await Promise.all([getSettings(), getActivePreset(), loreForBot(partner)]);
    const hist = withSpeakers(chat.messages);
    const prompt = buildPrompt({
      bot: partner, persona: persona(), preset, settings: freshSettings, loreEntries,
      history: hist, mode: "impersonate", hint,
      ...memoryArgs(hist, freshSettings), scene: chat.scene?.text ?? "", authorNote: chat.authorNote ?? "", cast: group() ? others(partner) : [],
      texting: isTextingMode(), noNarration: isNoNarration(),
    });
    const body = {
      model: chat.model || partner.model || conn.model || undefined,
      messages: prompt.messages,
      stream: freshSettings.gen.stream,
      ...generationParams(freshSettings, partner, preset),
    };

    drafting = new AbortController();
    setDrafting(true);
    showDraftBar(hint ? `Writing “${hint.length > 40 ? hint.slice(0, 40) + "…" : hint}” as ${who}…` : `Writing ${who}'s reply…`, { tools: false });
    input.value = "";
    fitInput();

    let text = "";
    try {
      const res = await chatCompletion(conn, body, {
        signal: drafting.signal, cache: true, purpose: "reply",
        onRetry: ({ attempt, max }) => showDraftBar(`The model is busy. Trying again (${attempt} of ${max})…`, { tools: false }),
        onDelta: (r) => { input.value = sanitizeDashes(cleanImpersonation(r.content, who)); fitInput(); },
      });
      text = sanitizeDashes(cleanImpersonation(res.content, who));
      if (!text) throw new Error("The model sent back an empty draft. Try again, or check the model on the Connection page.");
      window.dispatchEvent(new CustomEvent("api-status", { detail: true }));
    } catch (err) {
      text = sanitizeDashes(input.value.trim());
      if (err.name !== "AbortError") {
        toast(err.message, "error");
        window.dispatchEvent(new CustomEvent("api-status", { detail: false }));
      }
    } finally {
      drafting = null;
      if (!gone()) setDrafting(false);
    }
    if (gone()) return;

    if (text) {
      input.value = text;
      showDraftBar(`Written as ${who}. Edit it if you like, then send.`);
    } else {
      input.value = hint;
      hideDraftBar();
    }
    fitInput();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  draftBtn.addEventListener("click", () => impersonate());

  // ---------- Reply ideas ----------
  const suggestBar = $("#suggest-bar", main);
  const suggestList = $("#suggest-list", main);
  let ideas = [];
  let ideasBusy = null;
  async function showIdeas() {
    if (ideasBusy) return;
    if (busy || drafting) return;
    suggestBar.hidden = false;
    suggestList.setAttribute("aria-busy", "true");
    suggestList.innerHTML = '<span class="skeleton skeleton-chip"></span>'.repeat(3);
    $("#suggest-title", main).textContent = "Thinking of ideas…";
    ideasBusy = new AbortController();
    const last = chat.messages.findLast((m) => m.role === "assistant");
    const partner = last ? speakerOf(last) : bot;
    try {
      const freshSettings = await getSettings();
      const sm = normalizeSessionMemory(chat.session_memory, freshSettings);
      chat.session_memory = sm;
      ideas = await suggestReplies({
        bot: partner, model: chat.model, names: namesFor(partner),
        persona: persona()?.description ?? "", personaObj: persona(),
        chat, settings: freshSettings, sessionMemory: sm, nameOf,
        lines: transcript(chat.messages.slice(-8), nameOf, namesFor(partner)), signal: ideasBusy.signal,
      });
      if (!ideas.length) throw new Error("No ideas came back. Try again.");
      $("#suggest-title", main).textContent = "Ideas";
      suggestList.innerHTML = ideas.map((o, i) => `<button type="button" class="suggest-chip" data-idea="${i}" title="${esc(o.text)}">${esc(o.label)}</button>`).join("");
    } catch (err) {
      if (err.name !== "AbortError") toast(err.message, "error");
      suggestBar.hidden = true;
    } finally {
      suggestList.removeAttribute("aria-busy");
      ideasBusy = null;
    }
  }
  function closeIdeas() { ideasBusy?.abort(); suggestBar.hidden = true; }
  $("#suggest", main).addEventListener("click", () => (suggestBar.hidden ? showIdeas() : closeIdeas()));
  $("#suggest-more", main).addEventListener("click", showIdeas);
  $("#suggest-close", main).addEventListener("click", () => { closeIdeas(); input.focus(); });
  suggestList.addEventListener("click", (e) => {
    const b = e.target.closest("[data-idea]");
    if (!b) return;
    draftSource = input.value;
    input.value = ideas[Number(b.dataset.idea)].text;
    fitInput();
    closeIdeas();
    showDraftBar("Idea added. Edit it if you like, then send.", { retry: false });
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  });

  // ---------- Translate my message ----------
  async function translateOutgoing() {
    const text = input.value.trim();
    if (!text) { toast(`Write your message first, in any language. It will be translated into ${chatLanguage()}.`); input.focus(); return; }
    if (busy || drafting) return;
    const btn = $("#composer-more", main);
    btn.classList.add("is-loading");
    input.readOnly = true;
    try {
      const out = await translate({ text, to: chatLanguage(), bot, model: utilityModel() });
      if (!out) throw new Error("The model sent back an empty translation.");
      draftSource = text;
      input.value = out;
      fitInput();
      showDraftBar(`Translated into ${chatLanguage()}. Check it, then send.`, { retry: false });
    } catch (err) {
      toast(`Could not translate. ${err.message}`, "error");
    } finally {
      btn.classList.remove("is-loading");
      input.readOnly = false;
      input.focus();
    }
  }
  function openCards() {
    openTurningPointDeck({
      formatPrompt: (p) => applyMacros(p, namesFor(bot)),
      onUse: (card) => {
        const prompt = applyMacros(card.prompt, namesFor(bot));
        setDirecting(true);
        directInput.value = prompt;
        directInput.focus();
        directInput.setSelectionRange(directInput.value.length, directInput.value.length);
        toast(`“${card.title}” placed in Direction. Edit it or press Send.`);
      },
      onSendNow: (card) => {
        if (busy) { toast("Wait for the current reply to finish first."); return; }
        const prompt = applyMacros(card.prompt, namesFor(bot));
        toast(`Weaving “${card.title}” into the scene…`);
        generate("new", { note: prompt });
      },
    });
  }

  $("#composer-more", main).addEventListener("click", (e) => openMenu(e.currentTarget, [
    { heading: "Spark the scene" },
    { label: "Draw a Turning Point card", hint: "Draw a story prompt or twist · /card", onSelect: openCards },
    { label: directBar.hidden ? "Direct the next reply" : "Remove the direction", hint: "A hidden note for the next reply only · Alt+D", onSelect: () => setDirecting(directBar.hidden) },
    { label: "Move the plot", hint: "What happens next, from threads already in the story", onSelect: () => surprise("plot") },
    { label: "A lighter moment", hint: "Humour, warmth or comfort that still moves things on", onSelect: () => surprise("light") },
    { label: "Raise the tension", hint: "A confrontation, a hard choice, a lie close to coming out", onSelect: () => surprise("tension") },
    ...(contentLevel(settings, bot) !== "off" ? [{
      label: "Turn up the heat",
      hint: contentLevel(settings, bot) === "explicit" ? "18+: toward sexual tension and sex, from where the story is" : "18+: toward romance and intimacy, kept implied",
      onSelect: () => surprise("heat"),
    }] : []),
    { heading: "Insert beat" },
    { label: "New chapter / time skip", hint: "Mark a scene break · /chapter or /skip", onSelect: () => openChapterDialog() },
    { label: "Narrator / world event", hint: "Describe what happens around you · /narrate", onSelect: () => openNarratorDialog() },
    { label: "Roll dice", hint: "A fair roll the reply has to respect · /roll d20", onSelect: openDice },
    { heading: "Drafting" },
    { label: "Paste from clipboard", hint: "A reply you saved from any chat · /paste", onSelect: pasteFromClipboard },
    ...(narrow.matches ? [{ label: "Ideas for what to say", hint: "Three options for your next move · Alt+S", onSelect: showIdeas }] : []),
    { label: `Translate my message into ${chatLanguage()}`, hint: "Write in any language, check, then send · Alt+T", onSelect: translateOutgoing },
  ], { align: "end" }));
  $("#draft-retry", main).addEventListener("click", () => impersonate({ retry: true }));
  $("#draft-undo", main).addEventListener("click", () => {
    input.value = draftSource ?? "";
    hideDraftBar();
    fitInput();
    input.focus();
  });

  // ---------- Story chapters & narrator beats ----------
  const chapterBreaks = () => chat.messages.filter((m) => m.role === "chapter");

  // Immediately syncs <world_state> on Turn 1 of a new era when a user/narrator message
  // or chapter break introduces a time skip, year change, or location jump instead of waiting 6 replies.
  async function maybeSyncOnTimeSkip(text, { force = false, awaitSync = true } = {}) {
    try {
      const freshSettings = await getSettings();
      if (freshSettings.memory?.enabled === false) return false;
      const sm = normalizeSessionMemory(chat.session_memory, freshSettings);
      chat.session_memory = sm;
      if (!sm.anti_drift_enabled) return false;
      if (!force && !detectTimeSkip(text, sm.world_state?.era_and_place ?? "")) return false;
      const run = syncLedger({ quiet: true, force: true, s: freshSettings });
      return awaitSync ? await run : true;
    } catch {
      return false;
    }
  }

  function openChapterDialog(existing = null) {
    if (busy) return;
    const count = chapterBreaks().length + 1;
    const dlg = openDialog(`
      <form method="dialog" class="dialog-body" id="chapter-form">
        <h2>${existing ? "Edit chapter break" : "New chapter / time skip"}</h2>
        <p class="hint">Marks a fresh chapter or time skip in the story. ${esc(bot.name)} sees it as a scene transition, and you can jump back to it from the ⋯ menu.</p>
        <div class="field">
          <label for="ch-title">Chapter or scene title</label>
          <input type="text" id="ch-title" value="${esc(existing ? existing.title : `Chapter ${count}`)}" placeholder="e.g. Chapter ${count}: The Red Ballroom" maxlength="100" autocomplete="off">
        </div>
        <div class="field">
          <label for="ch-sub">Time skip or setting note <span class="count">Optional</span></label>
          <input type="text" id="ch-sub" value="${esc(existing?.subtitle ?? "")}" placeholder="e.g. Three days later · Rain over Camelot" maxlength="140" autocomplete="off">
        </div>
        ${existing ? "" : `<label class="check"><input type="checkbox" id="ch-reply">
          <span>Let ${esc(bot.name)} open the new scene<small>Leave unticked to write your own opening first.</small></span></label>`}
        <div class="dialog-actions">
          <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
          <button class="btn btn-primary" value="ok">${existing ? "Save" : "Add chapter break"}</button>
        </div>
      </form>`, {
      onClose: async (v) => {
        if (v !== "ok") return;
        const title = $("#ch-title", dlg).value.trim() || `Chapter ${count}`;
        const subtitle = $("#ch-sub", dlg).value.trim();
        if (existing) {
          existing.title = title;
          existing.subtitle = subtitle;
          await persist(); paintLog({ scroll: false });
          toast("Chapter break updated.");
          return;
        }
        chat.messages.push({ id: uid(), role: "chapter", title, subtitle, at: now() });
        await persist(); paintLog();
        const shouldReply = !!$("#ch-reply", dlg)?.checked;
        await maybeSyncOnTimeSkip(`${title} ${subtitle}`, { force: true, awaitSync: shouldReply });
        if (shouldReply) generate("new");
      },
    });
    const field = $("#ch-title", dlg);
    field.focus(); field.select();
  }

  function openNarratorDialog(initial = "") {
    if (busy) return;
    const dlg = openDialog(`
      <form method="dialog" class="dialog-body">
        <h2>Narrator / world event</h2>
        <p class="hint">Drop a third-person world event, arrival or atmosphere beat that is not spoken or done by ${esc(userName())}. You can also type <code>/narrate …</code> in the message box.</p>
        <div class="field">
          <label for="nar-text">What happens in the world</label>
          <textarea id="nar-text" class="tall" placeholder="Outside, the bells begin to toll midnight. A cold wind pushes the tall doors ajar…">${esc(initial)}</textarea>
        </div>
        <label class="check"><input type="checkbox" id="nar-reply" checked>
          <span>Have ${esc(group() ? "the next character" : bot.name)} react to this</span></label>
        <div class="dialog-actions">
          <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
          <button class="btn btn-primary" value="ok">Add to story</button>
        </div>
      </form>`, {
      onClose: async (v) => {
        if (v !== "ok") return;
        const content = $("#nar-text", dlg).value.trim();
        if (!content) return;
        chat.messages.push({ id: uid(), role: "narrator", content, at: now() });
        await persist(); paintLog();
        const shouldReply = !!$("#nar-reply", dlg).checked;
        await maybeSyncOnTimeSkip(content, { awaitSync: shouldReply });
        if (shouldReply) generate("new");
      },
    });
    const ta = $("#nar-text", dlg);
    autosize(ta); ta.focus();
  }

  function openChaptersList() {
    const items = chapterBreaks();
    const dlg = openDialog(`<div class="dialog-body">
      <h2>Chapters in this chat</h2>
      <p class="hint">Jump straight to any chapter break or time skip in this story.</p>
      ${items.length ? `<ul class="list" id="toc-list">${items.map((m, idx) => `
        <li class="list-item">
          <div class="grow">
            <div class="title">${esc(applyMacros(m.title || `Chapter ${idx + 1}`, namesFor(bot)))}</div>
            ${m.subtitle ? `<div class="sub">${esc(applyMacros(m.subtitle, namesFor(bot)))}</div>` : ""}
          </div>
          <span class="sub">${timeAgo(m.at)}</span>
          <button class="btn btn-sm" type="button" data-jump="${m.id}">Jump</button>
        </li>`).join("")}</ul>` : `<p class="hint">No chapter breaks yet. Add one from + → New chapter / time skip, or type <code>/chapter</code>.</p>`}
      <div class="dialog-actions">
        <button class="btn btn-quiet push" type="button" id="toc-add">New chapter</button>
        <button class="btn btn-primary" type="button" id="toc-close">Close</button>
      </div>
    </div>`, { wide: true });
    $("#toc-list", dlg)?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-jump]");
      if (!b) return;
      dlg.close();
      scrollToMessage(b.dataset.jump);
    });
    $("#toc-add", dlg).addEventListener("click", () => { dlg.close(); openChapterDialog(); });
    $("#toc-close", dlg).addEventListener("click", () => dlg.close());
  }

  // ---------- Reply to a message ----------
  // The next message you send quotes this one; the model is told which line
  // you answered.
  let replyTo = null;
  const replyBar = $("#reply-bar", main);
  function setReply(m) {
    const text = stripBond(currentText(m)).replace(/[*_]/g, "").replace(/\s+/g, " ").trim();
    if (!text) return;
    const name = nameOf(m);
    replyTo = { id: m.id, name, text: text.length > 140 ? `${text.slice(0, 140).replace(/\s+\S*$/, "")}…` : text };
    $("#reply-text", main).innerHTML = `Replying to <strong>${esc(name)}</strong>: “${esc(replyTo.text)}”`;
    replyBar.hidden = false;
    input.focus();
  }
  function clearReply() { replyTo = null; replyBar.hidden = true; }
  $("#reply-close", main).addEventListener("click", () => { clearReply(); input.focus(); });

  async function send() {
    if (drafting) return;
    endPace(); // answering now: show the whole reply first
    if (busy) { controller?.abort(); return; }
    const text = input.value.trim();
    if (!text) {
      // Empty send: continue the scene from the current room & <world_state> only.
      const lastRole = chat.messages.at(-1)?.role;
      if (lastRole === "user" || lastRole === "narrator" || lastRole === "chapter" || group() || direction()) generate("new", { continuation: true });
      else input.focus();
      return;
    }
    hideDraftBar();
    closeIdeas();
    // Slash commands for story immersion: /card, /chat, /story, /chapter, /skip, /narrate, /roll, /paste.
    if (/^\/paste\s*$/i.test(text)) {
      input.value = ""; clearDraft(chat.id); fitInput();
      pasteFromClipboard();
      return;
    }
    if (/^\/(card|cards|fate)\s*$/i.test(text)) {
      input.value = ""; clearDraft(chat.id); fitInput();
      openCards();
      return;
    }
    if (/^\/(chat|dialogue)\s*$/i.test(text)) {
      input.value = ""; clearDraft(chat.id); fitInput();
      await setChatMode(true);
      return;
    }
    if (/^\/(story|narrative)\s*$/i.test(text)) {
      input.value = ""; clearDraft(chat.id); fitInput();
      await setChatMode(false);
      return;
    }
    const chapterMatch = text.match(/^\/(chapter|skip)(?:\s+([\s\S]+))?$/i);
    if (chapterMatch) {
      const isSkip = chapterMatch[1].toLowerCase() === "skip";
      const rest = (chapterMatch[2] ?? "").trim();
      input.value = ""; clearDraft(chat.id); fitInput();
      if (!rest) { openChapterDialog(); return; }
      const [first, ...more] = rest.split(/\s*(?:\||—|--)\s*/);
      const title = isSkip ? (more.length ? first : "Time skip") : first;
      const subtitle = isSkip ? (more.length ? more.join(" · ") : first) : more.join(" · ");
      if (!await addMessage({ id: uid(), role: "chapter", title, subtitle, at: now() }, text)) return;
      maybeSyncOnTimeSkip(`${title} ${subtitle}`, { force: true, awaitSync: false });
      toast(isSkip ? "Time skip added. Press Send (empty) to let the bot open the scene, or write yours." : "Chapter break added.");
      return;
    }
    const narrateMatch = text.match(/^\/narrate(?:\s+([\s\S]+))?$/i);
    if (narrateMatch) {
      const rest = (narrateMatch[1] ?? "").trim();
      input.value = ""; clearDraft(chat.id); fitInput();
      if (!rest) { openNarratorDialog(); return; }
      if (!await addMessage({ id: uid(), role: "narrator", content: rest, at: now() }, text)) return;
      await maybeSyncOnTimeSkip(rest, { awaitSync: true });
      generate("new");
      return;
    }
    const roll = text.startsWith("/roll") ? parseRoll(text) : null;
    if (text.startsWith("/roll") && !roll) { toast("Write a roll like /roll d20, /roll 2d6+1 or /roll d100 to open the door.", "error"); return; }
    const answering = replyTo;
    input.value = "";
    clearDraft(chat.id);
    fitInput();
    clearReply();
    const saved = await addMessage(roll
      ? { id: uid(), role: "user", content: rollText(roll), roll, at: now() }
      : { id: uid(), role: "user", content: text, at: now(), ...(answering ? { replyTo: answering } : {}) }, text);
    if (!saved) {
      if (answering) { replyTo = answering; replyBar.hidden = false; }
      return;
    }
    if (!roll) await maybeSyncOnTimeSkip(text, { awaitSync: true });
    generate("new");
  }

  // Adds a message and saves the story. If the browser cannot save it, the message
  // is taken back out and what was typed returns to the box, so no words are lost.
  async function addMessage(message, typed = "") {
    chat.messages.push(message);
    const saved = await persist();
    if (!saved) {
      chat.messages = chat.messages.filter((m) => m !== message);
      if (typed && !input.value) { input.value = typed; saveDraft(chat.id, typed); fitInput(); }
    }
    paintLog();
    return saved;
  }

  // A roll is its own message; the reply that answers it must honour it.
  const addRoll = (roll) => addMessage({ id: uid(), role: "user", content: rollText(roll), roll, at: now() });
  function openDice() {
    if (busy) return;
    const dlg = openDialog(`<form method="dialog" class="dialog-body" id="dice-form">
      <h2>Roll dice</h2>
      <p class="hint">The roll goes into the chat, and ${esc(group() ? "the next character" : bot.name)} has to go along with the result. You can also type <code>/roll 2d6+1</code> in the message box.</p>
      <fieldset class="field dice-pick"><legend class="field-label">Dice</legend>
        <div class="segmented">
          ${["d20", "d6", "2d6", "d100"].map((d, i) => `<label><input type="radio" name="dice" value="${d}" ${i === 0 ? "checked" : ""}><span>${d}</span></label>`).join("")}
          <label><input type="radio" name="dice" value="custom"><span>Other</span></label>
        </div>
      </fieldset>
      <div class="field" id="dice-custom-field" hidden><label for="dice-custom">Other dice</label>
        <input type="text" id="dice-custom" placeholder="3d8+2" autocomplete="off" spellcheck="false"></div>
      <div class="field"><label for="dice-label">What is it for? <span class="count">Optional</span></label>
        <input type="text" id="dice-label" placeholder="pick the lock" autocomplete="off" maxlength="80"></div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
        <button class="btn btn-primary" value="roll" id="dice-roll">${icon("dice")}Roll and send</button>
      </div>
    </form>`);
    const customField = $("#dice-custom-field", dlg);
    $$("input[name=dice]", dlg).forEach((r) => r.addEventListener("change", () => {
      customField.hidden = $("input[name=dice]:checked", dlg).value !== "custom";
      if (!customField.hidden) $("#dice-custom", dlg).focus();
    }));
    $("#dice-form", dlg).addEventListener("submit", async (e) => {
      if (e.submitter?.value !== "roll") return;
      const pick = $("input[name=dice]:checked", dlg).value;
      const expr = pick === "custom" ? $("#dice-custom", dlg).value.trim() : pick;
      const roll = parseRoll(`/roll ${expr} ${$("#dice-label", dlg).value.trim()}`);
      if (!roll) {
        e.preventDefault();
        toast("Write dice like d20, 2d6 or 3d8+2 (up to 20 dice, up to 1000 sides).", "error");
        $("#dice-custom", dlg).focus();
        return;
      }
      if (await addRoll(roll)) generate("new");
    });
  }

  // ---------- Slash-command autocomplete ----------
  const SLASH_COMMANDS = [
    { cmd: "/card", insert: "/card", hint: "Draw a Turning Point story card for a plot spark" },
    { cmd: "/chat", insert: "/chat", hint: "Switch to dialogue-only chat mode inside this scene" },
    { cmd: "/story", insert: "/story", hint: "Switch back to narrative story mode" },
    { cmd: "/chapter", insert: "/chapter ", hint: "New chapter break · /chapter Title | Subtitle" },
    { cmd: "/skip", insert: "/skip ", hint: "Time skip divider · /skip Three days later" },
    { cmd: "/narrate", insert: "/narrate ", hint: "Third-person world event not spoken by you" },
    { cmd: "/roll", insert: "/roll d20 ", hint: "Roll dice the character respects · /roll 2d6+1" },
    { cmd: "/paste", run: () => pasteFromClipboard(), hint: "Paste a reply you saved to your clipboard" },
  ];
  const slashMenu = $("#slash-menu", main);
  let slashItems = [];
  let slashActive = 0;
  function closeSlash() {
    slashMenu.hidden = true;
    slashItems = [];
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function applySlash(item) {
    if (!item) return;
    if (item.run) { input.value = ""; clearDraft(chat.id); closeSlash(); fitInput(); item.run(); return; }
    input.value = item.insert;
    closeSlash();
    fitInput();
    input.focus();
  }
  function paintSlash() {
    const v = input.value;
    if (!v.startsWith("/") || /\s/.test(v)) { closeSlash(); return; }
    const q = v.toLowerCase();
    slashItems = SLASH_COMMANDS.filter((c) => c.cmd.startsWith(q));
    if (!slashItems.length) { closeSlash(); return; }
    slashActive = Math.min(slashActive, slashItems.length - 1);
    slashMenu.innerHTML = slashItems.map((c, i) => `
      <button type="button" id="slash-opt-${i}" class="slash-item${i === slashActive ? " is-active" : ""}" role="option" aria-selected="${i === slashActive}" data-slash="${i}">
        <code>${esc(c.cmd)}</code><span>${esc(c.hint)}</span>
      </button>`).join("");
    slashMenu.hidden = false;
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-activedescendant", `slash-opt-${slashActive}`);
  }
  const persistDraft = debounce(() => saveDraft(chat.id, input.value), 250);
  input.addEventListener("input", () => { paintSlash(); persistDraft(); });
  const pickSlash = (e) => {
    const b = e.target.closest("[data-slash]");
    if (!b) return;
    e.preventDefault();
    applySlash(slashItems[Number(b.dataset.slash)]);
  };
  slashMenu.addEventListener("mousedown", pickSlash);
  slashMenu.addEventListener("click", pickSlash);

  $("#composer", main).addEventListener("submit", (e) => { e.preventDefault(); closeSlash(); send(); });
  input.addEventListener("keydown", (e) => {
    if (!slashMenu.hidden && slashItems.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); slashActive = (slashActive + 1) % slashItems.length; paintSlash(); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); slashActive = (slashActive - 1 + slashItems.length) % slashItems.length; paintSlash(); return; }
      if (e.key === "Tab") { e.preventDefault(); applySlash(slashItems[slashActive]); return; }
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        const chosen = slashItems[slashActive];
        if (chosen && input.value.trim().toLowerCase() !== chosen.cmd) {
          e.preventDefault(); applySlash(chosen); return;
        }
      }
      if (e.key === "Escape") { e.preventDefault(); closeSlash(); return; }
    }
    if (e.key === "Escape" && replyTo && !busy && !drafting) { e.preventDefault(); clearReply(); return; }
    if (e.altKey && e.code === "KeyW") { e.preventDefault(); impersonate(); return; }
    if (e.altKey && e.code === "KeyD") { e.preventDefault(); setDirecting(directBar.hidden); return; }
    if (e.altKey && e.code === "KeyS") { e.preventDefault(); suggestBar.hidden ? showIdeas() : closeIdeas(); return; }
    if (e.altKey && e.code === "KeyT") { e.preventDefault(); translateOutgoing(); return; }
    const submit = settings.enterToSend ? e.key === "Enter" && !e.shiftKey && !e.isComposing : e.key === "Enter" && (e.ctrlKey || e.metaKey);
    if (submit) { e.preventDefault(); closeSlash(); send(); }
  });
  main.addEventListener("focusout", settlePage);
  const onGlobalKey = (e) => {
    if (e.key === "Escape" && busy) controller?.abort();
    if (e.key === "Escape" && drafting) drafting.abort();
    if (e.altKey && e.code === "KeyB" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); toggleRead(); }
    if (e.altKey && e.code === "KeyV" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); toggleStage(); }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f" && !document.querySelector("dialog[open]")) {
      e.preventDefault();
      chatFind.open();
    }
  };
  document.addEventListener("keydown", onGlobalKey);

  // ---------- Message actions ----------
  // Touch screens show message tools on the latest reply only; tapping a
  // message shows its tools instead. Tapping a link or selecting text does not.
  const noHover = matchMedia("(hover: none)");
  function showToolsOn(e) {
    if (!noHover.matches || e.target.closest("a, button, input, textarea, select, summary") || String(getSelection()).trim()) return;
    const el = e.target.closest(".msg[data-id]");
    if (!el) return;
    toolsFor = toolsFor === el.dataset.id ? null : el.dataset.id;
    $$(".msg.tools-open", logInner).forEach((x) => x.classList.remove("tools-open"));
    if (toolsFor) el.classList.add("tools-open");
  }
  logInner.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) { showToolsOn(e); return; }
    const action = btn.dataset.action;
    if (action === "retry") { pendingError = null; generate("new"); return; }
    if (action === "show-texts") { endPace(); return; }
    if (action === "jump-reply") {
      const at = btn.closest("[data-id]");
      const from = chat.messages.find((x) => x.id === at?.dataset.id);
      if (from?.replyTo && !scrollToMessage(from.replyTo.id)) toast("That message is no longer in this chat.");
      return;
    }
    if (action === "send-again") {
      const was = chat.sendFrom;
      chat.sendFrom = null;
      await persist(); paintLog({ scroll: false });
      toast("The messages above are sent again.", "ok", { action: "Undo", onAction: async () => { chat.sendFrom = was; await persist(); paintLog({ scroll: false }); } });
      return;
    }
    if (action === "show-earlier") { showEarlier(); $('[data-action="show-earlier"]', logInner)?.focus({ preventScroll: true }); return; }
    const el = btn.closest("[data-id]");
    const i = chat.messages.findIndex((m) => m.id === el?.dataset.id);
    const m = chat.messages[i];
    if (!m) return;

    if (action === "edit") {
      if (busy) return;
      editingId = m.id; paintLog({ scroll: false });
    } else if (action === "cancel-edit") {
      editingId = null; paintLog({ scroll: false });
    } else if (action === "save-edit") {
      saveEdit(m);
    } else if (action === "swipe-prev") {
      m.swipeIndex = Math.max(0, (m.swipeIndex ?? 0) - 1);
      await persist(); paintLog({ scroll: false });
    } else if (action === "swipe-next") {
      if ((m.swipeIndex ?? 0) < m.swipes.length - 1) {
        m.swipeIndex += 1;
        await persist(); paintLog({ scroll: false });
      } else generate("swipe");
    } else if (action === "regenerate") {
      if (busy) return;
      openMenu(btn, regenItems(m), { align: "start" });
    } else if (action === "msg-menu") {
      const isBot = m.role === "assistant";
      const hasTr = isBot ? m.meta?.[m.swipeIndex ?? 0]?.translation : m.translation;
      openMenu(btn, [
        ...(isBot && i === chat.messages.length - 1 ? [{ label: "Continue this reply", hint: "Write more from where it ends", disabled: busy, onSelect: () => generate("continue") }] : []),
        { label: "Copy", onSelect: () => copyMessage(m) },
        { label: "Save to clipboard", hint: "Paste it into any chat later", onSelect: () => clipMessage(m) },
        { label: hasTr ? "Hide translation" : `Translate into ${myLanguage()}`, onSelect: () => (hasTr ? hideTranslation(m) : translateMessage(m)) },
        ...(isBot ? [{ label: `Not ${speakerOf(m).name}`, hint: "Say what is off, so it does not happen again", disabled: busy, onSelect: () => openNotThem(m) }] : []),
        ...(isBot ? [{ label: "Check character", hint: "Does this stay true to the definition?", disabled: checking.has(m.id), onSelect: () => runCheck(m) }] : []),
        { label: "Branch from here", hint: "A new chat that continues from this message", disabled: busy, onSelect: () => branchFrom(i) },
        ...(i < chat.messages.length - 1 ? [{ label: "Rewind to here", hint: "Delete every message after this one", disabled: busy, onSelect: () => rewindTo(i) }] : []),
        "-",
        { label: "Delete message", danger: true, disabled: busy, onSelect: () => deleteMessage(m) },
      ], { align: "start" });
    } else if (action === "not-them") {
      if (!busy) openNotThem(m);
    } else if (action === "like") {
      await toggleLike(m);
    } else if (action === "pin") {
      m.pinned = !m.pinned;
      await persist(); paintLog({ scroll: false });
      toast(m.pinned ? "Pinned. This moment is always sent to the model." : "Unpinned.");
    } else if (action === "hide-translation") {
      hideTranslation(m);
    } else if (action === "continue") {
      generate("continue");
    } else if (action === "check") {
      runCheck(m);
    } else if (action === "choose") {
      const pick = m.meta?.[m.swipeIndex ?? 0]?.choices?.[Number(btn.dataset.choice)];
      if (!pick || busy) return;
      input.value = applyMacros(pick, namesFor(speakerOf(m) ?? bot));
      send();
    } else if (action === "reply") {
      setReply(m);
    } else if (action === "peek") {
      peeked.has(m.id) ? peeked.delete(m.id) : peeked.add(m.id);
      paintLog({ scroll: false });
    } else if (action === "show-fixed") {
      showFixed(m);
    } else if (action === "show-check") {
      showCheck(m);
    } else if (action === "fix-avoided") {
      fixAvoided(m);
    } else if (action === "edit-chapter") {
      if (busy) return;
      openChapterDialog(m);
    } else if (action === "delete-beat") {
      deleteMessage(m);
    } else if (action === "branch") {
      if (busy) return;
      branchFrom(i);
    } else if (action === "open-branches") {
      const forks = branchesAtMessage(list, chat.id, m.id);
      if (forks.length === 1) { location.hash = `#/chat/${bot.id}/${forks[0].id}`; return; }
      if (forks.length > 1) {
        openMenu(btn, [
          { heading: "Branches from this moment" },
          ...forks.map((c) => ({
            label: c.title,
            hint: `${c.messages.length} messages · ${timeAgo(c.updatedAt)}`,
            onSelect: () => { location.hash = `#/chat/${bot.id}/${c.id}`; },
          })),
        ], { align: "start" });
      }
    }
  });

  // ---------- Clipboard: save a reply here, paste it into any chat ----------
  async function clipMessage(m) {
    const text = currentText(m).trim();
    if (!text) { toast("There is nothing in this message to save."); return; }
    const { moved } = await saveToClipboard({ text, from: nameOf(m), fromRole: m.role === "user" ? "user" : "assistant", chatTitle: chat.title || "" });
    toast(moved ? "Already in your clipboard. Moved it to the top." : "Saved to clipboard. Paste it in any chat from the + menu or /paste.", "ok");
    lift($(`[data-id="${m.id}"] .msg-body`, logInner));
  }
  // Swaps names toward whoever replies next: the chosen speaker, else this chat's character.
  function pasteFromClipboard() {
    const chosen = $("#speaker", main)?.value;
    const current = (chosen && chosen !== "auto" ? botById.get(chosen) : null)?.name || bot.name;
    openClipboard({ current, onPaste: insertIntoComposer });
  }
  function insertIntoComposer(text) {
    const v = input.value;
    const start = input.selectionStart ?? v.length;
    const end = input.selectionEnd ?? v.length;
    const before = v.slice(0, start);
    const gap = before.trim() ? (/\n\s*$/.test(before) ? "" : "\n\n") : "";
    input.value = (before.trim() ? before : "") + gap + text + v.slice(end);
    const caret = input.value.length - v.slice(end).length;
    fitInput();
    saveDraft(chat.id, input.value);
    input.focus();
    input.setSelectionRange(caret, caret);
  }

  async function copyMessage(m) {
    try { await navigator.clipboard.writeText(currentText(m)); toast("Copied."); }
    catch { toast("Could not copy. Your browser blocked clipboard access.", "error"); }
  }

  // Asks first unless the person turned confirmations off in Settings.
  const askFirst = (opts) => (settings.confirm?.enabled === false ? Promise.resolve(true) : confirmDialog(opts));

  async function deleteMessage(m) {
    if (busy) return;
    const ok = await askFirst({
      title: "Delete this message?",
      body: `${nameOf(m)}'s message will be removed from the chat${m.swipes?.length > 1 ? `, with all ${m.swipes.length} versions` : ""}. You can undo right after.`,
      confirm: "Delete message", danger: true,
    });
    if (!ok || busy) return;
    const i = chat.messages.indexOf(m);
    if (i === -1) return;
    const story = chat.story;
    chat.messages.splice(i, 1);
    if (story) chat.story = storyWithout(story, i);
    await persist(); paintLog({ scroll: false });
    toast("Message deleted.", "info", {
      action: "Undo",
      onAction: async () => { chat.messages.splice(i, 0, m); if (story) chat.story = story; await persist(); paintLog({ scroll: false }); },
    });
  }

  // ---------- Translation ----------
  // Your language comes from Settings, or from the browser if not set.
  function myLanguage() {
    if (settings.translate?.mine?.trim()) return settings.translate.mine.trim();
    try { return new Intl.DisplayNames(["en"], { type: "language" }).of(navigator.language.split("-")[0]) || "English"; }
    catch { return "English"; }
  }
  const chatLanguage = () => settings.translate?.chat?.trim() || "English";

  async function translateMessage(m) {
    const speaker = speakerOf(m) ?? bot;
    const lang = myLanguage();
    translating.add(m.id);
    setActivity(`tr-${m.id}`, "Translating…");
    paintLog({ scroll: false });
    try {
      const text = await translate({ text: stripBond(currentText(m)), to: lang, bot: speaker, model: utilityModel() });
      if (!text) throw new Error("The model sent back an empty translation.");
      const tr = { lang, text };
      if (m.role === "assistant") m.meta[m.swipeIndex ?? 0] = { ...m.meta[m.swipeIndex ?? 0], translation: tr };
      else m.translation = tr;
      await persist();
    } catch (err) {
      toast(`Could not translate. ${err.message}`, "error");
    } finally {
      translating.delete(m.id);
      setActivity(`tr-${m.id}`, null);
      paintLog({ scroll: false });
    }
  }
  async function hideTranslation(m) {
    if (m.role === "assistant") delete m.meta[m.swipeIndex ?? 0].translation;
    else delete m.translation;
    await persist(); paintLog({ scroll: false });
  }

  async function saveEdit(m) {
    const value = $("#edit-box", logInner).value;
    const before = currentText(m);
    if (value === before) { editingId = null; paintLog({ scroll: false }); return; }
    const ok = await askFirst({ title: "Save your changes?", body: "The old text of this message will be replaced. You can undo right after.", confirm: "Save changes" });
    if (!ok) { $("#edit-box", logInner)?.focus(); return; } // keep editing
    const si = m.swipeIndex ?? 0;
    const put = (text) => { if (m.swipes) m.swipes[si] = text; else m.content = text; };
    // A reply edited to end with <mood:happy> changes its face; the tag itself
    // is not kept in the text, the same as when the model writes it.
    const meta = m.role === "assistant" ? (m.meta ??= [])[si] ??= {} : null;
    const moodBefore = meta?.mood;
    let text = value;
    let moodNote = "";
    if (meta && /<mood:/i.test(value)) {
      const speaker = speakerOf(m);
      const allowed = moodsOf(speaker);
      const tagged = /<mood:\s*([a-z-]+)\s*>/gi.exec(value)?.[1]?.toLowerCase();
      const mood = readMood(value, allowed);
      text = value.replace(/\s*<mood:[^>]*>\s*/gi, "\n").trimEnd();
      if (mood) meta.mood = mood;
      else moodNote = allowed.length
        ? ` ${speaker.name} has no ${tagged ?? "such"} picture. Moods with pictures: ${allowed.join(", ")}.`
        : ` ${speaker.name} has no expression pictures yet. Add them in the bot editor.`;
    }
    put(text);
    editingId = null;
    await persist(); paintLog({ scroll: false });
    toast(`Message edited.${moodNote}`, moodNote ? "error" : "info", {
      action: "Undo", onAction: async () => {
        put(before);
        if (meta) { if (moodBefore) meta.mood = moodBefore; else delete meta.mood; }
        await persist(); paintLog({ scroll: false });
      },
    });
  }
  logInner.addEventListener("keydown", (e) => {
    if (e.target.id !== "edit-box") return;
    const m = chat.messages.find((x) => x.id === editingId);
    if (e.key === "Escape") { e.stopPropagation(); editingId = null; paintLog({ scroll: false }); }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && m) { e.preventDefault(); saveEdit(m); }
  });

  // ---------- Top bar ----------
  $("#persona", main).addEventListener("change", async (e) => {
    chat.personaId = e.target.value;
    startPersonaId = chat.personaId;
    rememberBotPersona(bot.id, chat.personaId);
    await persist(); paintHeader(); paintLog({ scroll: false });
  });

  // ---------- Chat look ----------
  // The bot's background (or the default one from Settings), dimmed so text
  // stays readable. Repainted live from the Chat look dialog.
  // A bot's backgrounds for places: the one whose tags the scene tracker's
  // location and time name most often wins; none named, none chosen.
  function placeBackground() {
    const where = `${sceneLine("Location")} ${sceneLine("Time")}`.toLowerCase();
    if (!where.trim()) return null;
    let best = null;
    let score = 0;
    for (const b of bot.backgrounds ?? []) {
      const hits = String(b.tags ?? "").toLowerCase().split(",").map((t) => t.trim()).filter(Boolean)
        .filter((t) => new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(where)).length;
      if (hits > score) { best = b; score = hits; }
    }
    return best?.url ?? null;
  }
  let shownBg; // undefined until the first paint, so opening a chat does not fade
  function paintBackground() {
    const layer = $(".chat-bg", main);
    if (!layer) return;
    const rawUrl = placeBackground() ?? bot.background ?? settings.chatBackground ?? null;
    const cssBg = safeCssUrl(rawUrl);
    main.style.setProperty("--bg-dim", String(settings.backgroundDim ?? 0.86));
    if (cssBg === shownBg) return;
    // The old picture stays on top and fades away over the new one.
    if (shownBg && cssBg && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const old = document.createElement("div");
      old.className = "chat-bg chat-bg-old";
      old.setAttribute("aria-hidden", "true");
      old.style.backgroundImage = shownBg;
      layer.after(old);
      setTimeout(() => old.remove(), 900);
    }
    shownBg = cssBg;
    $(".chat-main", main).classList.toggle("has-bg", !!cssBg);
    layer.hidden = !cssBg;
    layer.style.backgroundImage = cssBg;
  }
  paintBackground();

  const LOOK_ACTIONS = [["italic", "Italic"], ["upright", "Upright"]];
  const LOOK_QUOTES = [["tint", "Tinted"], ["plain", "Plain"]];
  const LOOK_SIZES = [["sm", "Small"], ["md", "Default"], ["lg", "Large"], ["xl", "Largest"]];
  const LOOK_PICS = [["sm", "Small"], ["md", "Medium"], ["lg", "Large"]];
  const LOOK_LAYOUTS = [["chat", "Chat"], ["novel", "Novel"], ["messages", "Messages"]];
  const LOOK_NARRATION = [["show", "Show"], ["hide", "Hide"]];
  const readLocal = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
  // Same storage as Settings → Appearance, so both stay in step.
  function setLocal(key, dataKey, value, fallback) {
    try { value === fallback ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* private mode */ }
    if (value === fallback) delete document.documentElement.dataset[dataKey];
    else document.documentElement.dataset[dataKey] = value;
  }
  const seg = (name, options, value) => `<div class="segmented">${options.map(([v, label]) =>
    `<label><input type="radio" name="${name}" value="${v}" ${value === v ? "checked" : ""}><span>${label}</span></label>`).join("")}</div>`;

  function openLook() {
    const activeBotTheme = validLook(bot.look);
    const themePref = (() => { try { return localStorage.getItem("theme") ?? "dark"; } catch { return "dark"; } })();
    const dlg = openDialog(`<div class="dialog-body look">
      <h2>Chat look &amp; atmosphere</h2>
      <p class="hint">Changing one of these never changes the others.</p>
      <div class="chips ux-tabbar" id="look-tabs" role="tablist" aria-label="Look categories">
        <button type="button" class="chip" role="tab" data-lt="scene" aria-selected="true" aria-pressed="true">Scene &amp; Audio</button>
        <button type="button" class="chip" role="tab" data-lt="theme" aria-selected="false" aria-pressed="false">Color Theme</button>
        <button type="button" class="chip" role="tab" data-lt="font" aria-selected="false" aria-pressed="false">Typography</button>
        <button type="button" class="chip" role="tab" data-lt="reading" aria-selected="false" aria-pressed="false">Reading Layout</button>
      </div>

      <div class="form-grid" data-lp="scene">
        <div class="field"><span class="field-label">Background for ${esc(bot.name)}</span>
          <div id="look-bg">${imagePickerHTML("look-bg-file", { label: "Upload background", hint: "Cropped to 16:9 and dimmed behind the text.", cls: "bg-edit" })}</div>
          <p class="hint">${settings.chatBackground ? "Without one, this story uses the default background from Settings." : "Only stories with this character use it."}</p>
        </div>
        ${sliderHTML({ id: "look-dim", label: "Dim behind the text", min: 0.4, max: 0.98, step: 0.02, value: settings.backgroundDim ?? 0.86, hint: "Higher hides more of the picture. Applies to every chat." })}
        <fieldset class="field"><legend class="field-label">Atmosphere</legend>
          <div class="choice-chips" id="look-visual-chips" role="group" aria-label="Visual atmosphere">
            ${VISUALS.map((v) => `<button type="button" class="choice-chip${visualPref() === v.key ? " is-active" : ""}" data-look-visual="${esc(v.key)}" aria-pressed="${visualPref() === v.key}" title="${esc(v.hint || v.label)}">${esc(v.key === "auto" ? "Auto" : v.label)}</button>`).join("")}
          </div>
          <p class="hint" id="look-visual-hint"></p>
        </fieldset>
        <fieldset class="field"><legend class="field-label">Soundscape</legend>
          <div class="choice-chips" id="look-sound-chips" role="group" aria-label="Ambient soundscape">
            ${SOUNDS.map((s) => `<button type="button" class="choice-chip${soundPref() === s.key ? " is-active" : ""}" data-look-sound="${esc(s.key)}" aria-pressed="${soundPref() === s.key}">${esc(s.label)}</button>`).join("")}
          </div>
          <p class="hint">Generated offline; stops when you leave.</p>
        </fieldset>
        <div id="look-vol-wrap" ${soundPref() === "off" ? "hidden" : ""}>
          ${sliderHTML({ id: "look-vol", label: "Soundscape volume", min: 0.05, max: 0.8, step: 0.05, value: soundscape.volume })}
        </div>
      </div>

      <div class="form-grid" data-lp="theme" hidden>
        <fieldset class="field"><legend class="field-label">Mode</legend>
          ${seg("look-mode", [["system", "System"], ["light", "Light"], ["dark", "Dark"]], themePref)}
        </fieldset>
        ${activeBotTheme ? `<div class="field"><span class="field-label">Color theme</span>
          <p class="hint">${esc(bot.name)} uses its own color theme (${esc(allThemes().find((p) => p.key === activeBotTheme.palette)?.label ?? "custom")}) in its stories.
            <a href="#/bot/${bot.id}" id="look-bot">Change it in the character editor</a>.</p></div>`
      : `<fieldset class="field"><legend class="field-label">Color theme</legend>
          ${paletteSwatchesHTML("look-palette", getLook("palette"))}
          <p class="hint">Applies across the site.</p>
        </fieldset>`}
      </div>

      <div class="form-grid" data-lp="font" hidden>
        <div class="field">
          <div class="field-head">
            <span class="field-label">Story font</span>
            <span class="field-live" id="look-font-val">${esc(fontShortLabel(CHAT_FONTS, getLook("chatFont")))}</span>
          </div>
          <div class="look-font-preview" aria-hidden="true">
            <span class="msg-body">The lamp flickers once. <em>She turns the page.</em> <span class="q">“Stay a little longer.”</span></span>
          </div>
          ${fontPickerHTML("look-font", CHAT_FONTS, getLook("chatFont"), { compact: true, label: "Story font" })}
          <p class="hint">Used for messages and composer. Atkinson Clear is designed for low vision and tired eyes.</p>
        </div>
        <fieldset class="field"><legend class="field-label">Message size</legend>
          ${seg("look-size", LOOK_SIZES, readLocal("chatTextSize", "md"))}
        </fieldset>
        <div class="form-row">
          <fieldset class="field"><legend class="field-label">Action style</legend>
            ${seg("look-actions", LOOK_ACTIONS, readLocal("chatActions", "italic"))}
          </fieldset>
          <fieldset class="field"><legend class="field-label">Dialogue tint</legend>
            ${seg("look-quotes", LOOK_QUOTES, readLocal("chatQuotes", "tint"))}
          </fieldset>
        </div>
      </div>

      <div class="form-grid" data-lp="reading" hidden>
        <div class="form-row">
          <fieldset class="field"><legend class="field-label">Layout</legend>
            ${seg("look-layout", LOOK_LAYOUTS, readLocal("chatLayout", "chat"))}
          </fieldset>
          <fieldset class="field"><legend class="field-label">Narration</legend>
            ${seg("look-narration", LOOK_NARRATION, readLocal("chatNarration", "show"))}
          </fieldset>
        </div>
        <fieldset class="field"><legend class="field-label">Picture size</legend>
          ${seg("look-pic", LOOK_PICS, readLocal("chatPic", "lg"))}
          <p class="hint">Avatars and expressions beside each message.</p>
        </fieldset>
      </div>

      <div class="dialog-actions">
        <a class="btn btn-quiet push" href="#/settings" id="look-more">More in Settings</a>
        <button class="btn btn-primary" type="button" id="look-done">Done</button>
      </div>
    </div>`);
    let lookFontsPreloaded = false;
    $("#look-tabs", dlg).addEventListener("click", (e) => {
      const b = e.target.closest("[data-lt]");
      if (!b) return;
      const tab = b.dataset.lt;
      $$("#look-tabs [data-lt]", dlg).forEach((t) => {
        const on = t.dataset.lt === tab;
        t.setAttribute("aria-selected", String(on));
        t.setAttribute("aria-pressed", String(on));
      });
      $$("[data-lp]", dlg).forEach((p) => { p.hidden = p.dataset.lp !== tab; });
      if (tab === "font" && !lookFontsPreloaded) {
        lookFontsPreloaded = true;
        preloadFontPreviews(CHAT_FONTS);
      }
    });
    imagePicker($("#look-bg", dlg), {
      get: () => bot.background ?? null,
      set: async (v) => {
        if (v) bot.background = v; else delete bot.background;
        await bots.save(bot);
        paintBackground();
      },
      crop: { aspect: 16 / 9, outW: 1600, outH: 900, quality: 0.82, title: "Crop the chat background" },
      preview: (url) => {
        const safe = safeImgSrc(url);
        return safe
          ? `<span class="bg-thumb"><img src="${esc(safe)}" alt="" referrerpolicy="no-referrer"></span>`
          : `<span class="bg-thumb is-empty">No background</span>`;
      },
    });
    const saveDim = debounce(() => saveSettings({ backgroundDim: settings.backgroundDim }), 300);
    wireSlider(dlg, "look-dim", () => {
      const v = Number($("#look-dim", dlg).value);
      if (!Number.isFinite(v) || v < 0.4 || v > 0.98) return;
      settings.backgroundDim = v;
      paintBackground();
      saveDim();
    });
    const paintVisualHint = () => {
      const v = VISUALS.find((x) => x.key === visualPref());
      $("#look-visual-hint", dlg).textContent = v?.hint ?? "";
    };
    paintVisualHint();
    $("#look-visual-chips", dlg).addEventListener("click", async (e) => {
      const b = e.target.closest("[data-look-visual]");
      if (!b) return;
      const val = b.dataset.lookVisual;
      chat.ambience = { ...(chat.ambience ?? {}), visual: val };
      $$("#look-visual-chips [data-look-visual]", dlg).forEach((c) => {
        const on = c.dataset.lookVisual === val;
        c.classList.toggle("is-active", on);
        c.setAttribute("aria-pressed", String(on));
      });
      paintVisualHint();
      paintAmbience();
      await persist();
    });
    $("#look-sound-chips", dlg).addEventListener("click", async (e) => {
      const b = e.target.closest("[data-look-sound]");
      if (!b) return;
      const val = b.dataset.lookSound;
      chat.ambience = { ...(chat.ambience ?? {}), sound: val };
      $$("#look-sound-chips [data-look-sound]", dlg).forEach((c) => {
        const on = c.dataset.lookSound === val;
        c.classList.toggle("is-active", on);
        c.setAttribute("aria-pressed", String(on));
      });
      soundMuted = false;
      soundscape.set(val);
      $("#look-vol-wrap", dlg).hidden = val === "off";
      paintSoundButton();
      await persist();
    });
    wireSlider(dlg, "look-vol", () => {
      const v = Number($("#look-vol", dlg).value);
      if (Number.isFinite(v)) soundscape.setVolume(v);
    });
    const paintLookFontVal = () => {
      const el = $("#look-font-val", dlg);
      if (el) el.textContent = fontShortLabel(CHAT_FONTS, getLook("chatFont"));
    };
    $$('input[name="look-mode"]', dlg).forEach((r) => r.addEventListener("change", () => {
      const pref = r.value;
      try { pref === "system" ? localStorage.removeItem("theme") : localStorage.setItem("theme", pref); } catch {}
      const dark = pref === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : pref === "dark";
      const root = document.documentElement;
      root.classList.add("theme-switching");
      root.dataset.theme = dark ? "dark" : "light";
      void root.offsetHeight;
      requestAnimationFrame(() => root.classList.remove("theme-switching"));
    }));
    wireFontPicker(dlg, "look-font", (v) => keepPlace(() => { setLook("chatFont", v); paintLookFontVal(); }));
    $$('input[name="look-palette"]', dlg).forEach((r) => r.addEventListener("change", () => keepPlace(() => {
      setLook("palette", r.value);
    })));
    $$('input[name="look-actions"]', dlg).forEach((r) => r.addEventListener("change", () => keepPlace(() => setLocal("chatActions", "chatActions", r.value, "italic"))));
    $$('input[name="look-quotes"]', dlg).forEach((r) => r.addEventListener("change", () => setLocal("chatQuotes", "chatQuotes", r.value, "tint")));
    $$('input[name="look-size"]', dlg).forEach((r) => r.addEventListener("change", () => keepPlace(() => setLocal("chatTextSize", "chatText", r.value, "md"))));
    $$('input[name="look-layout"]', dlg).forEach((r) => r.addEventListener("change", () => keepPlace(() => { setLocal("chatLayout", "chatLayout", r.value, "chat"); paintHeader(); })));
    $$('input[name="look-narration"]', dlg).forEach((r) => r.addEventListener("change", () => keepPlace(() => setLocal("chatNarration", "chatNarration", r.value, "show"))));
    $$('input[name="look-pic"]', dlg).forEach((r) => r.addEventListener("change", () => keepPlace(() => setLocal("chatPic", "chatPic", r.value, "lg"))));
    $("#look-done", dlg).addEventListener("click", () => dlg.close());
    $("#look-more", dlg).addEventListener("click", () => dlg.close());
    $("#look-bot", dlg)?.addEventListener("click", () => dlg.close());
  }

  // Rename in place: click the name, type, Enter saves, Esc cancels.
  const titleBtn = $("#chat-title", main);
  const titleInput = $("#title-input", main);
  function startRename() {
    if (!titleInput.hidden) return;
    titleInput.value = chat.title;
    titleBtn.hidden = true;
    titleInput.hidden = false;
    titleInput.focus(); titleInput.select();
  }
  async function endRename(save, restoreFocus = false) {
    if (titleInput.hidden) return;
    const title = titleInput.value.trim();
    titleInput.hidden = true;
    titleBtn.hidden = false;
    if (save && title && title !== chat.title) {
      chat.title = title;
      await persist(); paintHeader();
      toast(`Renamed to “${title}”.`);
    }
    if (restoreFocus) titleBtn.focus();
  }
  titleBtn.addEventListener("click", startRename);
  titleInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); endRename(true, true); }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); endRename(false, true); }
  });
  titleInput.addEventListener("blur", () => endRename(true, false));

  // Edit who you are without leaving the chat. The persona is shared, so
  // the dialog says which other chats it changes.
  function editPersona() {
    const p = persona();
    if (!p) return;
    const dlg = openDialog(`
      <form method="dialog" class="dialog-body">
        <h2>Edit persona</h2>
        <div class="field"><label for="pe-name">Name</label>
          <input type="text" id="pe-name" value="${esc(p.name)}" maxlength="60" autocomplete="off"></div>
        <div class="field"><label for="pe-desc">Description</label>
          <textarea id="pe-desc" class="tall" aria-describedby="pe-desc-hint" placeholder="Appearance, personality, background, how others see you…">${esc(p.description ?? "")}</textarea>
          <p class="hint" id="pe-desc-hint">Bots read this to know who you are. It changes ${esc(p.name || "this persona")} in every chat that uses it. Picture and more on the <a href="#/personas">Personas</a> page.</p></div>
        <div class="dialog-actions">
          <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
          <button class="btn btn-primary" value="ok">Save</button>
        </div>
      </form>`, {
      onClose: async (v) => {
        if (v !== "ok") return;
        p.name = $("#pe-name", dlg).value.trim() || p.name;
        p.description = $("#pe-desc", dlg).value.trim();
        await personas.save(p);
        const opt = $(`#persona option[value="${CSS.escape(p.id)}"]`, main);
        if (opt) opt.textContent = p.name || "Unnamed";
        paintHeader(); paintLog({ scroll: false });
        toast(`${p.name} saved. The next reply uses the new description.`);
      },
    });
    $("#pe-name", dlg).focus();
    $("a", dlg).addEventListener("click", () => dlg.close("cancel"));
  }
  $("#persona-edit", main).addEventListener("click", editPersona);

  $("#bond", main).addEventListener("click", openBonds);
  $("#memory", main).addEventListener("click", openMemory);
  $("#cast", main).addEventListener("click", openCast);
  $("#scene", main).addEventListener("click", openScene);
  $("#scene-strip", main).addEventListener("click", openScene);
  $("#model-chip", main).addEventListener("click", (e) => openModelMenu(e.currentTarget));

  function rename() {
    const dlg = openDialog(`
      <form method="dialog" class="dialog-body">
        <h2>Rename chat</h2>
        <div class="field"><label for="rn-input">Chat name</label>
          <div class="input-group">
            <input type="text" id="rn-input" value="${esc(chat.title)}" autocomplete="off" maxlength="80">
            <button class="btn" type="button" id="rn-suggest" ${chat.messages.length < 2 ? "disabled" : ""}>Suggest</button>
          </div>
          <p class="hint">Suggest reads the chat and proposes a title like a chapter name.</p></div>
        <div class="dialog-actions">
          <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
          <button class="btn btn-primary" value="ok">Save</button>
        </div>
      </form>`, {
      onClose: async (v) => {
        const title = $("#rn-input", dlg).value.trim();
        if (v !== "ok" || !title) return;
        chat.title = title;
        await persist(); paintHeader();
      },
    });
    const field = $("#rn-input", dlg);
    field.focus(); field.select();
    // Enter saves (the form's first button is Cancel).
    field.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); dlg.close("ok"); } });
    $("#rn-suggest", dlg).addEventListener("click", async (e) => {
      const b = e.currentTarget;
      b.classList.add("is-loading"); b.setAttribute("aria-busy", "true");
      try {
        const slice = buildAntiDriftContextSlice(chat, bot, { settings, persona: persona(), mode: "helper" });
        const name = await nameChat({
          bot, model: utilityModel(), names: namesFor(), worldStateXml: slice.worldStateXml,
          lines: transcript(slice.antiDrift ? slice.recentMessages : chat.messages.slice(-40), nameOf, namesFor()),
        });
        if (!name) throw new Error("No name came back.");
        field.value = name;
        field.focus(); field.select();
      } catch (err) {
        toast(`No suggestion. ${err.message}`, "error");
      } finally {
        b.classList.remove("is-loading"); b.removeAttribute("aria-busy");
      }
    });
  }

  async function deleteChat() {
    if (busy) return;
    const ok = await confirmDialog({ title: "Delete this chat?", body: `“${chat.title}” and its ${chat.messages.length} messages will be gone for good.`, confirm: "Delete chat", danger: true });
    if (!ok) return;
    await chats.remove(chat.id);
    const rest = list.filter((c) => c.id !== chat.id);
    toast("Chat deleted.");
    location.hash = rest[0] ? `#/chat/${bot.id}/${rest[0].id}` : `#/chat/${bot.id}`;
  }

  function exportChat() {
    const dlg = openDialog(`<div class="dialog-body">
      <h2>Export chat</h2>
      <p>Download “${esc(chat.title)}”.</p>
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" id="exp-cancel">Cancel</button>
        <button class="btn" type="button" data-fmt="txt">Plain text</button>
        <button class="btn" type="button" data-fmt="md">Markdown</button>
        <button class="btn" type="button" data-fmt="html">Story (HTML)</button>
        <button class="btn btn-primary" type="button" data-fmt="json">JSON</button>
      </div></div>`);
    $("#exp-cancel", dlg).addEventListener("click", () => dlg.close());
    $$("[data-fmt]", dlg).forEach((b) => b.addEventListener("click", () => {
      const line = (m) => applyMacros(currentText(m), namesFor(speakerOf(m) ?? bot));
      const base = `${slug(bot.name)}-${slug(chat.title)}`;
      if (b.dataset.fmt === "json") download(`${base}.json`, { bot: bot.name, cast: cast().map((c) => c.name), persona: userName(), ...chat });
      else if (b.dataset.fmt === "html") {
        download(`${base}.html`, buildStoryHTML({
          title: chat.title, botName: bot.name, userName: userName(),
          messages: chat.messages, nameOf, textOf: line,
        }), "text/html");
      } else if (b.dataset.fmt === "md") download(`${base}.md`, `# ${chat.title}\n\n` + chat.messages.map((m) => `**${nameOf(m)}:** ${line(m)}`).join("\n\n"), "text/markdown");
      else download(`${base}.txt`, chat.messages.map((m) => `${nameOf(m)}: ${line(m)}`).join("\n\n"), "text/plain");
      dlg.close();
    }));
  }

  async function previewPrompt() {
    const draft = input.value.trim();
    const speaker = pickSpeaker(draft || (chat.messages.at(-1)?.role === "user" ? chat.messages.at(-1).content : ""));
    const [s, preset, entries, conn] = await Promise.all([getSettings(), getActivePreset(), loreForBot(speaker), getActiveConnection()]);
    const hist = draft ? [...chat.messages, { role: "user", content: draft, at: now() }] : chat.messages;
    const p = buildPrompt({
      bot: speaker, persona: persona(), preset, settings: s, history: withSpeakers(hist), loreEntries: entries,
      bond: bondOnFor(speaker) ? bondFor(speaker) : null,
      ...memoryArgs(hist), scene: chat.scene?.text ?? "", authorNote: chat.authorNote ?? "", note: direction(), cast: group() ? others(speaker) : [],
      texting: isTextingMode(), noNarration: isNoNarration(), choices: !!chat.choices,
      liked: likedFor(speaker),
      repetition: s.repetition?.enabled !== false ? repetitionHints(chat.messages.filter((x) => spokeBy(x, speaker)).slice(-6).map((x) => currentText(x)),
        { userTexts: chat.messages.filter((x) => x.role === "user").slice(-10).map((x) => currentText(x)) }) : [],
      clock: speaker.realTime ? clockNote({ gapMs: gapBefore(hist), user: userName(), char: speaker.name }) : "",
    });
    const params = generationParams(s, speaker, preset);
    openDialog(`<div class="dialog-body">
      <h2>What the model sees</h2>
      <p class="hint">The next request${group() ? `, answered by ${esc(speaker.name)}` : ""}${draft ? ", including your unsent message" : ""}. About <strong>${p.tokens.toLocaleString()}</strong> tokens
        · model <code>${esc(chat.model || speaker.model || conn?.model || "not set")}</code>
        · ${Object.entries(params).map(([k, v]) => `${k} ${v}`).join(", ")}
        ${p.loreUsed.length ? `· lore: ${p.loreUsed.map(esc).join(", ")}` : ""}
        ${p.dropped ? `· <strong>${p.dropped} oldest messages left out</strong> to fit the context size` : ""}</p>
      <div class="prompt-preview" tabindex="0" role="region" aria-label="Prompt preview">${p.messages.map((m) => `<span class="role">${m.role}</span>\n${esc(m.content)}`).join("\n")}</div>
      <form method="dialog" class="dialog-actions"><button class="btn btn-primary">Close</button></form>
    </div>`, { wide: true });
  }

  // Grouped under crisp Miller-compliant headings with zero on-screen duplicates.
  $("#more", main).addEventListener("click", (e) => openMenu(e.currentTarget, [
    ...(narrow.matches ? [
      { heading: "This story" },
      { label: "Model", hint: `${currentModel()}${chat.model ? " (this story)" : ""}`, onSelect: () => openModelMenu($("#more", main)) },
      { label: "Memory", hint: hasWorldState(chat.session_memory) || chat.memory?.text || liveChapters(chat).length ? `What ${bot.name} remembers` : "Empty so far", onSelect: openMemory },
      { label: "Scene tracker", hint: chat.scene?.text ? "Where everyone is right now" : "Off so far", onSelect: openScene },
    ] : []),
    { heading: "Keepsakes & Search" },
    { label: "Find in this story", hint: "Search messages in this thread (Ctrl+F)", onSelect: () => chatFind.open() },
    { label: `Chapters (${chapterBreaks().length})`, hint: "Jump to any chapter break or time skip", onSelect: openChaptersList },
    { label: `Pinned moments (${chat.messages.filter((m) => m.pinned).length})`, hint: "Always remembered by the model", onSelect: openPinned },
    { label: `Liked replies (${(bot.liked ?? []).length})`, hint: "Style examples for this character", onSelect: openLiked },
    { label: `${bot.name}'s journal (${chat.journal.length})`, hint: "Private diary entries about you", onSelect: openJournal },
    { heading: "Story Controls" },
    { label: "Characters in this scene", hint: group() ? `${everyone().length} in the scene` : "Add characters for a group scene", onSelect: openCast },
    { label: readOn() ? "Exit reading mode" : "Reading mode", hint: "Focus on only the story and composer · Alt+B", onSelect: toggleRead },
    { label: "Recap so far", hint: "A few lines on what has happened", onSelect: showRecap },
    { label: "Author's note", hint: chat.authorNote?.trim() ? clipText(chat.authorNote, 40) : "A lasting instruction for this story", onSelect: openAuthorNote },
    { label: chat.choices ? "Choices: on" : "Choices: off", hint: chat.choices ? "Stop offering options after replies" : "Options for your next move after each reply", onSelect: toggleChoices },
    { label: "Turn into a story", hint: "Rewrite the thread as prose", onSelect: openStory },
    { label: "Suggest lore", hint: "Extract world entries from this thread", onSelect: openLoreSuggestions },
    { heading: "Behind the scenes" },
    { label: "See the prompt", hint: "Exactly what the model gets next", onSelect: previewPrompt },
    { label: "Usage in this story", hint: "Tokens used by replies here", onSelect: openChatUsage },
    { heading: "Manage" },
    { label: "Look & atmosphere", hint: "Background, weather, soundscape, theme and layout", onSelect: openLook },
    { label: "Export story", onSelect: exportChat },
    { label: "Delete story", danger: true, onSelect: deleteChat },
  ]));

  // ---------- Start ----------
  const hasConnection = !!activeConn;
  $("#no-conn", main).hidden = hasConnection;
  const savedDraft = loadDraft(chat.id);
  if (savedDraft) { input.value = savedDraft; fitInput(); }
  paintHeader();
  paintList();
  paintLog();
  paintAmbience();
  // Coming back after a break: a few lines on where the story stands.
  if (hasConnection && settings.recap?.auto !== false && chat.messages.length >= 6 && Date.now() - lastVisit > 12 * 3600 * 1000) showRecap();
  // One button for a long chat whose memory could do more. Reading it all costs requests, so the
  // person decides; "Not now" is remembered for this chat.
  function offerMemory() {
    if (!activeConn || settings.memory?.enabled === false || chat.memoryOffer === "no" || rebuild || storyRun) return;
    const upgrade = !smartMemory();
    const unread = chat.messages.length - storyUpTo(chat);
    // Shorter than this, the summary writes itself as the chat goes on (see maybeStory).
    if (chat.messages.length < 40 || (!upgrade && (storyParts(chat).length || chat.story?.auto === false || unread <= STORY_PART * 3 + 30))) return;
    const n = rebuildParts(ledgerLines().lines).length;
    $("#offer-title", main).textContent = `${bot.name} can remember more of this story`;
    $("#offer-text", main).textContent = `Reads the whole chat once, in about ${n} request${n === 1 ? "" : "s"}${modelName(readerModel()) ? ` with ${modelName(readerModel())}` : ""}. You can keep chatting meanwhile${upgrade ? ", and the old memory is kept" : ""}.`;
    $("#offer-go", main).textContent = "Read the story";
    const card = $("#offer", main);
    card.hidden = false;
    $("#offer-close", main).onclick = async () => { card.hidden = true; chat.memoryOffer = "no"; input.focus(); await persist(); };
    $("#offer-go", main).onclick = async () => {
      if (busy) { toast("Wait for the reply to finish first."); return; }
      card.hidden = true;
      if (upgrade) await clearAndUpdate({ keepPinned: true, upgrade: true }); else await writeStory();
      if (!gone()) offerMemory(); // still there if it did not work
    };
  }
  offerMemory();
  // The cheaper model for the work behind the chat, if nobody chose one.
  if (activeConn) pickTaskModel().then(async (model) => {
    if (!model) return;
    activeConn = await getActiveConnection();
    if (gone()) return;
    toast(`${model} now does the work behind the chat, since it costs less. Your replies keep ${activeConn.model}.`, "info", { action: "Change", onAction: () => { location.hash = "#/connection"; } });
    if (!$("#offer", main).hidden) offerMemory();
  }).catch(() => {});
  // A bot that knows the real time can open after a long gap: one request,
  // and only if asked for.
  const awayMs = Date.now() - (chat.messages.at(-1)?.at ?? Date.now());
  if (hasConnection && bot.realTime && chat.messages.length && awayMs > 12 * 3600 * 1000) {
    const bar = $("#away-bar", main);
    $("#away-text", main).textContent = `It has been about ${awayText(awayMs)} since you two last spoke.`;
    $("#away-go", main).textContent = `Let ${bot.name} speak first`;
    bar.hidden = false;
    $("#away-close", main).addEventListener("click", () => { bar.hidden = true; });
    $("#away-go", main).addEventListener("click", () => {
      if (busy) return;
      bar.hidden = true;
      generate("new", { speaker: bot, note: `${userName()} has just come back after about ${awayText(awayMs)} away. Open with a short message that shows ${bot.name} noticed the time apart, in character.` });
    });
  }
  if (jumpTo) requestAnimationFrame(() => scrollToMessage(jumpTo));
  if (matchMedia("(hover: hover)").matches) input.focus();

  // ---------- Command palette ----------
  const unregister = registerCommands(() => {
    const c = (title, run, keywords = "", hint = "") => ({ group: "This chat", title, run, keywords, hint });
    return [
      c("New chat", () => $("#new-chat", main).click(), "start fresh"),
      c("Draw a Turning Point card", openCards, "fate tarot deck twist spark prompt card", "/card"),
      c("Paste from clipboard", pasteFromClipboard, "clipboard saved reply paste snippet", "/paste"),
      c(stageOn() ? "Hide character stage" : "Show character stage", toggleStage, "visual novel portrait sprite stage side", "Alt+V"),
      c("Find in this chat", () => chatFind.open(), "search filter jump message", "Ctrl+F"),
      c("Memory", openMemory, "summary remember"),
      c("Scene tracker", openScene, "where location"),
      c("Characters in this chat", openCast, "group cast add bot"),
      ...(bondTarget() ? [c("Bond", openBonds, "relationship meter chart")] : []),
      c("New chapter / time skip", () => openChapterDialog(), "chapter break skip scene divider"),
      c("Chapters in this chat", openChaptersList, "toc table of contents jump chapter"),
      c("Narrator / world event", () => openNarratorDialog(), "narrate narrator gm event world"),
      c("Pinned moments", openPinned, "pin remembered"),
      c(`${bot.name}'s journal`, openJournal, "diary"),
      c("Recap so far", showRecap, "summary what happened"),
      c("Turn into a story", openStory, "prose novel"),
      c("Suggest lore from this chat", openLoreSuggestions, "lorebook"),
      c("Change the model", () => openModelMenu($("#more", main)), "switch model", currentModel()),
      c("Ideas for what to say", showIdeas, "suggest replies", "Alt+S"),
      c("Write my reply", () => impersonate(), "impersonate draft", "Alt+W"),
      c("Direct the next reply", () => setDirecting(true), "note instruction", "Alt+D"),
      c("Move the plot", () => surprise("plot"), "surprise twist next event story forward"),
      c("A lighter moment", () => surprise("light"), "surprise funny warm comfort"),
      c("Raise the tension", () => surprise("tension"), "surprise drama conflict"),
      ...(contentLevel(settings, bot) !== "off" ? [c("Turn up the heat", () => surprise("heat"), "18+ nsfw romance intimacy sex spicy")] : []),
      c("Roll dice", openDice, "d20 roll random"),
      c(`Translate my message into ${chatLanguage()}`, translateOutgoing, "language", "Alt+T"),
      c(isTextingMode() ? "Switch to story mode (narration)" : "Switch to chat mode (dialogue only)", toggleTexting, "chat dialogue story narrative bubbles texting"),
      c("See the prompt", previewPrompt, "debug context"),
      c("Usage in this chat", openChatUsage, "tokens cost"),
      c("Liked replies", openLiked, "heart favourite style examples best"),
      c("Author's note", openAuthorNote, "instruction direction style rule lasting always steer"),
      c("Chat look & atmosphere", openLook, "background font text size appearance wallpaper avatar picture resize layout novel hide weather rain snow embers petals soundscape audio"),
      c(readOn() ? "Leave read mode" : "Read mode", toggleRead, "novel book privacy hide reading prose", "Alt+B"),
      c(sidebarHidden() ? "Show chat list" : "Hide chat list", toggleChats, "sidebar panel history focus"),
      c("Rename chat", rename, "title"),
      c("Edit my persona", editPersona, "who i am description me user"),
      c("Export chat", exportChat, "download save html markdown"),
      c("Delete chat", deleteChat, "remove"),
    ];
  });

  return {
    cleanup: () => {
      left = true;
      saveDraft(chat.id, input.value);
      clearTimeout(paceTimer);
      scroller.cleanup();
      unregister();
      controller?.abort();
      drafting?.abort();
      visualLayer.destroy();
      soundscape.destroy();
      // Leaving after a good stretch of chat: the bot writes in its journal.
      const every = Math.max(4, Number(settings.journal?.every) || 12);
      if (settings.journal?.auto !== false && activeConn && chat.messages.length - journalFrom() >= every) journalInBackground();
      document.removeEventListener("keydown", onGlobalKey);
      main.removeEventListener("focusout", settlePage);
      document.body.classList.remove("in-chat", "is-editing-msg");
      setBotLook(null);
    },
  };
}
