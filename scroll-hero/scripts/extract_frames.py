#!/usr/bin/env python3
"""
Extract a scroll-scrub frame sequence from a video.

Produces exactly what a canvas/image-sequence scroll hero needs:
  - frames/f_0001.jpg ... f_NNNN.jpg   (renamed so selection sort works)
  - manifest.json                      (frame count, poster, dims, meta)

Usage:
  python3 extract_frames.py --input hero.mp4 --fps 30 --width 1920
  python3 extract_frames.py --input hero.mp4 --frames 150 --width 1280 --quality 80

ffmpeg is located in this order:
  1. --ffmpeg PATH
  2. `ffmpeg` on PATH
  3. imageio-ffmpeg's bundled binary (pip install imageio-ffmpeg)
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path


def find_ffmpeg(explicit: str | None) -> str:
    if explicit:
        if not os.access(explicit, os.X_OK):
            sys.exit(f"--ffmpeg {explicit} is not executable")
        return explicit
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg  # type: ignore

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        sys.exit(
            "ffmpeg not found. Install it (apt/brew) or pip install imageio-ffmpeg, "
            "or pass --ffmpeg /path/to/ffmpeg"
        )


def probe_duration(ffmpeg: str, input_path: str) -> float:
    """ffprobe is not always present; read the duration from ffmpeg's own output."""
    proc = subprocess.run(
        [ffmpeg, "-hide_banner", "-i", input_path],
        capture_output=True,
        text=True,
    )
    for line in proc.stderr.splitlines():
        if "Duration:" in line:
            stamp = line.split("Duration:")[1].split(",")[0].strip()
            h, m, s = stamp.split(":")
            return int(h) * 3600 + int(m) * 60 + float(s)
    sys.exit("Could not read the video duration from ffmpeg output")


def main() -> None:
    ap = argparse.ArgumentParser(description="Video -> scroll-scrub frame sequence")
    ap.add_argument("--input", required=True, help="source video file")
    ap.add_argument("--out", default="frames", help="output directory")
    ap.add_argument("--fps", type=float, default=None, help="sample rate (frames/sec)")
    ap.add_argument("--frames", type=int, default=None, help="target total frame count (overrides --fps)")
    ap.add_argument("--width", type=int, default=1600, help="output width, keeps aspect ratio")
    ap.add_argument("--start", type=float, default=0.0, help="trim start (seconds)")
    ap.add_argument("--end", type=float, default=None, help="trim end (seconds)")
    ap.add_argument("--quality", type=int, default=82, help="JPEG quality 1-100")
    ap.add_argument("--ffmpeg", default=None, help="path to ffmpeg")
    args = ap.parse_args()

    ffmpeg = find_ffmpeg(args.ffmpeg)
    duration = probe_duration(ffmpeg, args.input)
    end = args.end if args.end is not None else duration
    span = max(0.1, end - args.start)

    if args.frames:
        fps = max(0.1, args.frames / span)
    elif args.fps:
        fps = args.fps
    else:
        fps = 30.0

    out_dir = Path(args.out)
    if out_dir.exists():
        shutil.rmtree(out_dir)
    tmp_dir = out_dir / "tmp"
    tmp_dir.mkdir(parents=True)

    estimate = int(round(fps * span))
    print(f"duration={duration:.2f}s  span={span:.2f}s  fps={fps:.2f}  est_frames={estimate}")

    cmd = [
        ffmpeg,
        "-hide_banner",
        "-loglevel", "error",
        "-ss", str(args.start),
        "-i", args.input,
        "-t", str(span),
        "-vf", f"fps={fps},scale={args.width}:-2:flags=lanczos",
        "-q:v", str(max(2, min(31, int(31 - (args.quality / 100) * 29)))),
        str(tmp_dir / "raw_%05d.jpg"),
    ]
    subprocess.run(cmd, check=True)

    files = sorted(tmp_dir.glob("raw_*.jpg"))
    if not files:
        sys.exit("ffmpeg produced no frames — check the input path and trim range")

    for i, f in enumerate(files, start=1):
        f.rename(out_dir / f"f_{i:04d}.jpg")
    tmp_dir.rmdir()

    manifest = {
        "count": len(files),
        "poster": "f_0001.jpg",
        "pattern": "f_{i:04d}.jpg",
        "width": args.width,
        "fps": round(fps, 3),
        "span_seconds": round(span, 2),
        "source": os.path.basename(args.input),
        "jpeg_quality": args.quality,
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2))

    total = sum(f.stat().st_size for f in out_dir.glob("f_*.jpg"))
    print(
        f"wrote {len(files)} frames to {out_dir} "
        f"({total / 1024 / 1024:.1f} MB total, avg {total / len(files) / 1024:.0f} KB/frame)"
    )
    if len(files) > 300:
        print("warning: over 300 frames is heavy for mobile — consider --frames 150")
    print("next: put this folder in public/ and point the component at it")


if __name__ == "__main__":
    main()
