// Browser checks for MoonPaper: `npm test`.
// Builds library.json, serves public/ on a local port and drives Chromium with
// Playwright. Playwright is not a dependency of the site; install it once with
// `npm i -g playwright && npx playwright install chromium` if it is missing.
// Calls to /api/* answer 404 here, so tests that need the server fake its reply.
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { extname, join, normalize } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const PUBLIC = join(ROOT, "public");

let chromium, devices;
try {
  const require = createRequire(join(process.cwd(), "noop.js"));
  ({ chromium, devices } = require("playwright"));
} catch {
  console.error("Playwright is not installed. Run: npm i -g playwright && npx playwright install chromium");
  process.exit(1);
}

execFileSync(process.execPath, [join(ROOT, "scripts/build.js")], { stdio: "ignore" });

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path.startsWith("/api/")) { res.writeHead(404, { "content-type": "application/json" }); return res.end("{}"); }
  const file = normalize(join(PUBLIC, path === "/" ? "index.html" : path));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const SCREENS = ["#/", "#/explore", "#/personas", "#/lore", "#/settings", "#/connection", "#/account", "#/bot/new",
  "#/chat/builtin-Morgan", "#/scrapbook/builtin-Morgan", "#/bot/builtin-Morgan", "#/studio", "#/prompt"];
const PALETTES = ["greenhouse", "nightpost", "jirai", "mori", "nightshade", "paper", "storm", "frostmoon", "sith", "avalon", "mono", "ahs-murder", "ahs-coven", "ahs-freak", "ahs-hotel", "ahs-1984", "ahs-double", "ahs-apocalypse"];

const browser = await chromium.launch();
const results = [];
async function test(name, fn) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  try {
    await fn(page, ctx);
    if (errors.length) throw new Error(`page errors: ${errors.join(" | ")}`);
    results.push([true, name]);
  } catch (err) {
    results.push([false, name, err.message.split("\n")[0]]);
  }
  await ctx.close();
}
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const open = async (page, hash = "#/") => { await page.goto(BASE + hash, { waitUntil: "networkidle" }); await page.waitForTimeout(600); };
const go = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(700); };

// Contrast of a CSS colour against the page, resolved through a canvas pixel.
const CONTRAST = `(() => {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1; const cx = cv.getContext("2d", { willReadFrequently: true });
  const px = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (f, g) => { const a = px(f); return [0, 1, 2].map((i) => a[i] * a[3] + g[i] * (1 - a[3])); };
  const L = (c) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const cr = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const page = over(getComputedStyle(document.body).backgroundColor, [0, 0, 0]);
  return (el) => { const s = getComputedStyle(el); return Math.max(cr(over(s.borderTopColor, page), page), cr(over(s.backgroundColor, page), page)); };
})()`;

await test("every screen loads without page errors or sideways scroll on a phone", async (_p, ctx) => {
  const phone = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await phone.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page);
  const bad = [];
  for (const h of SCREENS) {
    await go(page, h);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) bad.push(`${h} +${over}px`);
  }
  await phone.close();
  assert(!errors.length, `page errors: ${errors.join(" | ")}`);
  assert(!bad.length, `sideways scroll: ${bad.join(", ")}`);
});

await test("every screen names itself in the browser tab", async (page) => {
  await open(page);
  const plain = [];
  for (const h of SCREENS) { await go(page, h); if ((await page.title()) === "MoonPaper") plain.push(h); }
  assert(!plain.length, `plain "MoonPaper" title on ${plain.join(", ")}`);
});

await test("button outlines reach 3:1 against the page in all 34 palette modes", async (page) => {
  await open(page);
  await page.evaluate(() => { const d = document.createElement("div"); d.id = "t-btns"; d.innerHTML = '<button class="btn">a</button><button class="btn btn-ghost">b</button><button class="btn btn-primary">c</button>'; document.querySelector("main").prepend(d); });
  // Full looks keep their colors in their own sheet, which loads the first time one is worn.
  await page.evaluate(async () => (await import("/js/looks.js")).setLook("palette", "nightpost"));
  await page.waitForLoadState("networkidle");
  const low = [];
  for (const pal of PALETTES) for (const mode of ["dark", "light"]) {
    await page.evaluate(async ([pal, mode]) => { const r = document.documentElement; r.dataset.theme = mode; r.dataset.corners = (await import("/js/looks.js")).cornersFor(pal); if (pal === "paper") delete r.dataset.palette; else r.dataset.palette = pal; }, [pal, mode]);
    await page.waitForTimeout(400);
    const vals = await page.evaluate(`[...document.querySelectorAll("#t-btns .btn")].map(${CONTRAST})`);
    vals.forEach((v, i) => { if (v < 3) low.push(`${pal}/${mode} ${["default", "ghost", "primary"][i]} ${v.toFixed(2)}`); });
  }
  assert(!low.length, `under 3:1: ${low.join(", ")}`);
});

await test("Every full look and Horror Story season reads at 7:1 for story text and 4.5:1 for the rest, and match PALETTES", async (page) => {
  await open(page);
  const bad = await page.evaluate(async () => {
    const { PALETTES, contrast } = await import("/js/looks.js");
    const out = [];
    const root = document.documentElement;
    root.removeAttribute("style"); // the default accent is set inline
    for (const p of PALETTES.filter((x) => /^ahs-|^(greenhouse|nightpost|jirai|mori)$/.test(x.key))) {
      for (const mode of ["light", "dark"]) {
        root.dataset.palette = p.key; root.dataset.theme = mode;
        const css = getComputedStyle(root);
        const v = (n) => css.getPropertyValue(`--${n}`).trim();
        for (const [k, hex] of Object.entries(p.modes[mode])) if (v(k) !== hex) out.push(`${p.key} ${mode} --${k} is ${v(k)}, PALETTES has ${hex}`);
        // Your own turns sit on a panel 7% darker (or lighter) than the page.
        const [ink, paper] = [v("ink"), v("bg")].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
        const panel = `#${ink.map((c, i) => Math.round(c * .07 + paper[i] * .93).toString(16).padStart(2, "0")).join("")}`;
        for (const ground of ["bg", "surface", "raised", "fill"]) for (const k of ["ink", "narration", "spark"]) {
          if (contrast(v(k), panel) < 7) out.push(`${p.key} ${mode} ${k} on your own message ${contrast(v(k), panel).toFixed(2)}`);
          if (contrast(v(k), v(ground)) < 7) out.push(`${p.key} ${mode} ${k} on ${ground} ${contrast(v(k), v(ground)).toFixed(2)}`);
        }
        for (const ground of ["bg", "surface", "raised", "fill"]) {
          for (const k of ["muted", "accent", "danger", "ok"]) if (contrast(v(k), v(ground)) < 4.5) out.push(`${p.key} ${mode} ${k} on ${ground} ${contrast(v(k), v(ground)).toFixed(2)}`);
        }
        if (contrast(v("on-primary"), v("primary")) < 4.5) out.push(`${p.key} ${mode} on-primary`);
        if (contrast(v("on-accent"), v("accent")) < 4.5) out.push(`${p.key} ${mode} on-accent`);
      }
    }
    return out;
  });
  assert(!bad.length, bad.slice(0, 6).join("; "));
});

await test("a season brings its own link color and corners, and leaves other themes alone", async (page) => {
  await open(page);
  const r = await page.evaluate(async () => {
    const L = await import("/js/looks.js");
    const root = document.documentElement;
    const now = () => ({ accent: getComputedStyle(root).getPropertyValue("--accent").trim(), corners: root.dataset.corners, head: L.getLook("headFont") });
    L.setLook("palette", "nightshade"); const before = now();
    L.setLook("palette", "ahs-hotel"); const season = now(), snap = L.captureLookSnapshot();
    L.setLook("accent", "#336699"); const picked = now();
    L.setLook("accent", ""); const back = now();
    L.setLook("palette", "nightshade"); const after = now();
    L.setLook("palette", "ahs-hotel"); L.applyLookSnapshot(snap); const synced = now();
    return { before, season, picked, back, after, synced };
  });
  assert(r.before.corners === "theme" && r.before.head === "instrument", `Nightshade: ${JSON.stringify(r.before)}`);
  assert(r.season.corners === "theme" && r.season.head === "marcellus" && /^#/.test(r.season.accent), `season look: ${JSON.stringify(r.season)}`);
  assert(r.picked.accent !== r.season.accent, "a reader's own accent was ignored");
  assert(JSON.stringify(r.back) === JSON.stringify(r.season), "going back to the theme's own did not");
  assert(JSON.stringify(r.after) === JSON.stringify(r.before), `the season leaked into Nightshade: ${JSON.stringify(r.after)}`);
  assert(JSON.stringify(r.synced) === JSON.stringify(r.season), "a synced look lost the season");
});

await test("a full look loads its art only when worn, fills the look slots, and leaves other themes bare", async (page, ctx) => {
  const got = [];
  page.on("response", (r) => { const p = new URL(r.url()).pathname; if (p.startsWith("/looks/")) got.push([p, r.status()]); });
  // Here before The Night Post, on what was then the default: nothing saved but the look cache.
  await ctx.addInitScript(() => { if (!localStorage.getItem("seeded")) { localStorage.setItem("seeded", "1"); localStorage.setItem("looks", '{"vars":{},"links":[]}'); } });
  await open(page);
  await page.evaluate(async () => {
    const S = await import("/js/store.js");
    await S.chats.save({ id: "np", botId: "builtin-Morgan", title: "A letter", model: "", createdAt: 1, updatedAt: Date.now(), messages: [{ id: "a", role: "assistant", swipes: ["Hello."], swipeIndex: 0, meta: [{}], at: Date.now() }, { id: "c", role: "chapter", title: "Later", at: Date.now() }] });
  });
  const slots = () => page.evaluate(() => ["look-topper", "look-seal", "look-mark"].map((c) => { const e = document.querySelector(`.${c}`); return e ? getComputedStyle(e).display : "missing"; }).join());
  await page.reload({ waitUntil: "networkidle" });
  assert(await page.evaluate(() => document.documentElement.dataset.palette) === "nightshade", "someone on the old default was moved to the new look");
  assert(await slots() === "block,none,none", `slots on Nightshade: ${await slots()}`);
  assert(got.some((g) => g[0].endsWith("wall-nightshade-night.webp")) && !got.some((g) => /wall-(?!nightshade)|wallpaper|nightpost|bow/.test(g[0])), `Nightshade loaded ${got.map((g) => g[0]).join(", ")}`);
  await page.evaluate(async () => (await import("/js/looks.js")).setLook("palette", "nightpost"));
  await page.waitForLoadState("networkidle"); await page.waitForTimeout(500);
  assert(await slots() === "block,block,block", `slots on The Night Post: ${await slots()}`);
  assert(got.length > 3 && got.every((g) => g[1] === 200), `look files: ${JSON.stringify(got)}`);
  await page.evaluate(async () => (await import("/js/looks.js")).setLook("palette", "avalon"));
  assert(await slots() === "block,none,none", "The Night Post leaked into Avalon");
  // A second full look needs only its own sheet: the same slots take its art.
  await page.addStyleTag({ content: ':root[data-palette="avalon"] .look-seal { display: block; width: 40px; height: 40px; }' });
  assert(await slots() === "block,block,none", "another look could not use the slots");
});

await test("a first visit opens in The Greenhouse with its own corners and heading font, and the fixed layout", async (page) => {
  await open(page);
  const r = await page.evaluate(async () => {
    const L = await import("/js/looks.js"); const d = document.documentElement.dataset;
    return { palette: d.palette, corners: d.corners, surface: d.surface, textures: d.textures, measure: d.measure, density: d.chatDensity, head: L.getLook("headFont"), saved: localStorage.getItem("palette") };
  });
  assert(r.palette === "greenhouse" && r.corners === "theme" && r.head === "alice" && r.saved === null, JSON.stringify(r));
  assert(r.surface === "soft" && r.textures === "fgo" && r.measure === "compact" && r.density === "cozy", `layout: ${JSON.stringify(r)}`);
});

await test("someone who was on The Night Post by default keeps it, and retired settings are cleared", async (page, ctx) => {
  await ctx.addInitScript(() => { if (!localStorage.getItem("seeded")) { localStorage.setItem("seeded", "1"); localStorage.setItem("lookEra", "2"); localStorage.setItem("corners", "sharp"); localStorage.setItem("surfaceStyle", "flat"); } });
  await open(page);
  const r = await page.evaluate(() => ({ palette: document.documentElement.dataset.palette, corners: document.documentElement.dataset.corners, surface: document.documentElement.dataset.surface, left: ["corners", "surfaceStyle"].map((k) => localStorage.getItem(k)) }));
  assert(r.palette === "nightpost" && r.corners === "theme" && r.surface === "soft", JSON.stringify(r));
  assert(r.left.every((v) => v === null), `retired settings left behind: ${r.left}`);
});

const fillStorage = (page) => page.evaluate(() => {
  IDBObjectStore.prototype.put = () => { throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); };
});

await test("when storage is full, a message goes back in the box and the notice leads to Storage", async (page) => {
  let calls = 0;
  await page.route("**/api/chat", (route) => { calls++; return route.fulfill({ contentType: "application/json", body: "{}" }); });
  await open(page);
  await page.evaluate(async () => {
    const store = await import("/js/store.js");
    await store.setMeta({ tourSeen: true });
    await store.saveConnections([store.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "m" })]);
  });
  await go(page, "#/chat/builtin-Morgan");
  await fillStorage(page);
  await page.fill("#input", "Will this be kept?");
  await page.click("#send");
  await page.waitForSelector("#toasts .is-storage");
  assert(await page.inputValue("#input") === "Will this be kept?", "the typed message was lost");
  assert(calls === 0, "a reply was asked for although the message was not saved");
  await page.click("#toasts .is-storage .link-btn, #toasts .is-storage button:not(.icon-btn)");
  await page.waitForTimeout(600);
  assert(await page.evaluate(() => location.hash) === "#/settings/data", "the notice does not open Storage");
});

await test("a restore that fails part way changes nothing", async (page) => {
  await open(page);
  const r = await page.evaluate(async () => {
    const S = await import("/js/store.js");
    const backup = await S.exportAll({ includeKeys: false });
    const names = async () => JSON.stringify((await S.bots.all()).map((b) => b.name).sort());
    const before = await names();
    backup.bots = backup.bots.map((b) => ({ ...b, name: `${b.name} changed` }));
    const put = IDBObjectStore.prototype.put; let n = 0;
    IDBObjectStore.prototype.put = function (...a) { if (++n > 2) throw new DOMException("Full", "QuotaExceededError"); return put.apply(this, a); };
    let err; try { await S.importAll(backup); } catch (e) { err = e; }
    IDBObjectStore.prototype.put = put;
    return { name: err?.name, same: before === await names(), tried: n };
  });
  assert(r.name === "StorageError" && r.tried > 2, `expected a StorageError part way, got ${JSON.stringify(r)}`);
  assert(r.same, "a failed restore changed some characters");
});

