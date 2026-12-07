"use client";

import { useCallback, useState } from "react";
import WatchChamber from "./WatchChamber";
import Ledger from "./Ledger";

type Resolved = {
  video_id: string;
  canonical_url: string;
  embed_url: string;
  oembed: { title?: string; author_name?: string } | null;
};

export default function Home() {
  const [url, setUrl] = useState("");
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const resolve = useCallback(async () => {
    setError(null);
    setResolving(true);
    setResolved(null);
    try {
      const res = await fetch("/api/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not resolve link");
      setResolved(json as Resolved);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setResolving(false);
    }
  }, [url]);

  return (
    <main className="shell">
      <h1 className="h1">Watch Ledger</h1>
      <p className="sub">
        Plays a TikTok through its official embed player, tracks what the player
        actually reports, and records each play — watched seconds, completion,
        every player event, timestamp, user agent and IP hash. One record = one
        real play from this browser.
      </p>

      <div className="note">
        <strong>What this can and can&apos;t do.</strong> A view is counted only
        when TikTok&apos;s own player starts the video, so this tool drives the
        real player and measures it. What it will not do: loop the same video to
        inflate a counter. TikTok excludes replays from views and filters
        artificially produced traffic, and it records the same account, device
        and IP as one viewer. The honest use is verifying that a genuine watch
        registered, and keeping an audit trail.
      </div>

      <div className="row">
        <input
          className="input"
          placeholder="https://www.tiktok.com/@user/video/123456789…  (or a bare video id)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void resolve();
          }}
        />
        <button className="btn" onClick={() => void resolve()} disabled={resolving || !url.trim()}>
          {resolving ? "Resolving…" : "Load video"}
        </button>
      </div>
      {error && <div className="error">{error}</div>}

      {resolved && (
        <WatchChamber
          resolved={resolved}
          onSaved={() => setRefreshToken((n) => n + 1)}
        />
      )}

      <div className="card" style={{ marginTop: 32 }}>
        <h2>Watch ledger</h2>
        <Ledger refreshToken={refreshToken} />
      </div>

      <div className="footer">
        <p>
          Verification: view counts on TikTok can lag hours behind the play. Log
          the count before and after a watch to see whether it moved — that
          difference is the only honest evidence the play was counted.
        </p>
        <p>
          Scheduled, unattended runs are done by <code>worker/watch.mjs</code> in
          this repo (Playwright). It writes to the same ledger with{" "}
          <code>source: &quot;worker&quot;</code>, and works best with residential
          or mobile IPs — datacenter IPs are the first thing TikTok filters.
        </p>
      </div>
    </main>
  );
}
