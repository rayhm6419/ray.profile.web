/* =========================================================
   Tiny SVG charts for the project cards.
   Each .chart element is configured with data-* attributes
   in index.html: data-chart="bar|line|donut|scatter",
   data-title, data-labels, data-values (and data-values2 / data-points).
   Optional: data-unit (bar/line tooltips, e.g. "%", " GB"), data-highlight
   (index of the orange bar; default = tallest), and for scatter
   data-xunit / data-yunit / data-tip ("{x}" and "{y}" are filled in).
   ========================================================= */
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const ACCENT = "#ffa24a";
  const LIGHT = "#ffffff";
  const MUTED = "rgba(255,255,255,.6)";
  const tip = document.getElementById("tooltip");

  function el(name, attrs, parent) {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function hover(node, text) {
    node.classList.add("mark");
    node.addEventListener("pointerenter", () => { tip.textContent = text; tip.classList.add("show"); });
    node.addEventListener("pointermove", (e) => { tip.style.left = e.clientX + "px"; tip.style.top = e.clientY + "px"; });
    node.addEventListener("pointerleave", () => tip.classList.remove("show"));
  }
  const list = (s) => (s || "").split(",").map((x) => x.trim());
  const nums = (s) => list(s).map(Number);

  const W = 400, H = 220, P = { t: 34, r: 10, b: 26, l: 34 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;

  function frame(box, title) {
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": title });
    box.appendChild(svg);
    const t = el("text", { x: 0, y: 12, class: "chart-title" }, svg);
    t.textContent = title;
    return svg;
  }
  function yGrid(svg, max, steps = 4) {
    for (let i = 0; i <= steps; i++) {
      const v = (max / steps) * i;
      const y = P.t + ih - (v / max) * ih;
      el("line", { x1: P.l, x2: W - P.r, y1: y, y2: y, class: "chart-grid" }, svg);
      const t = el("text", { x: P.l - 8, y: y + 4, "text-anchor": "end", class: "chart-axis" }, svg);
      t.textContent = Math.round(v * 10) / 10;
    }
  }
  const niceMax = (m) => { const p = Math.pow(10, Math.floor(Math.log10(m))); return Math.ceil(m / p) * p; };

  const draw = {
    bar(box, d) {
      const labels = list(d.labels), vals = nums(d.values);
      const svg = frame(box, d.title), max = niceMax(Math.max(...vals));
      yGrid(svg, max);
      const bw = iw / vals.length;
      const top = d.highlight != null ? +d.highlight : vals.indexOf(Math.max(...vals));
      const unit = d.unit != null ? d.unit : "%";
      vals.forEach((v, i) => {
        const h = (v / max) * ih;
        const x = P.l + i * bw + bw * 0.2;
        const r = el("rect", { x, y: P.t + ih, width: bw * 0.6, height: 0, rx: 4, fill: i === top ? ACCENT : LIGHT }, svg);
        r.dataset.h = h;
        hover(r, `${labels[i]}: ${v}${unit}`);
        const t = el("text", { x: x + bw * 0.3, y: H - 6, "text-anchor": "middle", class: "chart-axis" }, svg);
        t.textContent = labels[i];
      });
      return () => svg.querySelectorAll("rect").forEach((r, i) => setTimeout(() => {
        r.style.transition = "y .8s cubic-bezier(.2,.8,.2,1), height .8s cubic-bezier(.2,.8,.2,1)";
        r.setAttribute("y", P.t + ih - r.dataset.h); r.setAttribute("height", r.dataset.h);
      }, i * 90));
    },

    line(box, d) {
      const labels = list(d.labels), a = nums(d.values), b = d.values2 ? nums(d.values2) : null;
      const svg = frame(box, d.title), max = niceMax(Math.max(...a, ...(b || [])));
      yGrid(svg, max);
      const x = (i) => P.l + (i / (a.length - 1)) * iw;
      const y = (v) => P.t + ih - (v / max) * ih;
      const path = (arr) => arr.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("");
      const lines = [];
      if (b) lines.push(el("path", { d: path(b), fill: "none", stroke: MUTED, "stroke-width": 2, "stroke-dasharray": "5 5" }, svg));
      el("path", { d: path(a) + `L${x(a.length - 1)},${P.t + ih}L${x(0)},${P.t + ih}Z`, fill: ACCENT, opacity: 0.12 }, svg);
      const main = el("path", { d: path(a), fill: "none", stroke: ACCENT, "stroke-width": 3, "stroke-linejoin": "round" }, svg);
      lines.push(main);
      a.forEach((v, i) => {
        const c = el("circle", { cx: x(i), cy: y(v), r: 5, fill: "#fff", stroke: ACCENT, "stroke-width": 2.5 }, svg);
        const u = d.unit || "";
        hover(c, `${labels[i]}: ${v}${u}${b ? ` · ${b[i]}${u} forecast` : ""}`);
        if (i % 2 === 0) { const t = el("text", { x: x(i), y: H - 6, "text-anchor": "middle", class: "chart-axis" }, svg); t.textContent = labels[i]; }
      });
      lines.forEach((p) => { const L = p.getTotalLength(); p.style.strokeDasharray = p.getAttribute("stroke-dasharray") ? "" : L; if (!p.getAttribute("stroke-dasharray")) p.style.strokeDashoffset = L; });
      return () => { main.style.transition = "stroke-dashoffset 1.6s ease"; main.style.strokeDashoffset = 0; };
    },

    donut(box, d) {
      const labels = list(d.labels), vals = nums(d.values);
      const svg = frame(box, d.title), total = vals.reduce((s, v) => s + v, 0);
      const cx = 130, cy = 125, R = 78, r = 48;
      const colors = [LIGHT, ACCENT, "rgba(255,255,255,.55)", "rgba(255,255,255,.28)"];
      let a0 = -Math.PI / 2;
      const segs = [];
      vals.forEach((v, i) => {
        const a1 = a0 + (v / total) * Math.PI * 2;
        const large = a1 - a0 > Math.PI ? 1 : 0;
        const pt = (rad, a) => `${cx + rad * Math.cos(a)},${cy + rad * Math.sin(a)}`;
        const p = el("path", {
          d: `M${pt(R, a0)} A${R},${R} 0 ${large} 1 ${pt(R, a1)} L${pt(r, a1)} A${r},${r} 0 ${large} 0 ${pt(r, a0)} Z`,
          fill: colors[i % colors.length], stroke: "rgba(0,0,0,.25)", "stroke-width": 2,
        }, svg);
        p.style.transformOrigin = `${cx}px ${cy}px`;
        p.style.transform = "scale(0)";
        hover(p, `${labels[i]}: ${v}%`);
        segs.push(p);
        // legend
        const ly = 70 + i * 28;
        el("rect", { x: 250, y: ly - 10, width: 12, height: 12, rx: 3, fill: colors[i % colors.length] }, svg);
        const t = el("text", { x: 270, y: ly, class: "chart-axis" }, svg);
        t.textContent = `${labels[i]} · ${v}%`;
        a0 = a1;
      });
      return () => segs.forEach((p, i) => setTimeout(() => {
        p.style.transition = "transform .7s cubic-bezier(.2,.8,.2,1)"; p.style.transform = "scale(1)";
      }, i * 120));
    },

    scatter(box, d) {
      const pts = d.points.split(";").map((s) => s.split(",").map(Number));
      const svg = frame(box, d.title);
      const xMax = niceMax(Math.max(...pts.map((p) => p[0])));
      const yMax = d.ymax ? +d.ymax : niceMax(Math.max(...pts.map((p) => p[1])));
      yGrid(svg, yMax, 4);
      const xu = d.xunit || "", tipFmt = d.tip || "{x} → {y}";
      const x = (v) => P.l + (v / xMax) * iw, y = (v) => P.t + ih - (v / yMax) * ih;
      // least-squares trend line
      const n = pts.length, sx = pts.reduce((s, p) => s + p[0], 0), sy = pts.reduce((s, p) => s + p[1], 0);
      const sxy = pts.reduce((s, p) => s + p[0] * p[1], 0), sxx = pts.reduce((s, p) => s + p[0] * p[0], 0);
      const m = (n * sxy - sx * sy) / (n * sxx - sx * sx), c = (sy - m * sx) / n;
      const trend = el("line", { x1: x(0), y1: y(c), x2: x(xMax), y2: y(m * xMax + c), stroke: ACCENT, "stroke-width": 2, "stroke-dasharray": "6 6", opacity: 0 }, svg);
      const dots = pts.map(([a, b]) => {
        const dot = el("circle", { cx: x(a), cy: y(b), r: 0, fill: LIGHT }, svg);
        hover(dot, tipFmt.replace("{x}", a).replace("{y}", b));
        return dot;
      });
      [0, xMax / 2, xMax].forEach((v) => { const t = el("text", { x: x(v), y: H - 6, "text-anchor": "middle", class: "chart-axis" }, svg); t.textContent = `${v}${xu}`; });
      return () => {
        dots.forEach((dot, i) => setTimeout(() => { dot.style.transition = "r .4s ease"; dot.setAttribute("r", 6); }, i * 50));
        setTimeout(() => { trend.style.transition = "opacity .8s"; trend.setAttribute("opacity", 1); }, dots.length * 50);
      };
    },
  };

  // build all charts, animate each the first time it scrolls into view
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting && e.target._play) { e.target._play(); e.target._play = null; io.unobserve(e.target); }
    });
  }, { threshold: 0.35 });

  document.querySelectorAll(".chart").forEach((box) => {
    const fn = draw[box.dataset.chart];
    if (!fn) return;
    box._play = fn(box, box.dataset);
    io.observe(box);
  });
})();
