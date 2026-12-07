// TikTok URL parsing + public oEmbed metadata.

const ID_PATTERNS = [
  /\/video\/(\d{6,25})/i,
  /\/player\/v1\/(\d{6,25})/i,
  /\/embed\/v2\/(\d{6,25})/i,
];

export function extractVideoId(raw: string): string | null {
  const input = raw.trim();
  // bare numeric id
  if (/^\d{6,25}$/.test(input)) return input;
  for (const p of ID_PATTERNS) {
    const m = input.match(p);
    if (m) return m[1];
  }
  // short links (vm.tiktok.com / vt.tiktok.com) need a redirect follow — handled server-side
  try {
    const u = new URL(input);
    for (const p of ID_PATTERNS) {
      const m = u.pathname.match(p);
      if (m) return m[1];
    }
  } catch {
    return null;
  }
  return null;
}

export function isShortLink(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return /(^|\.)vm\.tiktok\.com$|(^|\.)vt\.tiktok\.com$/i.test(u.hostname);
  } catch {
    return false;
  }
}

export type OEmbed = {
  title?: string;
  author_name?: string;
  author_url?: string;
  thumbnail_url?: string;
};

export async function fetchOEmbed(videoId: string): Promise<OEmbed | null> {
  try {
    const res = await fetch(
      `https://www.tiktok.com/oembed?url=https://www.tiktok.com/@i/video/${videoId}`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    return (await res.json()) as OEmbed;
  } catch {
    return null;
  }
}
