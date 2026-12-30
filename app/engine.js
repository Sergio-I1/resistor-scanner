// The band reader. Pure math, no camera and no screen code, so it can be tested on photos.
// read(image) takes {data: RGBA bytes, width, height} and returns what it found.

export const COLORS = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white', 'gold', 'silver'];
const DIGIT = { black: 0, brown: 1, red: 2, orange: 3, yellow: 4, green: 5, blue: 6, violet: 7, grey: 8, white: 9 };
const MULT = { black: 1, brown: 10, red: 100, orange: 1e3, yellow: 1e4, green: 1e5, blue: 1e6, violet: 1e7, grey: 1e8, white: 1e9, gold: 0.1, silver: 0.01 };
const TOL = { brown: 1, red: 2, green: 0.5, blue: 0.25, violet: 0.1, grey: 0.05, gold: 5, silver: 10 };
const TEMPCO = { black: 250, brown: 100, red: 50, orange: 15, yellow: 25, green: 20, blue: 10, violet: 5, grey: 1 };

export const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
export const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];
export const E96 = [100, 102, 105, 107, 110, 113, 115, 118, 121, 124, 127, 130, 133, 137, 140, 143, 147, 150, 154, 158, 162, 165, 169, 174, 178, 182, 187, 191, 196, 200, 205, 210, 215, 221, 226, 232, 237, 243, 249, 255, 261, 267, 274, 280, 287, 294, 301, 309, 316, 324, 332, 340, 348, 357, 365, 374, 383, 392, 402, 412, 422, 432, 442, 453, 464, 475, 487, 499, 511, 523, 536, 549, 562, 576, 590, 604, 619, 634, 649, 665, 681, 698, 715, 732, 750, 768, 787, 806, 825, 845, 866, 887, 909, 931, 953, 976];
const S12 = new Set(E12), S24 = new Set(E24), S96 = new Set(E96), S24x = new Set(E24.map(v => v * 10));

/* ---------- value math (also used by the hand calculator) ---------- */
export function decode(bands) {
  const n = bands.length;
  if (n < 3 || n > 6) return null;
  const nd = n >= 5 ? 3 : 2;
  let sig = 0;
  for (let i = 0; i < nd; i++) { const d = DIGIT[bands[i]]; if (d === undefined) return null; sig = sig * 10 + d; }
  const m = MULT[bands[nd]]; if (m === undefined) return null;
  let tol = 20, tc = null;
  if (n >= 4) { tol = TOL[bands[nd + 1]]; if (tol === undefined) return null; }
  if (n === 6) { tc = TEMPCO[bands[5]]; if (tc === undefined) return null; }
  return { ohms: +(sig * m).toPrecision(6), tolerance: tol, tempco: tc, digits: sig, count: n };
}
export function formatOhms(v) {
  if (v == null || !isFinite(v)) return '';
  const f = x => String(+x.toPrecision(4));
  if (v >= 1e9) return f(v / 1e9) + ' GΩ';
  if (v >= 1e6) return f(v / 1e6) + ' MΩ';
  if (v >= 1e3) return f(v / 1e3) + ' kΩ';
  return f(v) + ' Ω';
}
// Colors for a value, for the "type a value" tool.
export function bandsFor(ohms, count = 4, tolColor = count >= 5 ? 'brown' : 'gold') {
  if (!(ohms > 0)) return null;
  const nd = count >= 5 ? 3 : 2;
  let exp = Math.floor(Math.log10(ohms)) - (nd - 1);
  let sig = Math.round(ohms / Math.pow(10, exp));
  if (sig >= Math.pow(10, nd)) { sig /= 10; exp++; }
  const multColor = exp === -1 ? 'gold' : exp === -2 ? 'silver' : COLORS[exp];
  if (!multColor || exp > 9 || exp < -2) return null;
  const ds = String(sig).padStart(nd, '0').split('').map(d => COLORS[+d]);
  const out = [...ds, multColor];
  if (count >= 4) out.push(tolColor);
  if (count === 6) out.push('brown');
  return out;
}

