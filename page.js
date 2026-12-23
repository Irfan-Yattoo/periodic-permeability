// Two steps: model (inputs, mesh, 3 x 3 grid) and results (flow, K). The physics is in solver.js
{
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const st = { type: "rnd", meth: "cut", R: 0.125, xc: 0.45, yc: 0.55, n: 14, phi: 0.6, irr: 1, seed: 7, h: "0.022", ang: 0, show: "pores", cut: false, fld: "s", nine: false, solved: false };
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
let grains = [], border = 0, M = null, MG = null, F = null, G = null, mod = null, timer = 0;

/* ---------- numbers ---------- */
const sup = s => String(s).replace(/./g, c => "⁰¹²³⁴⁵⁶⁷⁸⁹"["0123456789".indexOf(c)] || "⁻");
const sci = (v, d = 2) => { if (!v) return "0"; const e = Math.floor(Math.log10(Math.abs(v)) + 1e-9); return (v < 0 ? "−" : "") + (Math.abs(v) / 10 ** e).toFixed(d) + " · 10" + sup(e); };
const num = (v, ref) => Math.abs(v) < 2e-4 * ref ? "0" : ref > 1e-3 ? v.toFixed(5).replace("-", "−") : sci(v);
const pct = (a, b) => { const v = 100 * (a / b - 1); return (v < 0 ? "−" : "+") + Math.abs(v).toFixed(1) + " %"; };

/* ================= step 1: model ================= */
let geo = "";
function model() {                       // geometry and mesh only, nothing is solved here
  const key = [st.type, st.meth, st.R, st.xc, st.yc, st.n, st.phi, st.irr, st.seed].join();
  if (key !== geo) {
    geo = key;
    const g = st.type === "one" ? Stokes.oneInclusion(st.R, st.xc, st.yc) : Stokes[st.meth === "cut" ? "repeatAndCut" : "matchSides"](st.seed, st.n, st.phi, st.irr);
    grains = g.grains; border = g.nBorder || 0;
  }
  M = Stokes.mesh(grains, +st.h); MG = Stokes.mesh(grains, +st.h, true);
  $("i-phi").textContent = (1 - Stokes.shape(grains).solid).toFixed(3); $("i-n").textContent = grains.length; drawModel();
}
function changed(wait) {                 // an input moved: the old results are not valid any more
  st.solved = false; controls(); $("msg").textContent = "";
  clearTimeout(timer); if (wait) timer = setTimeout(model, 90); else model();
}
function grainPath(c, p, sx, sy, k, H) { c.moveTo((p[0][0] + sx) * k, H - (p[0][1] + sy) * k); for (let i = 1; i < p.length; i++) c.lineTo((p[i][0] + sx) * k, H - (p[i][1] + sy) * k); c.closePath(); }
function drawGrains(c, m, k, W, lw) {
  c.beginPath(); for (const p of grains) for (let i = -1; i <= m; i++) for (let j = -1; j <= m; j++) grainPath(c, p, i, j, k, W);
  c.fillStyle = "#e6c894"; c.fill(); c.strokeStyle = "#a9803f"; c.lineWidth = lw; c.stroke();
}
const fit = cv => { const w = Math.round(cv.clientWidth * Math.min(2, devicePixelRatio || 1)); if (w && cv.width !== w) cv.width = cv.height = w; return w; };
function drawModel() {
  if (!M) return;
  const a = $("c1"), W = fit(a); if (!W) return;
  let c = a.getContext("2d"); c.fillStyle = "#dcebfb"; c.fillRect(0, 0, W, W);
  drawGrains(c, 1, W, W, W / 300);
  const sh = st.show === "grains" ? MG : M; $("i-t").textContent = sh.nt; $("i-tl").textContent = st.show === "grains" ? "Triangles in the grains" : "Triangles in the pores";
  c.beginPath(); const q = sh.co; for (let t = 0; t < sh.nt; t++) { const o = 6 * t; c.moveTo(q[o] * W, W - q[o + 1] * W); c.lineTo(q[o + 2] * W, W - q[o + 3] * W); c.lineTo(q[o + 4] * W, W - q[o + 5] * W); c.closePath(); }
  c.strokeStyle = st.show === "grains" ? "rgba(110,70,15,.85)" : "rgba(21,83,176,.8)"; c.lineWidth = Math.max(.7, W / 1000); c.stroke();
  const b = $("c9"), V = fit(b), k = V / 3; c = b.getContext("2d"); c.fillStyle = "#dcebfb"; c.fillRect(0, 0, V, V);
  drawGrains(c, 3, k, V, V / 600);
  c.strokeStyle = "rgba(21,83,176,.55)"; c.lineWidth = V / 700; c.beginPath(); for (const z of [1, 2]) { c.moveTo(z * k, 0); c.lineTo(z * k, V); c.moveTo(0, z * k); c.lineTo(V, z * k); } c.stroke();
  c.strokeStyle = "#e2381a"; c.lineWidth = V / 170; c.strokeRect(k, k, k, k);
  steps();
}

/* ---------- how the cell is made: small pictures of the cell on the screen ---------- */
const HUE = ["#e0a86a", "#6fa8dc", "#c9785c", "#8fbf9f", "#d9c06a", "#9a8fc4", "#d98fa0", "#7fb8b8", "#b58d6c", "#8aa0c8", "#c4a0c0", "#a8b870"];
const HOW = {
  one: ["Two kinds of grain", [["Draw the cell", "One grain inside, and a quarter of a big grain in each corner."], ["Repeat it", "Next to its copies, the four quarters join into full circles. The material is this pattern without end."]]],
  cut: ["Repeat the grains, then cut", [["Drop grains at random", "Every colour is one grain, with its own size and shape."], ["Repeat every grain", "Copy all of them with the same step to the right and upwards, like a wallpaper."], ["Cut one square", "Where a grain is cut on the right side, its missing part is on the left side. So the squares fit together."]]],
  side: ["Match the sides, then fill", [["Mark the sides", "Choose at random where grains cross the left side, and at what slope. Copy the same marks to the right side. Same for bottom and top."], ["Draw the grains on the sides", "Each half starts from the marks. The two halves have different shapes, but they join into one smooth grain."], ["Fill the inside", "Add random grains that do not touch the sides."]]]
};
let how = "";
function steps() {
  const id = st.type === "one" ? "one" : st.meth, [title, list] = HOW[id];
  if (how !== id) { how = id; $("how-t").textContent = "How this cell is made: " + title.toLowerCase(); $("how").innerHTML = list.map((q, i) => `<li><canvas id="s${i}" aria-hidden="true"></canvas><div><b>${q[0]}</b><br>${q[1]}</div></li>`).join(""); }
  const pic = (i, lo, hi, draw) => {     // picture of the plane from lo to hi
    const cv = $("s" + i), w = fit(cv), k = w / (hi - lo), c = cv.getContext("2d"); if (!w) return;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "#dcebfb"; c.fillRect(0, 0, w, w);
    const X = x => (x - lo) * k, Y = y => w - (y - lo) * k;
    const grain = (p, a, b, col) => { c.beginPath(); p.forEach((q, j) => j ? c.lineTo(X(q[0] + a), Y(q[1] + b)) : c.moveTo(X(q[0] + a), Y(q[1] + b))); c.closePath(); c.fillStyle = col; c.fill(); c.strokeStyle = "#4a3a20"; c.lineWidth = w / 260; c.stroke(); };
    const square = (col, lw) => { c.strokeStyle = col; c.lineWidth = w * lw; c.strokeRect(X(0), Y(1), k, k); };
    const inside = f => { c.save(); c.beginPath(); c.rect(X(0), Y(1), k, k); c.clip(); f(); c.restore(); };
    const all = f => grains.forEach((p, j) => { for (let a = -2; a < 4; a++) for (let b = -2; b < 4; b++) grain(p, a, b, f(j)); });
    draw({ c, X, Y, k, w, grain, square, inside, all });
  };
  const RED = "#e2381a", SAND = "#e6c894", hue = j => HUE[j % HUE.length];
  if (id === "one") {
    pic(0, -.25, 1.25, g => { g.inside(() => g.all(j => j ? HUE[1] : SAND)); g.square(RED, .014); });
    pic(1, -1, 2, g => { g.all(j => j ? HUE[1] : SAND); g.square(RED, .014); });
  } else if (id === "cut") {
    pic(0, -.25, 1.25, g => grains.forEach((p, j) => g.grain(p, 0, 0, hue(j))));
    pic(1, -1, 2, g => g.all(hue));
    pic(2, -.6, 1.6, g => { g.all(hue); g.c.fillStyle = "rgba(255,255,255,.72)"; g.c.fillRect(0, 0, g.w, g.w); g.inside(() => { g.c.fillStyle = "#dcebfb"; g.c.fillRect(0, 0, g.w, g.w); g.all(hue); }); g.square(RED, .016); });
  } else {
    pic(0, -.25, 1.25, g => {            // marks: position and slope, same colour = same mark
      g.square("#13213a", .008); let n = 0;
      for (const ax of [0, 1]) for (const p of grains.slice(0, border)) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const u = p[j], v = p[i]; if (Math.floor(u[ax]) === Math.floor(v[ax]) || Math.abs(u[ax]) > .05) continue;
        const f = -u[ax] / (v[ax] - u[ax]), at = u[1 - ax] + f * (v[1 - ax] - u[1 - ax]), y = at - Math.floor(at), m = (v[1 - ax] - u[1 - ax]) / (v[ax] - u[ax]), l = .1 / Math.hypot(1, m), col = hue(n++);
        for (const side of [0, 1]) { const P = (d, e) => ax ? [g.X(e), g.Y(d)] : [g.X(d), g.Y(e)]; g.c.strokeStyle = g.c.fillStyle = col; g.c.lineWidth = g.w / 45; g.c.beginPath(); g.c.moveTo(...P(side - l, y - m * l)); g.c.lineTo(...P(side + l, y + m * l)); g.c.stroke(); g.c.beginPath(); g.c.arc(...P(side, y), g.w / 38, 0, 7); g.c.fill(); g.c.strokeStyle = "#13213a"; g.c.lineWidth = g.w / 200; g.c.stroke(); }
      }
    });
    const halves = (g, rest) => {
      for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) { g.c.save(); g.c.beginPath(); g.c.rect(g.X(u), g.Y(v + 1), g.k, g.k); g.c.clip(); grains.forEach((p, j) => { if (j < border || rest) for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) g.grain(p, a, b, j < border ? ((u + v) % 2 ? HUE[1] : HUE[0]) : SAND); }); g.c.restore(); }
      g.square(RED, .014);
    };
    pic(1, -.25, 1.25, g => halves(g, false)); pic(2, -.25, 1.25, g => halves(g, true));
  }
}

