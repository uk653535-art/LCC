"use client";

import { useCallback, useEffect, useState } from "react";

type WatchRecord = {
  id: string;
  created_at: string;
  source: string;
  video_url: string;
  video_id: string | null;
  actor_type: string;
  started_at: string;
  ended_at: string;
  watched_seconds: number;
  completion_pct: number;
  player_events: { t: number; type: string }[];
  user_agent: string;
  ip_hash: string;
  proxy: string | null;
  delete_token: string;
};

type Snapshot = { at: string; views: number | null; source: string };

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function Ledger({ refreshToken }: { refreshToken: number }) {
  const [records, setRecords] = useState<WatchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [snapshots, setSnapshots] = useState<Record<string, Snapshot[]>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/watches", { cache: "no-store" });
      const json = await res.json();
      setRecords(json.records || []);
      const ids = Array.from(
        new Set((json.records || []).map((r: WatchRecord) => r.video_id).filter(Boolean))
      ) as string[];
      const snaps: Record<string, Snapshot[]> = {};
      await Promise.all(
        ids.slice(0, 6).map(async (id) => {
          try {
            const r = await fetch(`/api/views?video_id=${id}`, { cache: "no-store" });
            const j = await r.json();
            snaps[id] = j.snapshots || [];
          } catch {
            snaps[id] = [];
          }
        })
      );
      setSnapshots(snaps);
    } catch {
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const recordViews = useCallback(
    async (videoId: string, views: number) => {
      await fetch("/api/views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ video_id: videoId, views, source: "manual" }),
      });
      void load();
    },
    [load]
  );

  const remove = useCallback(
    async (id: string, token: string) => {
      await fetch(`/api/watches/${id}`, {
        method: "DELETE",
        headers: { "x-delete-token": token },
      });
      void load();
    },
    [load]
  );

  if (loading && records.length === 0) {
    return <p style={{ color: "#8a8a94", fontSize: 13 }}>Loading ledger…</p>;
  }

  if (records.length === 0) {
    return (
      <p style={{ color: "#8a8a94", fontSize: 13 }}>
        No watches recorded yet. Paste a link above and press <strong>Watch &amp; record</strong>.
      </p>
    );
  }

  return (
    <div style={{ overflowX: "auto" }}>
      <table>
        <thead>
          <tr>
            <th>When</th>
            <th>Video</th>
            <th>Watched</th>
            <th>Completion</th>
            <th>Proof</th>
            <th>View count</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => {
            const snaps = (r.video_id && snapshots[r.video_id]) || [];
            const last = snaps.length ? snaps[snaps.length - 1] : null;
            return (
              <tr key={r.id}>
                <td style={{ whiteSpace: "nowrap" }}>
                  {fmtDate(r.created_at)}
                  <div style={{ color: "#56565e", fontSize: 11 }}>{r.source}</div>
                </td>
                <td style={{ maxWidth: 240 }}>
                  <a href={r.video_url} target="_blank" rel="noreferrer">
                    {r.video_id || r.video_url}
                  </a>
                  {r.proxy && (
                    <div style={{ color: "#8a8a94", fontSize: 11 }}>via {r.proxy}</div>
                  )}
                </td>
                <td style={{ whiteSpace: "nowrap" }}>{r.watched_seconds.toFixed(1)}s</td>
                <td style={{ whiteSpace: "nowrap" }}>{r.completion_pct.toFixed(0)}%</td>
                <td>
                  <div style={{ fontSize: 11.5, color: "#9a9aa2" }}>
                    {r.player_events.length} events · {r.actor_type}
                  </div>
                  <div style={{ fontSize: 11, color: "#56565e" }} className="mono">
                    ip {r.ip_hash}
                  </div>
                </td>
                <td style={{ whiteSpace: "nowrap", fontSize: 11.5 }}>
                  {last ? (
                    <>
                      {last.views ?? "—"}{" "}
                      <span style={{ color: "#56565e" }}>{fmtDate(last.at)}</span>
                      <div>
                        <button
                          className="btn btn-ghost"
                          style={{ padding: "3px 8px", fontSize: 11, marginTop: 4 }}
                          onClick={() => {
                            const v = window.prompt("Current view count on TikTok:");
                            if (v && /^\d[\d,]*$/.test(v.trim())) {
                              void recordViews(r.video_id!, Number(v.replace(/,/g, "")));
                            }
                          }}
                        >
                          log views
                        </button>
                      </div>
                    </>
                  ) : (
                    r.video_id && (
                      <button
                        className="btn btn-ghost"
                        style={{ padding: "3px 8px", fontSize: 11 }}
                        onClick={() => {
                          const v = window.prompt("Current view count on TikTok:");
                          if (v && /^\d[\d,]*$/.test(v.trim())) {
                            void recordViews(r.video_id!, Number(v.replace(/,/g, "")));
                          }
                        }}
                      >
                        log views
                      </button>
                    )
                  )}
                </td>
                <td>
                  <button
                    className="btn btn-ghost"
                    style={{ padding: "3px 8px", fontSize: 11 }}
                    onClick={() => {
                      if (window.confirm("Delete this record?")) void remove(r.id, r.delete_token);
                    }}
                  >
                    delete
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p style={{ color: "#56565e", fontSize: 11.5, marginTop: 10 }}>
        Export: <a href="/api/watches" target="_blank" rel="noreferrer">raw JSON</a>. Add{" "}
        <code>?format=csv</code> isn&apos;t wired yet — for now the JSON is the source of truth.
      </p>
    </div>
  );
}
