import ScrollHero from "./ScrollHero";

export default function Page() {
  return (
    <main>
      <ScrollHero />

      <section className="section" id="how">
        <p className="eyebrow">The method</p>
        <h2>A video is just the cheapest way to author a 3D camera move.</h2>
        <p>
          Real 3D on the web (Three.js, GLTF models, WebGL shaders) is the right
          tool when the camera has to be truly interactive. But for a hero that
          shows a product rotating, a dive through a scene, or a camera push-in,
          a rendered clip is far cheaper to make and far cheaper to run. Blender
          renders it once; the browser only has to draw a JPEG.
        </p>

        <div className="cards">
          <div className="card">
            <div className="card-num">01</div>
            <h3>Author the move</h3>
            <p>
              Render a camera path in Blender, drone it, or shoot a turntable.
              Lock the shot: the scroll scrubs it both ways, so a jerky or
              non-monotonic move reads as a bug.
            </p>
          </div>
          <div className="card">
            <div className="card-num">02</div>
            <h3>Extract frames</h3>
            <p>
              ffmpeg samples the clip at a fixed rate and renames to{" "}
              <span className="mono">f_0001.jpg</span>. 150 frames at 1280px is
              about 7 MB. Selection sort loves zero-padded names.
            </p>
          </div>
          <div className="card">
            <div className="card-num">03</div>
            <h3>Preload, then scrub</h3>
            <p>
              Decode every frame into an Image before the first scroll. Scroll
              progress maps to an index; one canvas draw per change. No video
              element, no seeking, no stutter.
            </p>
          </div>
        </div>

        <pre>
          <span className="c">{`# 1. video -> frames (any fps, any trim)`}</span>
          {`
python3 scripts/extract_frames.py \\
  --input hero.mp4 --frames 150 --width 1280 --quality 82
`}
          <span className="c">{`# 2. drop public/hero/ into the site and point FRAME_COUNT at it`}</span>
          {`
# 3. frame = round(scrollProgress * (FRAME_COUNT - 1))
#    canvas.drawImage(frames[frame], ...cover math...)
`}
        </pre>
      </section>

      <section className="section" id="limits">
        <p className="eyebrow">What this costs</p>
        <h2>The honest trade-offs, before you commit a month to it.</h2>

        <table>
          <thead>
            <tr>
              <th>Concern</th>
              <th>Reality</th>
              <th>Fix</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Weight</td>
              <td>120–200 frames at 1600px is 10–25 MB. That is a heavy first paint.</td>
              <td>160 frames at 1280px ≈ 7 MB; AVIF or WebP halves it again.</td>
            </tr>
            <tr>
              <td>Mobile data</td>
              <td>Users on 4G feel every MB, and iOS caps memory harder.</td>
              <td>Serve a 70-frame 720px variant under 640px wide.</td>
            </tr>
            <tr>
              <td>Smoothness</td>
              <td>Too few frames = flipbook judder; too many = decode cost.</td>
              <td>100–200 is the sweet spot. Lag with a lerp on the index.</td>
            </tr>
            <tr>
              <td>SEO &amp; a11y</td>
              <td>Canvas text is invisible to crawlers and screen readers.</td>
              <td>Keep every word in real DOM, as this page does.</td>
            </tr>
            <tr>
              <td>Interactivity</td>
              <td>It is a fixed camera path — no orbit, no zoom, no product variants.</td>
              <td>That is when you switch to real WebGL/Three.js.</td>
            </tr>
            <tr>
              <td>Scroll hijack</td>
              <td>Pinning the scroller for 300vh can feel like a trap.</td>
              <td>Short travel, skip button, and respect reduced-motion.</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="section">
        <p className="eyebrow">When to use which</p>
        <h2>Scroll-scrub is the middle shelf. Know why you are on it.</h2>
        <p>
          <strong>Pure CSS/GSAP scroll animation</strong> — parallax, reveals,
          transform on DOM. Almost free, no assets. Use it for everything that
          is not a photographic camera move.
        </p>
        <p>
          <strong>Image-sequence scrub</strong> — the camera flies through real
          footage or a Blender render. Photographic quality, frame-exact control,
          about 7–15 MB. This page.
        </p>
        <p>
          <strong>WebGL / Three.js</strong> — the user changes the object, orbits
          the model, or the scene reacts to data. Heaviest to build, only
          answer when the camera must be free.
        </p>
        <p>
          <strong>Video scrubbing via currentTime</strong> — seductive and
          usually a trap on iOS Safari, where seeks on compressed video are
          imprecise and stutter. Fine for a short muted loop, not for scrubbing.
        </p>
      </section>

      <footer className="footer">
        Demo frames are generated procedurally, so the burn-in progress stamps
        let you verify the scrub is exact. Feed{" "}
        <span className="mono">scripts/extract_frames.py</span> any clip to replace
        them — the component only needs a folder, a count, and a naming pattern.
      </footer>
    </main>
  );
}
