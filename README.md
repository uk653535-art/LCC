# Watch Ledger

Plays a TikTok through TikTok's **official embed player**, tracks what the player
actually reports, and keeps a detailed record of every play: watched seconds,
completion %, raw player events, timestamp, user agent and a hashed IP.

One record = one play of one video from one browser session.

## Why it works this way

A TikTok view exists only when TikTok's own player starts the video. Fetching the
MP4 (Apify, yt-dlp, curl) never registers a view. So this tool drives the real
player and measures it instead of guessing.

It is a **watch-and-verify** tool. It deliberately does not loop videos: TikTok
excludes replays from the view count and filters artificially produced traffic,
so a loop produces no countable views and risks the account. The value here is a
defensible audit trail plus a before/after view snapshot.

## Local run

```bash
npm install
npm run dev          # http://localhost:3000
```

Paste a `tiktok.com/@user/video/<id>` link (or a bare video id), press
**Load video**, then **Watch & record**. The ledger below fills in as records are
saved.

Records live in `web/data/ledger.jsonl` (git-ignored). View-count snapshots live
in `web/data/views-snapshots.jsonl`.

## Settings

| Env | Purpose |
| --- | --- |
| `LEDGER_SALT` | Salt for IP hashing (defaults to a dev value; set in production) |
| `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` | If both are set, records go to a Supabase `watches` table instead of JSONL |

Table for Supabase (run once):

```sql
create table watches (
  id uuid primary key,
  created_at timestamptz not null,
  source text not null,
  video_url text not null,
  video_id text,
  actor_type text not null,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  watched_seconds numeric not null,
  completion_pct numeric not null,
  player_events jsonb not null,
  user_agent text not null,
  ip_hash text not null,
  proxy text,
  screenshots jsonb,
  views_before bigint,
  views_after bigint,
  delete_token text not null
);
alter table watches enable row level security;
```

## Unattended worker (Playwright)

```bash
cd worker
npm install
npx playwright install chromium
node watch.mjs --url "https://www.tiktok.com/@user/video/123..." \
               --ledger http://localhost:3000 \
               --proxy http://user:pass@host:port
```

The worker drives the embed player directly, screenshots at 0/25/50/75/100%, and
posts the same record shape with `source: "worker"`. Hard limits, not flags:
one play per video per run, a per-video cooldown (`--cooldown-min`, default 180),
no proxy rotation and no account handling.

Datacenter IPs are the first thing TikTok's bot detection looks at; residential
or mobile IPs behave far closer to a real viewer. Either way, verify with a
before/after view snapshot rather than assuming the play counted.

## Notes on TikTok's view definition

- Ads: a view is "the number of times your video started to play", replays excluded.
- Creator Rewards: counts only "total legitimate video views"; artificially
  produced, paid or incentivized traffic is excluded.
- Same account + same device + same IP = one viewer, regardless of how many plays.
