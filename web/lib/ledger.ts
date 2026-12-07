import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

// Ledger storage: local JSONL now, optional Supabase Postgres when configured.
// Every record is append-only.

export type WatchEvent = {
  t: number; // ms since session start
  type: string;
  payload?: Record<string, unknown>;
};

export type WatchRecord = {
  id: string;
  created_at: string;
  source: "web" | "worker";
  video_url: string;
  video_id: string | null;
  actor_type: "human_click";
  started_at: string;
  ended_at: string;
  watched_seconds: number;
  completion_pct: number;
  player_events: WatchEvent[];
  user_agent: string;
  ip_hash: string;
  proxy: string | null;
  screenshots: { t: number; label: string }[] | null;
  views_before: number | null;
  views_after: number | null;
  delete_token: string;
};

const DATA_DIR = path.join(process.cwd(), "data");
const LEDGER_FILE = path.join(DATA_DIR, "ledger.jsonl");

export function ipHash(ip: string): string {
  const salt = process.env.LEDGER_SALT || "watch-ledger-local";
  return crypto.createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 16);
}

// Minimal PostgREST insert: used only when SUPABASE_URL + SUPABASE_SERVICE_KEY exist.
async function supabaseInsert(record: WatchRecord): Promise<boolean> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return false;
  const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/watches`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(record),
  });
  return res.ok;
}

export async function appendRecord(record: WatchRecord): Promise<void> {
  const viaSupabase = await supabaseInsert(record).catch(() => false);
  if (!viaSupabase) {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.appendFile(LEDGER_FILE, JSON.stringify(record) + "\n", "utf8");
  }
}

export async function readRecords(): Promise<WatchRecord[]> {
  try {
    const raw = await fs.readFile(LEDGER_FILE, "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as WatchRecord)
      .reverse(); // newest first
  } catch {
    return [];
  }
}

export async function deleteRecord(id: string, token: string): Promise<boolean> {
  try {
    const raw = await fs.readFile(LEDGER_FILE, "utf8");
    const lines = raw.split("\n").filter(Boolean);
    const keep: string[] = [];
    let removed = false;
    for (const line of lines) {
      try {
        const rec = JSON.parse(line) as WatchRecord;
        if (rec.id === id && rec.delete_token === token) {
          removed = true;
          continue;
        }
      } catch {
        // keep unparseable lines untouched
      }
      keep.push(line);
    }
    if (removed) {
      await fs.writeFile(LEDGER_FILE, keep.join("\n") + (keep.length ? "\n" : ""), "utf8");
    }
    return removed;
  } catch {
    return false;
  }
}

// ---- views snapshot (best effort) ----
// TikTok exposes the oEmbed endpoint publicly; it returns author + title but not
// view counts. Views are read by the worker from the page itself. Here we keep a
// snapshot file so the UI can diff before/after over time.
const SNAP_FILE = path.join(DATA_DIR, "views-snapshots.jsonl");

export type ViewSnapshot = { at: string; video_id: string; views: number | null; source: string };

export async function appendSnapshot(s: ViewSnapshot): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.appendFile(SNAP_FILE, JSON.stringify(s) + "\n", "utf8");
}

export async function readSnapshots(videoId: string): Promise<ViewSnapshot[]> {
  try {
    const raw = await fs.readFile(SNAP_FILE, "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as ViewSnapshot)
      .filter((s) => s.video_id === videoId);
  } catch {
    return [];
  }
}
