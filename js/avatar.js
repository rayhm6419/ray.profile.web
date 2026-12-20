/* =========================================================
   Avatar: follows the cursor, reacts on click.

   Uses your own image frames if they exist in assets/avatar/,
   otherwise falls back to the built-in SVG placeholder.
   Frame files (same size, framing, background and lighting):
     center.png  left.png  right.png  up.png  down.png  react.png
   Change the extension below if yours are .jpg or .webp.
   ========================================================= */
(function () {
  const EXT = "webp";
  const FRAME_NAMES = ["center", "left", "right", "up", "down", "react"];
  const DEAD_ZONE = 0.18;      // how far (0–1) the cursor must move before the gaze changes
  const REACT_MS = 1300;       // how long the click reaction lasts

  /* Video frame sequence (exported from your video). Moving the cursor left → right
     scrubs through it. Set count to 0 to turn this off.                          */
  const SEQ = { dir: "assets/avatar/seq/f", count: 61, pad: 3, ext: "webp",
                cropTop: 0.09,
                // keep the body still: below this band every frame uses the body from frame 0
                bodyFrom: 0.57, bodyTo: 0.64 };  // trims the top strip (hides the "AI生成" watermark)
  // Which frame of the video to show for each cursor direction (around the avatar).
  // When the direction changes, the video plays through the in-between frames to get there.
  const POSES = { center: 0, left: 12, right: 26, up: 42, down: 58 };
  // The whole screen is split by a cross at this point (share of screen width / height):
  // left of it = "left", right = "right", above = "up", below = "down" (whichever is farther),
  // and a small area around the cross = "center".
  const POSE_ORIGIN = { x: 0.51, y: 0.5 };
  const POSE_CENTER_RADIUS = 0.12;  // size of the "center" area, as a share of half the screen

  /* Eye tracking for a single image (used when left/right/up/down frames are missing).
     Positions are in the image's own pixels. Re-measure these if you replace center.webp.
       white:  the visible eyeball  (cx, cy, rx, ry, rotation in degrees)
       iris:   the coloured part    (cx, cy, r)                                   */
  const EYES = [
    { white: { cx: 122, cy: 259, rx: 28, ry: 19.5, rot: -3 }, iris: { cx: 127, cy: 261, r: 14.5 } },
    { white: { cx: 233.5, cy: 256, rx: 27.5, ry: 19.5, rot: 3 }, iris: { cx: 225, cy: 259.5, r: 14.5 } },
  ];

  const stage = document.getElementById("avatarStage");
  const svg = document.getElementById("avatarSvg");
  const framesEl = document.getElementById("avatarFrames");
  if (!stage) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let mode = "svg";
  let frames = {};
  let reacting = false;
  let target = { x: 0, y: 0, p: 0 };   // normalized −1…1 cursor position relative to the avatar
  let current = { x: 0, y: 0, p: 0 }; // p = 0…1 position across the screen

  /* ---------- try to load the real frames ---------- */
  function loadFrame(name) {
    return new Promise((resolve) => {
      const img = new Image();
      img.alt = "";
      img.onload = () => resolve([name, img]);
      img.onerror = () => resolve([name, null]);
      img.src = `assets/avatar/${name}.${EXT}`;
    });
  }

  /* ---------- video frame sequence ---------- */
  let seqFrames = [], seqCanvas = null, seqCtx = null, seqShown = -1;
  const seqSrc = (i) => `${SEQ.dir}${String(i).padStart(SEQ.pad, "0")}.${SEQ.ext}`;
  function loadImg(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  function trySequence() {
    if (!SEQ.count) return Promise.resolve(false);
    return loadImg(seqSrc(0)).then((first) => {
      if (!first) return false;
      seqFrames[0] = first;
      seqCanvas = document.createElement("canvas");
      seqCanvas.width = first.naturalWidth;
      seqCanvas.height = Math.round(first.naturalHeight * (1 - SEQ.cropTop));
      seqCanvas.className = "on";
      seqCtx = seqCanvas.getContext("2d", { willReadFrequently: true });
      paintSeq(first);
      matchWallColor();
      framesEl.appendChild(seqCanvas);
      framesEl.hidden = false;
      svg.style.display = "none";
      stage.setAttribute("role", "img");
      stage.setAttribute("aria-label", "Animated avatar of Ray");
      stage.classList.add("has-frames");
      stage.style.aspectRatio = `${seqCanvas.width} / ${seqCanvas.height}`;
      document.body.classList.add("hero-video");
      mode = "seq";
      requestAnimationFrame(() => requestAnimationFrame(setupWall)); // after layout
      // load the rest in the background, a few at a time
      let next = 1;
      const worker = () => {
        if (next >= SEQ.count) return;
        const i = next++;
        loadImg(seqSrc(i)).then((img) => { if (img) seqFrames[i] = img; worker(); });
      };
      for (let k = 0; k < 4; k++) worker();
      return true;
    });
  }

  function drawSeq(pos) { // pos 0…1 along the video
    let i = Math.round(pos * (SEQ.count - 1));
    // use the nearest frame that has finished loading
    for (let d = 0; d < SEQ.count; d++) {
      if (seqFrames[i - d]) { i = i - d; break; }
      if (seqFrames[i + d]) { i = i + d; break; }
    }
    if (i === seqShown || !seqFrames[i]) return;
    seqShown = i;
    paintSeq(seqFrames[i]);
  }

  let bodyLayer = null;
  function drawCropped(ctx, img) {
    const sy = img.naturalHeight * SEQ.cropTop;
    ctx.drawImage(img, 0, sy, img.naturalWidth, img.naturalHeight - sy, 0, 0, seqCanvas.width, seqCanvas.height);
  }
  function makeBodyLayer(img) {
    const c = document.createElement("canvas");
    c.width = seqCanvas.width; c.height = seqCanvas.height;
    const g = c.getContext("2d");
    drawCropped(g, img);
    g.globalCompositeOperation = "destination-in";
    const fade = g.createLinearGradient(0, c.height * SEQ.bodyFrom, 0, c.height * SEQ.bodyTo);
    fade.addColorStop(0, "rgba(0,0,0,0)"); fade.addColorStop(1, "#000");
    g.fillStyle = fade; g.fillRect(0, 0, c.width, c.height);
    return c;
  }
  function paintSeq(img) {
    drawCropped(seqCtx, img);
    if (SEQ.bodyFrom < 1) {
      if (!bodyLayer) bodyLayer = makeBodyLayer(seqFrames[0] || img);
      seqCtx.drawImage(bodyLayer, 0, 0);
    }
  }

  /* ---------- page background that continues the video's wall ----------
     Takes the colours along the picture's left, top and right edges and stretches
     them outward, so where the picture meets the page there is no visible line. */
  let wall = null, wallCols = null;
  function setupWall() {
    const hero = stage.closest(".hero");
    if (!hero) return;
    wall = document.createElement("canvas");
    wall.className = "hero-wall";
    wall.setAttribute("aria-hidden", "true");
    hero.prepend(wall);
    // average a strip along each edge, then smooth it so no streaks appear
    const w = seqCanvas.width, h = seqCanvas.height, strip = 12, data = seqCtx.getImageData(0, 0, w, h).data;
    const px = (x, y) => { const i = (y * w + x) * 4; return [data[i], data[i + 1], data[i + 2]]; };
    const avg = (list) => list.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]).map((v) => v / list.length);
    const smooth = (arr, r) => arr.map((_, i) => avg(arr.slice(Math.max(0, i - r), i + r + 1)));
    const left = [], right = [], top = [];
    for (let y = 0; y < h; y++) {
      const L = [], R = [];
      for (let x = 1; x <= strip; x++) { L.push(px(x, y)); R.push(px(w - 1 - x, y)); }
      left.push(avg(L)); right.push(avg(R));
    }
    for (let x = 0; x < w; x++) {
      const T = [];
      for (let y = 1; y <= strip; y++) T.push(px(x, y));
      top.push(avg(T));
    }
    wallCols = { left: smooth(left, 30), right: smooth(right, 30), top: smooth(top, 30), w, h };
    paintWall();
    let t;
    const later = () => { clearTimeout(t); t = setTimeout(paintWall, 80); };
    new ResizeObserver(later).observe(hero);
    new ResizeObserver(later).observe(seqCanvas);
    window.addEventListener("load", later);
    if (document.fonts) document.fonts.ready.then(later);
  }

  function paintWall() {
    if (!wall || !wallCols) return;
    const hr = wall.getBoundingClientRect(), sr = seqCanvas.getBoundingClientRect();
    const S = 6; // draw at low resolution; the browser smooths it when scaling up
    const W = Math.ceil(hr.width / S), H = Math.ceil(hr.height / S);
    wall.width = W; wall.height = H;
    const g = wall.getContext("2d"), out = g.createImageData(W, H);
    const { left, right, top, w, h } = wallCols;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const ix = ((x * S + S / 2 + hr.left - sr.left) / sr.width) * w;
        const iy = ((y * S + S / 2 + hr.top - sr.top) / sr.height) * h;
        const cy = Math.min(h - 1, Math.max(0, Math.round(iy)));
        const cx = Math.min(w - 1, Math.max(0, Math.round(ix)));
        let c;
        if (iy < 0) {
          // above the picture: blend from the top edge into the corner colour
          const edge = ix < 0 ? left[0] : ix >= w ? right[0] : top[cx];
          c = edge;
        } else if (ix < 0) c = left[cy];
        else if (ix >= w) c = right[cy];
        else c = left[cy];
        const i = (y * W + x) * 4;
        out.data[i] = c[0]; out.data[i + 1] = c[1]; out.data[i + 2] = c[2]; out.data[i + 3] = 255;
      }
    }
    g.putImageData(out, 0, 0);
  }

  // sample the wall behind the character so the page background matches it exactly
  function matchWallColor() {
    const w = seqCanvas.width, h = seqCanvas.height, pts = [];
    for (let k = 2; k <= 9; k++) pts.push([3, (h * k) / 10]);
    let r = 0, g = 0, b = 0;
    pts.forEach(([x, y]) => {
      const d = seqCtx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
      r += d[0]; g += d[1]; b += d[2];
    });
    const n = pts.length;
    document.documentElement.style.setProperty("--hero-bg", `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`);
  }

  // touch screens have no hover: let the video play back and forth by itself
  const canHover = window.matchMedia("(hover: hover)").matches;
  let autoPos = 0, autoDir = 1;
  let playhead = 0; // current frame (can be fractional)
  function pickPose() {
    if (target.cx == null) return "center";
    const x = (target.cx - window.innerWidth * POSE_ORIGIN.x) / (window.innerWidth / 2);
    const y = (target.cy - window.innerHeight * POSE_ORIGIN.y) / (window.innerHeight / 2);
    if (Math.hypot(x, y) < POSE_CENTER_RADIUS) return "center";
    if (Math.abs(x) >= Math.abs(y)) return x < 0 ? "left" : "right";
    return y < 0 ? "up" : "down";
  }

  trySequence().then((ok) => { if (!ok) loadFrames(); });

  function loadFrames() { Promise.all(FRAME_NAMES.map(loadFrame)).then((results) => {
    const loaded = Object.fromEntries(results.filter(([, img]) => img));
    if (!loaded.center) return; // keep the SVG placeholder
    frames = loaded;
    Object.values(frames).forEach((img) => framesEl.appendChild(img));
    framesEl.hidden = false;
    svg.style.display = "none";
    stage.setAttribute("role", "img");
    stage.setAttribute("aria-label", "Avatar of Ray");
    mode = "img";
    stage.classList.add("has-frames");
    stage.style.aspectRatio = `${frames.center.naturalWidth} / ${frames.center.naturalHeight}`;
    showFrame("center");
    const hasDirections = ["left", "right", "up", "down"].some((n) => frames[n]);
    if (!hasDirections && EYES.length) setupEyeCanvas(frames.center);
  }); }

  /* ---------- single-image eye tracking (canvas) ---------- */
  let eyeCanvas = null, eyeCtx = null, irisPatches = [], lastEye = "";
  function setupEyeCanvas(img) {
    const w = img.naturalWidth, h = img.naturalHeight;
    eyeCanvas = document.createElement("canvas");
    eyeCanvas.width = w; eyeCanvas.height = h;
    eyeCanvas.className = "on";
    eyeCtx = eyeCanvas.getContext("2d");
    // cut each iris out of the original picture, with a soft edge
    irisPatches = EYES.map(({ iris }) => {
      const R = Math.ceil(iris.r) + 2, c = document.createElement("canvas");
      c.width = c.height = R * 2;
      const g = c.getContext("2d");
      g.drawImage(img, iris.cx - R, iris.cy - R, R * 2, R * 2, 0, 0, R * 2, R * 2);
      g.globalCompositeOperation = "destination-in";
      const fade = g.createRadialGradient(R, R, iris.r * 0.9, R, R, iris.r + 0.5);
      fade.addColorStop(0, "#000"); fade.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = fade; g.fillRect(0, 0, R * 2, R * 2);
      return { canvas: c, R };
    });
    framesEl.appendChild(eyeCanvas);
    img.classList.remove("on");
    mode = "canvas";
    drawEyes(0, 0);
  }

  function drawEyes(x, y) {
    const key = x.toFixed(3) + "," + y.toFixed(3);
    if (key === lastEye) return;
    lastEye = key;
    const ctx = eyeCtx;
    ctx.drawImage(frames.center, 0, 0);
    EYES.forEach(({ white: e, iris }, i) => {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(e.cx, e.cy, e.rx, e.ry, (e.rot * Math.PI) / 180, 0, Math.PI * 2);
      ctx.clip();
      // clean eyeball
      const sclera = ctx.createRadialGradient(e.cx, e.cy + 2, 2, e.cx, e.cy, e.rx);
      sclera.addColorStop(0, "#f6f3f0"); sclera.addColorStop(0.7, "#ebe5e1"); sclera.addColorStop(1, "#c9bcb5");
      ctx.fillStyle = sclera;
      ctx.fillRect(e.cx - e.rx - 2, e.cy - e.ry - 2, e.rx * 2 + 4, e.ry * 2 + 4);
      // iris, shifted toward the cursor
      const maxX = e.rx - iris.r - 1, maxY = e.ry - iris.r * 0.55;
      const ix = e.cx + x * maxX, iy = iris.cy + y * maxY;
      const p = irisPatches[i];
      ctx.drawImage(p.canvas, ix - p.R, iy - p.R);
      // eyelid shadow
      const lid = ctx.createLinearGradient(0, e.cy - e.ry, 0, e.cy + e.ry * 0.2);
      lid.addColorStop(0, "rgba(70,35,25,.45)"); lid.addColorStop(1, "rgba(70,35,25,0)");
      ctx.fillStyle = lid;
      ctx.fillRect(e.cx - e.rx - 2, e.cy - e.ry - 2, e.rx * 2 + 4, e.ry * 2 + 4);
      ctx.restore();
    });
  }

  function showFrame(name) {
    const img = frames[name] || frames.center;
    Object.values(frames).forEach((f) => f.classList.toggle("on", f === img));
  }

  /* ---------- input ---------- */
  function setTarget(clientX, clientY) {
    const r = stage.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height * 0.42; // roughly eye level
    target.x = clamp((clientX - cx) / (window.innerWidth / 2), -1, 1);
    target.y = clamp((clientY - cy) / (window.innerHeight / 2), -1, 1);
    target.p = clamp(clientX / window.innerWidth, 0, 1);
    target.cx = clientX; target.cy = clientY;
  }
  window.addEventListener("pointermove", (e) => setTarget(e.clientX, e.clientY), { passive: true });
  window.addEventListener("pointerleave", () => { target.x = 0; target.y = 0; });

  stage.addEventListener("click", react);
  stage.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); react(); } });
  stage.tabIndex = 0;

  function react() {
    if (reacting) return;
    reacting = true;
    if (mode !== "svg") {
      if (frames.react) { showFrame("react"); if (eyeCanvas) eyeCanvas.classList.remove("on"); }
      stage.classList.add("reacting"); // bounce + speech bubble
    } else svgReact(true);
    setTimeout(() => {
      reacting = false;
      stage.classList.remove("reacting");
      if (mode === "svg") svgReact(false);
      if (mode === "canvas") { Object.values(frames).forEach((f) => f.classList.remove("on")); eyeCanvas.classList.add("on"); }
    }, REACT_MS);
  }

  /* ---------- animation loop ---------- */
  function tick() {
    const k = reduceMotion ? 1 : 0.12;
    current.x += (target.x - current.x) * k;
    current.y += (target.y - current.y) * k;
    current.p += (target.p - current.p) * (reduceMotion ? 1 : 0.15);

    // 3D tilt of the whole avatar toward the cursor
    const tilt = mode === "svg"
      ? `rotateY(${current.x * 10}deg) rotateX(${-current.y * 6}deg)`
      : mode === "seq"
        ? "none" // video mode: picture stays put, only the face changes
        : `translate3d(${current.x * 14}px, ${current.y * 8}px, 0) rotateY(${current.x * 16}deg) rotateX(${-current.y * 9}deg)`;
    (mode === "svg" ? svg : framesEl).style.transform = tilt;
    stage.style.setProperty("--lx", `${50 + current.x * 40}%`);
    stage.style.setProperty("--ly", `${40 + current.y * 30}%`);

    if (mode === "seq") {
      if (canHover) {
        const want = POSES[pickPose()];
        const dist = want - playhead;
        const step = reduceMotion ? Math.abs(dist) : Math.max(0.45, Math.abs(dist) * 0.06);
        playhead += Math.sign(dist) * Math.min(Math.abs(dist), step);
        drawSeq(playhead / (SEQ.count - 1));
      } else if (!reduceMotion) {
        autoPos += autoDir * 0.004;
        if (autoPos >= 1 || autoPos <= 0) { autoDir *= -1; autoPos = clamp(autoPos, 0, 1); }
        drawSeq(autoPos);
      }
    } else if (mode === "canvas") {
      drawEyes(clamp(current.x * 1.6, -1, 1), clamp(current.y * 1.6, -1, 1));
    } else if (mode === "img") {
      if (!reacting) showFrame(pickDirection(current.x, current.y));
    } else {
      svgLook(current.x, current.y);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  function pickDirection(x, y) {
    if (Math.hypot(x, y) < DEAD_ZONE) return "center";
    if (Math.abs(x) >= Math.abs(y)) return x < 0 ? "left" : "right";
    return y < 0 ? "up" : "down";
  }

  /* ---------- SVG placeholder behaviour ---------- */
  const pupils = svg.querySelectorAll(".pupil");
  const head = svg.getElementById("head");
  const browL = svg.getElementById("browL");
  const browR = svg.getElementById("browR");
  const mouth = svg.getElementById("mouth");
  const bubble = svg.getElementById("bubble");
  const lids = [svg.getElementById("lidL"), svg.getElementById("lidR")];
  const MOUTH_SMILE = "M170 258 Q200 280 230 258";
  const MOUTH_WOW = "M182 256 Q200 236 218 256 Q218 290 200 290 Q182 290 182 256 Z";

  function svgLook(x, y) {
    if (mode !== "svg") return;
    pupils.forEach((p) => (p.style.transform = `translate(${x * 10}px, ${y * 9}px)`));
    head.style.transform = `translate(${x * 8}px, ${y * 5}px) rotate(${x * 4}deg)`;
    if (!reacting) {
      const lift = Math.max(0, -y) * 6;
      browL.style.transform = `translateY(${-lift}px)`;
      browR.style.transform = `translateY(${-lift}px)`;
    }
  }

  function svgReact(on) {
    mouth.setAttribute("d", on ? MOUTH_WOW : MOUTH_SMILE);
    browL.style.transform = on ? "translateY(-14px) rotate(-8deg)" : "";
    browR.style.transform = on ? "translateY(-14px) rotate(8deg)" : "";
    bubble.style.opacity = on ? "1" : "0";
    bubble.style.transform = on ? "translate(268px, 30px) scale(1)" : "translate(268px, 40px) scale(.9)";
  }

  function blink() {
    if (mode === "svg" && !reacting) {
      lids.forEach((l) => l.setAttribute("height", "64"));
      setTimeout(() => lids.forEach((l) => l.setAttribute("height", "0")), 120);
    }
    setTimeout(blink, 2500 + Math.random() * 3000);
  }
  if (!reduceMotion) setTimeout(blink, 2000);

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
})();