/* ---------- run ---------- */
function solve() {
  const t = performance.now();
  try { F = Stokes.solve(M); } catch (e) { M = Stokes.mesh(grains, st.h * 0.87); F = Stokes.solve(M); }   // very rare: another mesh size solves it
  F.ms = performance.now() - t;
  raster();
  const sh = Stokes.shape(grains), one = st.type === "one";
  const inside = Math.abs(st.R - .125) <= .0251 && Math.abs(st.xc - .5) <= .1001 && Math.abs(st.yc - .5) <= .1001;
  let law = null;
  if (!one) { const l = Stokes.direction(G.on, N), k = .00979 * (1 - sh.solid) ** 3.75 / (sh.n * sh.solid * sh.I ** 2); law = [[k * (1 + l.p), k * l.q], [k * l.q, k * (1 - l.p)]]; }
  else if (inside) law = Stokes.fit(st.R, st.xc, st.yc);
  mod = { law, net: one ? Stokes.handModel(st.R, st.xc, st.yc) : Stokes.network(grains).K, I: sh.I };
  st.solved = true;
}
$("form").addEventListener("submit", e => {
  e.preventDefault(); clearTimeout(timer); $("run").disabled = true; $("msg").textContent = "Solving the flow in the pores";
  setTimeout(() => { model(); solve(); $("run").disabled = false; controls(); $("msg").textContent = `Solved in ${(F.ms / 1000).toFixed(2)} s, ${F.unknowns} unknowns.`; }, 40);
});