await test("Explore says why it did not load, and Try again works", async (page) => {
  let fail = true;
  await page.route("**/api/community**", (route) => (fail ? route.abort() : route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [], bots: [], creators: [] }) })));
  await open(page, "#/explore");
  await page.waitForSelector("#comm-retry");
  assert(/connection/i.test(await page.innerText("#comm-grid-slot")), "the error does not say what to check");
  fail = false;
  await page.click("#comm-retry");
  await page.waitForFunction(() => !document.querySelector("#comm-retry"));
});

await test("the explicit content prompt is sent only at the Explicit level",async (page) => {
  await open(page);
  const sent = await page.evaluate(async () => {
    const { buildPrompt } = await import("/js/prompt.js");
    const store = await import("/js/store.js");
    const bot = await store.bots.get("builtin-Morgan");
    const preset = (await store.getPresets())[0];
    const base = await store.getSettings();
    const has = (b, content) => JSON.stringify(buildPrompt({ bot: b, persona: { name: "You" }, preset, settings: { ...base, content }, history: [], loreEntries: [] })).includes("NO FADE TO BLACK");
    return {
      off: has(bot, { adult: false, level: "off" }),
      mature: has(bot, { adult: true, level: "mature" }),
      explicit: has(bot, { adult: true, level: "explicit" }),
      safeBot: has({ ...bot, contentMode: "safe" }, { adult: true, level: "explicit" }),
    };
  });
  assert(!sent.off && !sent.mature && sent.explicit && !sent.safeBot, `sent: ${JSON.stringify(sent)}`);
  // Age goes by the scene, at every level that allows romance.
  const ages = await page.evaluate(async () => { const { contentRule } = await import("/js/prompt.js"); return ["mature", "explicit"].map((l) => contentRule(l).includes("a child in a body that grew early")); });
  assert(ages.every(Boolean), "a level does not say that a character's age in the scene decides");
});

await test("each prompt preset keeps its own temperature, and a character's own value still wins", async (page) => {
  await open(page, "#/prompt");
  // Make a second preset, give it its own temperature, then switch back.
  await page.click("#p-new");
  await page.fill("#pd-input", "Hot");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  await page.fill("#gen-temperature", "1.5");
  await page.waitForTimeout(700);
  const firstId = await page.$eval("#preset option", (o) => o.value);
  await page.selectOption("#preset", firstId);
  await page.waitForTimeout(400);
  const shownFirst = await page.inputValue("#gen-temperature");
  const got = await page.evaluate(async () => {
    const { generationParams } = await import("/js/prompt.js");
    const store = await import("/js/store.js");
    const [presets, s] = await Promise.all([store.getPresets(), store.getSettings()]);
    const hot = presets.find((p) => p.name === "Hot");
    return {
      hot: generationParams(s, {}, hot).temperature,
      first: generationParams(s, {}, presets[0]).temperature,
      botWins: generationParams(s, { gen: { temperature: 0.3 } }, hot).temperature,
    };
  });
  assert(got.hot === 1.5 && got.first !== 1.5 && got.botWins === 0.3 && shownFirst !== "1.5", `got: ${JSON.stringify(got)}, first preset shows ${shownFirst}`);
});

await test("withdrawn model presets leave only if unedited, and an old Default moves to the new prompts", async (page) => {
  await open(page, "#/prompt");
  const r = await page.evaluate(async () => {
    const store = await import("/js/store.js");
    const { db } = await import("/js/db.js");
    const oldDefault = "You are {{char}}. Write {{char}}'s next reply in a fictional roleplay with {{user}}.\n" +
      "Stay in character at all times. Be vivid and specific, move the scene forward, and react to what {{user}} actually said.\n" +
      "Never speak, think, or act for {{user}}. Never mention being an AI.";
    const gemini = "<role>You are {{char}} in an ongoing fictional roleplay with {{user}}.</role>\n" +
      "<task>Write {{char}}'s next reply only.</task>\n" +
      "<style>\n" +
      "- Rich, specific prose: show actions, dialogue, body language and the setting through concrete detail. Aim for two to four paragraphs.\n" +
      "- Stay true to {{char}}'s personality, voice and goals as described, flaws included.\n" +
      "- Respond to what {{user}} did. Do not repeat or paraphrase {{user}}'s message back.\n" +
      "- Move the scene forward with a new action, decision or complication.\n" +
      "</style>\n" +
      "<rules>Never write {{user}}'s words, actions, thoughts or feelings. Never mention being an AI.</rules>";
    await db.setKV("presets", [
      { ...store.DEFAULT_PRESET, main: oldDefault, postHistory: "" },
      { ...store.DEFAULT_PRESET, id: "builtin-gemini", name: "Google Gemini", main: gemini, builtin: true },
      { ...store.DEFAULT_PRESET, id: "builtin-claude", name: "Claude", main: "My own edit.", builtin: true },
      { ...store.DEFAULT_PRESET, id: "mine", name: "Mine", main: oldDefault },
    ]);
    const list = await store.getPresets();
    const byId = Object.fromEntries(list.map((p) => [p.id, p]));
    const out = {
      ids: list.map((p) => p.id),
      defaultIsNew: byId.default.main === store.DEFAULT_MAIN_PROMPT && byId.default.postHistory === store.DEFAULT_POST_HISTORY,
      mineKept: byId.mine?.main === oldDefault,
    };
    await db.setKV("presets", null);
    out.fresh = (await store.getPresets()).map((p) => p.id);
    return out;
  });
  assert(!r.ids.includes("builtin-gemini") && r.ids.includes("builtin-claude"), `ids: ${r.ids}`);
  assert(r.defaultIsNew && r.mineKept, `default upgraded: ${r.defaultIsNew}, own preset kept: ${r.mineKept}`);
  assert(r.fresh.length === 1 && r.fresh[0] === "default", `a new user gets: ${r.fresh}`);
});

await test("OpenAI reasoning models get max_completion_tokens and no temperature", async (page) => {
  await open(page);
  const sent = [];
  await page.route("https://api.openai.com/**", async (route) => { sent.push(route.request().postDataJSON()); await route.fulfill({ json: { choices: [{ message: { content: "ok" } }] } }); });
  await page.route("**/api/relay**", async (route) => { const b = route.request().postDataJSON(); sent.push(b.body ?? b); await route.fulfill({ json: { choices: [{ message: { content: "ok" } }] } }); });
  await page.evaluate(async () => {
    const { chatCompletion } = await import("/js/api.js");
    const base = { id: "t", baseUrl: "https://api.openai.com/v1", apiKey: "x", mode: "direct" };
    for (const model of ["gpt-5", "gpt-4.1"]) {
      try { await chatCompletion({ ...base, model }, { messages: [{ role: "user", content: "hi" }], temperature: 0.8, max_tokens: 500, stream: false }, { retries: 0 }); } catch { /* reply shape may differ */ }
    }
  });
  const [r, plain] = sent;
  assert(sent.length === 2, `requests seen: ${sent.length}`);
  assert(!("temperature" in r) && !("max_tokens" in r) && r.max_completion_tokens === 500, `gpt-5 body: ${JSON.stringify(r)}`);
  assert(plain.temperature === 0.8 && plain.max_tokens === 500, `gpt-4.1 body: ${JSON.stringify(plain)}`);
});

await test("DeepSeek gets instructions after the chat as notes inside it, and other models keep system messages", async (page) => {
  await open(page);
  const sent = [];
  await page.route("https://api.deepseek.com/**", async (route) => { sent.push(route.request().postDataJSON()); await route.fulfill({ json: { choices: [{ message: { content: "ok" } }] } }); });
  await page.route("https://api.openai.com/**", async (route) => { sent.push(route.request().postDataJSON()); await route.fulfill({ json: { choices: [{ message: { content: "ok" } }] } }); });
  await page.evaluate(async () => {
    const { chatCompletion } = await import("/js/api.js");
    const messages = [
      { role: "system", content: "MAIN" }, { role: "assistant", content: "hello" }, { role: "user", content: "u1" },
      { role: "system", content: "WORLD" }, { role: "assistant", content: "a1" }, { role: "user", content: "u2" }, { role: "system", content: "POST" },
    ];
    for (const baseUrl of ["https://api.deepseek.com/v1", "https://api.openai.com/v1"]) {
      try { await chatCompletion({ id: baseUrl, baseUrl, apiKey: "x", mode: "direct", model: "m" }, { messages, stream: false }, { retries: 0 }); } catch { /* reply shape may differ */ }
    }
  });
  const [ds, oa] = sent;
  assert(sent.length === 2, `requests seen: ${sent.length}`);
  const roles = ds.messages.map((m) => m.role).join(",");
  assert(roles === "system,assistant,user,assistant,user", `DeepSeek roles: ${roles}`);
  assert(ds.messages.at(-1).content.endsWith("<system_note>\nPOST\n</system_note>") && ds.messages.at(-1).content.includes("u2"), `DeepSeek last: ${ds.messages.at(-1).content}`);
  assert(oa.messages.filter((m) => m.role === "system").length === 3, `OpenAI roles: ${oa.messages.map((m) => m.role).join(",")}`);
});

await test("the Anti-Drift window moves in steps of ten, so its start stays put for several turns", async (page) => {
  await open(page);
  const starts = await page.evaluate(async () => {
    const { buildAntiDriftContextSlice } = await import("/js/prompt.js");
    const msg = (i) => ({ role: i % 2 ? "assistant" : "user", content: `message ${i}` });
    return [24, 30, 33, 34, 43, 44].map((n) => {
      const history = Array.from({ length: n }, (_, i) => msg(i));
      const s = buildAntiDriftContextSlice({ messages: history }, { id: "b", name: "B" }, {
        settings: { memory: { windowSize: 24 } }, history, sessionMemory: { anti_drift_enabled: true, sliding_window_size: 24 },
      });
      return [s.effectiveStart, s.recentMessages.length];
    });
  });
  assert(JSON.stringify(starts) === JSON.stringify([[0, 24], [0, 30], [0, 33], [10, 24], [10, 33], [20, 24]]), `starts: ${JSON.stringify(starts)}`);
});

await test("the memory panel edits, forgets and adds, and keeps what a background update brings", async (page) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // Memory updates wait for `release`; chat replies come straight back.
  let updates = 0, release = () => {}, held = Promise.resolve();
  const hold = () => { held = new Promise((r) => { release = r; }); };
  await page.route("**/api/chat", async (route) => {
    const memory = route.request().postData().includes("Memory Engine for a long roleplay");
    if (memory) { updates++; await held; }
    const content = memory
      ? "<world_state><era_and_place>The harbour, dawn</era_and_place></world_state><character_mind><stance_toward_user>Model view</stance_toward_user></character_mind><memory_ops></memory_ops>"
      : "Speak.";
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }) });
  });
  await open(page);
  await page.evaluate(async () => {
    const store = await import("/js/store.js");
    await store.setMeta({ tourSeen: true });
    await store.saveConnections([store.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "m" })]);
    const messages = Array.from({ length: 12 }, (_, i) => (i % 2
      ? { id: `u${i}`, role: "user", content: "Hello.", at: Date.now() }
      : { id: `a${i}`, role: "assistant", swipes: ["State your business."], swipeIndex: 0, meta: [{}], at: Date.now() }));
    const item = (id, text) => ({ id, kind: "fact", text, importance: 3, created_at_msg: 4, superseded_at_msg: null });
    await store.chats.save({ id: "mem-chat", botId: "builtin-Morgan", title: "Chat 1", model: "", createdAt: Date.now(), messages,
      session_memory: { anti_drift_enabled: true, last_synced_message_index: 12, world_state: { era_and_place: "The throne room", active_friction: "A cold war" },
        character_mind: { stance_toward_user: "Suspicious" }, memory_bank: [item("m1", "They met at the bridge."), item("m2", "Morgan hates apples.")] } });
  });
  const saved = () => page.evaluate(async () => (await (await import("/js/store.js")).chats.get("mem-chat")).session_memory);
  await go(page, "#/chat/builtin-Morgan");

  await page.click("#memory");
  assert((await page.innerText("dialog[open] h2")).includes("Morgan remembers"), "title");
  await page.fill("#cm-stance", "Starting to trust them");
  await page.fill('[data-mem-id="m1"] textarea', "They met at the old bridge.");
  await page.click('[data-mem-id="m2"] [data-mem-act="forget"]');
  await page.fill("#ad-add-text", "Morgan owes them a favour.");
  await page.press("#ad-add-text", "Enter");
  await page.click('dialog[open] button[value="ok"]');
  await page.waitForTimeout(500);
  let sm = await saved();
  const active = sm.memory_bank.filter((x) => x.superseded_at_msg == null).map((x) => x.text).sort().join("|");
  assert(active === "Morgan owes them a favour.|They met at the old bridge.", `active memories: ${active}`);
  assert(sm.character_mind.stance_toward_user === "Starting to trust them", `stance: ${sm.character_mind.stance_toward_user}`);
  assert(sm.world_state.active_friction === "A cold war", "an untouched field changed");

  // The button ignores the pointer while an update runs; the phone menu and Ctrl+K do not.
  const openWhileBusy = () => page.evaluate(() => document.querySelector("#memory").click());

  // An update that lands while the panel is open is kept; the edited field wins.
  const sendUntilUpdate = async () => {
    const before = updates;
    hold();
    for (let i = 0; i < 8 && updates === before; i++) { await page.fill("#input", "Go on."); await page.click("#send"); await page.waitForTimeout(500); }
    assert(updates > before, "no background update started");
  };
  await sendUntilUpdate();
  await openWhileBusy();
  await page.fill("#cm-stance", "Mine, while open");
  release();
  await page.waitForTimeout(600);
  await page.click('dialog[open] button[value="ok"]');
  await page.waitForTimeout(500);
  sm = await saved();
  assert(sm.world_state.era_and_place === "The harbour, dawn", `update lost: ${sm.world_state.era_and_place}`);
  assert(sm.character_mind.stance_toward_user === "Mine, while open", `edit lost: ${sm.character_mind.stance_toward_user}`);

  // Saved while an update is still running: the update starts over from the edit.
  await sendUntilUpdate();
  await openWhileBusy();
  await page.fill("#ws-threads", "Return the ring");
  await page.click('dialog[open] button[value="ok"]');
  const n = updates;
  release();
  await page.waitForTimeout(900);
  sm = await saved();
  assert(updates === n + 1, `updates after the edit: ${updates - n}`);
  assert(sm.world_state.open_threads === "Return the ring", `edit overwritten: ${sm.world_state.open_threads}`);
});

