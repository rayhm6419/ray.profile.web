/* Story scene: plays assets/story/s000…s239.webp (the continuous video) as you scroll.
   Experience  → typing, then puts the laptop down
   (walk gap)  → stands up and walks over
   Projects    → points at the project cards (last frame holds while they scroll past) */
(function () {
  const story = document.getElementById("story");
  const canvas = document.getElementById("storyCanvas");
  if (!story || !canvas) return;

  const SEQ = { dir: "assets/story/s", count: 240, pad: 3, ext: "webp", w: 1920, h: 1080 };
  // key frames in the video (24 frames per second)
  // typingEnd: last frame before the laptop starts moving down (checked frame by frame: 0–44 is pure typing)
  const KEY = { typingEnd: 44, laptopDown: 104, pointing: 239 };
  // while you rest on Experience he keeps typing: frames 2–42 play back and forth in real time
  const LOOP = { from: 2, to: 42, fps: 24 };

  const ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const exp = story.querySelector(".chapter-exp");
  const walk = story.querySelector(".chapter-walk");
  const work = story.querySelector(".chapter-work");
  const frames = new Array(SEQ.count);
  const wallCols = new Array(SEQ.count); // wall colour next to the character, per frame
  let current = 0, target = 0, drawn = -1, layout = null, pos = null;
  let typing = true, wasTyping = true, loopPos = LOOP.from, loopDir = 1, lastNow = 0, lastScroll = 0;

  /* ---------- load frames (only once the section is near) ---------- */
  function load() {
    const probe = document.createElement("canvas");
    probe.width = 32; probe.height = 18;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    const order = new Set();
    for (let step = 32; step >= 1; step = Math.floor(step / 2)) // coarse first, so scrubbing works early
      for (let i = 0; i < SEQ.count; i += step) order.add(i);
    order.forEach((i) => {
      const img = new Image();
      img.decoding = "async";
      img.src = SEQ.dir + String(i).padStart(SEQ.pad, "0") + "." + SEQ.ext;
      // decode in the background first, so drawing it later never stalls a scroll frame
      img.decode().catch(() => {}).then(() => {
        if (!img.naturalWidth) return;
        frames[i] = img;
        pctx.drawImage(img, 0, 0, 32, 18);
        // average a patch of wall just right of the bookshelf
        const d = pctx.getImageData(7, 4, 2, 5).data;
        let r = 0, g = 0, b = 0;
        for (let k = 0; k < d.length; k += 4) { r += d[k]; g += d[k + 1]; b += d[k + 2]; }
        const n = d.length / 4;
        wallCols[i] = [r / n, g / n, b / n];
        if (i === 0) document.documentElement.style.setProperty("--story-bg", `rgb(${wallCols[0].map(Math.round).join(",")})`);
        drawn = -1;
      });
    });
  }
  new IntersectionObserver((entries, io) => {
    if (entries[0].isIntersecting) { load(); io.disconnect(); }
  }, { rootMargin: "150% 0px" }).observe(story);

  /* ---------- the room sits right behind the hero ---------- */
  const hero = document.querySelector(".hero");
  let heroH = window.innerHeight;
  function measureHero() {
    if (!hero) return;
    heroH = hero.offsetHeight;
    story.style.setProperty("--hero-h", heroH + "px");
  }

  /* ---------- where the picture sits on screen ---------- */
  const isPhone = () => window.innerWidth < 900;
  function measure() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2); // full sharpness on retina screens
    const W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    let s, dx, dy;
    if (isPhone()) {
      // show the middle of the room (bookshelf and watermark cropped off), at the top of the screen
      s = W / (0.56 * SEQ.w);
      dx = -0.2 * SEQ.w * s;
      dy = 56;
      story.style.setProperty("--stage-h", Math.round(dy + SEQ.h * s) + "px");
    } else {
      // fill the height, push the room to the right so the text has space on the left
      s = Math.max(H / SEQ.h, (W * 0.85) / SEQ.w);
      dx = W * 0.15;
      if (dx + SEQ.w * s < W) dx = W - SEQ.w * s;
      dy = Math.min(0, (H - SEQ.h * s) * 0.3);
      const free = dx + 0.2 * SEQ.w * s; // everything left of his pointing finger
      story.style.setProperty("--story-col", Math.max(360, Math.round(free)) + "px");
    }
    layout = { W, H, dpr, s, dx, dy, dw: SEQ.w * s, dh: SEQ.h * s };
    drawn = -1;
  }

  /* ---------- scroll position → frame ----------
     Positions are measured only when the page size changes; while scrolling
     we just read scrollY, so the browser never has to recalculate layout. */
  function pageTop(el) { return el.getBoundingClientRect().top + window.scrollY; }
  function measurePositions() {
    const vh = window.innerHeight;
    // the moment the Experience text has fully arrived ("resting" on it)
    const expText = pageTop(exp) + parseFloat(getComputedStyle(exp).paddingTop);
    const stageH = isPhone() ? parseFloat(story.style.getPropertyValue("--stage-h")) || vh * 0.5 : 0;
    const rest = expText - (isPhone() ? stageH + 40 : 90);
    // keep typing while you read the whole Experience list: the laptop only goes down
    // once the end of the list has come up into view (and at least a little after resting on it)
    const expEnd = pageTop(exp) + exp.offsetHeight;
    const typingUntil = Math.max(rest + vh * 0.12, expEnd - vh * (isPhone() ? 0.9 : 0.75));
    const keys = [
      [typingUntil, KEY.typingEnd],                     // start scrolling on: last keystrokes…
      [typingUntil + vh * 0.8, KEY.laptopDown],         // …slowly puts the laptop down
      [pageTop(work) - vh * 0.25, KEY.pointing],        // stands up, walks over, points
    ];
    for (let k = 1; k < keys.length; k++) keys[k][0] = Math.max(keys[k][0], keys[k - 1][0] + 1);
    pos = { keys, typingUntil, lineTop: line ? pageTop(line) : 0, lineH: line ? line.offsetHeight : 0 };
    onScroll();
  }
  function lerpKeys(y, keys) {
    if (y <= keys[0][0]) return keys[0][1];
    for (let k = 1; k < keys.length; k++) {
      const [y0, f0] = keys[k - 1], [y1, f1] = keys[k];
      if (y <= y1) return f0 + ((y - y0) / Math.max(1, y1 - y0)) * (f1 - f0);
    }
    return keys[keys.length - 1][1];
  }
  let sat = null;
  function onScroll() {
    if (!pos) return;
    const y = window.scrollY;
    // sit down the moment you start scrolling away from the hero
    const s = y > 30;
    if (s !== sat) { sat = s; document.body.classList.toggle("sat", s); }
    typing = y < pos.typingUntil;
    target = Math.max(0, Math.min(SEQ.count - 1, lerpKeys(y, pos.keys)));
    lastScroll = performance.now();
  }

  /* ---------- drawing ---------- */
  function nearestLoaded(i) {
    for (let d = 0; d < SEQ.count; d++) {
      if (frames[i - d]) return i - d;
      if (frames[i + d]) return i + d;
    }
    return -1;
  }
  // p can fall between two frames: draw the earlier one and fade the next one over it,
  // so the motion stays smooth however slowly you scroll
  function draw(p) {
    if (!layout) return;
    const i0 = Math.floor(p), mix = p - i0;
    const a = nearestLoaded(i0);
    if (a < 0) return;
    const b = mix > 0 && frames[i0 + 1] && a === i0 ? i0 + 1 : -1;
    const { W, H, dpr, dx, dy, dw, dh } = layout;
    const ca = wallCols[a] || [142, 147, 131], cb = b >= 0 ? wallCols[b] : ca;
    const c = ca.map((v, k) => v + (cb[k] - v) * mix);
    const col = (al) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${al})`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true; // ("high" quality looks the same when enlarging, but halves the frame rate)
    ctx.globalAlpha = 1;
    ctx.fillStyle = col(1);
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(frames[a], dx, dy, dw, dh);
    if (b >= 0) {
      ctx.globalAlpha = mix;
      ctx.drawImage(frames[b], dx, dy, dw, dh);
      ctx.globalAlpha = 1;
    }
    if (!isPhone()) {
      // fade the bookshelf side of the room into the plain wall where the text sits
      const g = ctx.createLinearGradient(dx, 0, dx + dw * 0.24, 0);
      g.addColorStop(0, col(1));
      g.addColorStop(0.5, col(1));
      g.addColorStop(0.8, col(0.55));
      g.addColorStop(1, col(0));
      ctx.fillStyle = g;
      ctx.fillRect(dx - 1, 0, dw * 0.24 + 1, H);
      // cover the watermark in the top-left corner of the video
      const r = ctx.createRadialGradient(dx + dw * 0.12, dy + dh * 0.05, 0, dx + dw * 0.12, dy + dh * 0.05, dw * 0.17);
      r.addColorStop(0, col(1));
      r.addColorStop(0.6, col(1));
      r.addColorStop(1, col(0));
      ctx.fillStyle = r;
      ctx.fillRect(dx, dy, dw * 0.3, dh * 0.25);
    }
    drawn = p;
  }

  function tick(now) {
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0;
    lastNow = now;

    // 1. what he should be doing right now
    let desired;
    if (typing && !reduceMotion) {
      if (!wasTyping) { // just scrolled back up into the typing part: pick up from where he is
        loopPos = Math.max(LOOP.from, Math.min(LOOP.to, current));
        loopDir = -1;
      }
      loopPos += loopDir * LOOP.fps * dt;
      if (loopPos >= LOOP.to) { loopPos = LOOP.to; loopDir = -1; }
      if (loopPos <= LOOP.from) { loopPos = LOOP.from; loopDir = 1; }
      desired = Math.round(loopPos); // the loop runs at the video's own speed: whole frames, no blending
    } else {
      // while scrolling, in-between positions blend two frames for smooth motion;
      // once you stop, settle on a whole frame so the picture is crisp (no double image)
      const resting = now - lastScroll > 140;
      desired = typing ? LOOP.from : resting ? Math.round(target) : target;
    }
    wasTyping = typing;

    // 2. move towards it: eases for big jumps, but never slower than real time,
    //    so going from typing into "laptop down" just plays on without a jump
    const diff = desired - current;
    const step = Math.max(Math.abs(diff) * (1 - Math.exp(-dt * 7)), 30 * dt);
    current = Math.abs(diff) <= step ? desired : current + Math.sign(diff) * step;

    // round to 1/8 of a frame: smooth enough, and we skip redraws that wouldn't change anything
    const p = Math.min(SEQ.count - 1, Math.abs(current - Math.round(current)) < 0.06 ? Math.round(current) : Math.round(current * 8) / 8);
    if (p !== drawn) draw(p);
    growLine();
    requestAnimationFrame(tick);
  }

  /* ---------- timeline line grows with scroll (computed in the animation loop) ---------- */
  const line = story.querySelector(".timeline");
  const growLines = line && !reduceMotion;
  let lastLine = -1;
  function growLine() {
    if (!growLines || !pos) return;
    const top = pos.lineTop - window.scrollY;
    const p = Math.min(1, Math.max(0, (window.innerHeight * 0.85 - top) / (pos.lineH + window.innerHeight * 0.2)));
    const v = Math.round(p * 200) / 200;
    if (v !== lastLine) { lastLine = v; line.style.setProperty("--line", v); }
  }

  let resizeT;
  const remeasure = () => { clearTimeout(resizeT); resizeT = setTimeout(() => { measureHero(); measure(); measurePositions(); }, 60); };
  measureHero();
  measure();
  measurePositions();
  current = typing ? LOOP.from : target;
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", remeasure);
  window.addEventListener("load", remeasure);
  if (document.fonts) document.fonts.ready.then(remeasure);
  if (hero) new ResizeObserver(remeasure).observe(hero);
  new ResizeObserver(remeasure).observe(story);
  requestAnimationFrame(tick);

})();