/* ================= step 2: results ================= */
/* values on a regular grid, for the colours and the particles */
const N = 400;
function raster() {
  const { tri, co, nt } = M, mid = F.mid, [a, b] = F.u;
  G = { u1: new Float32Array(N * N), v1: new Float32Array(N * N), u2: new Float32Array(N * N), v2: new Float32Array(N * N), p1: new Float32Array(N * N), p2: new Float32Array(N * N), on: new Uint8Array(N * N) };
  for (let k = 0; k < nt; k++) {
    const c = 6 * k, x1 = co[c] * N, y1 = co[c + 1] * N, x2 = co[c + 2] * N, y2 = co[c + 3] * N, x3 = co[c + 4] * N, y3 = co[c + 5] * N;
    const D = (x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1);
    const i0 = Math.max(0, Math.floor(Math.min(x1, x2, x3) - 1)), i1 = Math.min(N - 1, Math.ceil(Math.max(x1, x2, x3)));
    const j0 = Math.max(0, Math.floor(Math.min(y1, y2, y3) - 1)), j1 = Math.min(N - 1, Math.ceil(Math.max(y1, y2, y3)));
    const id = [tri[3 * k], tri[3 * k + 1], tri[3 * k + 2], mid[3 * k], mid[3 * k + 1], mid[3 * k + 2]];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i + .5, y = j + .5;
      const l2 = ((x - x1) * (y3 - y1) - (x3 - x1) * (y - y1)) / D, l3 = ((x2 - x1) * (y - y1) - (x - x1) * (y2 - y1)) / D, l1 = 1 - l2 - l3;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      const f = [l1 * (2 * l1 - 1), l2 * (2 * l2 - 1), l3 * (2 * l3 - 1), 4 * l2 * l3, 4 * l1 * l3, 4 * l1 * l2], q = j * N + i;
      let s1 = 0, s2 = 0, s3 = 0, s4 = 0;
      for (let e = 0; e < 6; e++) { const w = f[e], g = id[e]; s1 += w * a.U[g]; s2 += w * a.V[g]; s3 += w * b.U[g]; s4 += w * b.V[g]; }
      G.u1[q] = s1; G.v1[q] = s2; G.u2[q] = s3; G.v2[q] = s4; G.on[q] = 1;
      G.p1[q] = l1 * a.p[id[0]] + l2 * a.p[id[1]] + l3 * a.p[id[2]]; G.p2[q] = l1 * b.p[id[0]] + l2 * b.p[id[1]] + l3 * b.p[id[2]];
    }
  }
}
const ramp = stops => t => { t = clamp(t, 0, 1) * (stops.length - 1); const i = Math.min(stops.length - 2, t | 0), f = t - i; return stops[i].map((v, k) => v + f * (stops[i + 1][k] - v)); };
const SPEED = [[9, 30, 72], [16, 66, 142], [30, 108, 200], [74, 164, 238], [150, 214, 255]], PRES = [[24, 92, 184], [128, 178, 226], [240, 240, 238], [240, 150, 124], [206, 52, 26]];
const img = document.createElement("canvas"); img.width = img.height = N;
const cv = $("cv"), fx = $("fx"), stage = $("stage");
let vmax = 1, dir = [1, 0], W = 0;
function colour() {
  const t = st.ang * Math.PI / 180; dir = [Math.cos(t), Math.sin(t)];
  const [c, s] = dir, press = st.fld === "p", v = new Float32Array(N * N), list = [], fast = [];
  for (let q = 0; q < N * N; q++) if (G.on[q]) {
    const w = Math.hypot(c * G.u1[q] + s * G.u2[q], c * G.v1[q] + s * G.v2[q]);
    v[q] = press ? c * G.p1[q] + s * G.p2[q] : w;
    if (q % 5 === 0) { list.push(Math.abs(v[q])); fast.push(w); }
  }
  const high = a => a.sort((x, y) => x - y)[Math.floor(.995 * (a.length - 1))] || 1, top = high(list); vmax = high(fast);
  const col = ramp(press ? PRES : SPEED), ctx = img.getContext("2d"), im = ctx.createImageData(N, N), low = col(press ? .5 : 0);
  for (let q = 0; q < N * N; q++) {
    const r = G.on[q] ? col(press ? .5 + .5 * v[q] / top : v[q] / top) : low, o = 4 * ((N - 1 - (q / N | 0)) * N + q % N);
    im.data[o] = r[0]; im.data[o + 1] = r[1]; im.data[o + 2] = r[2]; im.data[o + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  $("bar").style.background = `linear-gradient(90deg,${(press ? PRES : SPEED).map(q => `rgb(${q})`)})`;
  $("lo").textContent = press ? "low pressure" : "0"; $("hi").textContent = press ? "high pressure" : "velocity " + sci(top, 1);
}
function paint() {
  if (!W || !F) return;
  const c = cv.getContext("2d"), m = st.nine ? 3 : 1, k = W / m;
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) c.drawImage(img, i * k, W - (j + 1) * k, k + .5, k + .5);
  drawGrains(c, m, k, W, W / 480 / (m > 1 ? 1.6 : 1));
  if (m > 1) { c.strokeStyle = "#ff5a3c"; c.lineWidth = W / 260; c.strokeRect(k, k, k, k); }
  if (st.cut) {                          // lines along the push direction, 1 of 4 drawn
    const s = Math.max(Math.abs(dir[0]), Math.abs(dir[1])), flat = Math.abs(dir[0]) >= Math.abs(dir[1]), n = Math.round(s / .04), L = Math.round(N / s);
    for (const on of [1, 0]) {
      c.beginPath(); c.strokeStyle = on ? "#fff" : "#d63a1e"; c.lineWidth = W / (on ? 420 : 560) / (m > 1 ? 1.8 : 1);
      for (let q = 0; q < n; q++) { let pen = false, X = 0, Y = 0;
        for (let t = 0; t <= L; t++) {
          let x = (flat ? 0 : (q + .5) / n) + t / N * dir[0], y = (flat ? (q + .5) / n : 0) + t / N * dir[1]; x -= Math.floor(x); y -= Math.floor(y);
          const v = G.on[Math.min(N - 1, y * N | 0) * N + Math.min(N - 1, x * N | 0)] === on;
          if (v && pen && Math.abs(x - X) + Math.abs(y - Y) < .1) for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) { c.moveTo((X + a) * k, W - (Y + b) * k); c.lineTo((x + a) * k, W - (y + b) * k); }
          pen = v; X = x; Y = y;
        } }
      c.stroke();
    }
    $("cutv").textContent = `open length ${Stokes.openLength(G.on, N, st.ang * Math.PI / 180).toFixed(2)}`;
  } else $("cutv").textContent = "";
  fx.getContext("2d").clearRect(0, 0, W, W);
}
/* particles carried by the water */
let P = [];
const vel = (x, y) => { const q = Math.min(N - 1, y * N | 0) * N + Math.min(N - 1, x * N | 0); return G.on[q] ? [dir[0] * G.u1[q] + dir[1] * G.u2[q], dir[0] * G.v1[q] + dir[1] * G.v2[q]] : null; };
function born(p) { for (let k = 0; k < 40; k++) { p.x = Math.random(); p.y = Math.random(); if (vel(p.x, p.y)) break; } p.a = 40 + Math.random() * 160; return p; }
function seedParticles() { P = Array.from({ length: 520 }, () => born({})); }
let last = 0;
function tick(now) {
  requestAnimationFrame(tick);
  if (calm || !P.length || !W || $("results").hidden) return;
  const dt = Math.min(3, (now - last) / 16.7); last = now;
  const c = fx.getContext("2d"), m = st.nine ? 3 : 1, k = W / m, f = .0052 * dt / vmax;
  c.globalCompositeOperation = "destination-out"; c.fillStyle = `rgba(0,0,0,${.07 * dt})`; c.fillRect(0, 0, W, W); c.globalCompositeOperation = "source-over";
  c.strokeStyle = st.fld === "p" ? "rgba(16,30,66,.75)" : "rgba(255,255,255,.85)"; c.lineWidth = Math.max(1, W / 620 / (m > 1 ? 1.7 : 1)); c.lineCap = "round"; c.beginPath();
  for (const p of P) {
    const v = vel(p.x, p.y);
    if (!v || (p.a -= dt) < 0) { born(p); continue; }
    const w = vel((p.x + .5 * f * v[0] + 1) % 1, (p.y + .5 * f * v[1] + 1) % 1) || v, x = p.x + f * w[0], y = p.y + f * w[1];
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { c.moveTo((p.x + i) * k, W - (p.y + j) * k); c.lineTo((x + i) * k, W - (y + j) * k); }
    p.x = (x + 1) % 1; p.y = (y + 1) % 1;
  }
  c.stroke();
}
requestAnimationFrame(tick);

