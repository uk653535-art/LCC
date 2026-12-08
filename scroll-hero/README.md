# Scroll Hero

A hero section scrubbed by scroll position, built from an ffmpeg frame sequence.
The live demo ships with 150 generated frames so the motion is verifiable frame
by frame (each frame is stamped with its progress).

## Run it

```bash
cd scroll-hero
npm install
npm run dev     # http://localhost:3001
```

Static export: `npm run build` → `out/` (deployable to any static host, including
Vercel).

## Replace the demo footage

```bash
# needs ffmpeg on PATH, or pip install imageio-ffmpeg
python3 scripts/extract_frames.py --input your-clip.mp4 --frames 150 --width 1280
cp -r frames/* public/hero/
```

Then set `FRAME_COUNT` in `app/ScrollHero.tsx` to the number in
`public/hero/manifest.json`.

The demo clip itself is generated with:

```bash
pip install pillow
python3 scripts/make_demo_video.py --out demo/hero.mp4 --seconds 8 --fps 60
```

## How the scrub works

| Step | Code | Why |
| --- | --- | --- |
| Preload | `new Image()` per frame, count completions | scrubbing must never wait on the network |
| Progress | `-sectionTop / (sectionHeight - viewport)` | 0 → 1 across the pinned travel |
| Index | `Math.round(progress * (COUNT - 1))` | frame-exact, no off-by-one at the end |
| Draw | one `drawImage` with cover math | one paint per changed frame, DPR-aware |
| Idle | rAF only scheduled on scroll | zero cost when the user stops |

## Production notes

- **Weight budget:** 150 frames @ 1280px ≈ 7 MB. Halve it with WebP/AVIF, or
  serve a smaller variant under 640px.
- **Frame count:** 100–200 is the smoothness sweet spot. Under 80 looks like a
  flipbook at fast scroll speeds.
- **Accessibility:** all headline and body copy stays in DOM. The canvas is
  `aria-hidden`. `prefers-reduced-motion` collapses the pin to a still.
- **iOS:** avoid decoding 300+ frames; Safari is stricter about image memory.
- **Scroll length:** 300vh of extra travel is a lot. Shorten it if your copy is
  short, or people will scroll through empty pinned space waiting for something.