await test("Not <name> rewrites the last reply, is followed in later replies, and can be taken back", async (page) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const sent = [];
  await page.route("**/api/chat", async (route) => {
    const body = route.request().postData();
    const memory = body.includes("Memory Engine for a long roleplay");
    if (!memory) sent.push(body);
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content: memory ? "<world_state></world_state>" : `Version ${sent.length}.` }, finish_reason: "stop" }] }) });
  });
  await open(page);
  await page.evaluate(async () => {
    const store = await import("/js/store.js");
    await store.setMeta({ tourSeen: true });
    await store.saveConnections([store.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "m" })]);
    const bot = await store.bots.get("builtin-Morgan");
    await store.bots.setLiked(bot, [{ key: "a1:0", chatId: "not-chat", text: "Oh, thank you so much!", at: 1 }]);
    await store.chats.save({ id: "not-chat", botId: bot.id, title: "Chat 1", model: "", createdAt: Date.now(), messages: [
      { id: "a0", role: "assistant", swipes: ["Speak."], swipeIndex: 0, meta: [{ greeting: true }], at: Date.now() },
      { id: "u0", role: "user", content: "A gift.", at: Date.now() },
      { id: "a1", role: "assistant", swipes: ["Oh, thank you so much!"], swipeIndex: 0, meta: [{}], at: Date.now() }] });
  });
  const read = () => page.evaluate(async () => {
    const store = await import("/js/store.js");
    return { bot: await store.bots.get("builtin-Morgan"), msg: (await store.chats.get("not-chat")).messages.find((x) => x.id === "a1") };
  });
  await go(page, "#/chat/builtin-Morgan");
  const button = page.locator('[data-id="a1"] [data-action="not-them"]');
  assert((await button.innerText()).trim() === "Not Morgan", "button label");
  await button.click();
  await page.click('dialog[open] [data-off="0"]');
  await page.fill("#not-text", "Morgan never thanks anyone.");
  await page.click("#not-go");
  await page.waitForTimeout(800);
  let { bot, msg } = await read();
  assert(msg.swipes.join("|") === "Oh, thank you so much!|Version 1." && msg.swipeIndex === 1, `versions: ${JSON.stringify(msg.swipes)}`);
  assert(bot.lessons.length === 2 && !bot.liked.length, `lessons ${bot.lessons.length}, liked ${bot.liked.length}`);
  assert(sent.length === 1 && sent[0].includes("rejected your last version") && sent[0].includes("Oh, thank you so much!"), "the rewrite was not told what was rejected");

  // The next reply follows the lessons, but no longer carries the rejected text.
  await page.fill("#input", "And now?");
  await page.click("#send");
  await page.waitForTimeout(800);
  assert(sent.length === 2 && sent[1].includes("Morgan never thanks anyone.") && sent[1].includes("Never make Morgan softer"), "lessons not sent");
  assert(!sent[1].includes("Oh, thank you so much!") && !sent[1].includes("rejected your last version"), "the rejected version leaked into the next reply");

  // Without "Remember this", only the rewrite is affected.
  await page.locator('[data-action="not-them"]').click();
  await page.fill("#not-text", "Just this once.");
  await page.uncheck("#not-keep");
  await page.click("#not-go");
  await page.waitForTimeout(800);
  assert(sent[2].includes("Just this once.") && (await read()).bot.lessons.length === 2, "a one-off was remembered");

  // An older reply is only remembered, never rewritten.
  await page.locator('[data-id="a1"]').hover();
  await page.click('[data-id="a1"] [data-action="msg-menu"]');
  await page.getByRole("menuitem", { name: /^Not Morgan/ }).click();
  assert(await page.isDisabled("#not-go"), "nothing to remember, yet the button works");
  await page.click('dialog[open] [data-off="4"]');
  await page.click("#not-go");
  await page.waitForTimeout(500);
  assert(sent.length === 3 && (await read()).bot.lessons.length === 3, "older reply");

  await page.click("#memory");
  await page.locator("#mem-lessons [data-unlearn]").first().click();
  await page.click('dialog[open] button[value="ok"]');
  await page.waitForTimeout(500);
  ({ bot } = await read());
  assert(bot.lessons.length === 2 && bot.lessons.some((x) => x.text === "Morgan never thanks anyone."), "take back");
});

await test("a change in the character names the message that caused it, and can be kept, undone or rewound", async (page) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  let report = '<change message="12">Morgan starts to trust them, because they gave the ring back.</change>', memoryAsks = [], replies = [];
  await page.route("**/api/chat", async (route) => {
    const body = route.request().postData();
    const memory = body.includes("Memory Engine for a long roleplay");
    (memory ? memoryAsks : replies).push(body);
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content: memory
      ? `<character_mind><stance_toward_user>Trusts them a little</stance_toward_user></character_mind>${report}` : "Hm." }, finish_reason: "stop" }] }) });
  });
  await open(page);
  await page.evaluate(async () => {
    const store = await import("/js/store.js");
    await store.setMeta({ tourSeen: true });
    await store.saveConnections([store.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "m" })]);
    const messages = Array.from({ length: 13 }, (_, i) => (i % 2
      ? { id: `u${i}`, role: "user", content: i === 11 ? "Here is your ring." : "Hello.", at: Date.now() }
      : { id: `a${i}`, role: "assistant", swipes: ["Hm."], swipeIndex: 0, meta: [{}], at: Date.now() }));
    await store.chats.save({ id: "chg", botId: "builtin-Morgan", title: "Chat 1", model: "", createdAt: Date.now(), messages,
      session_memory: { anti_drift_enabled: true, last_synced_message_index: 9, world_state: { era_and_place: "Hall" }, character_mind: { stance_toward_user: "Suspicious" } } });
  });
  const mem = () => page.evaluate(async () => (await (await import("/js/store.js")).chats.get("chg")).session_memory);
  const update = async () => { await page.click("#memory"); await page.click("#ad-sync-now"); await page.waitForTimeout(700); await page.click('dialog[open] button[value="cancel"]'); await page.waitForTimeout(400); };
  await go(page, "#/chat/builtin-Morgan");

  // A change that names no real message is not recorded.
  report = '<change message="99">Morgan is suddenly in love.</change>';
  await update();
  assert(!(await mem()).changes.length, "a change without a cause was recorded");
  await page.evaluate(async () => { const s = await import("/js/store.js"); const c = await s.chats.get("chg"); c.session_memory.character_mind.stance_toward_user = "Suspicious"; await s.chats.save(c); });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(600);

  report = '<change message="12">Morgan starts to trust them, because they gave the ring back.</change>';
  await update();
  assert(memoryAsks.at(-1).includes("#12 ") && memoryAsks.at(-1).includes("Here is your ring."), "messages are not numbered");
  await update(); // the same cause is not recorded twice
  let sm = await mem();
  assert(sm.changes.length === 1 && sm.changes[0].messageId === "u11" && sm.changes[0].from === "Suspicious", `changes: ${JSON.stringify(sm.changes)}`);
  assert(await page.locator('[data-id="u11"] + .change-mark').count() === 1, "no mark under the message");
  assert(!(await page.locator("#toasts").innerText()).includes("changed Morgan"), "a pop-up covers the composer");

  await page.click("[data-change]");
  assert((await page.innerText("dialog[open]")).includes("Here is your ring."), "the cause is not quoted");
  await page.click("#chg-keep");
  await page.waitForTimeout(300);
  await page.fill("#input", "Well?");
  await page.click("#send");
  await page.waitForTimeout(700);
  assert((await mem()).changes[0].kept && replies.at(-1).includes("The story has changed Morgan"), "a kept change is not sent");

  await page.click("[data-change]");
  await page.click("#chg-no");
  await page.waitForTimeout(300);
  sm = await mem();
  assert(sm.changes[0].rejected && sm.character_mind.stance_toward_user === "Suspicious", `undo: ${sm.character_mind.stance_toward_user}`);
  assert(await page.locator("[data-change]").count() === 0, "an undone change still shows");
  await page.fill("#input", "And?");
  await page.click("#send");
  await page.waitForTimeout(700);
  assert(replies.at(-1).includes("These are not true of Morgan"), "the undone change is not ruled out");

  const cut = await page.evaluate(async () => {
    const { trimMemory } = await import("/js/memory.js");
    const messages = Array.from({ length: 14 }, (_, i) => ({ id: `m${i + 1}` }));
    const chat = { messages, session_memory: { last_synced_message_index: 14, character_mind: { stance_toward_user: "B" }, memory_bank: [], changes: [{ id: "c", text: "x", from: "A", to: "B", messageId: "m12", version: 0, at_msg: 12 }] } };
    return [11, 12].map((n) => { const s = trimMemory(chat, n).session_memory; return `${s.changes.length}${s.character_mind.stance_toward_user}`; }).join();
  });
  assert(cut === "0A,1B", `rewind: ${cut}`);
});

await test("the Dossier tells how a character changed in story order, once per change, and links to the message", async (page) => {
  await open(page);
  await page.evaluate(async () => {
    const store = await import("/js/store.js");
    await store.setMeta({ tourSeen: true });
    const messages = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, role: "user", content: `Line ${i}`, at: 1e12 + i }));
    const change = (n, more = {}) => ({ id: `c${n}`, text: `Change ${n}`, from: `Felt ${n}`, to: `Felt ${n + 1}`, messageId: `m${n}`, version: 0, at_msg: n + 1, ...more });
    const save = (id, title, createdAt, changes) => store.chats.save({ id, title, createdAt, botId: "builtin-Morgan", messages, session_memory: { character_mind: { stance_toward_user: "Felt last" }, changes } });
    await save("one", "First story", 1, [9, 1, 2, 3, 4, 5, 6, 7].map((n) => change(n)).concat(change(8, { rejected: true }), change(10, { messageId: "gone" })));
    await save("two", "Its branch", 2, [change(1), change(2), change(12)]);
  });
  await go(page, "#/scrapbook/builtin-Morgan");
  const seen = () => page.locator("#scrap-changes .arc-text:visible").allInnerTexts();
  let texts = (await seen()).sort().join();
  assert(texts === [12, 3, 4, 5, 6, 7, 9].map((n) => `Change ${n}`).sort().join(), `shown: ${texts}`);
  await page.click('[data-expand="arc"]');
  const first = page.locator(".arc", { hasText: "First story" });
  texts = (await first.locator(".arc-text").allInnerTexts()).join();
  assert(texts === [1, 2, 3, 4, 5, 6, 7, 9].map((n) => `Change ${n}`).join(), `order: ${texts}`);
  assert((await first.innerText()).includes("Felt 1") && (await first.innerText()).includes("Felt last"), "first and last feeling");
  await first.locator("a", { hasText: "Open in story" }).last().click();
  await page.waitForTimeout(900);
  assert(await page.locator('[data-id="m9"] + .change-mark').isVisible(), "the link does not reach the message");
});

await test("a long memory update sends the newest messages, and other speakers never get this character's mind", async (page) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const asks = [], replies = [];
  await page.route("**/api/chat", async (route) => {
    const body = route.request().postData();
    const memory = body.includes("Memory Engine for a long roleplay");
    (memory ? asks : replies).push(body);
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content: memory ? "<memory_ops></memory_ops>" : "Hm." }, finish_reason: "stop" }] }) });
  });
  await open(page);
  await page.evaluate(async () => {
    const store = await import("/js/store.js");
    await store.setMeta({ tourSeen: true });
    await store.saveConnections([store.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "m" })]);
    const messages = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, role: i % 2 ? "user" : "assistant", at: Date.now(),
      ...(i % 2 ? { content: `MARK${i}. ${"word ".repeat(150)}` } : { swipes: [`MARK${i}. ${"word ".repeat(150)}`], swipeIndex: 0, meta: [{}] }) }));
    await store.chats.save({ id: "long", botId: "builtin-Morgan", castIds: ["builtin-Rimuru"], title: "Long", model: "", createdAt: Date.now(), messages,
      session_memory: { anti_drift_enabled: true, last_synced_message_index: 40, character_mind: { private_agenda: "SECRETPLAN" },
        changes: [{ id: "c", text: "BIGCHANGE", from: "a", to: "b", messageId: "m39", version: 0, at_msg: 40 }] } });
  });
  await go(page, "#/chat/builtin-Morgan");
  await page.click("#memory");
  await page.click("#ad-sync-now");
  await page.waitForTimeout(700);
  assert(asks[0].includes("MARK39.") && !asks[0].includes("MARK0."), "the newest messages were cut");
  await page.click('dialog[open] button[value="cancel"]');
  for (const name of ["Rimuru", "Morgan"]) { await page.fill("#input", `${name}, answer me.`); await page.click("#send"); await page.waitForTimeout(800); }
  assert(replies.length === 2, `replies: ${replies.length}`);
  assert(!/SECRETPLAN|BIGCHANGE/.test(replies[0]), "another speaker was sent her mind");
  assert(/SECRETPLAN/.test(replies[1]) && /BIGCHANGE/.test(replies[1]), "she was not sent her own mind");
});

await test("on a phone, a failed reply shows Try again and Connection settings, and Try again works", async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const phone = await context.newPage();
  try {
    let fail = true;
    await phone.route("**/api/chat", (route) => (fail
      ? route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: { message: "Bad key." } }) })
      : route.fulfill({ contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content: "I am back." }, finish_reason: "stop" }] }) })));
    await open(phone);
    await phone.evaluate(async () => {
      const store = await import("/js/store.js");
      await store.setMeta({ tourSeen: true });
      await store.saveConnections([store.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "m" })]);
      await store.chats.save({ id: "err", botId: "builtin-Morgan", title: "Chat 1", model: "", createdAt: Date.now(),
        messages: [{ id: "a0", role: "assistant", swipes: ["Hm."], swipeIndex: 0, meta: [{}], at: Date.now() }, { id: "u1", role: "user", content: "Hello.", at: Date.now() }] });
    });
    await go(phone, "#/chat/builtin-Morgan");
    await phone.fill("#input", "Are you there?");
    await phone.tap("#send");
    await phone.waitForSelector(".msg-body.error");
    const retry = phone.locator('[data-action="retry"]');
    assert(await retry.isVisible(), "Try again is hidden");
    assert(await phone.locator('.msg-foot a[href="#/connection"]').isVisible(), "Connection settings is hidden");
    assert(!(await phone.locator('[data-id="u1"] .msg-tools').isVisible()), "an older message's tools should stay hidden");
    fail = false;
    await retry.tap();
    await phone.waitForFunction(() => document.querySelector("#log-inner").innerText.includes("I am back."));
    assert(await phone.locator(".msg-body.error").count() === 0, "the error stays after it worked");
  } finally {
    await context.close();
  }
});

