#!/usr/bin/env python3
"""
Draw a placeholder "product" video so the scroll hero can be tested without a
real clip. Not a substitute for real footage — just a stand-in with known
geometry and frame numbers so you can verify the scrub is exact.

Usage:
  python3 make_demo_video.py --out demo/hero.mp4 --seconds 8 --fps 60 --size 1600x2000
"""

import argparse
import math
import subprocess
import sys

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    sys.exit("needs pillow: pip install pillow")


def hex_rgb(h: str):
    h = h.lstrip("#")
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def font(size: int):
    for name in ("DejaVuSans-Bold.ttf", "DejaVuSans.ttf", "Arial.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except Exception:
            continue
    return ImageFont.load_default()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="demo/hero.mp4")
    ap.add_argument("--seconds", type=float, default=8)
    ap.add_argument("--fps", type=int, default=60)
    ap.add_argument("--size", default="1600x2000")
    ap.add_argument("--width", type=int, default=None, help="encode width (default: source width)")
    args = ap.parse_args()

    import os

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)

    w, h = (int(v) for v in args.size.lower().split("x"))
    n_frames = int(args.seconds * args.fps)
    out_w = args.width or w
    out_h = int(out_w * h / w)

    top = hex_rgb("#0b1020")
    bottom = hex_rgb("#0f2a2e")
    accent = hex_rgb("#7dd3fc")
    hot = hex_rgb("#f472b6")

    big = font(max(28, int(w * 0.075)))
    small = font(max(16, int(w * 0.024)))

    proc = subprocess.Popen(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}",
            "-r", str(args.fps), "-i", "-",
            "-vf", f"scale={out_w}:{out_h}:flags=lanczos",
            "-c:v", "libx264", "-crf", "19", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", args.out,
        ],
        stdin=subprocess.PIPE,
        cwd=None,
    )

    for i in range(n_frames):
        t = i / max(1, n_frames - 1)
        img = Image.new("RGB", (w, h), top)
        d = ImageDraw.Draw(img)

        # vertical background gradient
        for y in range(h):
            k = y / h
            d.line([(0, y), (w, y)], fill=lerp(top, bottom, k))

        # rotating ellipse ring, scales with progress
        cx, cy = w / 2, h * 0.46
        rx = w * (0.18 + 0.12 * math.sin(t * math.pi))
        ry = rx * 1.35
        a = t * 2 * math.pi * 1.2
        pts = [
            (
                cx + rx * math.cos(a + k * 2 * math.pi / 64),
                cy + ry * math.sin(a + k * 2 * math.pi / 64),
            )
            for k in range(64)
        ]
        d.line(pts + [pts[0]], fill=accent, width=max(4, int(w * 0.006)), joint="curve")

        # inner filled disc shrinking to a point at the end
        r = int(w * 0.16 * (1 - t) + w * 0.01)
        if r > 0:
            d.ellipse([cx - r, cy - r * 0.9, cx + r, cy + r * 0.9], fill=lerp(hot, accent, t))

        # progress bar + frame stamp so the scrub can be verified visually
        bar_h = max(6, int(h * 0.005))
        d.rectangle([0, h - bar_h, int(w * t), h], fill=accent)
        d.text((w * 0.06, h * 0.12), f"SCROLL HERO DEMO", font=big, fill=(255, 255, 255))
        d.text((w * 0.06, h * 0.12 + big.size * 1.3), f"progress {t * 100:5.1f}%", font=small, fill=accent)
        d.text((w * 0.06, h * 0.82), f"source frame {i + 1:04d} / {n_frames:04d}", font=small, fill=(200, 210, 225))

        proc.stdin.write(img.tobytes())

    proc.stdin.close()
    if proc.wait() != 0:
        sys.exit("ffmpeg failed while encoding the demo video")
    print(f"wrote {args.out} ({n_frames} frames @ {args.fps}fps, {out_w}x{out_h})")


if __name__ == "__main__":
    main()