/* ---------- color ---------- */
const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
const fl = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
export function lin2lab(r, g, b) {
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, y = 0.2126 * r + 0.7152 * g + 0.0722 * b, z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const fx = fl(x), fy = fl(y), fz = fl(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
export const rgb2lab = (r, g, b) => lin2lab(LIN[r], LIN[g], LIN[b]);

// Shrinks the picture so the long side is about `side` pixels, and keeps linear color.
function shrink(img, side) {
  const k = Math.max(1, Math.round(Math.max(img.width, img.height) / side));
  const w = Math.floor(img.width / k), h = Math.floor(img.height / k), n = w * h;
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
  const d = img.data, W = img.width, kk = k * k;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < k; j++) { let p = ((y * k + j) * W + x * k) * 4; for (let i = 0; i < k; i++, p += 4) { r += LIN[d[p]]; g += LIN[d[p + 1]]; b += LIN[d[p + 2]]; } }
    const q = y * w + x; R[q] = r / kk; G[q] = g / kk; B[q] = b / kk;
  }
  const L = new Float32Array(n), A = new Float32Array(n), Bb = new Float32Array(n);
  for (let q = 0; q < n; q++) { const l = lin2lab(R[q], G[q], B[q]); L[q] = l[0]; A[q] = l[1]; Bb[q] = l[2]; }
  return { w, h, R, G, B, L, A, Bb };
}
const median = a => { const s = Float32Array.from(a).sort(); return s.length ? s[s.length >> 1] : 0; };

/* ---------- step 1: find the resistor body ---------- */
function largest(mask, w, h) {
  const lab = new Int32Array(w * h), stack = new Int32Array(w * h); let best = 0, bestN = 0, id = 0;
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || lab[s]) continue;
    id++; let top = 0, n = 0; stack[top++] = s; lab[s] = id;
    while (top) {
      const p = stack[--top]; n++; const x = p % w;
      if (x > 0 && mask[p - 1] && !lab[p - 1]) { lab[p - 1] = id; stack[top++] = p - 1; }
      if (x < w - 1 && mask[p + 1] && !lab[p + 1]) { lab[p + 1] = id; stack[top++] = p + 1; }
      if (p >= w && mask[p - w] && !lab[p - w]) { lab[p - w] = id; stack[top++] = p - w; }
      if (p < w * (h - 1) && mask[p + w] && !lab[p + w]) { lab[p + w] = id; stack[top++] = p + w; }
    }
    if (n > bestN) { bestN = n; best = id; }
  }
  const out = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) out[i] = lab[i] === best && best ? 1 : 0;
  return { mask: out, n: bestN };
}
// grows (on=1) or shrinks (on=0) a shape by r pixels
function grow(mask, w, h, r, on) {
  const n = w * h, D = new Int32Array(n);
  for (let q = 0; q < n; q++) D[q] = (mask[q] === on) ? 0 : 1e6;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = y * w + x; let v = D[q]; if (x > 0 && D[q - 1] + 1 < v) v = D[q - 1] + 1; if (y > 0 && D[q - w] + 1 < v) v = D[q - w] + 1; D[q] = v; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const q = y * w + x; let v = D[q]; if (x < w - 1 && D[q + 1] + 1 < v) v = D[q + 1] + 1; if (y < h - 1 && D[q + w] + 1 < v) v = D[q + w] + 1; D[q] = v; }
  const out = new Uint8Array(n);
  for (let q = 0; q < n; q++) out[q] = D[q] <= r ? on : 1 - on;
  return out;
}
function findBody(im) {
  const { w, h, L, A, Bb } = im, n = w * h, ring = Math.max(2, Math.round(Math.min(w, h) * 0.06));
  const bl = [], ba = [], bb = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < ring || y < ring || x >= w - ring || y >= h - ring) { const q = y * w + x; bl.push(L[q]); ba.push(A[q]); bb.push(Bb[q]); }
  const bg = [median(bl), median(ba), median(bb)];
  const sp = median(bl.map((l, i) => Math.hypot((l - bg[0]) * 0.7, ba[i] - bg[1], bb[i] - bg[2])));
  const thr = Math.max(11, 3 * sp + 6), mask = new Uint8Array(n);
  for (let q = 0; q < n; q++) mask[q] = Math.hypot((L[q] - bg[0]) * 0.7, A[q] - bg[1], Bb[q] - bg[2]) > thr ? 1 : 0;
  // bands that look like the background cut the body in pieces: close small gaps first
  const rad = Math.max(2, Math.round(Math.max(w, h) * 0.035));
  const closed = grow(grow(mask, w, h, rad, 1), w, h, rad, 0);
  const big = largest(closed, w, h);
  if (sp > 9 || big.n < n * 0.012 || big.n > n * 0.6) return { bg, plain: sp <= 9, found: false };
  // distance to the edge of the shape, so thin wire leads can be dropped
  const D = new Float32Array(n), m = big.mask, INF = 1e6;
  for (let q = 0; q < n; q++) D[q] = m[q] ? INF : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = y * w + x; if (!m[q]) continue; let v = D[q]; if (x > 0) v = Math.min(v, D[q - 1] + 1); else v = 1; if (y > 0) v = Math.min(v, D[q - w] + 1); else v = 1; D[q] = v; }
  let maxD = 0;
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const q = y * w + x; if (!m[q]) continue; let v = D[q]; if (x < w - 1) v = Math.min(v, D[q + 1] + 1); else v = 1; if (y < h - 1) v = Math.min(v, D[q + w] + 1); else v = 1; D[q] = v; if (v > maxD) maxD = v; }
  if (maxD < 3) return { bg, plain: true, found: false };
  const cut = Math.max(1.5, maxD * 0.42), core = new Uint8Array(n);
  for (let q = 0; q < n; q++) core[q] = D[q] > cut ? 1 : 0;
  const c = largest(core, w, h); if (c.n < 6) return { bg, plain: true, found: false };
  let sx = 0, sy = 0; for (let q = 0; q < n; q++) if (c.mask[q]) { sx += q % w; sy += (q / w) | 0; }
  const cx = sx / c.n, cy = sy / c.n; let xx = 0, xy = 0, yy = 0;
  for (let q = 0; q < n; q++) if (c.mask[q]) { const dx = q % w - cx, dy = ((q / w) | 0) - cy; xx += dx * dx; xy += dx * dy; yy += dy * dy; }
  const ang = 0.5 * Math.atan2(2 * xy, xx - yy), ux = Math.cos(ang), uy = Math.sin(ang);
  let t0 = 1e9, t1 = -1e9;
  for (let q = 0; q < n; q++) if (c.mask[q]) { const t = (q % w - cx) * ux + (((q / w) | 0) - cy) * uy; if (t < t0) t0 = t; if (t > t1) t1 = t; }
  t0 -= cut; t1 += cut;
  const len = t1 - t0, half = maxD;
  if (len < 14 || len / (2 * half) < 1.25) return { bg, plain: true, found: false };
  return { bg, plain: true, found: true, cx, cy, ux, uy, t0, t1, half };
}

