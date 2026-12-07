import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  appendRecord,
  ipHash,
  readRecords,
  type WatchEvent,
  type WatchRecord,
} from "@/lib/ledger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function clamp(n: unknown, min: number, max: number): number {
  const v = typeof n === "number" && Number.isFinite(n) ? n : 0;
  return Math.min(max, Math.max(min, v));
}

export async function GET() {
  const records = await readRecords();
  return NextResponse.json({ records });
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 });
  }

  const videoUrl = typeof body.video_url === "string" ? body.video_url : "";
  const videoId = typeof body.video_id === "string" ? body.video_id : null;
  if (!videoUrl) {
    return NextResponse.json({ error: "video_url is required" }, { status: 400 });
  }

  const events: WatchEvent[] = Array.isArray(body.player_events)
    ? (body.player_events as WatchEvent[]).slice(0, 500)
    : [];

  const forwarded = req.headers.get("x-forwarded-for") || "";
  const ip = forwarded.split(",")[0].trim() || "127.0.0.1";

  const now = new Date().toISOString();
  const record: WatchRecord = {
    id: crypto.randomUUID(),
    created_at: now,
    source: body.source === "worker" ? "worker" : "web",
    video_url: videoUrl,
    video_id: videoId,
    // This ledger only records real player sessions started by a page click.
    actor_type: "human_click",
    started_at: typeof body.started_at === "string" ? body.started_at : now,
    ended_at: typeof body.ended_at === "string" ? body.ended_at : now,
    watched_seconds: clamp(body.watched_seconds, 0, 60 * 60 * 24),
    completion_pct: clamp(body.completion_pct, 0, 100),
    player_events: events,
    user_agent: req.headers.get("user-agent") || "unknown",
    ip_hash: ipHash(ip),
    proxy: typeof body.proxy === "string" && body.proxy ? body.proxy : null,
    screenshots: Array.isArray(body.screenshots)
      ? (body.screenshots as { t: number; label: string }[])
      : null,
    views_before:
      typeof body.views_before === "number" ? body.views_before : null,
    views_after: typeof body.views_after === "number" ? body.views_after : null,
    delete_token: crypto.randomBytes(16).toString("hex"),
  };

  await appendRecord(record);
  return NextResponse.json({
    ok: true,
    id: record.id,
    delete_token: record.delete_token,
    stored_in: process.env.SUPABASE_URL ? "supabase" : "local-jsonl",
  });
}
