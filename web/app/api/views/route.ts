import { NextResponse } from "next/server";
import { appendSnapshot, readSnapshots } from "@/lib/ledger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Views snapshots: recorded by hand or by the worker, so you can see whether a
// watched play actually moved the public counter.

export async function GET(req: Request) {
  const url = new URL(req.url);
  const videoId = url.searchParams.get("video_id");
  if (!videoId) {
    return NextResponse.json({ error: "video_id is required" }, { status: 400 });
  }
  const snapshots = await readSnapshots(videoId);
  return NextResponse.json({ video_id: videoId, snapshots });
}

export async function POST(req: Request) {
  let body: { video_id?: string; views?: number; source?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 });
  }
  if (!body.video_id) {
    return NextResponse.json({ error: "video_id is required" }, { status: 400 });
  }
  const views =
    typeof body.views === "number" && Number.isFinite(body.views)
      ? Math.max(0, Math.round(body.views))
      : null;
  await appendSnapshot({
    at: new Date().toISOString(),
    video_id: body.video_id,
    views,
    source: body.source || "manual",
  });
  return NextResponse.json({ ok: true });
}