/* ---------- step 2: one line of color along the body ---------- */
function profile(im, g) {
  const { w, h, R, G, B } = im, n = Math.max(8, Math.round(g.t1 - g.t0)), vx = -g.uy, vy = g.ux;
  const span = Math.max(1, g.half * g.across), cols = [];
  const rs = [], gs = [], bs = [], ys = [];
  for (let i = 0; i < n; i++) {
    const t = g.t0 + (i + 0.5) * (g.t1 - g.t0) / n; rs.length = gs.length = bs.length = ys.length = 0;
    for (let s = -span; s <= span; s += 1) {
      const x = Math.round(g.cx + t * g.ux + s * vx), y = Math.round(g.cy + t * g.uy + s * vy);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const q = y * w + x; rs.push(R[q]); gs.push(G[q]); bs.push(B[q]); ys.push(0.2126 * R[q] + 0.7152 * G[q] + 0.0722 * B[q]);
    }
    if (!ys.length) { cols.push(null); continue; }
    // drop the brightest third (glare) and the darkest tenth (shadow), average the rest
    const order = ys.map((v, k) => k).sort((a, b) => ys[a] - ys[b]);
    const lo = Math.floor(order.length * 0.1), hi = Math.max(lo + 1, Math.ceil(order.length * 0.67));
    let r = 0, gg = 0, b = 0; for (let k = lo; k < hi; k++) { r += rs[order[k]]; gg += gs[order[k]]; b += bs[order[k]]; }
    const m = hi - lo; cols.push([r / m, gg / m, b / m]);
  }
  for (let i = 0; i < n; i++) if (!cols[i]) cols[i] = cols[i - 1] || cols.find(Boolean) || [0, 0, 0];
  return cols;
}

