// Screenshot comparison for CSS refactors: proves a change to style.css
// changes nothing it shouldn't.
//   node tests/visual.mjs record <dir>    screenshots of every screen into <dir>
//   node tests/visual.mjs compare <a> <b> lists screenshots that differ (exit 1 if any)
// Each screen is shot full-page at desktop and phone sizes in several palette and
// mode combinations, from a fresh browser so nothing carries over.
import { createServer } from "node:http";
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { extname, join, normalize } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const PUBLIC = join(ROOT, "public");
let chromium, devices;
try {
  ({ chromium, devices } = createRequire(join(process.cwd(), "noop.js"))("playwright"));
} catch {
  console.error("Playwright is not installed. Run: npm i -g playwright && npx playwright install chromium");
  process.exit(1);
}

const [cmd, a, b] = process.argv.slice(2);
// VT_ONLY=<regex> records only the screenshots whose file names match, for a quick re-check.
const ONLY = process.env.VT_ONLY ? new RegExp(process.env.VT_ONLY) : null;

const SCREENS = ["#/", "#/explore", "#/personas", "#/lore", "#/lore/new", "#/settings/appearance", "#/settings/chat",
  "#/settings/story", "#/settings/data", "#/connection", "#/account", "#/bot/new", "#/bot/builtin-Morgan",
  "#/chat/builtin-Morgan", "#/scrapbook/builtin-Morgan", "#/studio", "#/prompt", "ui-kit.html"];
// The default, a few plain themes, the full look, the owner's own and a season.
const LOOKS = [
  { theme: "dark", palette: "greenhouse" },
  { theme: "light", palette: "greenhouse" },
  { theme: "dark", palette: "nightshade" },
  { theme: "light", palette: "nightshade" },
  { theme: "light", palette: "paper" },
  { theme: "dark", palette: "mono" },
  { theme: "dark", palette: "nightpost" },
  { theme: "light", palette: "nightpost" },
  { theme: "dark", palette: "jirai" },
  { theme: "light", palette: "jirai" },
  { theme: "dark", palette: "mori" },
  { theme: "light", palette: "mori" },
  { theme: "dark", palette: "sith" },
  { theme: "dark", palette: "ahs-murder" },
];
const SIZES = { desk: { viewport: { width: 1280, height: 900 } }, phone: devices["iPhone 13"] };

async function record(dir) {
  execFileSync(process.execPath, [join(ROOT, "scripts/build.js")], { stdio: "ignore" });
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" };
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (path.startsWith("/api/")) { res.writeHead(404, { "content-type": "application/json" }); return res.end("{}"); }
    const file = normalize(join(PUBLIC, path === "/" ? "index.html" : path));
    if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    try { const body = await readFile(file); res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(8799, "127.0.0.1", r)); // fixed port: the address shows on Profile
  const base = `http://127.0.0.1:${server.address().port}/`;
  await mkdir(dir, { recursive: true });
  const browser = await chromium.launch();
  let n = 0;
  // Web fonts are saved to disk on first use and replayed after that. Google can serve slightly
  // different font files from one request to the next, which would shift text by a pixel.
  const fontDir = join(tmpdir(), "moonpaper-visual-fonts");
  await mkdir(fontDir, { recursive: true });
  for (const [size, opts] of Object.entries(SIZES)) for (const look of LOOKS) for (const screen of SCREENS) {
    const name = `${size}-${look.palette}-${look.theme}-${screen.replace(/[#/.]+/g, "_")}.png`;
    if (ONLY && !ONLY.test(name)) continue;
    const ctx = await browser.newContext({ ...opts, reducedMotion: "reduce" });
    // Saved before the app's first paint, as a returning visitor would have them.
    await ctx.addInitScript((l) => {
      if (sessionStorage.getItem("vt")) return;
      sessionStorage.setItem("vt", "1");
      localStorage.setItem("theme", l.theme);
      localStorage.setItem("palette", l.palette);
    }, look);
    await ctx.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, async (route) => {
      const key = join(fontDir, createHash("sha1").update(route.request().url()).digest("hex"));
      let saved;
      try { saved = JSON.parse(await readFile(key + ".json", "utf8")); saved.body = await readFile(key); }
      catch {
        const r = await route.fetch();
        saved = { status: r.status(), headers: r.headers(), body: await r.body() };
        await writeFile(key, saved.body);
        await writeFile(key + ".json", JSON.stringify({ status: saved.status, headers: saved.headers }));
      }
      await route.fulfill(saved);
    });
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date("2026-12-01T12:00:00Z")); // times shown on screen stay the same
    const url = screen.startsWith("#") ? base + screen : base + screen;
    await page.goto(url, { waitUntil: "networkidle" });
    await page.addStyleTag({ content: "*, *::before, *::after { caret-color: transparent !important; animation: none !important; transition: none !important; }" });
    await page.evaluate((l) => { const r = document.documentElement; r.dataset.theme = l.theme; if (l.palette === "paper") delete r.dataset.palette; else r.dataset.palette = l.palette; }, look);
    await page.evaluate(async () => { document.querySelectorAll("*").forEach((el) => getComputedStyle(el).fontFamily); await document.fonts.ready; });
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(dir, name), fullPage: true });
    await ctx.close();
    n++;
  }
  await browser.close();
  server.close();
  console.log(`${n} screenshots in ${dir}`);
}

