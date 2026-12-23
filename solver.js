// Stokes flow in a periodic cell, solved in the browser.
// Same method as the FEniCS scripts of the project: triangles, velocity P2 and
// pressure P1, zero velocity on the grains, periodic sides, unit pressure gradient.
// The mesh is made directly on the periodic cell (a point on the right side IS the
// point on the left side), so no constraint is needed afterwards.
// Only library: lib/delaunator.min.js (triangulation).

const Stokes = (() => {
  const TAU = 2 * Math.PI;
  const mod1 = a => { const b = a - Math.floor(a); return b >= 1 - 1e-12 ? 0 : b; };

  /* ---------- random numbers with a seed (same seed = same cell) ---------- */
  function random(seed) {
    let a = (seed * 2654435761) >>> 0;
    const u = () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      uni: (lo, hi) => lo + (hi - lo) * u(),
      normal: (m, s) => m + s * Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(TAU * u())
    };
  }

  /* ---------- grains: closed curves, stored as many points ---------- */
  const polyArea = p => {
    let s = 0;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1];
    return Math.abs(s) / 2;
  };
  const circle = (x, y, r, n = 360) =>
    Array.from({ length: n }, (_, i) => [x + r * Math.cos(TAU * i / n), y + r * Math.sin(TAU * i / n)]);

  function inPoly(p, x, y) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++)
      if ((p[i][1] > y) !== (p[j][1] > y) &&
        x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
    return c;
  }
  const box = p => {
    let a = 9, b = 9, c = -9, d = -9;
    for (const q of p) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); }
    return [a, b, c, d];
  };
  // is the point inside a grain or inside one of its periodic copies?
  function solidTest(grains) {
    const bb = grains.map(box);
    return (x, y) => {
      for (let g = 0; g < grains.length; g++) {
        const b = bb[g];
        for (let i = Math.ceil(b[0] - x); i <= Math.floor(b[2] - x); i++)
          for (let j = Math.ceil(b[1] - y); j <= Math.floor(b[3] - y); j++)
            if (inPoly(grains[g], x + i, y + j)) return true;
      }
      return false;
    };
  }

  /* ---------- the three kinds of cell ---------- */
  function oneInclusion(R, xc, yc) {
    return { grains: [circle(0, 0, 0.25), circle(xc, yc, R)] };
  }

  // irregular grain: r(t) = r0 (1 + sum a_k cos(k t + phase_k)), k = 2..5
  const AMP = [0.16, 0.12, 0.07, 0.04];
  const rad = (g, t) => {
    let s = 1;
    for (let k = 0; k < 4; k++) s += g.a[k] * Math.cos((k + 2) * t + g.ph[k]);
    return g.r0 * s;
  };
  const outline = (g, n = 72) => {
    const p = [];
    for (let i = 0; i < n; i++) { const t = TAU * i / n, r = rad(g, t); p.push([g.x + r * Math.cos(t), g.y + r * Math.sin(t)]); }
    return p;
  };
  const minDist2 = (p, q, sx, sy) => {
    let m = 9;
    for (const a of p) for (const b of q) {
      const dx = a[0] - b[0] - sx, dy = a[1] - b[1] - sy, d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    return m;
  };
  // distance between two grains; "periodic" uses the closest copy
  function apart(g, p, o, gap, periodic) {
    let vx = g.x - o.x, vy = g.y - o.y;
    const sx = periodic ? Math.round(vx) : 0, sy = periodic ? Math.round(vy) : 0;
    vx -= sx; vy -= sy;
    const d = Math.hypot(vx, vy);
    if (d > 1.6 * (g.r0 + o.r0) + gap) return true;
    if (d < Math.max(rad(o, Math.atan2(vy, vx)), rad(g, Math.atan2(-vy, -vx)))) return false;
    return minDist2(p, o.p, sx, sy) >= gap * gap;
  }
  // irr = 0 gives circles, irr = 1 the grains of the report
  const newGrain = (rnd, x, y, r0, rmax, irr) => ({
    x, y, r0, rmax, a: AMP.map(v => rnd.uni(-1, 1) * v * irr), ph: AMP.map(() => rnd.uni(0, TAU))
  });

  // growth and small random moves, until the porosity is reached
  function grow(rnd, grains, ok, fixed, target, solidArea) {
    const phi = () => 1 - solidArea - grains.reduce((s, g) => s + g.area, 0);
    const set = g => { g.p = outline(g); g.area = polyArea(g.p); return g; };
    let steps = 0;
    while (phi() > target && steps < 700) {
      steps++;
      for (let i = 0; i < grains.length; i++) {
        if (i >= fixed) {
          const g = grains[i], dph = rnd.normal(0, 0.1);
          const n = set({ ...g, x: g.x + rnd.normal(0, 0.012), y: g.y + rnd.normal(0, 0.012), ph: g.ph.map((v, k) => v + dph * (k + 2)) });
          if (ok(n, i)) grains[i] = n;
        }
        const g = grains[i];
        const n = set({ ...g, r0: Math.min(g.r0 * (1 + Math.abs(rnd.normal(0, 0.02))), g.rmax) });
        if (n.r0 > g.r0 && ok(n, i)) grains[i] = n;
        if (phi() <= target) break;
      }
    }
    return steps;
  }
  const maxRadius = (n, phi) => Math.min(0.24, 1.55 * Math.sqrt((1 - phi) / (Math.PI * n)));

  // method 1: grains repeated with constant steps, then one cell is cut
  function repeatAndCut(seed, n, porosity, irr = 1, gap = 0.03) {
    const rnd = random(seed), side = 0.012, rm = maxRadius(n, porosity), r0 = 0.45 * rm;
    const list = [];
    const ok = (g, i) => {
      const p = g.p;
      for (let j = 0; j < list.length; j++) if (j !== i && !apart(g, p, list[j], gap, true)) return false;
      const b = box(p);
      if (b[2] - b[0] > 1 - gap || b[3] - b[1] > 1 - gap) return false;
      return b.every(v => Math.abs(v - Math.round(v)) >= side);
    };
    const make = (x, y) => { const g = newGrain(rnd, x, y, r0, rnd.uni(0.7, 1) * rm, irr); g.p = outline(g); g.area = polyArea(g.p); return g; };
    list.push(make(0, 0)); list[0].rmax = rm;
    for (let k = 0; list.length < n && k < 12000; k++) { const g = make(rnd.uni(0, 1), rnd.uni(0, 1)); if (ok(g, -1)) list.push(g); }
    grow(rnd, list, ok, 1, porosity, 0);
    return { grains: list.map(g => outline(g, 240)) };
  }

  // method 2: nothing is repeated. Same points and same slopes are chosen on the opposite
  // sides, the pieces on the two sides have different shapes, the inside is random
  const bez = (P, m = 40) => {
    const out = [];
    for (let i = 0; i < m; i++) {
      const s = i / m, r = 1 - s, a = r * r * r, b = 3 * r * r * s, c = 3 * r * s * s, d = s * s * s;
      out.push([a * P[0][0] + b * P[1][0] + c * P[2][0] + d * P[3][0], a * P[0][1] + b * P[1][1] + c * P[2][1] + d * P[3][1]]);
    }
    return out;
  };
  function matchSides(seed, n, porosity, irr = 1, gap = 0.03) {
    const rnd = random(seed + 1000);
    const inside = Math.max(1, n - 5), rm = maxRadius(n, porosity);
    const w0 = Math.min(0.1, 0.72 * rm), deep = () => rnd.uni(0.75, 1.3) * w0;
    const cross = () => {
      const c = { corner: [rnd.uni(0.85, 1.2) * w0, -rnd.uni(0.85, 1.2) * w0], cs: [rnd.uni(-0.35, 0.35), rnd.uni(-0.35, 0.35)], side: [] };
      for (const y0 of [0.36, 0.67]) {
        const y = y0 + rnd.uni(-0.035, 0.035), w = rnd.uni(0.7, 1) * w0;
        c.side.push({ y1: y - w, y2: y + w, m1: rnd.uni(-0.45, 0.45), m2: rnd.uni(-0.45, 0.45) });
      }
      return c;
    };
    const LR = cross(), BT = cross(), border = [];
    // one side grain = piece inside the cell on one side + piece on the opposite side
    const half = (c, sg) => {
      const d = deep(), ym = (c.y1 + c.y2) / 2 + rnd.uni(-0.02, 0.02), k = 0.55 * d;
      return [
        [[0, c.y1], [sg * k, c.y1 + sg * k * c.m1], [sg * d, ym - (ym - c.y1) / 2], [sg * d, ym]],
        [[sg * d, ym], [sg * d, ym + (c.y2 - ym) / 2], [sg * k, c.y2 + sg * k * c.m2], [0, c.y2]]];
    };
    const rev = P => [...P].reverse();
    const full = c => { const a = half(c, 1), b = half(c, -1); return [...bez(a[0]), ...bez(a[1]), ...bez(rev(b[1])), ...bez(rev(b[0]))]; };
    for (const c of LR.side) border.push(full(c));
    for (const c of BT.side) border.push(full(c).map(q => [q[1], q[0]]));
    // corner grain = four quarters
    const quarter = (ex, ey) => {
      const X = BT.corner[ex], mx = BT.cs[ex], Y = LR.corner[ey], my = LR.cs[ey];
      const k1 = rnd.uni(0.4, 0.7) * Y, k2 = rnd.uni(0.4, 0.7) * X;
      return [[X, 0], [X + k1 * mx, k1], [k2, Y + k2 * my], [0, Y]];
    };
    border.push([...bez(quarter(0, 0)), ...bez(rev(quarter(1, 0))), ...bez(quarter(1, 1)), ...bez(rev(quarter(0, 1)))]);
    const solidArea = border.reduce((s, p) => s + polyArea(p), 0);
    // all the copies of the border grains that touch the cell
    const copies = [];
    for (const p of border) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const q = p.filter((_, k) => k % 2 === 0).map(v => [v[0] + i, v[1] + j]), b = box(q);
      if (b[0] < 1 && b[2] > 0 && b[1] < 1 && b[3] > 0) copies.push(q);
    }
    const list = [];
    const ok = (g, i) => {
      const b = box(g.p);
      if (b[0] < gap / 2 || b[1] < gap / 2 || b[2] > 1 - gap / 2 || b[3] > 1 - gap / 2) return false;
      for (const q of copies) if (minDist2(g.p, q, 0, 0) < gap * gap || inPoly(q, g.x, g.y)) return false;
      for (let j = 0; j < list.length; j++) if (j !== i && !apart(g, g.p, list[j], gap, false)) return false;
      return true;
    };
    for (let k = 0; list.length < inside && k < 12000; k++) {
      const g = newGrain(rnd, rnd.uni(0.08, 0.92), rnd.uni(0.08, 0.92), 0.4 * rm, rnd.uni(0.7, 1) * rm, irr);
      g.p = outline(g); g.area = polyArea(g.p);
      if (ok(g, -1)) list.push(g);
    }
    grow(rnd, list, ok, 0, porosity, solidArea);
    return { grains: [...border, ...list.map(g => outline(g, 240))], nBorder: border.length };
  }

  /* ---------- mesh ---------- */
  // the flow uses the mesh of the pores. inGrains = true gives the mesh of the grains
  function mesh(grains, h, inGrains = false) {
    const inside = solidTest(grains), solid = inGrains ? (x, y) => !inside(x, y) : inside;
    const X = [], Y = [], kind = [];                      // kind: 0 inside, 1 on a side, 2 on a grain
    const key = new Map();
    const add = (x, y, k) => {
      x = mod1(Math.abs(x - Math.round(x)) < 1e-9 ? 0 : x); y = mod1(Math.abs(y - Math.round(y)) < 1e-9 ? 0 : y);
      const id = Math.round(x * 1e8) + "_" + Math.round(y * 1e8);
      if (key.has(id)) { const i = key.get(id); kind[i] = Math.max(kind[i], k); return i; }
      key.set(id, X.length); X.push(x); Y.push(y); kind.push(k); return X.length - 1;
    };
    // points on the grains, with a point exactly where a grain crosses a side
    const cutX = [], cutY = [];
    for (const p of grains) {
      const pts = [], cuts = [];
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length], inter = [];
        for (const ax of [0, 1]) {
          const lo = Math.min(a[ax], b[ax]), hi = Math.max(a[ax], b[ax]);
          for (let c = Math.ceil(lo); c <= hi; c++) if (hi > lo && !(b[ax] === c)) {
            const s = (c - a[ax]) / (b[ax] - a[ax]);
            const q = [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])]; q[ax] = c;
            inter.push([s, q]); (ax ? cutX : cutY).push(mod1(q[1 - ax]));
          }
        }
        inter.sort((u, v) => u[0] - v[0]);
        if (!inter.length || inter[0][0] > 1e-9) pts.push(a);
        for (const [, q] of inter) { cuts.push(pts.length); pts.push(q); }
      }
      const m = pts.length, start = cuts.length ? cuts : [0];
      for (let c = 0; c < start.length; c++) {
        const i0 = start[c], i1 = c + 1 < start.length ? start[c + 1] : start[0] + m;
        const L = [0];
        for (let i = i0; i < i1; i++) { const a = pts[i % m], b = pts[(i + 1) % m]; L.push(L[L.length - 1] + Math.hypot(a[0] - b[0], a[1] - b[1])); }
        const tot = L[L.length - 1], nn = Math.max(cuts.length ? 1 : 8, Math.round(tot / (0.9 * h)));
        for (let s = 0, k = 0; s < nn; s++) {
          const t = tot * s / nn; while (L[k + 1] < t) k++;
          const f = (t - L[k]) / (L[k + 1] - L[k] || 1), a = pts[(i0 + k) % m], b = pts[(i0 + k + 1) % m];
          add(a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), 2);
        }
      }
    }
    // points on the two sides x = 0 and y = 0 (the opposite sides are the same points)
    for (const [cuts, put] of [[cutY, s => [0, s]], [cutX, s => [s, 0]]]) {
      const c = [...cuts]; if (!solid(0, 0)) c.push(0);
      if (!c.length) c.push(0);
      c.sort((a, b) => a - b);
      for (let i = 0; i < c.length; i++) {
        const a = c[i], b = i + 1 < c.length ? c[i + 1] : c[0] + 1;
        if (b - a < 1e-9 || solid(...put((a + b) / 2))) continue;
        const nn = Math.max(1, Math.round((b - a) / h));
        for (let k = 0; k <= nn; k++) add(...put(a + (b - a) * k / nn), 1);
      }
    }
    // regular points inside, not too close to the others
    const nb = Math.max(4, Math.floor(1 / h)), grid = Array.from({ length: nb * nb }, () => []);
    for (let i = 0; i < X.length; i++) grid[Math.min(nb - 1, X[i] * nb | 0) + nb * Math.min(nb - 1, Y[i] * nb | 0)].push(i);
    const free = (x, y, d) => {
      const ci = x * nb | 0, cj = y * nb | 0;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++)
        for (const i of grid[(ci + a + nb) % nb + nb * ((cj + b + nb) % nb)]) {
          let dx = X[i] - x, dy = Y[i] - y; dx -= Math.round(dx); dy -= Math.round(dy);
          if (dx * dx + dy * dy < d * d) return false;
        }
      return true;
    };
    const nx = Math.round(1 / h), ny = 2 * Math.round(1 / (2 * h * 0.866)), inner = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = mod1((i + (j % 2 ? 0.75 : 0.25)) / nx), y = (j + 0.5) / ny;
      if (free(x, y, 0.68 * h) && !solid(x, y)) inner.push([x, y]);
    }
    for (const [x, y] of inner) add(x, y, 0);
    const N = X.length;

    // triangulation of the points and of their copies near the sides
    let T;
    const triangulate = () => {
      const px = [], id = [], M = Math.min(0.4, 5 * h);
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let i = 0; i < N; i++) {
        const x = X[i] + a, y = Y[i] + b;
        if (x > -M && x < 1 + M && y > -M && y < 1 + M) { px.push(x, y); id.push(i); }
      }
      const t = new Delaunator(new Float64Array(px)).triangles, tri = [], co = [];
      for (let k = 0; k < t.length; k += 3) {
        const [a, b, c] = [t[k], t[k + 1], t[k + 2]];
        const cx = (px[2 * a] + px[2 * b] + px[2 * c]) / 3, cy = (px[2 * a + 1] + px[2 * b + 1] + px[2 * c + 1]) / 3;
        if (cx < 0 || cx >= 1 || cy < 0 || cy >= 1) continue;
        if (kind[id[a]] === 2 && kind[id[b]] === 2 && kind[id[c]] === 2 && solid(cx, cy)) continue;
        tri.push(id[a], id[b], id[c]);
        co.push(px[2 * a], px[2 * a + 1], px[2 * b], px[2 * b + 1], px[2 * c], px[2 * c + 1]);
      }
      T = { tri: Int32Array.from(tri), co: Float64Array.from(co) };
    };
    // move the inside points to the middle of their neighbours: better triangles
    for (let it = 0; it < 4; it++) {
      triangulate();
      if (it === 3) break;
      const sx = new Float64Array(N), sy = new Float64Array(N), c = new Int32Array(N);
      for (let k = 0; k < T.tri.length; k += 3) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) {
        const i = T.tri[k + a];
        sx[i] += T.co[2 * (k + b)] - T.co[2 * (k + a)]; sy[i] += T.co[2 * (k + b) + 1] - T.co[2 * (k + a) + 1]; c[i]++;
      }
      for (let i = 0; i < N; i++) if (kind[i] === 0 && c[i]) { X[i] = mod1(X[i] + sx[i] / c[i]); Y[i] = mod1(Y[i] + sy[i] / c[i]); }
    }
    return { X: Float64Array.from(X), Y: Float64Array.from(Y), kind, N, tri: T.tri, co: T.co, nt: T.tri.length / 3 };
  }

  /* ---------- sparse Cholesky A = L L' ---------- */
  // ordering: cut the cell in two halves again and again, the cut goes last
  function ordering(n, ptr, adj, x, y) {
    const order = new Int32Array(n), mark = new Int8Array(n);
    let end = n;
    const rec = (list, axis) => {
      if (list.length <= 24) { for (const i of list) order[--end] = i; return; }
      const c = axis ? y : x, vals = Float64Array.from(list, i => c[i]).sort(), med = vals[vals.length >> 1];
      const A = [], B = [];
      for (const i of list) { if (c[i] < med) { A.push(i); mark[i] = 1; } else { B.push(i); mark[i] = 2; } }
      if (!A.length || !B.length) { for (const i of list) { order[--end] = i; mark[i] = 0; } return; }
      const S = [], A2 = [];
      for (const i of A) {
        let cut = false;
        for (let p = ptr[i]; p < ptr[i + 1]; p++) if (mark[adj[p]] === 2) { cut = true; break; }
        (cut ? S : A2).push(i);
      }
      for (const i of list) mark[i] = 0;
      for (const i of S) order[--end] = i;
      if (B.length) rec(B, 1 - axis);
      if (A2.length) rec(A2, 1 - axis);
    };
    rec(Array.from({ length: n }, (_, i) => i), 0);
    return order;
  }
  function cholesky(n, ptr, adj, val, order) {
    const inv = new Int32Array(n);
    for (let k = 0; k < n; k++) inv[order[k]] = k;
    const parent = new Int32Array(n).fill(-1), anc = new Int32Array(n).fill(-1);
    for (let k = 0; k < n; k++) {
      const i0 = order[k];
      for (let p = ptr[i0]; p < ptr[i0 + 1]; p++) {
        let i = inv[adj[p]];
        while (i !== -1 && i < k) { const nx = anc[i]; anc[i] = k; if (nx === -1) parent[i] = k; i = nx; }
      }
    }
    const flag = new Int32Array(n).fill(-1), stack = new Int32Array(n), count = new Int32Array(n).fill(1);
    const reach = (k, cb) => {
      let top = n; flag[k] = k; const i0 = order[k];
      for (let p = ptr[i0]; p < ptr[i0 + 1]; p++) {
        let i = inv[adj[p]]; if (i > k) continue;
        if (cb) cb(i, val[p]);
        let len = 0;
        for (; flag[i] !== k; i = parent[i]) { stack[len++] = i; flag[i] = k; }
        while (len > 0) stack[--top] = stack[--len];
      }
      return top;
    };
    for (let k = 0; k < n; k++) { const top = reach(k); for (let t = top; t < n; t++) count[stack[t]]++; }
    const Lp = new Int32Array(n + 1);
    for (let k = 0; k < n; k++) Lp[k + 1] = Lp[k] + count[k];
    const Li = new Int32Array(Lp[n]), Lx = new Float64Array(Lp[n]), c = Lp.slice(0, n), w = new Float64Array(n);
    flag.fill(-1);
    for (let k = 0; k < n; k++) {
      const top = reach(k, (i, v) => { w[i] += v; });
      let d = w[k]; w[k] = 0;
      for (let t = top; t < n; t++) {
        const i = stack[t], l = w[i] / Lx[Lp[i]]; w[i] = 0;
        const e = c[i];
        for (let p = Lp[i] + 1; p < e; p++) w[Li[p]] -= Lx[p] * l;
        d -= l * l; Li[e] = k; Lx[e] = l; c[i]++;
      }
      if (!(d > 0)) throw new Error("factorisation failed");
      const e = c[k]++; Li[e] = k; Lx[e] = Math.sqrt(d);
    }
    const z = new Float64Array(n);
    const solve = (b, out) => {
      for (let k = 0; k < n; k++) z[k] = b[order[k]];
      for (let k = 0; k < n; k++) { const v = (z[k] /= Lx[Lp[k]]); if (v !== 0) for (let p = Lp[k] + 1, e = Lp[k + 1]; p < e; p++) z[Li[p]] -= Lx[p] * v; }
      for (let k = n - 1; k >= 0; k--) { let v = z[k]; for (let p = Lp[k] + 1, e = Lp[k + 1]; p < e; p++) v -= Lx[p] * z[Li[p]]; z[k] = v / Lx[Lp[k]]; }
      for (let k = 0; k < n; k++) out[order[k]] = z[k];
    };
    return { solve, nnz: Lp[n] };
  }

  /* ---------- finite elements ---------- */
  function solve(m, tol = 1e-7) {
    const { N, nt, tri, co } = m;
    // middle points of the edges
    const edge = new Map(), mid = new Int32Array(3 * nt), use = [], ends = [], ex = [], ey = [];
    for (let k = 0; k < nt; k++) for (let e = 0; e < 3; e++) {
      const a = tri[3 * k + (e + 1) % 3], b = tri[3 * k + (e + 2) % 3], id = a < b ? a * N + b : b * N + a;
      let i = edge.get(id);
      if (i === undefined) {
        i = use.length; edge.set(id, i); use.push(0); ends.push([a, b]);
        const p = 2 * (3 * k + (e + 1) % 3), q = 2 * (3 * k + (e + 2) % 3);
        ex.push(mod1((co[p] + co[q]) / 2)); ey.push(mod1((co[p + 1] + co[q + 1]) / 2));
      }
      use[i]++; mid[3 * k + e] = N + i;
    }
    const n2 = N + use.length, wall = new Uint8Array(n2);
    let S = 0;
    for (let i = 0; i < N; i++) if (m.kind[i] === 2) wall[i] = 1;
    for (let i = 0; i < use.length; i++) if (use[i] === 1) {
      wall[N + i] = 1;
      const [a, b] = ends[i];
      if (m.kind[a] !== 2 || m.kind[b] !== 2) throw new Error("mesh not closed");
      let dx = m.X[a] - m.X[b], dy = m.Y[a] - m.Y[b]; dx -= Math.round(dx); dy -= Math.round(dy);
      S += Math.hypot(dx, dy);
    }
    const num = new Int32Array(n2).fill(-1); let n = 0;
    for (let i = 0; i < n2; i++) if (!wall[i]) num[i] = n++;

    // element matrices. Gradients of P2 at the 3 middle points (exact quadrature)
    const Q = [[0, .5, .5], [.5, 0, .5], [.5, .5, 0]];
    const rows = Array.from({ length: n }, () => new Map());
    const bi = [], bj = [], bx = [], by = [], F = new Float64Array(n), Mp = new Float64Array(N);
    let vol = 0;
    const gx = new Float64Array(6), gy = new Float64Array(6), Ke = new Float64Array(36), Bx = new Float64Array(18), By = new Float64Array(18);
    for (let k = 0; k < nt; k++) {
      const c = 6 * k, x1 = co[c], y1 = co[c + 1], x2 = co[c + 2], y2 = co[c + 3], x3 = co[c + 4], y3 = co[c + 5];
      const D = (x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1), ar = Math.abs(D) / 2; vol += ar;
      const lx = [(y2 - y3) / D, (y3 - y1) / D, (y1 - y2) / D], ly = [(x3 - x2) / D, (x1 - x3) / D, (x2 - x1) / D];
      Ke.fill(0); Bx.fill(0); By.fill(0);
      for (const L of Q) {
        for (let a = 0; a < 3; a++) {
          const b = (a + 1) % 3, d = (a + 2) % 3;
          gx[a] = (4 * L[a] - 1) * lx[a]; gy[a] = (4 * L[a] - 1) * ly[a];
          gx[3 + a] = 4 * (L[b] * lx[d] + L[d] * lx[b]); gy[3 + a] = 4 * (L[b] * ly[d] + L[d] * ly[b]);
        }
        const wq = ar / 3;
        for (let a = 0; a < 6; a++) {
          for (let b = 0; b < 6; b++) Ke[6 * a + b] += wq * (gx[a] * gx[b] + gy[a] * gy[b]);
          for (let q = 0; q < 3; q++) { Bx[3 * a + q] += wq * L[q] * gx[a]; By[3 * a + q] += wq * L[q] * gy[a]; }
        }
      }
      const id = [tri[3 * k], tri[3 * k + 1], tri[3 * k + 2], mid[3 * k], mid[3 * k + 1], mid[3 * k + 2]];
      for (let q = 0; q < 3; q++) Mp[id[q]] += ar / 3;
      for (let a = 0; a < 6; a++) {
        const i = num[id[a]]; if (i < 0) continue;
        if (a > 2) F[i] += ar / 3;
        const r = rows[i];
        for (let b = 0; b < 6; b++) { const j = num[id[b]]; if (j >= 0) r.set(j, (r.get(j) || 0) + Ke[6 * a + b]); }
        for (let q = 0; q < 3; q++) { bi.push(i); bj.push(id[q]); bx.push(Bx[3 * a + q]); by.push(By[3 * a + q]); }
      }
    }
    const ptr = new Int32Array(n + 1); for (let i = 0; i < n; i++) ptr[i + 1] = ptr[i] + rows[i].size;
    const adj = new Int32Array(ptr[n]), val = new Float64Array(ptr[n]);
    for (let i = 0; i < n; i++) { let p = ptr[i]; for (const [j, v] of rows[i]) { adj[p] = j; val[p++] = v; } }
    const px = new Float64Array(n), py = new Float64Array(n);
    for (let i = 0; i < n2; i++) if (num[i] >= 0) { px[num[i]] = i < N ? m.X[i] : ex[i - N]; py[num[i]] = i < N ? m.Y[i] : ey[i - N]; }
    const L = cholesky(n, ptr, adj, val, ordering(n, ptr, adj, px, py));

    // pressure equation  B A^-1 B' p = B A^-1 f, conjugate gradient
    const BI = Int32Array.from(bi), BJ = Int32Array.from(bj), BX = Float64Array.from(bx), BY = Float64Array.from(by), nz = BI.length;
    const tx = new Float64Array(n), ty = new Float64Array(n), wx = new Float64Array(n), wy = new Float64Array(n);
    const Bt = p => { tx.fill(0); ty.fill(0); for (let k = 0; k < nz; k++) { const v = p[BJ[k]]; tx[BI[k]] += BX[k] * v; ty[BI[k]] += BY[k] * v; } };
    const div = (ux, uy, out) => { out.fill(0); for (let k = 0; k < nz; k++) out[BJ[k]] += BX[k] * ux[BI[k]] + BY[k] * uy[BI[k]]; };
    const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
    let its = 0;
    const run = dir => {
      const p = new Float64Array(N), r = new Float64Array(N), z = new Float64Array(N), Ap = new Float64Array(N), zero = new Float64Array(n);
      L.solve(F, wx); if (dir) div(zero, wx, r); else div(wx, zero, r);
      const prec = () => { let s = 0; for (let i = 0; i < N; i++) { z[i] = Mp[i] ? r[i] / Mp[i] : 0; s += z[i] * Mp[i]; } s /= vol; for (let i = 0; i < N; i++) if (Mp[i]) z[i] -= s; };
      prec(); const d = z.slice(); let rz = dot(r, z); const r0 = rz;
      for (let k = 0; k < 1500 && rz > tol * tol * r0; k++) {
        Bt(d); L.solve(tx, wx); L.solve(ty, wy); div(wx, wy, Ap);
        const al = rz / dot(d, Ap);
        for (let i = 0; i < N; i++) { p[i] += al * d[i]; r[i] -= al * Ap[i]; }
        prec(); const rn = dot(r, z), be = rn / rz; rz = rn; its++;
        for (let i = 0; i < N; i++) d[i] = z[i] + be * d[i];
      }
      Bt(p);
      const f1 = new Float64Array(n), f2 = new Float64Array(n);
      for (let i = 0; i < n; i++) { f1[i] = (dir ? 0 : F[i]) - tx[i]; f2[i] = (dir ? F[i] : 0) - ty[i]; }
      const ux = new Float64Array(n), uy = new Float64Array(n);
      L.solve(f1, ux); L.solve(f2, uy);
      const U = new Float64Array(n2), V = new Float64Array(n2);
      for (let i = 0; i < n2; i++) if (num[i] >= 0) { U[i] = ux[num[i]]; V[i] = uy[num[i]]; }
      return { U, V, p: p.map(v => -v), mean: [dot(F, ux), dot(F, uy)] };
    };
    const s1 = run(0), s2 = run(1);
    return {
      u: [s1, s2], mid, phi: vol, S, its, unknowns: 2 * n + N,
      K: [[s1.mean[0], s2.mean[0]], [s1.mean[1], s2.mean[1]]]
    };
  }

  /* ---------- hand model of task 2: gaps between the grains as resistances ---------- */
  function handModel(R, xc, yc) {
    const Rg = 0.25, cond = (g, R1, R2) => Math.pow(g, 2.5) / (4.5 * Math.PI * Math.sqrt(2 / (1 / R1 + 1 / R2)));
    const c = [[0, 0], [1, 0], [0, 1], [1, 1]].map(q => cond(Math.hypot(xc - q[0], yc - q[1]) - Rg - R, Rg, R));
    const G = cond(0.5, Rg, Rg);
    // pores: 0 left, 1 right, 2 bottom, 3 top. last two links cross the sides
    const links = [[0, 2, c[0], 0, 0], [0, 3, c[2], 0, 0], [1, 2, c[1], 0, 0], [1, 3, c[3], 0, 0], [1, 0, G, 1, 0], [3, 2, G, 0, 1]];
    const M = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0, 0]);
    for (const [i, j, k, s1, s2] of links) {
      M[i][i] += k; M[j][j] += k; M[i][j] -= k; M[j][i] -= k;
      M[i][4] -= k * s1; M[j][4] += k * s1; M[i][5] -= k * s2; M[j][5] += k * s2;
    }
    const A = M.slice(1).map(r => r.slice(1));
    for (let i = 0; i < 3; i++) for (let r = 0; r < 3; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let q = i; q < 5; q++) A[r][q] -= f * A[i][q]; }
    const P = [[0, 0], ...A.map((r, i) => [r[3] / r[i], r[4] / r[i]])];
    const K = [[0, 0], [0, 0]];
    for (let a = 0; a < 2; a++) { const [i, j, k, s1, s2] = links[4 + a]; for (let e = 0; e < 2; e++) K[a][e] = k * (P[i][e] - P[j][e] + (e ? s2 : s1)); }
    return K;
  }
  // fitted formula of task 2
  const fit = (R, x, y) => {
    const r = R - 0.125, a = x - 0.5, b = y - 0.5, f = (a, b) => 0.00782 - 0.0555 * r + 0.0705 * r * r - 0.0877 * a * a + 0.0974 * b * b;
    return [[f(a, b), 0.0787 * a * b], [0.0787 * a * b, f(b, a)]];
  };

  /* ---------- shape numbers of a cell ---------- */
  // irregularity of a grain = perimeter / perimeter of the circle with the same area (1 for a circle)
  function shape(grains) {
    let A = 0, P = 0, sq = 0;
    const irr = grains.map(p => {
      let l = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) l += Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]);
      const a = polyArea(p); A += a; P += l; sq += Math.sqrt(a);
      return l / (2 * Math.sqrt(Math.PI * a));
    });
    const n = grains.length;
    return { n, solid: A, perimeter: P, irr, I: irr.reduce((s, v) => s + v, 0) / n, D: sq * sq / (n * A) };
  }

  /* ---------- pore network: hand model of task 2 for any cell ---------- */
  // pores = triangles between the centres of the grains, resistances = gaps between two grains
  function network(grains) {
    const n = grains.length, c = grains.map((p, i) => { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length + 1e-4 * Math.sin(7 * i + 1), y / p.length + 1e-4 * Math.cos(5 * i + 2)]; });   // very small shift: no ties in the triangulation
    const thin = grains.map(p => p.filter((_, i) => i % Math.max(1, p.length >> 6) === 0)), re = grains.map(p => Math.sqrt(polyArea(p) / Math.PI));
    const pts = [], id = [];
    for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) for (let i = 0; i < n; i++) { pts.push(mod1(c[i][0]) + a, mod1(c[i][1]) + b); id.push([i, a + mod1(c[i][0]) - c[i][0], b + mod1(c[i][1]) - c[i][1]]); }
    const D = new Delaunator(new Float64Array(pts)), T = D.triangles, H = D.halfedges, key = new Map(), pore = [];
    const cen = t => [0, 1].map(k => (pts[2 * T[3 * t] + k] + pts[2 * T[3 * t + 1] + k] + pts[2 * T[3 * t + 2] + k]) / 3);
    const name = q => Math.round(mod1(q[0]) * 1e6) % 1e6 + "_" + Math.round(mod1(q[1]) * 1e6) % 1e6;
    for (let t = 0; t < T.length / 3; t++) { const q = cen(t); if (q[0] >= 0 && q[0] < 1 && q[1] >= 0 && q[1] < 1) { key.set(name(q), pore.length); pore.push(t); } }
    const m = pore.length, links = [], gaps = [];
    pore.forEach((t, i) => {
      for (let e = 0; e < 3; e++) {
        const o = H[3 * t + e]; if (o < 0) continue;
        const u = o / 3 | 0, j = key.get(name(cen(u))); if (j === undefined) continue;
        const [p, px, py] = id[T[3 * t + e]], [q, qx, qy] = id[T[3 * t + (e + 1) % 3]];
        const g = Math.sqrt(minDist2(thin[p], thin[q], qx - px, qy - py)), R = 1 / (1 / re[p] + 1 / re[q]);
        const X = cen(t), Y = cen(u);
        links.push([i, j, Math.pow(g, 2.5) / (4.5 * Math.PI * Math.sqrt(2 * R)), Y[0] - X[0], Y[1] - X[1]]); gaps.push(g);
      }
    });
    // every gap appears twice (once from each side), so half of the sums
    const A = Array.from({ length: m }, () => new Float64Array(m + 2));
    for (const [i, j, k, dx, dy] of links) { A[i][i] += k; A[i][j] -= k; A[i][m] -= k * dx; A[i][m + 1] -= k * dy; }
    A[0].fill(0); A[0][0] = 1;
    for (let i = 0; i < m; i++) {
      let b = i; for (let r = i + 1; r < m; r++) if (Math.abs(A[r][i]) > Math.abs(A[b][i])) b = r;
      [A[i], A[b]] = [A[b], A[i]];
      for (let r = i + 1; r < m; r++) { const f = A[r][i] / A[i][i]; if (f) for (let q = i; q < m + 2; q++) A[r][q] -= f * A[i][q]; }
    }
    const P = [new Float64Array(m), new Float64Array(m)];
    for (let i = m - 1; i >= 0; i--) for (const e of [0, 1]) { let v = A[i][m + e]; for (let q = i + 1; q < m; q++) v -= A[i][q] * P[e][q]; P[e][i] = v / A[i][i]; }
    const K = [[0, 0], [0, 0]];
    for (const [i, j, k, dx, dy] of links) for (const e of [0, 1]) { const f = .5 * k * (P[e][i] - P[e][j] + (e ? dy : dx)); K[0][e] += f * dx; K[1][e] += f * dy; }
    return { K, gap: gaps.reduce((s, v) => s + v, 0) / gaps.length };
  }

  /* ---------- lines of direction theta (relation_theta.py) ---------- */
  // fluid: N x N values, 1 in the fluid. The lines go from one side to the opposite one, at
  // constant interval delta, and an open part that reaches a side continues in the next cell.
  // Gives the open length sum(l^2)/sum(l): mean length of the open part around a point
  function openLength(fluid, N, theta, delta = 0.01, longest = 3) {
    const c = Math.cos(theta), s = Math.sin(theta), side = Math.max(Math.abs(c), Math.abs(s)), flat = Math.abs(c) >= Math.abs(s);
    const n = Math.max(1, Math.round(side / delta)), k = Math.round(N / side), end = k + Math.round(longest * N);
    let l1 = 0, l2 = 0;
    for (let i = 0; i < n; i++) {
      const q = (i + 0.5) / n; let run = -1, before = -1, seen = false;
      for (let j = 0; j < end; j++) {
        if (j >= k && run < 0 && seen) break;
        const x = (flat ? 0 : q) + (j + .5) / N * c, y = (flat ? q : 0) + (j + .5) / N * s;
        const v = fluid[Math.min(N - 1, (y - Math.floor(y)) * N | 0) * N + Math.min(N - 1, (x - Math.floor(x)) * N | 0)];
        if (!v) { seen = true; if (run >= 0) { const l = (j - run) / N; l1 += l; l2 += l * l; run = -1; } }
        else if (before === 0 && j <= k) run = j;
        before = v;
      }
      if (run >= 0 || !seen) { l1 += longest; l2 += longest * longest; }
    }
    return l2 / l1;
  }
  // direction part of the relation: K(theta) = mean K (1 + p cos 2 theta + q sin 2 theta)
  function direction(fluid, N) {
    let m = 0, a = 0, b = 0;
    for (let i = 0; i < 18; i++) { const t = i * Math.PI / 18, r = openLength(fluid, N, t); m += r / 18; a += r * Math.cos(2 * t) / 9; b += r * Math.sin(2 * t) / 9; }
    a /= m; b /= m; const r = Math.hypot(a, b), f = r ? Math.tanh(2.63 * r) / r : 0;
    return { p: f * a, q: f * b };
  }

  return { openLength, direction, shape, network, oneInclusion, repeatAndCut, matchSides, mesh, solve, handModel, fit, solidTest, polyArea };
})();
if (typeof module !== "undefined") module.exports = Stokes;