await test("on a phone, chat controls are 44px to a finger and every field has a visible label", async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const phone = await context.newPage();
  try {
    await open(phone);
    await phone.evaluate(async () => {
      const store = await import("/js/store.js");
      await store.setMeta({ tourSeen: true });
      await store.saveConnections([store.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "m" })]);
      await store.chats.save({ id: "tap", botId: "builtin-Morgan", title: "Chat 1", model: "", createdAt: Date.now(),
        messages: [{ id: "u1", role: "user", content: "Hello.", at: Date.now() }, { id: "a1", role: "assistant", swipes: ["Hm."], swipeIndex: 0, meta: [{}], at: Date.now() }] });
    });
    await go(phone, "#/chat/builtin-Morgan");
    await phone.waitForSelector('[data-action="not-them"]');
    const small = await phone.evaluate(() => {
      const picks = ["#open-sidebar", "#stage-toggle", "#more", "#chat-title", "#composer-more", "#impersonate", "#send", "#persona", "#persona-edit",
        ...["reply", "edit", "regenerate", "like", "pin", "msg-menu", "not-them", "swipe-next"].map((a) => `[data-id="a1"] [data-action="${a}"]`)];
      return picks.flatMap((pick) => {
        const el = document.querySelector(pick), r = el.getBoundingClientRect();
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        const mine = (dx, dy) => el.contains(document.elementFromPoint(x + dx, y + dy));
        // 21px each way from the middle: 44px, less a pixel of rounding on each side.
        return [[0, -21], [0, 21], [-21, 0], [21, 0]].every(([dx, dy]) => mine(dx, dy)) ? [] : [pick];
      });
    });
    assert(!small.length, `under 44px: ${small.join(", ")}`);
    assert(await phone.evaluate(() => { const s = document.querySelector("#persona"); const c = document.createElement("canvas").getContext("2d"); const g = getComputedStyle(s);
      c.font = g.font; return c.measureText(s.selectedOptions[0].text).width <= s.clientWidth - parseFloat(g.paddingLeft) - parseFloat(g.paddingRight); }), "the persona name is cut off");
    await phone.evaluate(() => document.querySelector("#memory").click());
    await phone.waitForSelector("#ad-add-text");
    const bare = await phone.evaluate(() => [...document.querySelectorAll("#input, dialog[open] :is(textarea, input[type=text])")]
      .filter((f) => f.checkVisibility() && ![...f.labels].some((l) => l.checkVisibility() && l.getBoundingClientRect().height > 4)).map((f) => f.id));
    assert(!bare.length, `no visible label: ${bare.join(", ")}`);
  } finally {
    await context.close();
  }
});

await test("a prompt preset exports to a file and imports back as a new preset", async (page) => {
  await open(page, "#/prompt");
  await page.fill("#main-prompt", "My tuned main prompt.");
  await page.fill("#gen-temperature", "1.1");
  await page.waitForTimeout(700);
  await page.click("#p-more");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Export preset" }).click()]);
  const path = await dl.path();
  const file = JSON.parse(await (await import("node:fs/promises")).readFile(path, "utf8"));
  assert(file.format === "moonpaper-preset" && file.preset.main === "My tuned main prompt." && file.preset.gen.temperature === 1.1, `exported: ${JSON.stringify(file).slice(0, 200)}`);
  assert(!("id" in file.preset), "export should not carry the preset id");
  await page.click("#p-more");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("menuitem", { name: "Import preset" }).click()]);
  await chooser.setFiles(path);
  await page.waitForTimeout(600);
  const r = await page.evaluate(async () => {
    const store = await import("/js/store.js");
    const list = await store.getPresets();
    const names = list.map((p) => p.name);
    const copy = list.filter((p) => p.main === "My tuned main prompt.");
    return { names, copies: copy.length, ids: new Set(copy.map((p) => p.id)).size, temp: copy.at(-1)?.gen?.temperature };
  });
  assert(r.copies === 2 && r.ids === 2 && r.temp === 1.1 && r.names.some((n) => / \(2\)$/.test(n)), `after import: ${JSON.stringify(r)}`);
  assert(await page.inputValue("#main-prompt") === "My tuned main prompt.", "imported preset should be selected");
});

await test("Chat mode tells the model to type in the character's own style, and Story mode does not", async (page) => {
  await open(page);
  const r = await page.evaluate(async () => {
    const { buildPrompt } = await import("/js/prompt.js");
    const store = await import("/js/store.js");
    const bot = await store.bots.get("builtin-Morgan");
    const preset = (await store.getPresets())[0];
    const settings = await store.getSettings();
    const text = (texting) => JSON.stringify(buildPrompt({ bot, persona: { name: "You" }, preset, settings, history: [], loreEntries: [], texting }));
    return { chat: text(true).includes("CHAT MODE TYPING STYLE"), story: text(false).includes("CHAT MODE TYPING STYLE") };
  });
  assert(r.chat && !r.story, `chat: ${r.chat}, story: ${r.story}`);
});

await test("the character core goes near the end of the prompt, only with Anti-Drift on", async (page) => {
  await open(page);
  const r = await page.evaluate(async () => {
    const { buildPrompt } = await import("/js/prompt.js");
    const { normalizeSessionMemory } = await import("/js/memory.js");
    const store = await import("/js/store.js");
    const bot = { ...(await store.bots.get("builtin-Morgan")), character_core: "Does: changes the subject when thanked\nWon't say, even when pushed: that home still hurts\nNever: begs" };
    const preset = (await store.getPresets())[0];
    const settings = await store.getSettings();
    const history = [
      { role: "assistant", content: "Morning." }, { role: "user", content: "Hi." },
      { role: "assistant", content: "What now." }, { role: "user", content: "Help me?" },
    ];
    const run = (on) => buildPrompt({
      bot, persona: { name: "You" }, preset, settings, history, loreEntries: [],
      sessionMemory: normalizeSessionMemory({ anti_drift_enabled: on }, settings),
    }).messages;
    const on = run(true), off = run(false);
    const coreAt = on.findIndex((x) => x.content.includes("<character_core"));
    return {
      coreAt, total: on.length,
      offClean: !JSON.stringify(off).includes("<character_core"),
    };
  });
  assert(r.coreAt > 0 && r.coreAt >= r.total - 5, `core at ${r.coreAt} of ${r.total}`);
  assert(r.offClean, "core sent with Anti-Drift off");
});

await test("lore secondary keywords follow SillyTavern's four rules, and /regex/ keywords work", async (page) => {
  await open(page);
  const r = await page.evaluate(async () => {
    const { matchLore } = await import("/js/prompt.js");
    const e = (selectiveLogic, extra = {}) => ({ id: `e${selectiveLogic}`, title: `rule ${selectiveLogic}`, keywords: ["castle"], secondaryKeywords: ["night", "storm"], selectiveLogic, content: "x", enabled: true, ...extra });
    const hit = (entry, text) => matchLore([entry], text, 5).length === 1;
    return {
      andAny: [hit(e(0), "the castle at night"), hit(e(0), "the castle")],
      notAll: [hit(e(1), "castle, night and storm"), hit(e(1), "castle at night")],
      notAny: [hit(e(2), "castle at night"), hit(e(2), "the castle")],
      andAll: [hit(e(3), "castle at night in a storm"), hit(e(3), "castle at night")],
      plain: hit({ id: "p", title: "p", keywords: ["castle"], content: "x" }, "the castle"),
      regex: [hit({ id: "r", title: "r", keywords: ["/dragons?/"], content: "x" }, "Two Dragons"), hit({ id: "r2", title: "r2", keywords: ["/dragons?/"], content: "x" }, "a drake")],
    };
  });
  assert(JSON.stringify(r.andAny) === "[true,false]", `and any ${r.andAny}`);
  assert(JSON.stringify(r.notAll) === "[false,true]", `not all ${r.notAll}`);
  assert(JSON.stringify(r.notAny) === "[false,true]", `none ${r.notAny}`);
  assert(JSON.stringify(r.andAll) === "[true,false]", `and all ${r.andAll}`);
  assert(r.plain, "plain keyword");
  assert(JSON.stringify(r.regex) === "[true,false]", `regex ${r.regex}`);
});

await test("a SillyTavern lorebook file links to the character that named it, and round-trips through a card", async (page) => {
  await open(page);
  const r = await page.evaluate(async () => {
    const store = await import("/js/store.js");
    const { importCardBytes, toCard } = await import("/js/card.js");
    const io = await import("/js/lorebook-io.js");
    const enc = (o) => new TextEncoder().encode(JSON.stringify(o)).buffer;
    // A card that only names its lorebook, as SillyTavern exports before the book is embedded.
    const card = { spec: "chara_card_v2", spec_version: "2.0", data: { name: "Wren", description: "A ferry pilot.", first_mes: "Hi.", extensions: { world: "Aldmere" } } };
    const imported = await importCardBytes(enc(card), "wren.json");
    await store.bots.save(imported.bot);
    const world = {
      entries: {
        1: { uid: 1, key: ["harbor"], keysecondary: [], comment: "The Harbor", content: "Fog every morning.", constant: false, selective: true, selectiveLogic: 0, order: 100, disable: false },
        0: { uid: 0, key: ["castle"], keysecondary: ["night"], comment: "The Castle", content: "Locked after dark.", constant: false, selective: true, selectiveLogic: 3, order: 50, disable: false },
        2: { uid: 2, key: ["old"], keysecondary: [], comment: "Off", content: "Unused.", disable: true },
      },
    };
    const first = await io.importLorebookJson(world, "Aldmere.json");
    const again = await io.importLorebookJson(world, "Aldmere.json");
    const wren = await store.bots.get(imported.bot.id);
    const entries = (await store.lore.all()).filter((e) => e.bookId === first.book.id);
    const castle = entries.find((e) => e.title === "The Castle");
    const out = toCard(wren, entries, { bookName: first.book.name });
    const back = await importCardBytes(enc(out), "wren-again.json");
    const backCastle = back.lore.find((e) => e.title === "The Castle");
    const notLore = io.lorebookKind(card);
    return {
      linkedWorld: imported.bot.linkedWorld, hadLore: imported.lore.length,
      bookName: first.book.name, added: first.added, linked: first.linked.map((b) => b.name),
      againAdded: again.added, againReused: again.reused, lorebookIds: wren.lorebookIds.includes(first.book.id),
      count: entries.length, castle: castle && [castle.secondaryKeywords.join(), castle.selectiveLogic, castle.priority],
      disabledKept: entries.some((e) => e.title === "Off" && e.enabled === false),
      exportWorld: out.data.extensions.world, exportSec: out.data.character_book.entries.find((e) => e.comment === "The Castle"),
      back: backCastle && [backCastle.secondaryKeywords.join(), backCastle.selectiveLogic], backBook: back.bookName, notLore,
      summary: io.lorebookSummary(first),
    };
  });
  assert(r.linkedWorld === "Aldmere" && r.hadLore === 0, `card import ${JSON.stringify(r)}`);
  assert(r.bookName === "Aldmere" && r.added === 3 && r.count === 3, `book ${JSON.stringify(r)}`);
  assert(r.linked.join() === "Wren" && r.lorebookIds, `linking ${JSON.stringify(r)}`);
  assert(r.againAdded === 0 && r.againReused, `second import should reuse: ${JSON.stringify(r)}`);
  assert(JSON.stringify(r.castle) === '["night",3,50]', `castle ${JSON.stringify(r.castle)}`);
  assert(r.disabledKept, "disabled entry kept, still off");
  assert(r.exportWorld === "Aldmere", "export names the world");
  assert(r.exportSec?.secondary_keys?.join() === "night" && r.exportSec.selective === true && r.exportSec.extensions.selectiveLogic === 3, `export entry ${JSON.stringify(r.exportSec)}`);
  assert(JSON.stringify(r.back) === '["night",3]' && r.backBook === "Aldmere", `round trip ${JSON.stringify(r)}`);
  assert(r.notLore === null, "a character card is not taken for a lorebook");
  assert(r.summary.includes("Linked to Wren"), r.summary);
});

await test("creator pages hide 18+ characters while Content is off", async (page, ctx) => {
  await ctx.route("**/api/creators?handle=*", (r) => r.fulfill({ json: {
    configured: true, isMe: false, following: false, stats: { bots: 2, followers: 0, likes: 0, imports: 0 },
    profile: { user_id: "u1", handle: "demo", display_name: "Demo" },
    bots: [
      { id: "a", slug: "a", name: "Safe One", content_rating: "sfw", tags: [], creator: { handle: "demo", display_name: "Demo" } },
      { id: "b", slug: "b", name: "Spicy One", content_rating: "explicit", tags: [], creator: { handle: "demo", display_name: "Demo" } },
    ] } }));
  await open(page, "#/u/demo");
  const text = await page.evaluate(() => document.querySelector("main").textContent);
  assert(text.includes("Safe One") && !text.includes("Spicy One"), "18+ character shown");
  assert(/1 more character is rated 18\+/.test(text), "no note about the hidden character");
});

await test("the first Tab on page load reaches the skip link", async (page) => {
  await open(page);
  await page.keyboard.press("Tab");
  assert(await page.evaluate(() => document.activeElement.classList.contains("skip-link")), "first Tab skipped the skip link");
});

await test("settings tabs live in the address", async (page) => {
  await open(page, "#/settings/usage");
  assert(await page.evaluate(() => document.querySelector('[data-tab][aria-selected="true"]')?.dataset.tab) === "usage", "deep link did not open Usage");
  await page.click('.settings-jump [data-tab="chat"]');
  assert(await page.evaluate(() => location.hash) === "#/settings/chat", "address did not follow the tab");
});

await test("opening a chat does not tick Begin your first story", async (page) => {
  await open(page, "#/chat/builtin-BB");
  await go(page, "#/");
  const r = await page.evaluate(() => ({
    when: document.querySelector('[data-bot="builtin-BB"] .when')?.textContent,
    step: [...document.querySelectorAll("li, .setup-step, a, span")].some((e) => e.children.length < 3 && /Begin your first story/.test(e.textContent)),
  }));
  assert(r.when !== "Unopened", "BB still says Unopened");
  assert(r.step, "first-story step disappeared without a message from you");
});

await test("the phone chat header shows the whole bond label", async (_p) => {
  const phone = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await phone.newPage();
  await open(page, "#/chat/builtin-Morgan");
  const h = await page.evaluate(() => { const e = document.getElementById("bond-label"); return e.hidden || !e.textContent ? null : [e.getBoundingClientRect().height, e.scrollHeight]; });
  await phone.close();
  assert(h && h[0] >= h[1] - 1, `bond label clipped: ${JSON.stringify(h)}`);
});