/* ---------- step 3: find the bands on that line ---------- */
const dE = (p, q) => Math.hypot((p[0] - q[0]) * 0.75, p[1] - q[1], p[2] - q[2]);
function bodyColor(labs) {
  // the most common color along the line is the body
  let best = null, bestN = -1;
  for (let i = 0; i < labs.length; i += Math.max(1, labs.length >> 6)) {
    let c = 0; for (const q of labs) if (dE(labs[i], q) < 9) c++;
    if (c > bestN) { bestN = c; best = labs[i]; }
  }
  const acc = [0, 0, 0]; let c = 0;
  for (const q of labs) if (dE(best, q) < 9) { acc[0] += q[0]; acc[1] += q[1]; acc[2] += q[2]; c++; }
  return { lab: acc.map(v => v / c), share: c / labs.length };
}
function findBands(cols, opt) {
  const n = cols.length, labs = cols.map(c => lin2lab(c[0], c[1], c[2]));
  const body = bodyColor(labs), d0 = labs.map(l => dE(l, body.lab));
  // the body gets darker or lighter along its length, so compare each point with the body color near it
  const win = Math.max(4, Math.round(n * 0.13)), local = [];
  for (let i = 0; i < n; i++) {
    const l = [], a = [], b = [];
    for (let j = Math.max(0, i - win); j <= Math.min(n - 1, i + win); j++) if (d0[j] < 13) { l.push(labs[j][0]); a.push(labs[j][1]); b.push(labs[j][2]); }
    local.push(l.length >= 4 ? [median(l), median(a), median(b)] : body.lab);
  }
  const d = labs.map((l, i) => dE(l, local[i]));
  const sm = d.map((v, i) => (d[Math.max(0, i - 1)] + 2 * v + d[Math.min(n - 1, i + 1)]) / 4);
  const calm = Float32Array.from(sm.filter((v, i) => d0[i] < 13)).sort(), noise = calm.length ? calm[Math.floor(calm.length * 0.3)] : 2;
  const thr = Math.max(opt.minContrast, noise * 2.2 + 2);
  // the body runs from the first to the last point that has the body color; outside that is wire or background
  let lo = 0, hi = n - 1;
  const isBody = i => d0[i] < 13 && d0[Math.min(n - 1, i + 1)] < 13 && d0[Math.max(0, i - 1)] < 13;
  while (lo < n - 1 && !isBody(lo)) lo++;
  while (hi > lo && !isBody(hi)) hi--;
  const len = hi - lo + 1, low = Math.max(3.2, thr * 0.45), runs = [];
  // every bump in contrast is a possible band; it reaches out to where the contrast has fallen to under half its peak
  const peaks = [];
  for (let i = lo; i <= hi; i++) if (sm[i] > low && sm[i] >= sm[Math.max(lo, i - 1)] && sm[i] >= sm[Math.min(hi, i + 1)]) peaks.push(i);
  peaks.sort((p, q) => sm[q] - sm[p]);
  const taken = new Uint8Array(n);
  for (const p of peaks) {
    if (taken[p]) continue;
    const stop = Math.max(low, sm[p] * 0.45); let a = p, b = p;
    while (a > lo && !taken[a - 1] && sm[a - 1] > stop && sm[a - 1] <= sm[a] + 1.5) a--;
    while (b < hi && !taken[b + 1] && sm[b + 1] > stop && sm[b + 1] <= sm[b] + 1.5) b++;
    for (let i = a; i <= b; i++) taken[i] = 1;
    runs.push([a, b]);
  }
  runs.sort((p, q) => p[0] - q[0]);
  const bands = [], rest = sm.slice(lo, hi + 1).filter(v => v <= low), floor = rest.length ? median(rest) : 1;
  for (const [a, b] of runs) {
    const width = b - a + 1;
    if (width < Math.max(2, len * 0.012) || width > len * 0.3) continue;
    if (a - lo < Math.max(1, len * opt.edge) || hi - b < Math.max(1, len * opt.edge)) continue;   // stuck to the end: the edge of the body, not a band
    let peak = 0; for (let i = a; i <= b; i++) if (sm[i] > peak) peak = sm[i];
    if (peak < thr && peak < floor * 2.2 + 1.5) continue;       // a faint band must still stand out from the body
    const acc = [0, 0, 0]; let c = 0;
    for (let i = a; i <= b; i++) if (sm[i] >= peak * 0.75) { acc[0] += cols[i][0]; acc[1] += cols[i][1]; acc[2] += cols[i][2]; c++; }
    bands.push({ pos: ((a + b + 1) / 2 - lo) / len, width: width / len, rgb: acc.map(v => v / c), contrast: peak, faint: peak < thr });
  }
  return { bands, body, thr, labs, sm };
}