/* numbers and polar chart */
const along = (K, t) => { const c = Math.cos(t), s = Math.sin(t); return K[0][0] * c * c + (K[0][1] + K[1][0]) * c * s + K[1][1] * s * s; };
function numbers() {
  const K = F.K, ref = Math.max(K[0][0], K[1][1]), th = st.ang * Math.PI / 180, one = st.type === "one";
  $("mat").innerHTML = K.flat().map(v => `<span>${num(v, ref)}</span>`).join("");
  const fl = [K[0][0] * dir[0] + K[0][1] * dir[1], K[1][0] * dir[0] + K[1][1] * dir[1]];
  let turn = (Math.atan2(fl[1], fl[0]) - Math.atan2(dir[1], dir[0])) * 180 / Math.PI; turn = ((turn + 540) % 360) - 180;
  $("small").innerHTML = [["Porosity", F.phi.toFixed(3)], ["Grains", grains.length], ["Irregularity", mod.I.toFixed(3)], ["Flow turned from the push by", (Math.abs(turn) < .05 ? "0" : turn.toFixed(1).replace("-", "−")) + "°"]].map(q => `<span>${q[0]}<b>${q[1]}</b></span>`).join("");
  const cur = [[K, "#fff", 4, "", "Solved, finite elements"], [mod.law, "#e6c894", 2.5, "", one ? "Fitted formula" : "Relation (averages, open length)"], [mod.net, "#ff9d86", 2.5, "7 5", "Pore network model"]].filter(q => q[0]);
  $("th1").textContent = `K at θ = ${st.ang}°`;
  const k0 = along(K, th);
  $("tb").innerHTML = cur.map((q, i) => `<tr><td><i style="border-color:${q[1]};${q[3] ? "border-top-style:dashed" : ""}"></i>${q[4]}</td><td>${num(along(q[0], th), ref)}</td><td>${i ? pct(along(q[0], th), k0) : ""}</td></tr>`).join("");
  $("note").innerHTML = (one ? (mod.law ? "The fitted formula comes from the parametric study with FEniCSx." : "The fitted formula is not shown: it is valid only for R from 0.10 to 0.15 and centres from 0.4 to 0.6.") : "Relation: K(θ) = 0.0098 φ<sup>3.75</sup> / (N (1 − φ) I²) · [1 + T cos 2(θ − θ₀)], fitted on 60 random cells solved with FEniCSx. N: grains, φ: porosity, I: irregularity. T and θ₀ come from the open length along lines of direction θ.") + "<br>Pore network model: a circuit where every gap between two grains is a resistance. Nothing is fitted.";
  const s = $("polar"), w = s.clientWidth || 460, h = s.clientHeight || 300, cx = w / 2, cy = h / 2, R = Math.min(h, w) / 2 - 28;
  s.setAttribute("viewBox", `0 0 ${w} ${h}`);
  let top = 0; for (const q of cur) for (let i = 0; i < 90; i++) top = Math.max(top, along(q[0], i * Math.PI / 90));
  let o = [.5, 1].map(v => `<circle cx="${cx}" cy="${cy}" r="${R * v}" fill="none" stroke="#ffffff40"/>`).join("");
  for (let a = 0; a < 360; a += 45) { const t = a * Math.PI / 180, x = Math.cos(t), y = -Math.sin(t); o += `<line x1="${cx}" y1="${cy}" x2="${cx + R * x}" y2="${cy + R * y}" stroke="#ffffff40"/><text x="${cx + (R + 18) * x}" y="${cy + (R + 14) * y + 5}" text-anchor="middle">${a}°</text>`; }
  for (const q of cur) { let d = ""; for (let i = 0; i < 180; i++) { const t = i * Math.PI / 90, r = Math.max(0, along(q[0], t)) / top * R; d += (i ? "L" : "M") + (cx + r * Math.cos(t)).toFixed(1) + " " + (cy - r * Math.sin(t)).toFixed(1); } o += `<path d="${d}Z" fill="none" stroke="${q[1]}" stroke-width="${q[2]}" stroke-dasharray="${q[3]}"/>`; }
  const r = k0 / top * R; o += `<line x1="${cx}" y1="${cy}" x2="${cx + R * Math.cos(th)}" y2="${cy - R * Math.sin(th)}" stroke="#fff"/><circle cx="${cx + r * Math.cos(th)}" cy="${cy - r * Math.sin(th)}" r="7" fill="#fff" stroke="#1553b0" stroke-width="2"/>`;
  s.innerHTML = o;
}