await test("the components page uses only the site's own styles and loads cleanly", async (page) => {
  await open(page, "ui-kit.html");
  const r = await page.evaluate(() => ({
    sheets: [...document.styleSheets].filter((s) => s.href && new URL(s.href).origin === location.origin).map((s) => new URL(s.href).pathname),
    cards: document.querySelectorAll(".bot-card").length,
  }));
  assert(r.sheets[0] === "/style.css" && r.sheets.slice(1).every((s) => s.startsWith("/looks/")), `stylesheets: ${r.sheets}`);
  assert(r.cards >= 3, "cards missing");
});

// Not a browser check: a .note lays its children out side by side, so text with a
// link inside it must sit in one wrapper, or the sentence splits into columns.
await test("notes keep their text and links in one wrapper", async () => {
  const files = [];
  const walk = async (dir) => { for (const e of await readdir(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) await walk(p); else if (p.endsWith(".js")) files.push(p); } };
  await walk(join(PUBLIC, "js"));
  const bad = [];
  for (const f of files) {
    const s = await readFile(f, "utf8");
    for (const m of s.matchAll(/class="note(?: [a-z]+)?"[^>]*>([\s\S]{0,300}?)<\/(?:div|p)>/g)) {
      const body = m[1].trimStart();
      if (/^(\$\{icon|<span|\$\{esc)/.test(body)) continue;
      if (/<(a|strong|em|code)\b/.test(body)) bad.push(`${f.slice(ROOT.length)}:${s.slice(0, m.index).split("\n").length}`);
    }
  }
  assert(!bad.length, `unwrapped note text: ${bad.join(", ")}`);
});

await test("tabbing never leaves a field behind a sticky bar or a chip off the side", async (_p, ctx) => {
  const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, reducedMotion: "reduce" });
  const page = await phone.newPage();
  await open(page, "#/bot/new");
  const hidden = [];
  for (let i = 0; i < 24; i++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => {
      const e = document.activeElement;
      const bar = [...document.querySelectorAll(".mobile-editor-save, .save-bar")].find((b) => b.offsetParent && !b.contains(e));
      if (!bar || !e.closest("main") || !e.matches("input, select")) return "";
      const b = bar.getBoundingClientRect(), f = e.getBoundingClientRect();
      return f.bottom > b.top + 1 && f.top < b.bottom ? e.id || e.tagName : "";
    });
    if (r) hidden.push(r);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, "#/");
  const chip = await page.evaluate(async () => {
    const last = [...document.querySelectorAll(".series-filter button.chip")].at(-1);
    last.focus({ focusVisible: true });
    await new Promise((r) => setTimeout(r, 300));
    return Math.round(last.getBoundingClientRect().right);
  });
  await phone.close();
  assert(!hidden.length, `behind the save bar: ${hidden.join(", ")}`);
  assert(chip <= 390, `last chip ends at ${chip}px on a 390px screen`);
});

await test("no theme draws a dashed edge or a second line inside a box", async (page) => {
  await open(page);
  const bad = [];
  for (const [route, box] of [["#/", ".bot-card > .portrait"], ["#/personas", ".persona-item"], ["#/bot/new", ".drop-zone"]]) {
    await go(page, route);
    assert(await page.locator(box).count(), `${route} drew no ${box}`);
    // Switched after the page opens: each page change puts the saved theme back.
    for (const palette of PALETTES) bad.push(...await page.evaluate(({ palette, route }) => {
      const root = document.documentElement;
      if (palette === "paper") delete root.dataset.palette; else root.dataset.palette = palette;
      return [...document.querySelectorAll("body *")].filter((e) => {
        const s = getComputedStyle(e);
        const broken = ["Top", "Right", "Bottom", "Left"].some((d) => /dashed|dotted|double/.test(s[`border${d}Style`]) && parseFloat(s[`border${d}Width`]) > 0);
        const inner = s.outlineStyle !== "none" && !e.matches(":focus-visible") && parseFloat(s.outlineOffset) < 0;
        const framed = e.matches(".bot-card > .portrait") && parseFloat(s.borderTopWidth) > 0;
        return broken || inner || framed;
      }).map((e) => `${palette} ${route} ${e.className || e.tagName}`);
    }, { palette, route }));
  }
  assert(!bad.length, [...new Set(bad)].join(", "));
});

await test("on a phone the big prop covers no button and nothing touches the last story, in any theme", async (_p) => {
  const phone = await browser.newContext({ viewport: { width: 360, height: 780 }, reducedMotion: "reduce" });
  const page = await phone.newPage();
  await open(page);
  await page.evaluate(async () => {
    const S = await import("/js/store.js");
    await S.chats.save({ id: "pp", botId: "builtin-Morgan", title: "A letter", model: "", createdAt: 1, updatedAt: Date.now(), messages: Array.from({ length: 130 }, (_, i) => ({ id: `a${i}`, role: "assistant", swipes: ["Hello."], swipeIndex: 0, meta: [{}], at: Date.now() })) });
  });
  await page.reload({ waitUntil: "networkidle" });
  const bad = [];
  for (const palette of PALETTES) {
    await page.evaluate(async (p) => (await import("/js/looks.js")).setLook("palette", p), palette);
    await page.waitForTimeout(250);
    bad.push(...await page.evaluate((palette) => {
      const art = document.querySelector(".sanctuary-hero .look-topper").getBoundingClientRect();
      const out = [...document.querySelectorAll(".sanctuary-hero-actions .btn")].filter((b) => {
        const r = b.getBoundingClientRect();
        return art.width && art.top < r.bottom - 2 && art.bottom > r.top && art.left < r.right && art.right > r.left;
      }).map((b) => `${palette}: ${b.textContent}`);
      if (document.documentElement.scrollWidth > innerWidth) out.push(`${palette} scrolls sideways`);
      const next = document.querySelector("#backup-card")?.getBoundingClientRect();
      if (!next) out.push(`${palette}: no backup notice to check`);
      else if (next.top < Math.max(art.bottom, document.querySelector(".sanctuary-hero").getBoundingClientRect().bottom) + 4) out.push(`${palette}: the backup notice touches the last story`);
      if (/inset/.test(getComputedStyle(document.querySelector(".sanctuary-hero")).boxShadow)) out.push(`${palette}: a second line inside the last story`);
      return out;
    }, palette));
  }
  await phone.close();
  assert(!bad.length, bad.join(", "));
});

await test("Clear and update rebuilds memory from the whole chat, keeps pins, and loses nothing when it fails", async (page) => {
  await open(page);
  let mode = "ok"; const asks = [];
  let release; const gate = new Promise((r) => { release = r; });
  await page.route("**/api/chat", async (route) => {
    const body = route.request().postData();
    if (!body.includes("Memory Engine for a long roleplay")) return route.fulfill({ status: 500, body: "{}" });
    asks.push(body);
    if (mode === "fail" && asks.length > 1) return route.fulfill({ status: 500, contentType: "application/json", body: '{"error":{"message":"down"}}' });
    if (mode === "hold") await gate;
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content: `${((r) => `<part title="Part ${asks.length}">\n${[0, .3, .6, 1].map((k) => Math.round(+r[1] + (+r[2] - +r[1]) * k)).map((n) => `- #${n} Something happened here.`).join("\n")}\n</part>`)(/between #(\d+) and #(\d+)/.exec(body))}<world_state><era_and_place>Part ${asks.length}</era_and_place></world_state><character_mind><stance_toward_user>New view</stance_toward_user></character_mind><memory_ops><add kind="event" importance="4">Event number ${asks.length} took place.</add></memory_ops>` } }] }) }).catch(() => {});
  });
  const seed = () => page.evaluate(async () => {
    const S = await import("/js/store.js");
    await S.saveConnections([S.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "m" })]);
    await S.setMeta({ tourSeen: true });
    const item = (id, text, x = {}) => ({ id, kind: "event", text, importance: 3, created_at_msg: 4, ...x });
    await S.chats.save({ id: "clr", botId: "builtin-Morgan", title: "Long", model: "", createdAt: 1, updatedAt: Date.now(),
      messages: Array.from({ length: 90 }, (_, i) => (i % 2 ? { id: `m${i}`, role: "user", content: `Line number ${i}.`, at: 1 } : { id: `m${i}`, role: "assistant", swipes: [`Line number ${i}.`], swipeIndex: 0, meta: [{}], at: 1 })),
      session_memory: { anti_drift_enabled: true, last_synced_message_index: 90, sliding_window_size: 30, world_state: { era_and_place: "The wrong place" }, character_mind: { stance_toward_user: "Wrong" },
        memory_bank: [item("p1", "They swore an oath.", { pinned: true }), item("w1", "Morgan is a baker.")] } });
  });
  const saved = () => page.evaluate(async () => (await (await import("/js/store.js")).chats.get("clr")).session_memory);
  const texts = (sm) => sm.memory_bank.map((x) => x.text).sort().join("|");
  const start = async (button) => {
    await page.evaluate(() => document.querySelector("#memory").click());
    await page.click("#mem-clear");
    if (button) await page.click(`dialog[open] button[value="${button}"]`);
  };
  await seed();
  await go(page, "#/chat/builtin-Morgan/clr");
  await page.waitForSelector("#memory");

  // A request fails half way: the old memory is untouched.
  mode = "fail";
  await start("update");
  await page.waitForSelector(".toast.error");
  assert((await saved()).world_state.era_and_place === "The wrong place" && texts(await saved()).includes("baker"), "a failed rebuild lost the old memory");

  // The whole story is read, oldest first, and only the pinned memory stays.
  mode = "ok"; asks.length = 0;
  await start();
  assert((await page.locator("dialog[open]").last().innerText()).includes("about 3 requests"), "the dialog did not say what it costs");
  await page.click('dialog[open] button[value="update"]');
  await page.waitForFunction(() => /rebuilt from the whole story/.test(document.querySelector("#toasts").textContent));
  let sm = await saved();
  assert(asks.length === 3 && asks[0].includes("Line number 0.") && asks[2].includes("Line number 89."), `${asks.length} requests, or the start of the story was skipped`);
  assert(!asks[0].includes("wrong place") && !asks[0].includes("baker"), "the old memory was fed back in");
  assert(sm.world_state.era_and_place === "Part 3" && texts(sm) === "Event number 1 took place.|Event number 2 took place.|Event number 3 took place.|They swore an oath.", texts(sm));
  const told = await page.evaluate(async () => (await (await import("/js/store.js")).chats.get("clr")).story.parts.map((p) => `${p.from}-${p.to}`).join());
  assert(told === "0-40,40-80,80-90", `the summary from the same requests covers ${told}`);
  assert(sm.sliding_window_size === 30 && sm.last_synced_message_index === 90, "the chat's own settings changed");

  // The old memory waits in the panel, comes back whole, and the two can be swapped again.
  const kept = () => page.evaluate(async () => (await (await import("/js/store.js")).chats.get("clr")).memoryKept ?? []);
  assert((await kept()).length === 1, "the replaced memory was not kept");
  await page.evaluate(() => document.querySelector("#memory").click());
  await page.click('[data-kept-act="back"]');
  await page.waitForTimeout(400);
  assert(texts(await saved()).includes("baker") && (await saved()).world_state.era_and_place === "The wrong place", "the old memory did not come back");
  assert((await kept()).length === 1 && texts((await kept())[0].session_memory).includes("Event number 3"), "the rebuilt memory was lost on the way back");
  await page.click('[data-kept-act="back"]');
  await page.waitForTimeout(400);
  assert((await saved()).world_state.era_and_place === "Part 3", "the rebuilt memory did not come back");
  await page.click('[data-kept-act="del"]');
  await page.waitForTimeout(200);
  assert(!(await kept()).length && await page.locator("[data-kept]").count() === 0, "Delete left the old memory");
  await page.keyboard.press("Escape");

  // Undo puts everything back.
  await page.reload(); await seed(); await page.reload(); await page.waitForSelector("#memory");
  asks.length = 0;
  await start("update");
  await page.locator(".toast", { hasText: "rebuilt" }).locator(".link-btn").click();
  await page.waitForTimeout(400);
  assert(!(await kept()).length, "Undo left a copy behind");
  assert(texts(await saved()).includes("baker"), "Undo did not bring the old memory back");

  // Stop half way keeps the old memory; Only clear asks the model nothing.
  mode = "hold"; asks.length = 0;
  await start("update");
  await page.waitForTimeout(300);
  await start();
  await page.waitForFunction(() => /Stopped\. Your old memory was kept/.test(document.querySelector("#toasts").textContent));
  release();
  assert(texts(await saved()).includes("baker"), "stopping lost the old memory");
  mode = "ok"; asks.length = 0;
  await page.evaluate(() => document.querySelector("#memory").click());
  await page.click("#mem-clear");
  await page.uncheck("#clr-keep");
  await page.click('dialog[open] button[value="clear"]');
  await page.waitForTimeout(400);
  sm = await saved();
  assert(!sm.memory_bank.length && !sm.world_state.era_and_place && !asks.length, `Only clear left ${texts(sm)}`);

  // A rewind cuts the kept memory too: what was learned later goes, what came before stays.
  const cut = await page.evaluate(async () => {
    const { trimKept, keepMemory } = await import("/js/memory.js");
    const item = (id, at) => ({ id, kind: "event", text: `Learned at message ${at}.`, importance: 3, created_at_msg: at });
    const memoryKept = keepMemory([], { session_memory: { last_synced_message_index: 80, memory_bank: [item("a", 10), item("b", 70)] } }, { id: "k", at: 1, upTo: 80 });
    return trimKept({ messages: [], memoryKept }, 40).map((k) => [k.upTo, k.session_memory.memory_bank.map((x) => x.id).join()]);
  });
  assert(JSON.stringify(cut) === '[[40,"a"]]', JSON.stringify(cut));
});

