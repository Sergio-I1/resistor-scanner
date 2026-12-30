// The screens and buttons. The reading itself happens in engine.js.
import { read, decode, formatOhms, bandsFor, COLORS } from './engine.js';
import { loadSaved, saveAll } from './store.js';
import { smdResistor, capacitor, formatFarads, parseOhms, series, parallel, nearest, ledResistor } from './codes.js';
import { shop, initShop, buy, restore } from './shop.js';

const $ = id => document.getElementById(id);
const HEX = { black: '#1c1c1c', brown: '#7b4a22', red: '#d8261c', orange: '#f08a1c', yellow: '#f4d21f', green: '#2e9e4f', blue: '#2a62d9', violet: '#8a3fc7', grey: '#8d9299', white: '#f6f6f2', gold: '#c9a227', silver: '#c3c7cc' };
const DIGITS = COLORS.slice(0, 10), TOLS = ['brown', 'red', 'green', 'blue', 'violet', 'grey', 'gold', 'silver'], TCS = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey'];
const MULT_TXT = { black: '×1', brown: '×10', red: '×100', orange: '×1k', yellow: '×10k', green: '×100k', blue: '×1M', violet: '×10M', grey: '×100M', white: '×1G', gold: '×0.1', silver: '×0.01' };
const TOL_TXT = { brown: '±1%', red: '±2%', green: '±0.5%', blue: '±0.25%', violet: '±0.1%', grey: '±0.05%', gold: '±5%', silver: '±10%' };
const TC_TXT = { black: '250', brown: '100', red: '50', orange: '15', yellow: '25', green: '20', blue: '10', violet: '5', grey: '1' };
const slot = (n, i) => (n >= 5 ? ['d', 'd', 'd', 'm', 't', 'c'] : ['d', 'd', 'm', 't'])[i];
const SLOT_NAME = { d: 'Digit', m: 'Multiplier', t: 'Tolerance', c: 'Temperature' };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const haptic = type => { try { window.Capacitor?.Plugins?.Haptics?.notification({ type }); } catch (e) { } };

/* ---------- drawing a resistor ---------- */
function bandX(n, i) {
  if (n <= 4) return [78, 112, 146, 236][i];
  if (n === 5) return [72, 102, 132, 162, 240][i];
  return [66, 94, 122, 150, 210, 246][i];
}
let svgId = 0;
export function resistorSvg(bands, cls = 'resistor') {
  const n = bands.length, id = ++svgId;   // each drawing needs its own ids, or a hidden one breaks the others
  const rects = bands.map((c, i) => `<g class="band" data-i="${i}"><rect x="${bandX(n, i) - 8}" y="13" width="16" height="58" fill="${HEX[c]}"/><rect x="${bandX(n, i) - 8}" y="13" width="16" height="14" fill="#fff" opacity=".22"/><rect x="${bandX(n, i) - 15}" y="0" width="30" height="84" fill="transparent"/></g>`).join('');
  return `<svg class="${cls}" viewBox="0 0 320 84" role="img" aria-label="Resistor with bands ${bands.join(', ')}">
    <defs><linearGradient id="bodyg${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ecd3aa"/><stop offset=".45" stop-color="#d9b98a"/><stop offset="1" stop-color="#b08a58"/></linearGradient>
    <clipPath id="bodyc${id}"><rect x="44" y="13" width="232" height="58" rx="24"/></clipPath></defs>
    <rect x="0" y="39" width="320" height="6" rx="3" fill="#aab0b8"/>
    <rect x="44" y="13" width="232" height="58" rx="24" fill="url(#bodyg${id})"/>
    <g clip-path="url(#bodyc${id})">${rects}</g></svg>`;
}
function rangeText(r) {
  if (!r) return '';
  const lo = r.ohms * (1 - r.tolerance / 100), hi = r.ohms * (1 + r.tolerance / 100);
  return `${formatOhms(lo)} to ${formatOhms(hi)}` + (r.tempco ? ` · ${r.tempco} ppm/°C` : '');
}