/* ---------- step 4: name each band's color ---------- */
// Each color as it looks once the body has been balanced to a standard tan (or standard blue).
// [L, a, b, spread]. Filled in from real photos; see tools/learn-colors.mjs.
export let PALETTE = {
  tan: {
    black: [[22, 2, 4, 12]], brown: [[36, 16, 18, 11]], red: [[44, 48, 30, 12]], orange: [[60, 38, 52, 11]], yellow: [[78, 2, 66, 12]],
    green: [[48, -34, 22, 12]], blue: [[38, 2, -38, 13]], violet: [[36, 26, -26, 12]], grey: [[55, 0, 4, 10]], white: [[86, 0, 6, 9]],
    gold: [[58, 8, 34, 9]], silver: [[70, 0, 6, 8]],
  },
  blue: {
    black: [[20, 2, 0, 12]], brown: [[42, 18, 14, 12]], red: [[44, 46, 26, 12]], orange: [[62, 34, 46, 12]], yellow: [[78, 0, 60, 12]],
    green: [[48, -34, 20, 12]], blue: [[32, 8, -44, 10]], violet: [[36, 28, -30, 12]], grey: [[52, 0, -2, 10]], white: [[86, 0, 0, 9]],
    gold: [[58, 8, 30, 10]], silver: [[70, 0, 0, 8]],
  },
};
// Extra looks measured from real photos. Each color keeps its textbook look above and gains the measured one.
export function learn(extra) {
  for (const kind in extra) for (const name in extra[kind]) { const v = extra[kind][name]; PALETTE[kind][name] = [PALETTE[kind][name][0], v.slice(0, 4)]; }
}
// Measured on 250 real photos (tools/learn-colors.mjs).
const LEARNED = {tan: {blue: [28.4, 14, -40.1, 11], grey: [36.4, 2.8, -1.9, 10.2], silver: [71.7, 2.4, 2.1, 11], gold: [68.5, 2.6, 25, 11], brown: [23.8, 10.7, 16.8, 11], green: [37.9, -17.4, 21.4, 11], orange: [47.5, 31.7, 40.7, 9.6], white: [87.3, 3.6, -2.7, 11], red: [42.1, 67.4, 29.4, 7.2], violet: [31.6, 30, -23, 11], yellow: [76.3, -2.4, 54.9, 11], black: [17.3, 1.4, 0.4, 7.9]}, blue: {brown: [28.9, 13.4, 3, 11], black: [7.7, 3, -15.1, 10.4], orange: [62, 19.4, 27.2, 11], red: [24.4, 32.8, 12.4, 9]}};
learn(LEARNED);
const BODY_REF = { tan: [0.60, 0.44, 0.27], blue: [0.16, 0.42, 0.62] };   // linear RGB the body is balanced to
export function bodyKind(lab) { return (lab[2] < -8 || (lab[1] < -6 && lab[2] < 6)) ? 'blue' : 'tan'; }
export function balance(rgb, bodyRgb, kind) {
  const ref = BODY_REF[kind];
  if (kind === 'blue') {   // a strongly colored body cannot fix the white balance, so only fix the brightness
    const y = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], k = y(ref) / Math.max(y(bodyRgb), 1e-4);
    return [rgb[0] * k, rgb[1] * k, rgb[2] * k];
  }
  return [rgb[0] * ref[0] / Math.max(bodyRgb[0], 1e-4), rgb[1] * ref[1] / Math.max(bodyRgb[1], 1e-4), rgb[2] * ref[2] / Math.max(bodyRgb[2], 1e-4)];
}
function nameColor(lab, kind) {
  const pal = PALETTE[kind], out = [];
  for (const name of COLORS) {
    let best = 1e9;
    for (const c of pal[name]) { const z = Math.hypot((lab[0] - c[0]) * 0.8, lab[1] - c[1], lab[2] - c[2]) / c[3]; if (z < best) best = z; }
    out.push({ name, cost: 0.5 * best * best });
  }
  return out.sort((a, b) => a.cost - b.cost);
}

