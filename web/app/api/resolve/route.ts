import { NextResponse } from "next/server";
import { extractVideoId, fetchOEmbed, isShortLink } from "@/lib/tiktok";

export const runtime = "nodejs";

// Resolve a TikTok link to a video id (+ public oEmbed metadata).
// Short links are followed server-side; may fail if tiktok.com is unreachable.

async function followShortLink(url: string): Promise<string | null> {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(current, { redirect: "manual", cache: "no-store" });
    const location = res.headers.get("location");
    if (location) {
      current = new URL(location, current).toString();
      continue;
    }
    return res.ok ? current : null;
  }
  return null;
}

export async function POST(req: Request) {
  let body: { url?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected JSON body { url }" }, { status: 400 });
  }
  const raw = (body.url || "").trim();
  if (!raw) {
    return NextResponse.json({ error: "Missing url" }, { status: 400 });
  }

  let videoId = extractVideoId(raw);
  let resolvedUrl = raw;

  if (!videoId && isShortLink(raw)) {
    const finalUrl = await followShortLink(raw).catch(() => null);
    if (finalUrl) {
      resolvedUrl = finalUrl;
      videoId = extractVideoId(finalUrl);
    }
  }

  if (!videoId) {
    return NextResponse.json(
      {
        error:
          "Could not read a video id from that link. Use a full tiktok.com/@user/video/123... URL, or a short vm.tiktok.com link (needs network access to TikTok from the server).",
      },
      { status: 422 }
    );
  }

  const embed = await fetchOEmbed(videoId);
  return NextResponse.json({
    video_id: videoId,
    canonical_url: `https://www.tiktok.com/@i/video/${videoId}`,
    resolved_url: resolvedUrl,
    embed_url: `https://www.tiktok.com/player/v1/${videoId}?autoplay=0&loop=0&music_info=0&description=0&native_context_menu=0&rel=0&closed_caption=1&progress_bar=1&play_button=1`,
    oembed: embed,
  });
}