/* ---------- one reading on screen (used by Scan and By hand) ---------- */
function renderReading(el, st, on) {
  const r = decode(st.bands), n = st.bands.length;
  const sure = st.sure == null ? '' : `<p class="sure ${st.sure ? '' : 'unsure'}"><i></i>${st.sure ? (st.fixed ? 'Fixed by you' : 'Read it') : 'Not sure. Check the colors'}</p>`;
  const alts = (st.alts || []).filter(a => a.join() !== st.bands.join()).slice(0, 3);
  el.innerHTML = `<div class="reading">${sure}
    <div><span class="value">${r ? esc(formatOhms(r.ohms)) : '?'}</span><span class="tol">${r ? '±' + r.tolerance + '%' : ''}</span></div>
    <p class="range">${r ? esc(rangeText(r)) : 'These colors do not make a real value. Tap a band to change it.'}</p>
    ${resistorSvg(st.bands)}
    <div class="names">${st.bands.map(b => `<span>${b}</span>`).join('')}</div>
    ${alts.length ? `<div class="alts">Could also be ${alts.map((a, i) => `<button class="chip" data-alt="${i}">${esc(formatOhms(decode(a).ohms))}</button>`).join('')}</div>` : ''}
    <div class="actions">${on.again ? '<button class="btn ghost" data-do="again">Scan again</button>' : ''}
      <button class="btn ghost icon" data-do="flip" aria-label="Read it the other way">⇄</button>
      <button class="btn" data-do="save">Save</button></div></div>`;
  el.querySelectorAll('.band').forEach(g => g.addEventListener('click', () => openPicker(n, +g.dataset.i, st.bands[+g.dataset.i], c => { st.bands[+g.dataset.i] = c; st.fixed = true; if (st.sure != null) st.sure = true; renderReading(el, st, on); })));
  el.querySelectorAll('[data-alt]').forEach(b => b.addEventListener('click', () => { const a = alts[+b.dataset.alt]; st.alts = [st.bands, ...alts.filter(x => x !== a)]; st.bands = [...a]; renderReading(el, st, on); }));
  el.querySelectorAll('[data-do]').forEach(b => b.addEventListener('click', () => {
    const d = b.dataset.do;
    if (d === 'again') on.again();
    if (d === 'flip') { st.bands.reverse(); renderReading(el, st, on); }
    if (d === 'save') { if (!decode(st.bands)) return; saved.unshift({ bands: [...st.bands], t: Date.now() }); saved.length = Math.min(saved.length, 200); saveAll(saved); b.textContent = 'Saved ✓'; b.disabled = true; haptic('SUCCESS'); }
  }));
}

/* ---------- color picker ---------- */
let pickDone = null;
function openPicker(n, i, current, done) {
  const kind = slot(n, i), list = kind === 'd' ? DIGITS : kind === 'm' ? COLORS : kind === 't' ? TOLS : TCS;
  $('pickTitle').textContent = `Band ${i + 1}: ${SLOT_NAME[kind].toLowerCase()}`;
  $('swatches').innerHTML = list.map(c => `<button data-c="${c}" class="${c === current ? 'on' : ''}"><i style="background:${HEX[c]}"></i>${c}<small>${kind === 'd' ? DIGITS.indexOf(c) : kind === 'm' ? MULT_TXT[c] : kind === 't' ? TOL_TXT[c] : TC_TXT[c] + ' ppm'}</small></button>`).join('');
  pickDone = done; $('picker').hidden = false;
}
$('swatches').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $('picker').hidden = true; pickDone && pickDone(b.dataset.c); });
$('pickClose').addEventListener('click', () => { $('picker').hidden = true; });
$('picker').addEventListener('click', e => { if (e.target === $('picker')) $('picker').hidden = true; });

/* ---------- tabs ---------- */
let tab = 'scan';
document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
function show(name) {
  tab = name;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === 'tab-' + name));
  if (name === 'saved') renderSaved();
  if (name === 'scan') { if (!S.stream && S.mode === 'live') startCamera(); else if (!S.locked) loop(); }
}

