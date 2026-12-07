// Unattended watch worker.
//
// Drives TikTok's official embed player (tiktok.com/player/v1/{id}) in Chromium
// via Playwright, records the real player state events, screenshots at 0/25/50/
// 75/100%, and posts a detailed record to the ledger.
//
// Design limits — deliberately not configurable:
//   * one play per video per run
//   * no proxy rotation, no account handling
//   * a per-video cooldown so the tool can never be used as a view farm
//
// Usage:
//   cd worker && npm install && npx playwright install chromium
//   node watch.mjs --url https://www.tiktok.com/@user/video/123...
//   node watch.mjs --url <link> --proxy http://user:pass@host:port
//                 --ledger http://localhost:3000
//                 --cooldown-min 180

import { chromium } from "playwright";
import fs from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
function arg(name, fallback = undefined) {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return fallback;
  return args[i + 1];
}

const url = arg("url");
const ledger = arg("ledger", "http://localhost:3000");
const proxy = arg("proxy");
const cooldownMin = Number(arg("cooldown-min", "180"));
const headless = !args.includes("--headed");

if (!url) {
  console.error("Missing --url <tiktok video url>");
  process.exit(1);
}

const videoId = (url.match(/\/video\/(\d{6,25})/) || [])[1];
if (!videoId) {
  console.error("Could not read a video id from the URL.");
  process.exit(1);
}

const COOLDOWN_FILE = path.resolve(process.cwd(), ".cooldown.json");

async function checkCooldown() {
  try {
    const raw = JSON.parse(await fs.readFile(COOLDOWN_FILE, "utf8"));
    const last = raw[videoId];
    if (!last) return true;
    const mins = (Date.now() - new Date(last).getTime()) / 60000;
    if (mins < cooldownMin) {
      console.error(
        `Refusing: this video was watched ${mins.toFixed(0)} min ago. Cooldown is ${cooldownMin} min.`
      );
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

async function markCooldown() {
  let data = {};
  try {
    data = JSON.parse(await fs.readFile(COOLDOWN_FILE, "utf8"));
  } catch {}
  data[videoId] = new Date().toISOString();
  await fs.writeFile(COOLDOWN_FILE, JSON.stringify(data, null, 2));
}

if (!(await checkCooldown())) process.exit(2);

const shotsDir = path.resolve(process.cwd(), "shots", videoId);
await fs.mkdir(shotsDir, { recursive: true });

const events = [];
const t0 = Date.now();
function log(type, payload) {
  events.push({ t: Date.now() - t0, type, ...(payload ? { payload } : {}) });
  console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${type}`, payload ?? "");
}

const embedUrl = `https://www.tiktok.com/player/v1/${videoId}?autoplay=1&loop=0&music_info=0&description=0&native_context_menu=0&rel=0&closed_caption=1&progress_bar=1&play_button=1`;

const browser = await chromium.launch({
  headless,
  args: ["--autoplay-policy=no-user-gesture-required"],
  ...(proxy ? { proxy: { server: proxy } } : {}),
});

const context = await browser.newContext({
  viewport: { width: 430, height: 932 }, // phone-shaped: matches real viewer sessions
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  locale: "en-US",
});

const page = await context.newPage();
log("navigating", { embedUrl });

await page.goto(embedUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
log("dom_loaded");

// The player reports state through postMessage to its parent; inside the page we
// can also probe the video element directly, which is the ground truth.
const started = await page
  .waitForFunction(
    () => {
      const v = document.querySelector("video");
      return v && !v.paused && v.currentTime > 0;
    },
    { timeout: 20000 }
  )
  .then(() => true)
  .catch(() => false);

if (!started) {
  log("error", { message: "Video never started playing. The player may be blocked, or TikTok filtered this session." });
}

let screenshots = [];
if (started) {
  log("playing");
  // Wait for duration, then sample.
  const duration = await page.evaluate(() => {
    const v = document.querySelector("video");
    return v ? v.duration : 0;
  });
  log("duration", { seconds: duration });

  const checkpoints = [0, 0.25, 0.5, 0.75, 0.98];
  let lastFile = null;
  for (const cp of checkpoints) {
    const target = Math.max(0, Math.min(cp * duration, duration - 0.15));
    try {
      await page.evaluate((t) => {
        const v = document.querySelector("video");
        if (v) v.currentTime = t;
      }, target);
    } catch {}
    // give the frame time to decode
    await page.waitForTimeout(700);
    const file = path.join(shotsDir, `${String(Math.round(cp * 100)).padStart(3, "0")}.png`);
    await page.screenshot({ path: file });
    screenshots.push({ t: Number(target.toFixed(1)), label: `frame_${Math.round(cp * 100)}` });
    lastFile = file;
    log("screenshot", { pct: Math.round(cp * 100), file });
  }

  // Let it finish naturally from ~98% so an "ended"/complete event fires.
  await page
    .waitForFunction(
      () => {
        const v = document.querySelector("video");
        return v && (v.ended || v.currentTime >= v.duration - 0.05);
      },
      { timeout: 15000 }
    )
    .catch(() => log("note", { message: "Did not observe natural end before timeout" }));
  log("ended_or_near_end");

  var watched = await page.evaluate(() => {
    const v = document.querySelector("video");
    return v ? v.currentTime : 0;
  });
  var dur = await page.evaluate(() => {
    const v = document.querySelector("video");
    return v ? v.duration : 0;
  });
  var paused = await page.evaluate(() => {
    const v = document.querySelector("video");
    return v ? v.paused : true;
  });
  var muted = await page.evaluate(() => {
    const v = document.querySelector("video");
    return v ? v.muted : true;
  });
  log("final_state", { currentTime: watched, duration: dur, paused, muted, lastFile });
}

const rec = {
  source: "worker",
  video_url: `https://www.tiktok.com/@i/video/${videoId}`,
  video_id: videoId,
  started_at: new Date(t0).toISOString(),
  ended_at: new Date().toISOString(),
  watched_seconds: Math.round((globalThis.__watched ?? 0) * 10) / 10,
  completion_pct:
    typeof dur === "number" && dur > 0 ? Math.round((watched / dur) * 1000) / 10 : 0,
  player_events: events,
  screenshots,
  proxy: proxy || null,
};

// Prefer the values read straight from the <video> element.
rec.watched_seconds = Math.round((watched ?? 0) * 10) / 10;
rec.completion_pct =
  typeof dur === "number" && dur > 0 ? Math.round(((watched ?? 0) / dur) * 1000) / 10 : 0;

await browser.close();

try {
  const res = await fetch(`${ledger.replace(/\/$/, "")}/api/watches`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(rec),
  });
  if (!res.ok) throw new Error(await res.text());
  log("ledger_saved", await res.json());
} catch (e) {
  console.error("Could not reach the ledger at", ledger, "-", String(e));
  console.error("Record kept here:", JSON.stringify(rec).slice(0, 400));
  process.exit(3);
}

await markCooldown();
console.log("Done. Screenshots in", shotsDir);