/* ================= pages and controls ================= */
function show(name) {
  if (name === "results" && !st.solved) name = "model";
  const r = name === "results"; $("model").hidden = r; $("results").hidden = !r; document.body.classList.toggle("res", r);
  $("t-model").toggleAttribute("aria-current", false); $("t-results").toggleAttribute("aria-current", false); $(r ? "t-results" : "t-model").setAttribute("aria-current", "page");
  if (r) { size(); colour(); seedParticles(); paint(); numbers(); } else drawModel();
}
const goto = n => { if (location.hash !== "#" + n) location.hash = n; show(n); scrollTo(0, 0); };
addEventListener("hashchange", () => show(location.hash.slice(1)));
function controls() {
  for (const k of ["R", "xc", "yc", "n", "phi", "irr", "ang"]) { if ($(k).value !== String(st[k])) $(k).value = st[k]; $("o-" + k).textContent = k === "n" ? st.n : k === "ang" ? st.ang + "°" : (+st[k]).toFixed(k === "irr" ? 1 : k === "phi" ? 2 : 3); }
  for (const k of ["type", "meth", "h", "show", "fld"]) document.querySelector(`input[name=${k}][value="${st[k]}"]`).checked = true;
  $("nine").checked = st.nine; $("cut").checked = st.cut; $("f-one").hidden = st.type !== "one"; $("f-rnd").hidden = st.type !== "rnd"; $("c1").classList.toggle("grab", st.type === "one");
  $("see").disabled = $("t-results").disabled = !st.solved; $("see").classList.toggle("run", st.solved); $("run").classList.toggle("run", !st.solved);
}
for (const k of ["R", "xc", "yc", "n", "phi", "irr"]) $(k).addEventListener("input", e => { st[k] = +e.target.value; changed(st.type === "rnd"); });
for (const k of ["type", "meth", "h"]) document.querySelectorAll(`input[name=${k}]`).forEach(r => r.addEventListener("change", () => { st[k] = r.value; changed(); }));
$("new").onclick = () => { st.seed = 1 + Math.floor(Math.random() * 99999); changed(); };
$("see").onclick = $("t-results").onclick = () => goto("results"); $("back").onclick = $("t-model").onclick = () => goto("model");
$("ang").addEventListener("input", e => { st.ang = +e.target.value; controls(); colour(); paint(); numbers(); });
document.querySelectorAll("input[name=fld]").forEach(r => r.addEventListener("change", () => { st.fld = r.value; colour(); paint(); }));
document.querySelectorAll("input[name=show]").forEach(r => r.addEventListener("change", () => { st.show = r.value; drawModel(); }));
$("cut").addEventListener("change", e => { st.cut = e.target.checked; paint(); });
$("nine").addEventListener("change", e => { st.nine = e.target.checked; paint(); });