await test("Wrong memory finds the proof in an old message, fixes the memory and the reply, and can stop sending what drifted", async (page) => {
  await open(page);
  const asks = { check: [], pick: [], sync: [], reply: [] };
  let answer = '<verdict>found</verdict><fact proof="#5">Morgan gave the ring to the Traveler.</fact><wrong id="w1" /><wrong id="nope" /><note>He forgot the gift.</note>';
  let syncDown = false;
  await page.route("**/api/chat", async (route) => {
    const body = route.request().postData();
    const kind = body.includes("You check what") ? "check" : body.includes("You search the story") ? "pick" : body.includes("Memory Engine for a long roleplay") ? "sync" : "reply";
    asks[kind].push(body);
    if (kind === "sync" && syncDown) return route.fulfill({ status: 400, contentType: "application/json", body: '{"error":{"message":"down"}}' });
    const content = { check: answer, pick: "#5", sync: "<world_state><era_and_place>The hall</era_and_place></world_state><memory_ops><supersede id=\"PIN\" /></memory_ops>", reply: "You already have it." }[kind];
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content } }] }) });
  });
  const seed = () => page.evaluate(async () => {
    const S = await import("/js/store.js");
    await S.saveConnections([S.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "m" })]);
    await S.setMeta({ tourSeen: true });
    const say = (i) => (i === 4 ? "I press the sapphire ring into your palm. Keep it." : i > 40 ? `Drifted talk ${i} about nothing.` : `Quiet talk ${i} about weather.`);
    await S.chats.save({ id: "wm", botId: "builtin-Morgan", title: "W", model: "", createdAt: 1, updatedAt: Date.now(),
      messages: Array.from({ length: 61 }, (_, i) => (i % 2 ? { id: `m${i}`, role: "user", content: say(i), at: 1 } : { id: `m${i}`, role: "assistant", swipes: [i === 60 ? "What sapphire? I never had one." : say(i)], swipeIndex: 0, meta: [{}], at: 1 })),
      session_memory: { anti_drift_enabled: true, last_synced_message_index: 60, sliding_window_size: 24, world_state: { era_and_place: "The hall" },
        memory_bank: [{ id: "w1", kind: "fact", text: "The sapphire ring was lost at sea.", importance: 3, created_at_msg: 30 }, { id: "ok", kind: "fact", text: "They share the hall.", importance: 3, created_at_msg: 3 }] } });
  });
  const saved = () => page.evaluate(async () => (await import("/js/store.js")).chats.get("wm"));
  const openIt = async (text) => {
    await page.locator('[data-id="m60"] [data-action="not-them"]').click();
    await page.click("#not-memory");
    await page.fill("#wm-text", text);
    await page.click('[data-wm="check"]');
    await page.waitForSelector('[data-wm="fix"]');
  };
  await seed();
  await go(page, "#/chat/builtin-Morgan/wm");
  await page.waitForSelector('[data-id="m60"]');

  // Only matching lines are sent, and the proof is shown.
  await openIt("she gave me the sapphire ring");
  assert(asks.check.length === 1 && asks.check[0].includes("sapphire ring into your palm") && !asks.check[0].includes("Quiet talk 20"), "the check did not send just the matching lines");
  const shown = await page.locator("#wm-found").innerText();
  assert(/Message 5/.test(shown) && /lost at sea/.test(shown) && !/nope/.test(shown), shown);
  await page.check("#wm-clear");
  await page.click('[data-wm="fix"]');
  await page.waitForFunction(() => /You already have it/.test(document.querySelector('[data-id="m60"]')?.textContent ?? ""));
  await page.waitForTimeout(300);
  let c = await saved();
  const bank = Object.fromEntries(c.session_memory.memory_bank.map((x) => [x.text, x]));
  assert(bank["Morgan gave the ring to the Traveler."]?.pinned && bank["Morgan gave the ring to the Traveler."].created_at_msg === 5, "the right memory was not pinned");
  assert(bank["The sapphire ring was lost at sea."].superseded_at_msg != null && bank["They share the hall."].superseded_at_msg == null, "the wrong memory stayed, or a good one went");
  assert(asks.sync.length === 1 && asks.sync[0].includes("PINNED") && !asks.sync[0].includes("I never had one"), "the state was not corrected, or the wrong reply was read in");
  const reply = asks.reply.at(-1);
  assert(reply.includes("Drifted talk 59") && !reply.includes("Drifted talk 58") && !reply.includes("I never had one"), "the drifted messages were still sent");
  assert(reply.includes("Morgan gave the ring to the Traveler"), "the reply was written without the right memory");
  assert(c.messages.length === 61 && c.messages[60].swipes.length === 2, "messages were lost");

  // The spot is marked, and they can be sent again.
  await page.locator('[data-action="send-again"]').click();
  await page.waitForTimeout(200);
  assert(!(await saved()).sendFrom && await page.locator(".context-cut").count() === 0, "Send them again did nothing");

  // A proof the model was never shown does not count; the person can still say what is true.
  await page.goto("about:blank"); await open(page); await seed(); await go(page, "#/chat/builtin-Morgan/wm"); await page.reload(); await page.waitForSelector('[data-id="m60"]');
  answer = '<verdict>found</verdict><fact proof="#999">Made up entirely.</fact>';
  await openIt("she gave me the sapphire ring");
  assert(/No line in the story settles this/.test(await page.locator("#wm-found").innerText()), "an invented proof was accepted");
  assert(await page.inputValue("#wm-fact-0") === "she gave me the sapphire ring", "the person's own words were not offered");

  // The full read asks for every part, and finds a line that shares no words.
  answer = '<verdict>found</verdict><fact proof="#5">Morgan gave the ring away.</fact>';
  await page.click('[data-wm="full"]');
  await page.waitForFunction(() => /Morgan gave the ring away/.test(document.querySelector("#wm-fact-0")?.value ?? ""));
  assert(asks.pick.length >= 1 && asks.pick.join().includes("Quiet talk 20"), "the full read skipped messages");

  // If memory cannot be brought up to date, the recent messages are still sent.
  syncDown = true;
  await page.check("#wm-clear");
  await page.click('[data-wm="fix"]');
  await page.waitForFunction(() => /recent messages are still sent/.test(document.querySelector("#toasts").textContent), null, { timeout: 20000 });
  assert(!(await saved()).sendFrom, "messages were cut although memory did not cover them");
});

await test("an exported chat can be read back in any of its formats", async (page) => {
  await open(page);
  const r = await page.evaluate(async () => {
    const { parseChatFile, gatherEvidence } = await import("/js/chat/evidence.js");
    const show = (raw) => parseChatFile(raw).map((l) => `${l.ref}|${l.who}|${l.text}`).join("/");
    const fail = (raw) => { try { parseChatFile(raw); return "accepted"; } catch (e) { return e.message; } };
    return [
      show(JSON.stringify({ bot: "Morgan", persona: "Ana", messages: [{ role: "assistant", swipes: ["a", "Two.<bond:+1>"], swipeIndex: 1 }, { role: "user", content: "Three." }] })),
      show("Morgan: One line.\n\nAna: Another."), show("# Title\n\n**Morgan:** Bold line."),
      fail("{oops"), fail('{"a":1}'), fail("   "),
      gatherEvidence([parseChatFile("Morgan: The lantern broke.\n\nAna: Oh no.\n\nMorgan: Fine.\n\nAna: Bye.")], { claim: "who broke the lantern" }).map((l) => l.ref).join(),
    ];
  });
  assert(JSON.stringify(r) === JSON.stringify(["F1|Morgan|Two./F2|Ana|Three.", "F1|Morgan|One line./F2|Ana|Another.", "F1||# Title/F2|Morgan|Bold line.",
    "That file is not a chat MoonPaper can read.", "There are no messages in that file.", "There are no messages in that file.", "F1,F2"]), JSON.stringify(r));
});

await test("replies, background jobs and whole-story reading each use their own model", async (page) => {
  await open(page);
  const used = [];
  let bad = "";
  await page.route("**/api/chat", async (route) => {
    const raw = route.request().postData(), b = JSON.parse(raw), body = b.body ?? b;
    const kind = raw.includes("Memory Engine for a long roleplay") ? "memory" : raw.includes("exactly one word") ? "test" : /tracks? the scene|scene tracker|Location:/i.test(raw) && !raw.includes("Hello again") ? "scene" : "reply";
    used.push([kind, body.model, body.max_tokens]);
    if (body.model === bad) return route.fulfill({ status: 404, contentType: "application/json", body: '{"error":{"message":"No such model"}}' });
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content: kind === "memory" ? "<world_state><era_and_place>Hall</era_and_place></world_state><memory_ops><add kind=\"event\">Something lasting happened.</add></memory_ops>" : "Ready." } }] }) });
  });
  await page.evaluate(async () => {
    const S = await import("/js/store.js");
    const conn = S.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "pro" });
    await S.saveConnections([conn]); await S.saveSettings({ connectionId: conn.id }); await S.setMeta({ tourSeen: true });
    await S.chats.save({ id: "mm", botId: "builtin-Morgan", title: "M", model: "", createdAt: 1, updatedAt: Date.now(),
      messages: Array.from({ length: 6 }, (_, i) => (i % 2 ? { id: `m${i}`, role: "user", content: "Hello.", at: 1 } : { id: `m${i}`, role: "assistant", swipes: ["Hm."], swipeIndex: 0, meta: [{}], at: 1 })) });
  });

  // The list loads by itself, each job is picked from it, and the test covers each model.
  let lists = 0;
  await page.route("**/api/models", (route) => { lists++; return route.fulfill({ json: { data: [{ id: "flash" }, { id: "pro" }] } }); });
  await go(page, "#/connection");
  await page.waitForSelector("#c-task-model-pick:not([hidden])");
  assert(lists === 1 && await page.inputValue("#c-model-pick") === "pro" && await page.isHidden("#c-model"), "the list did not load by itself, or the model in use was not chosen");
  await page.selectOption("#c-task-model-pick", "flash");
  await page.selectOption("#c-summary-model-pick", { label: "Type a name…" });
  await page.fill("#c-summary-model", "reader");
  // Another provider: the old key is not sent there, and names can still be typed.
  await page.click("#c-new");
  await page.waitForFunction(() => document.querySelector("#c-url")?.value === "");
  await page.selectOption("#c-provider", "deepseek");
  await page.waitForTimeout(300);
  assert(lists === 1 && await page.isVisible("#c-model") && await page.isHidden("#c-model-pick"), "a provider without a key was asked for its models");
  await page.selectOption("#c-pick", { index: 0 });
  await page.waitForSelector("#c-task-model-pick:not([hidden])");
  assert(await page.inputValue("#c-task-model-pick") === "flash" && await page.inputValue("#c-summary-model-pick") === "reader", "the choices were not saved with the connection");
  bad = "flash";
  await page.click("#c-test");
  await page.waitForFunction(() => document.querySelectorAll("#c-result .note").length === 3);
  const result = await page.locator("#c-result").innerText();
  assert(/Memory, scene and lore: Test failed/.test(result) && /Chat replies: It works/.test(result), result);
  assert(used.map((u) => u[1]).sort().join() === "flash,pro,reader", JSON.stringify(used));
  bad = "";

  await go(page, "#/chat/builtin-Morgan/mm");
  await page.waitForSelector("#memory");
  used.length = 0;
  await page.fill("#input", "Hello again");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelectorAll(".msg").length >= 8);
  await page.waitForTimeout(500);
  assert(used.some((u) => u[0] === "reply" && u[1] === "pro") && !used.some((u) => u[0] === "reply" && u[1] !== "pro"), JSON.stringify(used));
  used.length = 0;
  await page.evaluate(() => document.querySelector("#memory").click());
  await page.click("#ad-sync-now");
  await page.waitForFunction(() => /Memory updated/.test(document.querySelector("#toasts").textContent));
  assert(used.length === 1 && used[0][1] === "flash" && used[0][2] >= 1500, JSON.stringify(used));
  used.length = 0;
  await page.click("#mem-clear");
  assert(/tokens with reader/.test(await page.locator("dialog[open]").last().innerText()), "the dialog did not name the model");
  await page.click('dialog[open] button[value="update"]');
  await page.waitForFunction(() => /rebuilt from the whole story/.test(document.querySelector("#toasts").textContent));
  assert(used.every((u) => u[1] === "reader"), JSON.stringify(used));

  // The old setting still counts until the connection has its own.
  const old = await page.evaluate(async () => { const S = await import("/js/store.js"); const s = { memory: { utilityModel: "older" } };
    return [S.taskModel({}, s), S.taskModel({ taskModel: "" }, s), S.summaryModel({ taskModel: "flash" }, s), S.summaryModel({}, s)].join(); });
  assert(old === "older,,flash,older", old);
});

await test("a memory answer that was cut off keeps every memory that is whole", async (page) => {
  await open(page);
  const n = await page.evaluate(async () => {
    const M = await import("/js/memory.js");
    const r = M.parseStateLedgerResponse('<world_state><era_and_place>The hall</era_and_place></world_state><memory_ops><add kind="event">They crossed the sea.</add><add kind="promise">She swore an oath.</add><add kind="fact">He has a sc', M.defaultSessionMemory(), { atMessageIndex: 9 });
    return [r.world_state.era_and_place, ...r.memory_bank.map((x) => x.text)].join("|");
  });
  assert(n === "The hall|They crossed the sea.|She swore an oath.", n);
});

