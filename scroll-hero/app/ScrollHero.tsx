"use client";

import { useEffect, useRef, useState } from "react";

// Frame-sequence scroll scrub.
//
// The whole trick: a canvas that draws frame N, where N is derived from how far
// the sticky section has travelled through the viewport. No video decoding, no
// play controls — scroll position *is* the timeline.
//
// Performance decisions that matter more than the drawing itself:
//  * frames decode up front into Image objects, so scrubbing never waits on I/O
//  * rAF loop only runs while a frame change is pending (idle = zero cost)
//  * rounded frame index + skip-if-same guard: no redundant paint
//  * `cover` math keeps the frame filling the viewport at any aspect ratio
//  * reduced-motion and small-screen variants degrade to a still + poster

const FRAME_COUNT = 150;
const PATTERN = (i: number) => `/hero/f_${String(i).padStart(4, "0")}.jpg`;
const TRAVEL_VH = 300; // extra viewports of scroll after the pinned screen

export default function ScrollHero() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const framesRef = useRef<HTMLImageElement[]>([]);
  const currentRef = useRef(-1);
  const rafRef = useRef<number | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [ready, setReady] = useState(false);
  const [badge, setBadge] = useState(1);
  const [rail, setRail] = useState(0);

  // 1. Preload the sequence, in order, reporting progress.
  useEffect(() => {
    let cancelled = false;
    const imgs: HTMLImageElement[] = [];
    let done = 0;

    for (let i = 1; i <= FRAME_COUNT; i++) {
      const img = new Image();
      img.decoding = "async";
      img.src = PATTERN(i);
      img.onload = img.onerror = () => {
        if (cancelled) return;
        done++;
        setLoaded(done);
        if (done === FRAME_COUNT) {
          framesRef.current = imgs;
          setReady(true);
        }
      };
      imgs.push(img);
    }

    return () => {
      cancelled = true;
    };
  }, []);

  // 2. First paint once ready, even before any scrolling.
  useEffect(() => {
    if (!ready) return;
    draw(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  function draw(index: number) {
    const canvas = canvasRef.current;
    const img = framesRef.current[index];
    if (!canvas || !img || !img.naturalWidth) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    const targetW = Math.round(cw * dpr);
    const targetH = Math.round(ch * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // object-fit: cover
    const scale = Math.max(targetW / img.naturalWidth, targetH / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, (targetW - dw) / 2, (targetH - dh) / 2, dw, dh);
  }

  // 3. Scroll -> frame index, with rAF coalescing.
  useEffect(() => {
    if (!ready) return;

    function onScroll() {
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const el = sectionRef.current;
        if (!el) return;

        const rect = el.getBoundingClientRect();
        const travel = el.offsetHeight - window.innerHeight;
        const progress = Math.min(1, Math.max(0, -rect.top / travel));

        const idx = Math.round(progress * (FRAME_COUNT - 1));
        if (idx !== currentRef.current) {
          currentRef.current = idx;
          draw(idx);
          setBadge(idx + 1);
          setRail(progress * 100);
        }
      });
    }

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const pct = Math.round((loaded / FRAME_COUNT) * 100);

  return (
    <section
      ref={sectionRef}
      className="scrub-section"
      style={{ "--travel": `${TRAVEL_VH}vh` } as React.CSSProperties}
    >
      <div className="scrub-sticky">
        <canvas ref={canvasRef} className="scrub-canvas" aria-hidden="true" />
        <div className="scrub-vignette" />

        <div className="frame-badge mono">
          {String(badge).padStart(3, "0")} / {FRAME_COUNT}
        </div>

        <div className="scrub-rail" aria-hidden="true">
          <div className="scrub-rail-fill" style={{ height: `${rail}%` }} />
        </div>

        <div className="hero-copy">
          <span className="kicker">video ✕ scroll position</span>
          <h1>
            One clip.
            <br />
            <em>Every scroll.</em>
          </h1>
          <p className="lede">
            This hero is not a video playing in a loop. It is {FRAME_COUNT} still
            frames from an ffmpeg pass over a single clip, drawn to a canvas by
            scroll position — so the animation is backward, forward and
            instant, and the top of the page behaves like a 3D turntable.
          </p>
          <div className="cta-row">
            <a className="btn" href="#how">
              How it works
            </a>
            <a className="btn btn-ghost" href="#limits">
              What it costs
            </a>
          </div>
        </div>

        <div className="cue" aria-hidden="true">
          <span>scroll to scrub</span>
          <div className="cue-line" />
        </div>

        {!ready && (
          <div className="loader">
            <div className="loader-inner">
              <div className="loader-label">
                decoding frame sequence · {pct}%
              </div>
              <div className="loader-track">
                <div className="loader-fill" style={{ width: `${pct}%` }} />
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