/* ---------- by hand ---------- */
const hand = { bands: ['yellow', 'violet', 'red', 'gold'], sure: null };
const DEFAULTS = { 3: ['yellow', 'violet', 'red'], 4: ['yellow', 'violet', 'red', 'gold'], 5: ['yellow', 'violet', 'black', 'brown', 'brown'], 6: ['yellow', 'violet', 'black', 'brown', 'brown', 'brown'] };
const drawHand = () => renderReading($('hand'), hand, {});
$('count').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const n = +b.dataset.n, r = decode(hand.bands);
  hand.bands = (r && bandsFor(r.ohms, n)) || [...DEFAULTS[n]];
  setCount(n); drawHand();
});
const setCount = n => document.querySelectorAll('#count button').forEach(x => x.classList.toggle('on', +x.dataset.n === n));
let unit = 1000;
$('unit').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; unit = +b.dataset.m; document.querySelectorAll('#unit button').forEach(x => x.classList.toggle('on', x === b)); });
function showValue() {
  const v = parseFloat($('valueIn').value.replace(',', '.')) * unit, n = Math.max(4, hand.bands.length);
  const digits = v > 0 ? +v.toPrecision(n >= 5 ? 3 : 2) : 0, b = v > 0 && bandsFor(v, n);
  if (!b) { $('valueMsg').textContent = 'Type a value between 0.1 Ω and 99 GΩ.'; return; }
  $('valueMsg').textContent = Math.abs(digits - v) > v * 1e-9 ? `A ${n}-band resistor only shows ${n >= 5 ? 3 : 2} digits, so this is ${formatOhms(digits)}.` : '';
  hand.bands = b; setCount(n); drawHand(); $('valueIn').blur(); $('hand').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
$('valueGo').addEventListener('click', showValue);
$('valueIn').addEventListener('keydown', e => { if (e.key === 'Enter') showValue(); });

/* ---------- saved ---------- */
let saved = [];
function renderSaved() {
  const el = $('saved');
  if (!saved.length) { el.innerHTML = '<p class="empty">Nothing saved yet.<br>Scan a resistor and tap Save.</p>'; return; }
  el.innerHTML = saved.map((s, i) => { const r = decode(s.bands); return `<div class="item">${resistorSvg(s.bands, 'resistor mini')}<div><b>${esc(formatOhms(r.ohms))}</b><span>±${r.tolerance}% · ${new Date(s.t).toLocaleDateString()}</span></div><button class="del" data-i="${i}" aria-label="Remove">×</button></div>`; }).join('') + '<button class="btn ghost" id="clearAll" style="width:100%">Remove all</button>';
  el.querySelectorAll('.del').forEach(b => b.addEventListener('click', () => { saved.splice(+b.dataset.i, 1); saveAll(saved); renderSaved(); }));
  $('clearAll').addEventListener('click', e => { if (e.target.dataset.sure) { saved = []; saveAll(saved); renderSaved(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to remove all'; } });
}

/* ---------- more tools (OhmSnap Plus) ---------- */
function drawPlus() {
  $('paywall').hidden = shop.owned; $('tools2').hidden = !shop.owned;
  $('buy').textContent = 'Unlock for ' + shop.price;
  $('plusSub').textContent = shop.owned ? 'Codes on tiny parts, and bench math.' : 'A one-time unlock adds five tools.';
}
const say = t => { $('payMsg').textContent = t; };
$('buy').addEventListener('click', async () => {
  say('');
  try { const r = await buy(); if (r === 'bought') { haptic('SUCCESS'); drawPlus(); } else if (r === 'pending') say('Waiting for approval. It unlocks by itself once approved.'); }
  catch (e) { say(e.message || 'The App Store could not be reached. Try again.'); }
});
$('restore').addEventListener('click', async () => {
  say('Checking…');
  try { say((await restore()) ? '' : 'No earlier purchase found on this Apple ID.'); drawPlus(); }
  catch (e) { say(e.message || 'The App Store could not be reached. Try again.'); }
});
const tol = r => r.tolerance == null ? '' : ' ±' + r.tolerance + '%';
const live = (id, fn) => { const run = () => { $(id.replace('In', 'Out')).innerHTML = fn($(id).value.trim()); }; $(id).addEventListener('input', run); run(); };
const BAD = '<span class="bad">That is not a code this tool knows.</span>';
live('smdIn', v => { if (!v) return '<span>Type the letters and numbers printed on the part.</span>'; const r = smdResistor(v); return r ? `<b>${esc(formatOhms(r.ohms) || '0 Ω')}${tol(r)}</b><span>${esc(r.kind)}</span>` : BAD; });
live('capIn', v => { if (!v) return '<span>Type the code printed on the capacitor.</span>'; const r = capacitor(v); if (!r) return BAD; const f = formatFarads(r.pF); return `<b>${esc(f.best)}${r.tolerance ? ' ' + esc(r.tolerance) : ''}</b><span>${esc(f.pF)} = ${esc(f.nF)} = ${esc(f.uF)}</span><span>${esc(r.kind)}</span>`; });
live('listIn', v => { if (!v) return '<span>Example: 1k 2.2k 470</span>'; const vals = v.split(/[\s,;+]+/).filter(Boolean).map(parseOhms); if (vals.some(x => x == null)) return '<span class="bad">One of those is not a value. Try 470, 4.7k or 2M2.</span>'; return `<b>${esc(formatOhms(+series(vals).toPrecision(6)) || '0 Ω')} in series</b><b>${esc(formatOhms(+parallel(vals).toPrecision(6)) || '0 Ω')} in parallel</b><span>${vals.length} resistor${vals.length === 1 ? '' : 's'}</span>`; });
live('nearIn', v => { if (!v) return '<span>Type any value, like 5k or 1234.</span>'; const o = parseOhms(v); if (!(o > 0)) return '<span class="bad">Type a value like 5k.</span>'; return ['E12', 'E24', 'E96'].map(s => { const n = nearest(o, s); return `<span><strong style="color:var(--text);font-size:19px">${esc(formatOhms(n.ohms))}</strong> &nbsp;${s} (${s === 'E12' ? '10%' : s === 'E24' ? '5%' : '1%'} parts), ${Math.abs(n.off) < 0.05 ? 'exact' : (n.off > 0 ? '+' : '') + n.off.toFixed(1) + '%'}</span>`; }).join(''); });
function drawLed() { const r = ledResistor(parseFloat($('ledV').value), parseFloat($('ledF').value), parseFloat($('ledI').value)); $('ledOut').innerHTML = r ? `<b>${esc(r.text)}</b><span>Exact answer ${esc(formatOhms(+r.exact.toPrecision(4)))}. This is the next standard value up.</span><span>It turns ${r.mW.toFixed(0)} mW into heat. ${r.mW > 125 ? 'Use a resistor rated above that.' : 'A common 1/4 W resistor is fine.'}</span>` : '<span class="bad">The supply has to be higher than the LED voltage.</span>'; }
['ledV', 'ledF', 'ledI'].forEach(id => $(id).addEventListener('input', drawLed)); drawLed();

/* ---------- help chart ---------- */
$('chart').innerHTML = '<span></span><span class="h">Color</span><span class="h">Digit</span><span class="h">Multiplier</span><span class="h">Tolerance</span>' +
  COLORS.map(c => `<i style="background:${HEX[c]}"></i><span class="n">${c}</span><span>${DIGITS.includes(c) ? DIGITS.indexOf(c) : ''}</span><span>${MULT_TXT[c]}</span><span>${TOL_TXT[c] || ''}</span>`).join('');

/* ---------- scan ---------- */
const video = $('video'), still = $('still'), work = $('work'), wctx = work.getContext('2d', { willReadFrequently: true });
const S = { mode: 'live', stream: null, track: null, caps: {}, hw: false, zoom: 2, locked: false, votes: [], running: false, last: 0, msg: '' };
const MSG = { start: 'Starting the camera…', aim: 'Lay the resistor along the line', steady: 'Hold steady…', dark: 'Too dark. Turn on the light', lock: 'Got it', photo: 'Reading the photo…', none: 'No resistor found in that photo' };
function setStatus(k) { if (S.msg === k) return; S.msg = k; $('status').textContent = MSG[k]; $('status').classList.toggle('good', k === 'lock'); $('box').classList.toggle('good', k === 'lock'); }
function blocked(title, text) { $('blockedTitle').textContent = title; $('blockedText').textContent = text; $('blocked').hidden = false; }

async function startCamera() {
  $('blocked').hidden = true; S.mode = 'live'; still.hidden = true; video.hidden = false; $('box').hidden = false; setStatus('start');
  if (!navigator.mediaDevices?.getUserMedia) return blocked('No live camera here', 'This device will not share its camera with the app. You can still read a resistor from a photo.');
  try {
    stopCamera();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
    S.stream = stream; video.srcObject = stream; await video.play();
    S.track = stream.getVideoTracks()[0];
    S.track.addEventListener('ended', () => { S.stream = null; if (tab === 'scan' && !document.hidden) startCamera(); });
    try { S.caps = S.track.getCapabilities?.() || {}; } catch (e) { S.caps = {}; }
    $('light').hidden = !S.caps.torch;
    S.hw = !!(S.caps.zoom && S.caps.zoom.max > 1.5);
    const z = $('zoom'); z.max = S.hw ? Math.min(S.caps.zoom.max, 8) : 6; z.nextElementSibling.textContent = (+z.max).toFixed(0) + '×';
    if (S.caps.focusMode?.includes?.('continuous')) S.track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => { });
    setZoom(Math.min(S.zoom, +z.max)); again();
  } catch (err) {
    if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') blocked('No camera found', 'You can still read a resistor from a photo.');
    else blocked('The camera did not start', 'Allow the camera for OhmSnap in Settings, then try again. You can also read a resistor from a photo.');
  }
}
function stopCamera() { S.stream?.getTracks().forEach(t => t.stop()); S.stream = null; S.track = null; }
function setZoom(z) {
  S.zoom = z; $('zoom').value = z;
  if (S.mode === 'live' && S.hw && S.track) { S.track.applyConstraints({ advanced: [{ zoom: z }] }).catch(() => { }); video.style.transform = ''; }
  else video.style.transform = S.mode === 'live' ? `scale(${z})` : '';
}
$('zoom').addEventListener('input', e => { setZoom(+e.target.value); S.votes.length = 0; });
$('light').addEventListener('click', () => { const on = $('light').getAttribute('aria-pressed') !== 'true'; S.track?.applyConstraints({ advanced: [{ torch: on }] }).then(() => $('light').setAttribute('aria-pressed', on)).catch(() => { }); });
$('retry').addEventListener('click', startCamera);

// The piece of the camera picture that sits under the box, as a small image for the reader.
function grab() {
  const src = S.mode === 'live' ? video : still, sw0 = src.videoWidth || src.width, sh0 = src.videoHeight || src.height;
  if (!sw0 || !sh0) return null;
  const st = $('stage').getBoundingClientRect(), bx = $('box').getBoundingClientRect();
  const dz = S.mode === 'live' && !S.hw ? S.zoom : 1, scale = Math.max(st.width / sw0, st.height / sh0) * dz;
  const cx = st.left + st.width / 2, cy = st.top + st.height / 2;
  wctx.drawImage(src, sw0 / 2 + (bx.left - cx) / scale, sh0 / 2 + (bx.top - cy) / scale, bx.width / scale, bx.height / scale, 0, 0, work.width, work.height);
  return wctx.getImageData(0, 0, work.width, work.height);
}
function brightness(img) { let s = 0, c = 0; for (let p = 0; p < img.data.length; p += 64) { s += img.data[p] * 0.3 + img.data[p + 1] * 0.6 + img.data[p + 2] * 0.1; c++; } return s / c; }

function loop() {
  if (S.running) return; S.running = true;
  const step = now => {
    if (tab !== 'scan' || S.locked || S.mode === 'photo' || (S.mode === 'live' && !S.stream)) { S.running = false; return; }
    if (now - S.last > 70) { S.last = now; frame(); }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function frame() {
  const img = grab(); if (!img) return;
  if (brightness(img) < 38) { S.votes.push(null); setStatus('dark'); }
  else {
    const r = read(img, { side: 320 });
    S.votes.push(r.ok ? { key: r.answers[0].bands.join(), r } : null);
    setStatus(r.ok ? 'steady' : 'aim');
  }
  if (S.votes.length > 7) S.votes.shift();
  const tally = {}; for (const v of S.votes) if (v) (tally[v.key] ||= []).push(v);
  const top = Object.values(tally).sort((a, b) => b.length - a.length)[0];
  if (top && top.length >= 4) lock(top, tally);
}
function lock(top, tally) {
  S.locked = true; if (S.mode === 'live') video.pause();
  const conf = top.reduce((s, v) => s + v.r.answers[0].confidence, 0) / top.length, win = top[top.length - 1].r;
  const alts = [...Object.values(tally).filter(t => t !== top).sort((a, b) => b.length - a.length).map(t => t[0].r.answers[0].bands), ...win.answers.slice(1).filter(a => a.confidence > 0.1).map(a => a.bands)];
  const seen = new Set();
  showResult({ bands: [...win.answers[0].bands], sure: conf >= 0.55, alts: alts.filter(a => !seen.has(a.join()) && seen.add(a.join())) });
  setStatus('lock'); haptic('SUCCESS');
}
function showResult(st) { $('hint').hidden = true; $('result').hidden = false; renderReading($('result'), st, { again }); }
function again() {
  S.locked = false; S.votes.length = 0; $('result').hidden = true; $('hint').hidden = false;
  if (S.mode === 'photo') { startCamera(); return; }
  if (S.mode === 'live') video.play().catch(() => { });
  setStatus('aim'); loop();
}

// A photo from the library: read the whole picture.
document.querySelectorAll('.pick').forEach(inp => inp.addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) readPhoto(URL.createObjectURL(f)); }));
function readPhoto(url) {
  const im = new Image();
  im.onload = () => {
    stopCamera(); S.mode = 'photo'; S.locked = true; $('blocked').hidden = true; video.hidden = true; still.hidden = false; $('box').hidden = true; setStatus('photo');
    const k = Math.min(1, 1280 / Math.max(im.width, im.height)); still.width = Math.round(im.width * k); still.height = Math.round(im.height * k);
    const c = still.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0, still.width, still.height);
    const r = read(c.getImageData(0, 0, still.width, still.height), { side: 320 });
    if (r.ok) { showResult({ bands: [...r.answers[0].bands], sure: r.answers[0].confidence >= 0.6, alts: r.answers.slice(1).filter(a => a.confidence > 0.08).map(a => a.bands) }); setStatus('lock'); }
    else { setStatus('none'); showResult({ bands: [...DEFAULTS[4]], sure: false, alts: [] }); }
  };
  im.src = url;
}

// For pictures of the app and for testing without a camera: ?demo=picture.jpg acts as the camera.
function demo(url) {
  const im = new Image();
  im.onload = () => {
    const st = $('stage').getBoundingClientRect(), k = Math.max(st.width / im.width, st.height / im.height) * 2;
    S.mode = 'demo'; video.hidden = true; still.hidden = false; still.style.objectFit = 'cover'; $('zoomWrap').style.visibility = 'visible';
    still.width = Math.round(st.width * 2); still.height = Math.round(st.height * 2);
    still.getContext('2d').drawImage(im, (still.width - im.width * k) / 2, (still.height - im.height * k) / 2, im.width * k, im.height * k);
    again();
  };
  im.src = url;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (S.mode === 'live') stopCamera(); }
  else if (tab === 'scan' && S.mode === 'live' && !S.stream) startCamera();
});

/* ---------- start ---------- */
(async () => {
  saved = await loadSaved(); drawHand(); drawPlus(); initShop(drawPlus);
  const q = new URLSearchParams(location.search);
  if (q.get('tab')) show(q.get('tab'));
  if (q.get('demo')) demo(q.get('demo')); else if (tab === 'scan') startCamera();
})();
window.__ohmsnap = { S, show, readPhoto };