await test("a bad answer from a model is asked for again, and never replaces what was saved", async (page) => {
  await open(page);
  const out = await page.evaluate(async () => {
    const G = await import("/js/guard.js"), M = await import("/js/memory.js");
    const miss = (f) => { try { f(); return ""; } catch (e) { return e.message || "missed"; } };
    const names = { char: "Morgan", user: "Ren" };
    const labels = ["Location", "Time", "Present", "Mood"];
    const item = (i, x = {}) => ({ id: `b${i}`, kind: "fact", text: `Fact number ${i} about the harbour.`, importance: 3, created_at_msg: i, ...x });
    const prev = M.normalizeSessionMemory({ anti_drift_enabled: true, world_state: { era_and_place: "The chapel", physical_state: "Ren's arm is cut", active_friction: "A quarrel" }, memory_bank: Array.from({ length: 10 }, (_, i) => item(i)) });
    const wipe = M.parseStateLedgerResponse(`<world_state><era_and_place>unchanged</era_and_place><physical_state>Injuries, fatigue, clothing/appearance changes, items held or damaged.</physical_state><active_friction>none</active_friction></world_state><memory_ops>${Array.from({ length: 9 }, (_, i) => `<supersede id="b${i}" />`).join("")}<add kind="fact" importance="3">One crisp atomic sentence.</add></memory_ops>`, prev, { atMessageIndex: 20 });
    const few = M.parseStateLedgerResponse('<world_state><era_and_place>The pier</era_and_place></world_state><memory_ops><supersede id="b1" /></memory_ops>', prev, { atMessageIndex: 20 });
    return {
      sceneChat: miss(() => G.readScene('Morgan smiles. "Come closer."', { labels })),
      scene: G.readScene("Sure, here is the scene:\n\n**Location:** The pier\nTime: unknown\n- Mood: tense\nPresent: Ren, Morgan\nNote: I hope this helps!", { labels, previous: "Location: Chapel\nTime: Dusk" }),
      title: [G.readTitle('Title: "The Ring at Dusk."'), miss(() => G.readTitle("I'm sorry, but I can't help with that request."))],
      recap: miss(() => G.readRecap('Morgan: "Hello, this is the story."\nRen: "Hi there, how are you?"\nMorgan: "Fine."', { names })),
      rewrite: miss(() => G.readRewrite("Short.", { source: "A long reply that goes on for a while. ".repeat(8), phrases: ["for a while"] })),
      facts: G.readChapter("CHAPTER:\nThey met again at the pier.\nFACTS:\n- One", { facts: "- a\n- b\n- c\n- d\n- e\n- f" }).facts.split("\n").length,
      part: G.readStoryPart('<part title="The ring">\n- #3 Morgan gave Ren the ring.\n- #99 Made up.\n- #5 Ren promised to return.\n</part>', { from: 1, to: 10 }),
      verdict: miss(() => G.readVerdict([1])),
      think: [G.splitThinking("<think>plan the reply</think>\n\nHello."), G.splitThinking("<think>still going")],
      refusal: [G.isReplyRefusal("I'm sorry, but as an AI language model I can't continue this roleplay."), G.isReplyRefusal("I cannot grant that request, Master."), G.isReplyRefusal('"I can\'t help you with this request," she said.')],
      tidy: G.tidyReply('Morgan: She waits. "Well?"\n<world_state><era_and_place>x</era_and_place></world_state>\n\nRen: I nod and leave.', { char: "Morgan", user: "Ren" }),
      missing: [G.onlyMissing("No broken teacup appears anywhere in the story."), G.onlyMissing("She calls Edrik her cousin, contradicting that he is her brother."), G.onlyMissing("Ilse lights the lantern, which is never to be lit.")],
      log: G.tidyReply("The phone reads:\nRen: hi\nMorgan: hello", { char: "Morgan", user: "Ren" }),
      wipe: [M.activeMemories(wipe).length, wipe.world_state.era_and_place, wipe.world_state.physical_state, wipe.world_state.active_friction],
      few: [M.activeMemories(few).length, few.world_state.era_and_place, few.world_state.physical_state],
    };
  });
  assert(out.sceneChat && out.recap && out.rewrite && out.verdict && out.title[1], `a bad answer was accepted: ${JSON.stringify(out)}`);
  assert(out.scene === "Location: The pier\nTime: Dusk\nPresent: Ren, Morgan\nMood: tense", out.scene);
  assert(out.title[0] === "The Ring at Dusk", out.title[0]);
  assert(out.facts === 6, "a short answer wiped the key facts");
  assert(out.part.points.map((p) => p.at).join() === "3,5", "a point from a message it was not shown was kept");
  assert(out.think[0].content === "Hello." && out.think[0].thinking === "plan the reply" && out.think[1].content === "", "thinking leaked into the reply");
  assert(out.refusal.join() === "true,false,false", out.refusal.join());
  assert(out.tidy === 'She waits. "Well?"', out.tidy);
  assert(out.missing.join() === "true,false,false", `a missing detail counted as a mistake: ${out.missing}`);
  assert(out.log.includes("Ren: hi"), "a chat log inside a reply was cut");
  assert(JSON.stringify(out.wipe) === JSON.stringify([10, "The chapel", "Ren's arm is cut", ""]), JSON.stringify(out.wipe));
  assert(JSON.stringify(out.few) === JSON.stringify([9, "The pier", "Ren's arm is cut"]), JSON.stringify(out.few));

  // Through the request itself: one more try that says what was wrong, then an error.
  const asks = []; let answers = ["Morgan smiles at you.", "The Ring at Dusk"];
  await page.route("**/api/chat", async (route) => {
    asks.push(route.request().postData());
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content: answers[Math.min(asks.length - 1, answers.length - 1)] }, finish_reason: "stop" }] }) });
  });
  const check = () => page.evaluate(async () => {
    const S = await import("/js/store.js"), A = await import("/js/ai.js");
    await S.saveConnections([S.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "m" })]);
    try { return await A.updateScene({ names: { char: "Morgan", user: "Ren" }, previous: "Location: Chapel", lines: "x" }); } catch (e) { return `ERR ${e.message}`; }
  });
  answers = ["Morgan smiles at you.", "Location: The pier\nTime: Night\nPresent: Ren\nMood: calm\nAppearance: coat\nHolding: lamp"];
  assert((await check()).startsWith("Location: The pier") && asks.length === 2 && asks[1].includes("cannot be used"), `${asks.length} requests`);
  asks.length = 0; answers = ["Morgan smiles at you."];
  const failed = await check();
  assert(failed.startsWith("ERR") && /nothing was changed/.test(failed) && asks.length === 2, failed);
});

await test("more memories reach a reply: pins apart, an outline of the story, and the real old lines", async (page) => {
  await open(page);
  const out = await page.evaluate(async () => {
    const S = await import("/js/store.js"), P = await import("/js/prompt.js"), M = await import("/js/memory.js");
    const settings = await S.getSettings(), preset = await S.getActivePreset();
    const words = ["bridge", "harbour", "lantern", "chapel", "winter"];
    const bank = [
      ...Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, kind: "fact", text: `Pinned truth number ${i}.`, importance: 5, pinned: true, created_at_msg: i })),
      ...Array.from({ length: 200 }, (_, i) => ({ id: `m${i}`, kind: "event", text: `They talked about the ${words[i % 5]} on day ${i}.`, importance: 3, created_at_msg: i })),
    ];
    const sessionMemory = M.normalizeSessionMemory({ anti_drift_enabled: true, memory_bank: bank, world_state: { era_and_place: "The pier" } });
    const bot = { id: "b", name: "Morgan", description: "A knight." };
    const history = [{ id: "1", role: "user", content: "Do you remember the lantern at the harbour?" }];
    const make = (x) => JSON.stringify(P.buildPrompt({ bot, persona: { name: "Ren" }, preset, settings, loreEntries: [], history, sessionMemory, ...x }).messages);
    const on = make({ story: "- Messages 1 to 30: They met at the chapel.", recalled: [{ label: "Message 4, Morgan", text: "Keep the lantern lit." }], scene: "Mood: tense", sceneFresh: true });
    const old = make({ scene: "Mood: tense" });
    const chat = { messages: Array(900).fill({}), story: { parts: Array.from({ length: 30 }, (_, i) => ({ from: i * 30, to: i * 30 + 30, title: `Part ${i} ${"tells of a long winter ".repeat(5)}`, points: [{ at: i * 30 + 2, text: i === 4 ? "Ren buried the silver key." : "They walked." }] })) } };
    const line = M.storyTimeline(chat, { maxChars: 1500 });
    const cut = M.storyWithout({ parts: [{ from: 0, to: 10, title: "a", points: [{ at: 3, text: "x" }, { at: 7, text: "y" }] }, { from: 10, to: 20, title: "b", points: [{ at: 12, text: "z" }] }] }, 2);
    const p = { from: 0, to: 30, title: "T", points: [{ at: 4, text: "One." }] };
    return {
      kept: sessionMemory.memory_bank.length, pins: (on.match(/Pinned truth/g) ?? []).length, mems: (on.match(/They talked about/g) ?? []).length,
      outline: on.includes("They met at the chapel"), lines: on.includes("Keep the lantern lit"), scene: on.includes("Mood: tense"), stale: old.includes("Mood: tense"),
      len: line.length, ends: line.includes("Messages 1 to 30") && line.includes("Messages 871 to 900"),
      detail: M.storyDetail(chat, { query: "where is the silver key", maxChars: 5000 }).includes("silver key"),
      cut: cut.parts.map((x) => `${x.from}-${x.to}:${x.points.map((q) => q.at)}`).join("|"),
      round: M.parseStoryPart(`${M.storyPartText(p)}\n#9 Two.`, p).points.map((x) => `${x.at} ${x.text}`).join("|"),
    };
  });
  assert(out.kept === 208 && out.pins === 8 && out.mems >= 8, `${out.kept} kept, ${out.pins} pins and ${out.mems} memories sent`);
  assert(out.outline && out.lines && out.scene && !out.stale, JSON.stringify(out));
  assert(out.len <= 1500 && out.ends && out.detail, `outline ${out.len} long, or its ends or details are missing`);
  assert(out.cut === "0-9:6|9-19:11", out.cut);
  assert(out.round === "4 One.|9 Two.", out.round);
});

await test("the whole story is summarized part by part, can be changed, and serves the check, the recap and the replies", async (page) => {
  await open(page);
  const asks = []; let failAt = 0;
  await page.route("**/api/chat", async (route) => {
    const body = route.request().postData();
    asks.push(body);
    const range = /Messages #(\d+) to #(\d+):/.exec(body);
    if (range && failAt && asks.length >= failAt) return route.fulfill({ status: 400, contentType: "application/json", body: '{"error":{"message":"down"}}' });
    const a = Number(range?.[1]), b = Number(range?.[2]);
    const content = range ? `<part title="What happened from ${a} to ${b}">\n${[0, .3, .6, 1].map((k) => Math.round(a + (b - a) * k)).map((n) => `- #${n} Point at message ${n}.`).join("\n")}\n</part>`
      : body.includes("You are an editor checking") ? '{"ok": true, "issues": [], "fix": ""}'
      : body.includes("previously on") ? "You met Morgan at the pier long ago. Now the two of you stand in the rain."
      : 'She looks up. "Well?"';
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }) });
  });
  await page.evaluate(async () => {
    const S = await import("/js/store.js");
    await S.saveConnections([S.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "pro", taskModel: "flash", summaryModel: "reader" })]);
    await S.setMeta({ tourSeen: true });
    await S.saveSettings({ ...(await S.getSettings()), gen: { ...(await S.getSettings()).gen, stream: false }, check: { auto: true, fix: false } });
    await S.chats.save({ id: "sum", botId: "builtin-Morgan", title: "Long", model: "", createdAt: 1, updatedAt: Date.now(),
      messages: Array.from({ length: 130 }, (_, i) => (i % 2 ? { id: `m${i}`, role: "user", content: `Line number ${i}.`, at: 1 } : { id: `m${i}`, role: "assistant", swipes: [`Line number ${i}.`], swipeIndex: 0, meta: [{}], at: 1 })),
      session_memory: { anti_drift_enabled: true, last_synced_message_index: 130, sliding_window_size: 24, world_state: { era_and_place: "The pier" }, memory_bank: [{ id: "p1", kind: "fact", text: "Morgan gave Ren the ring.", importance: 5, pinned: true, created_at_msg: 4 }] } });
  });
  await go(page, "#/chat/builtin-Morgan/sum");
  await page.waitForSelector("#memory");
  const story = () => page.evaluate(async () => (await (await import("/js/store.js")).chats.get("sum")).story?.parts ?? []);
  const panel = () => page.evaluate(() => document.querySelector("#memory").click());

  // The third request fails: the two parts already written stay, and the button goes on from there.
  failAt = 3;
  await panel();
  assert((await page.innerText("#mem-story")).includes("Takes 4 requests"), await page.innerText("#mem-story"));
  await page.click('[data-story="write"]');
  await page.waitForFunction(() => /summary is not complete/.test(document.querySelector("#toasts").textContent));
  assert((await story()).length === 2, `${(await story()).length} parts kept`);
  failAt = 0; asks.length = 0;
  await panel();
  await page.click('[data-story="write"]');
  await page.waitForFunction(() => /summary is ready/.test(document.querySelector("#toasts").textContent));
  const parts = await story();
  assert(asks.length === 2 && parts.map((p) => `${p.from}-${p.to}`).join() === "0-40,40-80,80-120,120-130", parts.map((p) => `${p.from}-${p.to}`).join());
  assert(asks.every((a) => a.includes('"reader"') && a.includes("Morgan gave Ren the ring")), "the wrong model read the story, or it was not told what is pinned");

  // A change made in the panel is saved with it.
  await panel();
  await page.click("#mem-story > details > summary");
  await page.click("#mem-story .chapter summary");
  await page.fill("#st-part-0", "They meet at the pier\n#4 Morgan gives Ren the ring.\n#9 Ren lies about the letter.");
  await page.click('dialog[open] button[value="ok"]');
  await page.waitForTimeout(300);
  const first = (await story())[0];
  assert(first.title === "They meet at the pier" && first.points.length === 2 && first.points[1].at === 9, JSON.stringify(first));

  // A reply gets the outline; the check gets the points and the memories.
  asks.length = 0;
  await page.fill("#input", "Did I lie about the letter?");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => /Well\?/.test(document.querySelector("#log").textContent));
  await page.waitForTimeout(300);
  const reply = asks.find((a) => a.includes("Did I lie about the letter?") && a.includes('"pro"'));
  assert(reply?.includes("They meet at the pier") && reply.includes("Ren lies about the letter") && !reply.includes("Point at message 120"), "the summary did not reach the reply, or repeats what is sent anyway");
  const check = asks.find((a) => a.includes("You are an editor checking"));
  assert(check?.includes("Ren lies about the letter") && check.includes("Morgan gave Ren the ring"), "the check did not see the story or the memories");
  assert(asks.length === 2, `${asks.length} requests for one reply and its check`);


  asks.length = 0;

  // New messages join in the background, one part at a time, with the small model.
  await page.evaluate(async () => {
    const S = await import("/js/store.js"); const c = await S.chats.get("sum");
    c.messages.push(...Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, role: "user", content: `Later line ${i}.`, at: 1 })));
    await S.chats.save(c);
  });
  await page.reload();
  await page.waitForSelector("#memory");
  await page.fill("#input", "And now?");
  await page.keyboard.press("Enter");
  for (let i = 0; i < 40 && (await story()).at(-1).to <= 130; i++) await page.waitForTimeout(100);
  assert((await story()).at(-1).to > 130, "new messages were not added to the summary");
  const auto = asks.filter((a) => /Messages #\d+ to #\d+:/.test(a));
  assert(auto.length === 1 && auto[0].includes('"flash"') && auto[0].includes("Messages #121 to"), `${auto.length} background parts`);
});