async function compare(dirA, dirB) {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const files = (await readdir(dirA)).filter((f) => f.endsWith(".png")).sort();
  const changed = [];
  for (const f of files) {
    let other;
    try { other = await readFile(join(dirB, f)); } catch { changed.push(`${f} (missing)`); continue; }
    const mine = await readFile(join(dirA, f));
    if (mine.equals(other)) continue;
    // Same bytes is the fast path; otherwise count differing pixels.
    const diff = await page.evaluate(async ([x, y]) => {
      const load = async (b64) => { const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode(); return img; };
      const [p, q] = await Promise.all([load(x), load(y)]);
      if (p.width !== q.width || p.height !== q.height) return { size: `${p.width}x${p.height} vs ${q.width}x${q.height}` };
      const c = document.createElement("canvas"); c.width = p.width; c.height = p.height; const cx = c.getContext("2d");
      cx.drawImage(p, 0, 0); const A = cx.getImageData(0, 0, c.width, c.height).data;
      cx.clearRect(0, 0, c.width, c.height); cx.drawImage(q, 0, 0); const B = cx.getImageData(0, 0, c.width, c.height).data;
      // Blurred shadows render a few levels differently from run to run. Count a
      // screenshot as changed when any pixel moves more than 24 of 255 levels,
      // or more than 200 pixels move at all.
      let n = 0; let strong = 0; let box = [1e9, 1e9, -1, -1];
      for (let i = 0; i < A.length; i += 4) {
        const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
        if (!d) continue;
        n++; if (d > 24) strong++;
        const px = (i / 4) % c.width, py = Math.floor(i / 4 / c.width);
        box = [Math.min(box[0], px), Math.min(box[1], py), Math.max(box[2], px), Math.max(box[3], py)];
      }
      return strong || n > 200 ? { pixels: n, strong, box } : null;
    }, [mine.toString("base64"), other.toString("base64")]);
    if (diff) changed.push(`${f} ${JSON.stringify(diff)}`);
  }
  await browser.close();
  console.log(changed.length ? changed.join("\n") : "no differences");
  console.log(`${files.length - changed.length} of ${files.length} identical`);
  process.exit(changed.length ? 1 : 0);
}

if (cmd === "record" && a) await record(a);
else if (cmd === "compare" && a && b) await compare(a, b);
else { console.error("usage: node tests/visual.mjs record <dir> | compare <dirA> <dirB>"); process.exit(2); }
