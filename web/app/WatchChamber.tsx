"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type WatchEvent = { t: number; type: string; payload?: Record<string, unknown> };

type Resolved = {
  video_id: string;
  canonical_url: string;
  embed_url: string;
  oembed: { title?: string; author_name?: string } | null;
};

const ORIGIN = "https://www.tiktok.com";
const MSG = "app:";

// Wrapper around TikTok's official embed player (tiktok.com/player/v1) using its
// postMessage API. Every state change and playback checkpoint is logged so the
// ledger holds a real record of what the player reported, not what we assume.

export default function WatchChamber({
  resolved,
  onSaved,
}: {
  resolved: Resolved;
  onSaved: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const startRef = useRef<number>(0);
  const lastPositionRef = useRef<number>(0);
  const durationRef = useRef<number>(0);
  const playedRef = useRef<boolean>(false);
  const [armed, setArmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [events, setEvents] = useState<WatchEvent[]>([]);
  const [info, setInfo] = useState<{
    paused?: boolean;
    currentSec?: number;
    durationSec?: number;
    muted?: boolean;
    playsDone?: number;
  }>({});
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">(
    "idle"
  );
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const post = useCallback((type: string, value?: unknown) => {
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ [MSG]: 1, type, value }),
      ORIGIN
    );
  }, []);

  const log = useCallback((type: string, payload?: Record<string, unknown>) => {
    setEvents((prev) =>
      prev.length > 480 ? prev : [...prev, { t: Date.now() - startRef.current, type, payload }]
    );
  }, []);

  // Listen to the player's events.
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin !== ORIGIN) return;
      let data: any;
      try {
        data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      const type: string | undefined = data?.["x-tiktok-player"] ? data.type : data?.type;
      if (!type || typeof type !== "string") return;

      switch (type) {
        case "onPlayerReady": {
          log("onPlayerReady");
          post("getDuration");
          break;
        }
        case "onStateChange": {
          const state = Number(data?.value);
          log("onStateChange", { state });
          if (state === 1) playedRef.current = true; // playing
          if (state === 0) log("onEndedDetected");
          break;
        }
        case "onCurrentTime": {
          const sec = Number(data?.value) || 0;
          const delta = sec - lastPositionRef.current;
          lastPositionRef.current = sec;
          // Only trust forward movement smaller than a seek jump.
          if (delta > 0 && delta < 5) {
            setInfo((p) => ({
              ...p,
              currentSec: sec,
              playsDone: (p.playsDone ?? 0) + 0,
            }));
          }
          break;
        }
        case "onDuration": {
          const d = Number(data?.value) || 0;
          durationRef.current = d;
          setInfo((p) => ({ ...p, durationSec: d }));
          log("onDuration", { seconds: d });
          break;
        }
        case "onMute": {
          const muted = Boolean(data?.value);
          setInfo((p) => ({ ...p, muted }));
          log("onMute", { muted });
          break;
        }
        case "onPlaybackComplete": {
          log("onPlaybackComplete");
          setFinished(true);
          break;
        }
        case "onPlayerError": {
          const code = data?.value;
          log("onPlayerError", { code });
          setError(`Player error: ${String(code)}`);
          break;
        }
        default: {
          // Log unknown-but-real player messages at a low rate for the proof trail.
          if (["onVolumeChange", "onFullscreenChange", "onProgress"].includes(type)) {
            log(type, { value: data?.value });
          }
        }
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [log, post]);

  const arm = useCallback(() => {
    setArmed(true);
    startRef.current = Date.now();
    log("session_armed", { video_id: resolved.video_id });
    // Player may need a beat after mount before it answers.
    setTimeout(() => {
      post("mute", true);
      post("play");
      log("play_sent", { unmuted: false });
    }, 400);
  }, [log, post, resolved.video_id]);

  // Drive: keep it playing until the video completes once. Unmute after the
  // user has clicked, which keeps autoplay policies satisfied.
  useEffect(() => {
    if (!armed) return;
    setRunning(true);
    const tick = setInterval(() => {
      if (finished) return;
      post("play");
    }, 2500);
    const unmute = setTimeout(() => {
      post("mute", false);
      log("unmute_sent", { after_ms: Date.now() - startRef.current });
    }, 1500);
    return () => {
      clearInterval(tick);
      clearTimeout(unmute);
    };
  }, [armed, finished, log, post]);

  const elapsed = Math.max(0, (info.currentSec ?? lastPositionRef.current) || 0);
  const duration = durationRef.current || info.durationSec || 0;
  const completion = duration > 0 ? Math.min(100, (elapsed / duration) * 100) : 0;

  const save = useCallback(async () => {
    setSaveState("saving");
    const rec = {
      source: "web",
      video_url: resolved.canonical_url,
      video_id: resolved.video_id,
      started_at: new Date(startRef.current).toISOString(),
      ended_at: new Date().toISOString(),
      watched_seconds: Math.round(elapsed * 10) / 10,
      completion_pct: Math.round(completion * 10) / 10,
      player_events: events,
    };
    try {
      const res = await fetch("/api/watches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rec),
      });
      if (!res.ok) throw new Error(await res.text());
      const json = await res.json();
      setSavedId(json.id);
      setSaveState("saved");
      onSaved();
    } catch (e) {
      setError(String(e));
      setSaveState("error");
    }
  }, [completion, elapsed, events, onSaved, resolved]);

  // Natural finish → auto-save once.
  useEffect(() => {
    if (finished && saveState === "idle" && playedRef.current) {
      void save();
    }
  }, [finished, save, saveState]);

  const statusPill = useMemo(() => {
    if (!armed) return <span className="pill">ready</span>;
    if (finished) return <span className="pill ok">played once</span>;
    if (running && info.muted === false)
      return <span className="pill run">watching · sound on</span>;
    if (running) return <span className="pill run">playing · muted</span>;
    return <span className="pill">idle</span>;
  }, [armed, finished, info.muted, running]);

  return (
    <div className="grid">
      <div>
        <div className="player-wrap">
          <iframe
            ref={iframeRef}
            src={resolved.embed_url}
            title={`TikTok ${resolved.video_id}`}
            allow="fullscreen; autoplay; encrypted-media"
            allowFullScreen
          />
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          {!armed && (
            <button className="btn" onClick={arm}>
              Watch &amp; record
            </button>
          )}
          {armed && !finished && (
            <button className="btn" onClick={() => post("pause")}>
              Pause
            </button>
          )}
          {finished && (
            <button className="btn" onClick={() => void save()} disabled={saveState === "saving"}>
              {saveState === "saved" ? "Saved" : "Save record"}
            </button>
          )}
        </div>
        <p style={{ color: "#6b6b75", fontSize: 12, lineHeight: 1.6, marginTop: 10 }}>
          Each saved record is one play of this video by this browser. TikTok only
          counts a video once per viewer, so to get a new countable play use a
          different real device, not another run here.
        </p>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div className="card">
          <h2>
            Session {statusPill}
          </h2>
          <div className="kv">
            <span>video id</span>
            <span className="mono">{resolved.video_id}</span>
          </div>
          {resolved.oembed?.author_name && (
            <div className="kv">
              <span>author</span>
              <span>{resolved.oembed.author_name}</span>
            </div>
          )}
          {resolved.oembed?.title && (
            <div className="kv">
              <span>caption</span>
              <span style={{ maxWidth: 260 }}>{resolved.oembed.title}</span>
            </div>
          )}
          <div className="kv">
            <span>watched</span>
            <span className="big">
              {elapsed.toFixed(1)}s{duration > 0 ? ` / ${duration.toFixed(0)}s` : ""}
            </span>
          </div>
          <div className="kv">
            <span>completion</span>
            <span className="big">{completion.toFixed(0)}%</span>
          </div>
          <div className="kv">
            <span>player events</span>
            <span className="big">{events.length}</span>
          </div>
          <div className="kv">
            <span>muted</span>
            <span>{info.muted === undefined ? "—" : info.muted ? "yes" : "no"}</span>
          </div>
          <div className="kv">
            <span>saved</span>
            <span className="mono">{savedId ? savedId.slice(0, 8) : "—"}</span>
          </div>
        </div>

        <div className="card">
          <h2>Player event log</h2>
          <div className="log">
            {events.length === 0 && <div>Waiting for the player…</div>}
            {events.map((e, i) => (
              <div key={i}>
                <span className="t">+{(e.t / 1000).toFixed(1)}s</span>
                <span className="ev">{e.type}</span>
                {e.payload && Object.keys(e.payload).length > 0 && (
                  <span style={{ color: "#56565e" }}> {JSON.stringify(e.payload)}</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {error && <div className="error">{error}</div>}
        {saveState === "saved" && savedId && (
          <p style={{ color: "#86efac", fontSize: 12 }}>
            Record {savedId.slice(0, 8)} written to the ledger below.
          </p>
        )}
      </div>
    </div>
  );
}