/* ---------- step 5: pick the most sensible reading ---------- */
function prior(bands) {
  const n = bands.length, r = decode(bands); if (!r) return Infinity;
  if (DIGIT[bands[0]] === 0) return Infinity;
  let c = 0; const sig = r.digits;
  if (n <= 4) c += S12.has(sig) ? 0 : S24.has(sig) ? 0.7 : 5;
  else c += S24x.has(sig) ? 0.3 : S96.has(sig) ? 0.5 : 4.5;
  const mult = bands[n >= 5 ? 3 : 2];
  c += ({ gold: 1.0, silver: 1.7, blue: 1.5, violet: 5, grey: 7, white: 7 })[mult] || 0;
  if (n >= 4) { const t = bands[n >= 5 ? 4 : 3]; c += (n === 4 ? { gold: 0, silver: 1.5, brown: 2, red: 2.5 } : { brown: 0, red: 1.5, gold: 1.5, green: 2.5, blue: 3, violet: 3.5, silver: 3 })[t] ?? 4.5; }
  if (n === 6) c += ({ brown: 0, red: 0.3, orange: 1, yellow: 1, blue: 1, violet: 1.5 })[bands[5]] ?? 3;
  return c;
}
function solve(found, kind) {
  const n = found.length; if (n < 3 || n > 6) return [];
  const all = [];
  for (const flip of [false, true]) {
    const seq = flip ? [...found].reverse() : found;
    // the gap before the last band is usually the widest, and the first band sits nearer its end
    const pos = seq.map(b => flip ? 1 - b.pos : b.pos); let geo = 0;
    if (n >= 4) {
      const gaps = pos.slice(1).map((p, i) => p - pos[i]), last = gaps[gaps.length - 1], rest = gaps.slice(0, -1), mx = Math.max(...rest);
      const mean = rest.reduce((s, v) => s + v, 0) / rest.length;
      geo += 2.5 * Math.max(0, (mx - Math.min(...rest)) / mean - 0.35);       // digit bands are evenly spaced
      geo += last > mx * 1.25 ? -0.9 : last < mx * 0.8 ? 0.9 : 0;
      geo += (pos[0] - (1 - pos[n - 1])) * 3;
    }
    const opts = seq.map(b => b.names.slice(0, 3));
    const walk = (i, names, cost) => {
      if (i === n) { const p = prior(names); if (p < Infinity) all.push({ bands: [...names], cost: cost + p + geo, flip }); return; }
      for (const o of opts[i]) { names.push(o.name); walk(i + 1, names, cost + o.cost); names.pop(); }
    };
    walk(0, [], 0);
  }
  all.sort((a, b) => a.cost - b.cost);
  const seen = new Set(), out = [];
  for (const a of all) { const k = a.bands.join(); if (seen.has(k)) continue; seen.add(k); out.push(a); if (out.length >= 4) break; }
  const z = out.reduce((s, a) => s + Math.exp(out[0].cost - a.cost), 0);
  return out.map(a => ({ ...a, ...decode(a.bands), confidence: Math.exp(out[0].cost - a.cost) / z }));
}

