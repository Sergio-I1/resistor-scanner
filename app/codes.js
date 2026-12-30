// The extra tools in OhmSnap Plus: printed codes on tiny parts, and a few bench calculators. Pure math.
import { E96, E24, E12, formatOhms } from './engine.js';

const EIA_MULT = { Z: 0.001, Y: 0.01, R: 0.01, X: 0.1, S: 0.1, A: 1, B: 10, H: 10, C: 100, D: 1e3, E: 1e4, F: 1e5 };

// The code printed on a surface-mount resistor: 472, 4R7, 4702, 01C ...
export function smdResistor(text) {
  const s = String(text || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!s) return null;
  if (/^0+$/.test(s)) return { ohms: 0, tolerance: null, kind: 'Jumper (0 Ω link)' };
  if (/^\d*R\d*$/.test(s) && s.length >= 2 && s !== 'R') {              // R marks the decimal point
    const v = parseFloat(s.replace('R', '.')); if (!isFinite(v)) return null;
    return { ohms: v, tolerance: s.length >= 4 ? 1 : 5, kind: 'R is the decimal point' };
  }
  if (/^\d{2}[A-Z]$/.test(s)) {                                         // EIA-96: two-digit number plus a letter
    const n = +s.slice(0, 2), m = EIA_MULT[s[2]];
    if (n < 1 || n > 96 || m === undefined) return null;
    return { ohms: +(E96[n - 1] * m).toPrecision(6), tolerance: 1, kind: 'EIA-96 code' };
  }
  if (/^\d{3}$/.test(s)) return { ohms: +s.slice(0, 2) * Math.pow(10, +s[2]), tolerance: 5, kind: '3 digits: two digits, then how many zeros' };
  if (/^\d{4}$/.test(s)) return { ohms: +s.slice(0, 3) * Math.pow(10, +s[3]), tolerance: 1, kind: '4 digits: three digits, then how many zeros' };
  return null;
}

const CAP_TOL = { B: '±0.1 pF', C: '±0.25 pF', D: '±0.5 pF', F: '±1%', G: '±2%', J: '±5%', K: '±10%', M: '±20%', Z: '+80% / −20%' };
export function formatFarads(pf) {
  const f = x => String(+x.toPrecision(4));
  return { pF: f(pf) + ' pF', nF: f(pf / 1e3) + ' nF', uF: f(pf / 1e6) + ' µF', best: pf >= 1e6 ? f(pf / 1e6) + ' µF' : pf >= 1e3 ? f(pf / 1e3) + ' nF' : f(pf) + ' pF' };
}
// The code printed on a small capacitor: 104, 104K, 47, 4n7, 2u2 ...
export function capacitor(text) {
  let s = String(text || '').trim().replace(/\s+/g, '').replace(/μ|µ/g, 'u');
  if (!s) return null;
  let tol = null;
  const unit = s.match(/^(\d*)([pnuPNU])(\d*)$/);
  if (unit && (unit[1] || unit[3])) {                                   // 4n7 = 4.7 nF
    const v = parseFloat((unit[1] || '0') + '.' + (unit[3] || '0')), k = { p: 1, n: 1e3, u: 1e6 }[unit[2].toLowerCase()];
    return { pF: +(v * k).toPrecision(6), tolerance: null, kind: 'The letter is the unit and the decimal point' };
  }
  s = s.toUpperCase();
  const m = s.match(/^([0-9R]+)([BCDFGJKMZ])?$/); if (!m) return null;
  if (m[2]) tol = CAP_TOL[m[2]];
  const d = m[1];
  if (/^\d*R\d*$/.test(d) && d !== 'R') return { pF: parseFloat(d.replace('R', '.')), tolerance: tol, kind: 'R is the decimal point, in pF' };
  if (/^\d{1,2}$/.test(d)) return { pF: +d, tolerance: tol, kind: 'One or two digits: the value in pF' };
  if (/^\d{3}$/.test(d)) {
    const e = +d[2], mult = e === 8 ? 0.01 : e === 9 ? 0.1 : Math.pow(10, e);
    return { pF: +(+d.slice(0, 2) * mult).toPrecision(6), tolerance: tol, kind: '3 digits: two digits, then how many zeros, in pF' };
  }
  return null;
}

// Reads "4.7k", "330", "2M2", "1.5 kΩ" as ohms.
export function parseOhms(text) {
  const s = String(text || '').trim().replace(/Ω|ohms?/gi, '').replace(/\s+/g, '').replace(',', '.');
  const m = s.match(/^(\d*\.?\d*)([rRkKmMgG]?)(\d*)$/); if (!m || (!m[1] && !m[3])) return null;
  const k = { '': 1, r: 1, R: 1, k: 1e3, K: 1e3, m: 1e6, M: 1e6, g: 1e9, G: 1e9 }[m[2]];
  const v = m[3] && m[2] ? parseFloat((m[1] || '0') + '.' + m[3]) : parseFloat(m[1] + (m[3] || ''));
  return isFinite(v) && v >= 0 ? v * k : null;
}
export const series = list => list.reduce((s, v) => s + v, 0);
export const parallel = list => list.some(v => v === 0) ? 0 : 1 / list.reduce((s, v) => s + 1 / v, 0);

// The closest value you can actually buy.
export function nearest(ohms, set = 'E24') {
  if (!(ohms > 0)) return null;
  const base = set === 'E96' ? E96 : (set === 'E12' ? E12 : E24).map(v => v * 10), exp = Math.floor(Math.log10(ohms)) - 2;
  let best = null;
  for (const e of [exp - 1, exp, exp + 1]) for (const b of base) { const v = +(b * Math.pow(10, e)).toPrecision(6); if (!best || Math.abs(Math.log(v / ohms)) < Math.abs(Math.log(best / ohms))) best = v; }
  return { ohms: best, off: (best - ohms) / ohms * 100 };
}
// Resistor for an LED: (supply − LED voltage) / current.
export function ledResistor(supply, vf, mA) {
  if (!(supply > vf) || !(mA > 0) || !(vf >= 0)) return null;
  const exact = (supply - vf) / (mA / 1000), up = [...E24.map(v => v * 10)].flatMap(b => [0.01, 0.1, 1, 10, 100, 1000, 1e4].map(k => +(b * k).toPrecision(6))).filter(v => v >= exact).sort((a, b) => a - b)[0];
  return { exact, use: up, mW: Math.pow(supply - vf, 2) / up * 1000, text: formatOhms(up) };
}
