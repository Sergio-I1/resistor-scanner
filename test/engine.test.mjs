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