// drag the grain
let drag = null; const c1 = $("c1"), where = e => { const r = c1.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height]; };
c1.addEventListener("pointerdown", e => { const [x, y] = where(e); if (st.type === "one" && Math.hypot(x - st.xc, y - st.yc) < st.R + .05) { drag = [x - st.xc, y - st.yc]; c1.setPointerCapture(e.pointerId); } });
c1.addEventListener("pointermove", e => { if (!drag) return; const [x, y] = where(e), q = v => clamp(Math.round(v * 200) / 200, .35, .65), a = q(x - drag[0]), b = q(y - drag[1]); if (a !== st.xc || b !== st.yc) { st.xc = a; st.yc = b; changed(); } });
for (const t of ["pointerup", "pointercancel"]) c1.addEventListener(t, () => { drag = null; });

function size() { const w = Math.round(stage.clientWidth * Math.min(2, devicePixelRatio || 1)); if (w && w !== W) { W = w; for (const q of [cv, fx]) q.width = q.height = W; return true; } }
const ro = new ResizeObserver(() => { if ($("results").hidden) drawModel(); else if (F) { if (size()) paint(); numbers(); } });
for (const g of ["c1", "c9", "stage", "polar"]) ro.observe($(g));

const start = d => { if (d && d.type) Object.assign(st, d); const again = st.solved; st.solved = false; controls(); model(); if (again) { solve(); controls(); } show(location.hash.slice(1)); };
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => st);
if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
}