/* ---------- the whole thing ---------- */
function attempt(im, g, opt) {
  const cols = profile(im, g), fb = findBands(cols, opt);
  const kind = bodyKind(fb.body.lab), n = cols.length;
  // body color in linear RGB: average of the line pixels that match the body
  const acc = [0, 0, 0]; let c = 0;
  for (let i = 0; i < n; i++) if (dE(fb.labs[i], fb.body.lab) < 9) { acc[0] += cols[i][0]; acc[1] += cols[i][1]; acc[2] += cols[i][2]; c++; }
  const bodyRgb = acc.map(v => v / Math.max(1, c));
  for (const b of fb.bands) { const bal = balance(b.rgb, bodyRgb, kind); b.lab = lin2lab(bal[0], bal[1], bal[2]); b.names = nameColor(b.lab, kind); }
  // Some marks are shadows, not bands. Try leaving out the weaker ones and keep the reading that makes the most sense.
  const cand = [...fb.bands].sort((a, b) => b.contrast - a.contrast).slice(0, 8), thr = fb.thr;
  const sure = cand.filter(b => b.contrast >= thr * 3), maybe = cand.filter(b => b.contrast < thr * 3).slice(0, 6);
  const clear = fb.bands.filter(b => !b.faint);
  let best = null;
  for (let pick = 0; pick < (1 << maybe.length); pick++) {
    const set = [...sure]; let left = 0;
    for (let i = 0; i < maybe.length; i++) if (pick >> i & 1) set.push(maybe[i]); else left += Math.min(2.2, 0.55 * maybe[i].contrast / thr);
    if (set.length < 3 || set.length > 6) continue;
    const bands = set.sort((a, b) => a.pos - b.pos), nb = bands.length;
    const answers = solve(bands, kind); if (!answers.length) continue;
    const ws = bands.map(b => b.width).sort((a, b) => a - b), wm = ws[nb >> 1];
    const thin = bands.filter(b => b.width < wm * 0.5).length;
    const score = -(answers[0].cost / nb + ({ 3: 1.6, 4: 0, 5: 0.15, 6: 0.8 })[nb] + 0.25 * bands.filter(b => b.faint).length + left + 0.7 * thin);
    if (!best || score > best.score) best = { bands, answers, score };
  }
  if (!best) best = { bands: clear, answers: [], score: -99 };
  return { ...best, kind, bodyRgb, bodyShare: fb.body.share, geometry: g };
}
export function read(img, options = {}) {
  const opt = { side: 220, minContrast: 6, edge: 0.03, alsoGuide: true, ...options };
  const im = shrink(img, opt.side), tries = [];
  const body = findBody(im);
  if (body.found) tries.push({ ...body, across: 0.5, how: 'outline' });
  if (!body.found || opt.alsoGuide) {
    // no clean outline: read straight along the guide line through the middle of the picture
    const wide = im.w >= im.h;
    tries.push({ cx: im.w / 2, cy: im.h / 2, ux: wide ? 1 : 0, uy: wide ? 0 : 1, t0: -(wide ? im.w : im.h) / 2, t1: (wide ? im.w : im.h) / 2, half: (wide ? im.h : im.w) / 2, across: opt.guideAcross || 0.45, how: 'guide' });
  }
  let best = null;
  for (const g of tries) { const r = attempt(im, g, opt); r.score -= g.how === 'guide' && body.found ? 0.6 : 0; if (!best || r.score > best.score) best = r; }
  best.scale = Math.max(1, Math.round(Math.max(img.width, img.height) / opt.side));
  best.ok = best.answers.length > 0;
  return best;
}

// For testing only: the line of color the reader saw, and how far each point is from the body color.
export function debugLine(img, options = {}) {
  const opt = { side: 220, minContrast: 6, edge: 0.03, alsoGuide: true, ...options }, im = shrink(img, opt.side), body = findBody(im);
  const wide = im.w >= im.h;
  const g = body.found ? { ...body, across: 0.5 } : { cx: im.w / 2, cy: im.h / 2, ux: wide ? 1 : 0, uy: wide ? 0 : 1, t0: -(wide ? im.w : im.h) / 2, t1: (wide ? im.w : im.h) / 2, half: (wide ? im.h : im.w) / 2, across: 0.45 };
  const cols = profile(im, g), fb = findBands(cols, opt);
  return { cols, sm: fb.sm, thr: fb.thr, body: fb.body, found: body.found, g, im: { w: im.w, h: im.h } };
}
