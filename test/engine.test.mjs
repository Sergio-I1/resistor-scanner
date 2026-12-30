// Checks the value math and reads a few drawn resistors. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, decode, formatOhms, bandsFor } from '../app/engine.js';

const RGB = { black: [28, 28, 28], brown: [110, 62, 30], red: [200, 36, 30], orange: [235, 120, 30], yellow: [238, 205, 40], green: [40, 140, 70], blue: [40, 80, 200], violet: [128, 60, 180], grey: [135, 138, 142], white: [240, 240, 235], gold: [176, 140, 60], silver: [190, 192, 196] };
// Draws a plain resistor on paper, turned by `deg` degrees.
function draw(bands, deg = 0, W = 320, H = 160) {
  const data = new Uint8ClampedArray(W * H * 4), a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), L = 200, R = 26, n = bands.length;
  const xs = n === 5 ? [0.13, 0.28, 0.41, 0.54, 0.87] : [0.14, 0.31, 0.46, 0.86].slice(0, n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x - W / 2, dy = y - H / 2, u = dx * c + dy * s, v = -dx * s + dy * c;
    let col = [236, 234, 228];
    if (Math.abs(v) < 2) col = [170, 172, 176];
    if (Math.abs(u) < L / 2 && Math.abs(v) < R) {
      col = [214, 180, 134];
      const t = (u + L / 2) / L; bands.forEach((b, i) => { if (Math.abs(t - xs[i]) < 0.03) col = RGB[b]; });
      const k = 0.7 + 0.4 * Math.sqrt(1 - (v / R) ** 2); col = col.map(q => q * k);
    }
    const noise = ((x * 7919 + y * 104729) % 11) - 5, p = (y * W + x) * 4;
    data[p] = col[0] + noise; data[p + 1] = col[1] + noise; data[p + 2] = col[2] + noise; data[p + 3] = 255;
  }
  return { data, width: W, height: H };
}

test('value math', () => {
  assert.deepEqual(decode(['yellow', 'violet', 'red', 'gold']), { ohms: 4700, tolerance: 5, tempco: null, digits: 47, count: 4 });
  assert.equal(decode(['brown', 'black', 'black', 'brown', 'brown']).ohms, 1000);
  assert.equal(decode(['orange', 'white', 'silver', 'gold']).ohms, 0.39);
  assert.equal(decode(['red', 'red', 'brown']).tolerance, 20);
  assert.equal(decode(['brown', 'black', 'black', 'red', 'brown', 'red']).tempco, 50);
  assert.equal(decode(['gold', 'red', 'red', 'gold']), null);
  assert.equal(decode(['red', 'red', 'red', 'orange']), null);        // orange is not a tolerance
});
test('value text', () => {
  assert.equal(formatOhms(4700), '4.7 kΩ'); assert.equal(formatOhms(330), '330 Ω'); assert.equal(formatOhms(2200000), '2.2 MΩ'); assert.equal(formatOhms(0.39), '0.39 Ω');
});
test('colors for a value', () => {
  assert.deepEqual(bandsFor(4700, 4), ['yellow', 'violet', 'red', 'gold']);
  assert.deepEqual(bandsFor(330, 5), ['orange', 'orange', 'black', 'black', 'brown']);
  assert.deepEqual(bandsFor(0.47, 4), ['yellow', 'violet', 'silver', 'gold']);
  assert.deepEqual(bandsFor(1e6, 4), ['brown', 'black', 'green', 'gold']);
  assert.equal(bandsFor(0, 4), null);
  for (const v of [1, 10, 47, 150, 2200, 68000, 1e6, 9.1e6]) assert.equal(decode(bandsFor(v, 4)).ohms, v);
});
test('reads drawn resistors at any angle', () => {
  const cases = [['yellow', 'violet', 'red', 'gold'], ['brown', 'black', 'orange', 'gold'], ['green', 'blue', 'yellow', 'gold'], ['red', 'red', 'black', 'brown', 'brown'], ['orange', 'orange', 'brown', 'gold']];
  for (const bands of cases) for (const deg of [0, 20, -35, 40, 180]) {
    const r = read(draw(bands, deg));
    assert.equal(r.ok, true, bands.join('-') + ' at ' + deg);
    assert.equal(r.answers[0].bands.join('-'), bands.join('-'), 'turned ' + deg);
  }
});
test('an empty sheet of paper gives no answer', () => {
  const blank = { data: new Uint8ClampedArray(320 * 160 * 4).fill(230), width: 320, height: 160 };
  assert.equal(read(blank).ok, false);
});

import { smdResistor, capacitor, parseOhms, series, parallel, nearest, ledResistor, formatFarads } from '../app/codes.js';
test('SMD resistor codes', () => {
  assert.equal(smdResistor('472').ohms, 4700); assert.equal(smdResistor('100').ohms, 10); assert.equal(smdResistor('4R7').ohms, 4.7);
  assert.equal(smdResistor('R47').ohms, 0.47); assert.equal(smdResistor('4702').ohms, 47000); assert.equal(smdResistor('1001').tolerance, 1);
  assert.equal(smdResistor('01C').ohms, 10000); assert.equal(smdResistor('68X').ohms, 49.9); assert.equal(smdResistor('000').ohms, 0);
  assert.equal(smdResistor('0R22').ohms, 0.22); assert.equal(smdResistor('hello'), null); assert.equal(smdResistor('97A'), null); assert.equal(smdResistor(''), null);
});
test('capacitor codes', () => {
  assert.equal(capacitor('104').pF, 100000); assert.equal(capacitor('104K').tolerance, '±10%'); assert.equal(capacitor('47').pF, 47);
  assert.equal(capacitor('4n7').pF, 4700); assert.equal(capacitor('2u2').pF, 2200000); assert.equal(capacitor('229').pF, 2.2); assert.equal(capacitor('4R7').pF, 4.7);
  assert.equal(capacitor('471J').pF, 470); assert.equal(capacitor('xyz'), null);
  assert.equal(formatFarads(100000).best, '100 nF'); assert.equal(formatFarads(2200000).uF, '2.2 µF');
});
test('bench calculators', () => {
  assert.equal(parseOhms('4.7k'), 4700); assert.equal(parseOhms('2M2'), 2200000); assert.equal(parseOhms('330'), 330); assert.equal(parseOhms('4R7'), 4.7); assert.equal(parseOhms('abc'), null);
  assert.equal(series([100, 220, 330]), 650); assert.equal(Math.round(parallel([1000, 1000])), 500); assert.equal(+parallel([100, 220]).toFixed(2), 68.75);
  assert.equal(nearest(5000, 'E24').ohms, 5100); assert.equal(nearest(4800, 'E12').ohms, 4700); assert.equal(nearest(1000, 'E96').ohms, 1000);
  const led = ledResistor(5, 2, 20); assert.equal(led.exact, 150); assert.equal(led.use, 150); assert.equal(ledResistor(9, 2, 20).use, 360); assert.equal(ledResistor(2, 3, 20), null);
});
