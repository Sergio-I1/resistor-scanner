// Runs the band reader over real resistor photos and counts how many it gets right.
// The photos are not in this repo. Get them first:
//   git clone https://github.com/nichyjt/ResistorPrediction data/A   (labels are in the file names)
//   git clone https://github.com/tomitomi3/ResistorDataset data/B     (MIT; its camera shows orange as red, so those two count as the same)
// Then: npm i sharp && node tools/photo-test.mjs [-v] [--show name]
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import * as E from '../app/engine.js';

const fix = c => ({ purple: 'violet', gray: 'grey' })[c] || c;
export function cases() {
  const out = [];
  const A = 'data/A/data/raw';
  for (const f of fs.readdirSync(A).sort()) out.push({ set: 'A', file: path.join(A, f), name: f, truth: f.replace(/-\d+\.jpg$/, '').split('-').map(fix) });
  const B = 'data/B/ResistorDataset';
  const val = { '27ohm': ['red', 'violet', 'black', 'gold'], '33ohm': ['orange', 'orange', 'black', 'gold'], '2kohm': ['red', 'black', 'red', 'gold'], '22kohm': ['red', 'red', 'orange', 'gold'], '330kohm': ['orange', 'orange', 'yellow', 'gold'] };
  for (const d of fs.readdirSync(B).sort()) for (const f of fs.readdirSync(path.join(B, d)).sort()) out.push({ set: 'B', file: path.join(B, d, f), name: d + '/' + f, truth: val[d] });
  return out;
}
export async function load(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
if (process.argv[1].endsWith('photo-test.mjs')) {
  const args = process.argv.slice(2), show = args.includes('--show') ? args[args.indexOf('--show') + 1] : null;
  const stat = {};
  for (const c of cases()) {
    if (show && !c.name.includes(show)) continue;
    const img = await load(c.file), r = E.read(img, c.set === 'A' ? {} : {});
    const mg = a => c.set === 'B' ? a.map(x => x === 'orange' ? 'red' : x).join() : a.join(); const got = r.answers[0]?.bands || [], ok = mg(got) === mg(c.truth);
    const s = stat[c.set] ||= { n: 0, ok: 0, count: 0, top3: 0, val: 0 }; { const tv = E.decode(c.truth).ohms, gv = r.answers[0]?.ohms; const alt = c.set === 'B' ? E.decode(c.truth.map(x => x === 'orange' ? 'red' : x)).ohms : tv; s.val += gv != null && (Math.abs(gv - tv) < tv * 1e-6 || (c.set === 'B' && E.decode(got.map(x => x === 'orange' ? 'red' : x))?.ohms === alt)); }
    s.n++; s.ok += ok; s.count += r.bands.length === c.truth.length; s.top3 += r.answers.slice(0, 3).some(a => mg(a.bands) === mg(c.truth));
    if (show || args.includes('-v') && !ok) console.log(c.name, r.geometry.how, 'found', r.bands.length, '| got', got.join('-'), '| truth', c.truth.join('-'), ok ? 'OK' : 'x', '\n   ', r.bands.map(b => `${b.pos.toFixed(2)}:${b.names[0].name}/${b.names[1].name}(${b.lab.map(v => v.toFixed(0))})`).join('  '));
  }
  for (const k in stat) console.log(k, `right ${stat[k].ok}/${stat[k].n}`, `band count right ${stat[k].count}/${stat[k].n}`, `in top 3: ${stat[k].top3}`, `value right: ${stat[k].val}`);
}