await test("a reply that gets the story wrong is fixed before it is shown, and the first version is kept", async (page) => {
  await open(page);
  // The reader drops what it cannot hold to a proof.
  const kept = await page.evaluate(async () => {
    const { readMistakes } = await import("/js/guard.js");
    const reply = 'She shrugs. "The cat is *Pepper*. A man named Elias Voss made it. It rained."';
    const x = (quote, kind, proof) => ({ quote, kind, truth: "So.", proof });
    return readMistakes({ mistakes: [x("The cat is Pepper.", "contradicts", "#12"), x("It snowed", "contradicts", "#12"), x("It rained", "contradicts", "#99"), x("A man named Elias Voss", "invented", ""), x("It rained", "invented", "")] },
      { reply, shown: ["#12"], known: "Ilse and Ren" }).map((m) => m.quote);
  });
  assert(kept.join("|") === "The cat is Pepper.|A man named Elias Voss", kept.join("|"));

  const asks = []; let mode = "wrong"; let release; let gate = null;
  const answer = (b) => b.includes("You check one new reply") ? (mode === "broken" ? "no idea" : mode === "clean" ? '{"mistakes": []}' : '{"answer": "Bishop", "mistakes": [{"quote": "The cat is Pepper.", "kind": "contradicts", "truth": "The cat is Bishop.", "proof": "#13"}]}')
    : b.includes("An editor says") ? `{"findings": [{"n": 1, "supported": true, "conflict": true, "knows": ${mode !== "secret"}}]}`
    : b.includes("You correct one reply") ? '*She shrugs.* "The cat is Bishop. Feed him."' : '*She shrugs.* "The cat is Pepper. Feed him."';
  await page.route("**/api/chat", async (route) => {
    const b = route.request().postData(); asks.push(b);
    if (gate && b.includes("You check one new reply")) await gate;
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content: answer(JSON.parse(b).body.messages.map((m) => m.content).join("\n")) }, finish_reason: "stop" }] }) }).catch(() => {});
  });
  const seed = (n = 60) => page.evaluate(async (n) => {
    const S = await import("/js/store.js");
    await S.saveConnections([S.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "pro", taskModel: "flash" })]);
    await S.setMeta({ tourSeen: true });
    const s = await S.getSettings();
    await S.saveSettings({ ...s, gen: { ...s.gen, stream: false }, memory: { ...s.memory, enabled: false }, check: { auto: false, fix: true } });
    await S.chats.save({ id: "fx", botId: "builtin-Morgan", title: "Long", model: "", createdAt: 1, updatedAt: Date.now(),
      messages: Array.from({ length: n }, (_, i) => (i % 2 ? { id: `m${i}`, role: "user", content: `Line number ${i}.`, at: 1 } : { id: `m${i}`, role: "assistant", swipes: [i === 12 ? "The cat is called Bishop." : `Line number ${i}.`], swipeIndex: 0, meta: [{}], at: 1 })),
      session_memory: { anti_drift_enabled: true, last_synced_message_index: n, sliding_window_size: 24 } });
  }, n);
  const last = () => page.evaluate(async () => (await (await import("/js/store.js")).chats.get("fx")).messages.at(-1));
  const say = async () => { asks.length = 0; await page.fill("#input", "What is the cat called?"); await page.keyboard.press("Enter"); };
  const done = async () => { for (let i = 0; i < 60; i++) { const m = await last(); if (m.role === "assistant" && /Feed him/.test(m.swipes?.at(-1) ?? "")) return m; await page.waitForTimeout(100); } throw new Error("no reply came"); };
  const fresh = async (n) => { await seed(n); await go(page, "#/chat/builtin-Morgan/fx"); await page.reload(); await page.waitForSelector("#input"); };

  // Nothing wrong is shown while it is checked; then the fixed version, with the first one behind it.
  await fresh(); gate = new Promise((r) => { release = r; });
  await say();
  await page.waitForFunction(() => /Checking the story/.test(document.querySelector("#activity").textContent));
  assert(!(await page.innerText("#log")).includes("Pepper"), "the unchecked reply was shown");
  release(); gate = null;
  let m = await done();
  assert(m.swipes.length === 2 && m.swipeIndex === 1 && m.swipes[0].includes("Pepper") && m.swipes[1].includes("Bishop"), JSON.stringify(m.swipes));
  assert(asks.length === 4 && asks[1].includes('"flash"') && asks[3].includes('"pro"') && asks[1].includes("The cat is called Bishop"), `${asks.length} requests, or the proof was not sent`);
  await page.click('[data-action="show-fixed"]');
  assert((await page.innerText("dialog[open]")).includes("The cat is Bishop."), "the dialog does not say what was fixed");
  await page.click("#fx-first");
  await page.waitForTimeout(200);
  assert((await last()).swipeIndex === 0 && (await page.innerText("#log")).includes("Pepper"), "the first version did not come back");

  // A clean reply, a secret, and a check that fails all leave the reply as it was.
  for (const [how, n] of [["clean", 2], ["secret", 3], ["broken", 3]]) {
    mode = how; await fresh(); await say(); m = await done();
    await page.waitForTimeout(150);
    assert(m.swipes.length === 1 && m.swipes[0].includes("Pepper") && asks.length === n, `${how}: ${asks.length} requests, ${m.swipes.length} versions`);
  }
  // Left to the site, the reply shows at once and is put right after.
  mode = "wrong"; await fresh();
  await page.evaluate(async () => { const S = await import("/js/store.js"); await S.saveSettings({ check: { auto: false, fix: null } }); });
  await page.reload(); await page.waitForSelector("#input");
  gate = new Promise((r) => { release = r; });
  await say();
  await page.waitForFunction(() => /Checking the story/.test(document.querySelector("#activity").textContent) && /Pepper/.test(document.querySelector("#log").textContent));
  release(); gate = null;
  await page.waitForFunction(() => /Bishop\. Feed/.test(document.querySelector("#log").textContent));
  // Stop during the check keeps the reply; a short chat is not checked at all.
  mode = "wrong"; await fresh(); gate = new Promise((r) => { release = r; });
  await say();
  await page.waitForFunction(() => /Checking the story/.test(document.querySelector("#activity").textContent));
  await page.click("#stop, #send");
  m = await done(); release(); gate = null;
  assert(m.swipes.length === 1, "Stop did not keep the reply");
  await fresh(10); await say(); await done();
  assert(asks.length === 1, `a short chat used ${asks.length} requests`);
});

await test("the site sets itself up: a cheaper model for the background, the story fix with it, and one button for an old chat", async (page) => {
  await open(page);
  const picks = await page.evaluate(async () => {
    const { smallerModel: f, storyFixMode: m } = await import("/js/setup.js");
    return { ds: f(["deepseek-flash", "deepseek-v4-pro"], "deepseek-v4-pro"), claude: f(["claude-haiku-4-5", "claude-haiku-5-5", "claude-opus-5"], "claude-opus-5"),
      router: f(["deepseek/deepseek-flash", "other/deepseek-flash", "deepseek/deepseek-flash:free"], "deepseek/deepseek-v4-pro"), small: f(["deepseek-flash"], "deepseek-flash"), unknown: f(["tiny-mini"], "my-model"),
      modes: [m({ model: "a" }, {}), m({ model: "a", taskModel: "b" }, {}), m({ model: "a", taskModel: "a" }, {}), m({ model: "a" }, { check: { fix: true } }), m({ model: "a", taskModel: "b" }, { check: { fix: false } })].join() };
  });
  assert(picks.ds === "deepseek-flash" && picks.claude === "claude-haiku-5-5" && picks.router === "deepseek/deepseek-flash" && !picks.small && !picks.unknown, JSON.stringify(picks));
  assert(picks.modes === "off,after,off,hold,off", picks.modes);

  let lists = 0, down = true; const used = [];
  await page.route("**/api/models", (r) => { lists++; return r.fulfill({ json: { data: [{ id: "deepseek-flash" }, { id: "deepseek-v4-pro" }] } }); });
  await page.route("**/api/chat", async (route) => {
    const body = route.request().postData(); used.push(JSON.parse(body).body.model);
    if (down) return route.fulfill({ status: 400, contentType: "application/json", body: '{"error":{"message":"down"}}' });
    const r = /between #(\d+) and #(\d+)/.exec(body);
    await route.fulfill({ json: { choices: [{ finish_reason: "stop", message: { content: `<part title="So it went">\n${[0, .3, .6, 1].map((k) => `- #${Math.round(+r[1] + (r[2] - r[1]) * k)} Something happened here.`).join("\n")}\n</part><world_state><era_and_place>The pier</era_and_place></world_state><memory_ops><add kind="event" importance="4">They met at the pier on day ${r[1]}.</add></memory_ops>` } }] } });
  });
  await page.evaluate(async () => {
    const S = await import("/js/store.js");
    await S.saveConnections([S.newConnection({ baseUrl: "https://x.test/v1", apiKey: "k", model: "deepseek-v4-pro" })]);
    await S.setMeta({ tourSeen: true });
    const messages = Array.from({ length: 60 }, (_, i) => (i % 2 ? { id: `m${i}`, role: "user", content: `Line ${i}.`, at: 1 } : { id: `m${i}`, role: "assistant", swipes: [`Line ${i}.`], swipeIndex: 0, meta: [{}], at: 1 }));
    await S.chats.save({ id: "old", botId: "builtin-Morgan", title: "Old", model: "", createdAt: 1, updatedAt: Date.now(), messages, memory: { auto: true, text: "The old story." }, chapters: [], session_memory: { anti_drift_enabled: false } });
  });
  const saved = () => page.evaluate(async () => { const S = await import("/js/store.js"); return { chat: await S.chats.get("old"), conn: (await S.getConnections())[0] }; });
  await go(page, "#/chat/builtin-Morgan/old");
  await page.waitForFunction(() => /deepseek-flash now does the work/.test(document.querySelector("#toasts").textContent));
  assert((await saved()).conn.taskModel === "deepseek-flash" && lists === 1, "the cheaper model was not saved");

  // A failed reading leaves the old memory in use, and the offer stands.
  await page.click("#offer-go");
  await page.waitForFunction(() => /was not rebuilt/.test(document.querySelector("#toasts").textContent));
  await page.waitForSelector("#offer:not([hidden])");
  let now = await saved();
  assert(now.chat.session_memory.anti_drift_enabled === false && now.chat.memory.text === "The old story.", "a failed reading changed the chat");
  down = false; used.length = 0;
  await page.click("#offer-go");
  await page.waitForFunction(() => /rebuilt from the whole story/.test(document.querySelector("#toasts").textContent));
  now = await saved();
  assert(now.chat.session_memory.anti_drift_enabled && now.chat.story.parts.at(-1).to === 60 && now.chat.memoryKept.length === 1, "the chat was not set up");
  assert(used.every((m) => m === "deepseek-flash") && await page.locator("#offer").isHidden(), `${used}, or the offer is still there`);

  // Not now is remembered, and a model chosen by hand is left alone.
  await page.evaluate(async () => { const S = await import("/js/store.js"); const c = await S.chats.get("old"); await S.chats.save({ ...c, story: null, session_memory: { anti_drift_enabled: false } });
    const [x] = await S.getConnections(); await S.saveConnections([{ ...x, taskModel: "", taskAuto: false }]); });
  await page.reload();
  await page.waitForSelector("#offer:not([hidden])");
  await page.click("#offer-close");
  await page.waitForTimeout(200);
  await page.reload();
  await page.waitForSelector("#input"); await page.waitForTimeout(400);
  assert(await page.locator("#offer").isHidden() && (await saved()).conn.taskModel === "", "Not now or the person's own choice was forgotten");
});

await test("the work behind the chat can use another API than the replies", async (page) => {
  await open(page);
  const sent = [];
  await page.route("**/api/models", (r) => { const b = JSON.parse(r.request().postData()); const ds = b.connection.baseUrl.includes("deepseek");
    return r.fulfill({ json: { data: (ds ? ["deepseek-flash", "deepseek-v4-pro"] : ["house-big", "house-small"]).map((id) => ({ id })) } }); });
  await page.route("**/api/chat", async (route) => { const b = JSON.parse(route.request().postData()); sent.push([b.connection.baseUrl.includes("deepseek") ? "ds" : "own", b.connection.apiKey, b.body.model]);
    await route.fulfill({ json: { choices: [{ finish_reason: "stop", message: { content: b.body.messages.some((m) => /Memory Engine/.test(m.content)) ? "<world_state><era_and_place>The pier</era_and_place></world_state>" : 'She nods. "Fine."' } }] } }); });
  await page.evaluate(async () => {
    const S = await import("/js/store.js");
    const c = S.newConnection({ id: "own", name: "House", baseUrl: "https://own.test/v1", apiKey: "mine", model: "house-big" });
    await S.saveConnections([c]); await S.saveSettings({ connectionId: "own" }); await S.setMeta({ tourSeen: true });
  });
  await go(page, "#/connection");
  await page.waitForSelector("#c-model-pick:not([hidden])");
  await page.selectOption("#c-work", "add-another");
  await page.fill("#na-key", "theirs");
  await page.click("#na-add");
  await page.waitForFunction(() => /go to DeepSeek/.test(document.querySelector("#c-work-hint").textContent));
  assert(await page.inputValue("#c-task-model") === "deepseek-flash" && await page.inputValue("#c-pick") === "own" && await page.inputValue("#c-model") === "house-big", "the second API took over the replies, or has no model");
  await page.selectOption("#c-summary-model-pick", "deepseek-v4-pro");
  await page.waitForTimeout(500);
  await page.click("#c-test");
  await page.waitForFunction(() => document.querySelectorAll("#c-result .note").length === 3);
  const routes = () => [...new Set(sent.map((x) => x.join(":")))].sort().join("|");
  assert(routes() === "ds:theirs:deepseek-flash|ds:theirs:deepseek-v4-pro|own:mine:house-big", routes());

  // In a chat: the reply goes to one, memory to the other, also for a character with its own model.
  await page.evaluate(async () => {
    const S = await import("/js/store.js"); const b = await S.bots.get("builtin-Morgan"); await S.bots.save({ ...b, model: "house-small" });
    await S.chats.save({ id: "two", botId: "builtin-Morgan", title: "Two", model: "", createdAt: 1, updatedAt: Date.now(), messages: Array.from({ length: 4 }, (_, i) => (i % 2 ? { id: `m${i}`, role: "user", content: "Hi.", at: 1 } : { id: `m${i}`, role: "assistant", swipes: ["Yes."], swipeIndex: 0, meta: [{}], at: 1 })), session_memory: { anti_drift_enabled: true } });
  });
  await go(page, "#/chat/builtin-Morgan/two");
  await page.waitForSelector("#memory");
  sent.length = 0;
  await page.fill("#input", "Well?"); await page.keyboard.press("Enter");
  for (let i = 0; i < 40 && !sent.some((x) => x[0] === "ds"); i++) await page.waitForTimeout(100);
  assert(routes() === "ds:theirs:deepseek-flash|own:mine:house-small", routes());

  // The other API is deleted: its work comes home, and a stale name does not reach the wrong one.
  const home = await page.evaluate(async () => {
    const S = await import("/js/store.js"); const [own] = await S.getConnections();
    await S.saveConnections([own]);
    const r = await S.modelRoute(S.taskModel(own, {}));
    return [r.conn.id, r.model, S.modelName(S.summaryModel(own, {}))].join();
  });
  assert(home === "own,house-big,deepseek-v4-pro", home);
});

await browser.close();
server.close();

for (const [ok, name, why] of results) console.log(`${ok ? "pass" : "FAIL"}  ${name}${why ? `\n      ${why}` : ""}`);
const failed = results.filter((r) => !r[0]).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
