// Kamangar Chart — dependency-free canvas chart (offline, no CDN).
// Sessions are Asia/Tehran wall-clock (UTC+3:30, no DST in Iran since 2022).
'use strict';
const TEHRAN = 3.5 * 3600;
const SESSIONS = [
  { name: 'Asia',    start: 0 * 60 + 45,  end: 8 * 60 + 30,  color: 'rgba(56,139,253,.13)',  line: '#388bfd' },
  { name: 'London',  start: 11 * 60 + 30, end: 20 * 60 + 30, color: 'rgba(240,140,0,.11)',   line: '#f08c00' },
  { name: 'NewYork', start: 16 * 60 + 30, end: 25 * 60 + 30, color: 'rgba(248,81,73,.10)',   line: '#f85149' },
];
const TFS = { M1: 60, M5: 300, M15: 900, H1: 3600 };
const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
let m1 = [], candles = [], tf = 'M15', sourceLabel = '', symbol = 'XAUUSD';
const DEC = () => SYMBOLS[symbol].decimals;
const fmtP = v => v.toFixed(DEC());
let view = { start: 0, count: 220 };           // visible window, float candle units (smooth pan/zoom)
let mouse = null, tool = null, drag = null;
let drawings = { zones: [], lines: [] };
function loadDrawings() {
  drawings = { zones: [], lines: [] };
  try { const d = JSON.parse(localStorage.getItem('kc-drawings-' + symbol)); if (d && Array.isArray(d.zones) && Array.isArray(d.lines)) drawings = d; } catch {}
}
loadDrawings();

function aggregate(sec) {
  const out = []; let cur = null;
  for (const c of m1) {
    const bucket = Math.floor(c.t / sec) * sec;
    if (!cur || cur.t !== bucket) { cur = { t: bucket, o: c.o, h: c.h, l: c.l, c: c.c }; out.push(cur); }
    else { cur.h = Math.max(cur.h, c.h); cur.l = Math.min(cur.l, c.l); cur.c = c.c; }
  }
  return out;
}
function ema(vals, n) {
  const k = 2 / (n + 1); let e = vals[0]; const out = [e];
  for (let i = 1; i < vals.length; i++) { e = vals[i] * k + e * (1 - k); out.push(e); }
  return out;
}
// Session instances intersecting [t0,t1]: {name,color,line,t0,t1,hi,lo}
function sessionInstances(t0, t1) {
  const out = [];
  const day0 = Math.floor((t0 + TEHRAN) / 86400) * 86400 - TEHRAN;
  for (let d = day0 - 86400; d < t1 + 86400; d += 86400)
    for (const s of SESSIONS) {
      const a = d + s.start * 60, b = d + s.end * 60;
      if (b < t0 || a > t1) continue;
      let hi = -Infinity, lo = Infinity;
      let lo_i = 0, hi_i = m1.length;
      while (lo_i < hi_i) { const mid = (lo_i + hi_i) >> 1; if (m1[mid].t < a) lo_i = mid + 1; else hi_i = mid; }
      for (let i = lo_i; i < m1.length && m1[i].t < b; i++) { hi = Math.max(hi, m1[i].h); lo = Math.min(lo, m1[i].l); }
      out.push({ ...s, t0: a, t1: b, hi: isFinite(hi) ? hi : null, lo: isFinite(lo) ? lo : null });
    }
  return out;
}
// Leftover liquidity: session H/L from the last 5 days not swept by later price.
let _liqCache = { t: -1, out: [] };
function leftoverLiquidity() {
  if (!m1.length) return [];
  const lastT = m1[m1.length - 1].t;
  if (_liqCache.t === lastT) return _liqCache.out;
  const last = m1[m1.length - 1].t, out = [];
  for (const s of sessionInstances(last - 5 * 86400, last)) {
    if (s.t1 >= last) continue;
    for (const [kind, price] of [['H', s.hi], ['L', s.lo]]) {
      if (price == null) continue;
      const swept = m1.some(c => c.t >= s.t1 && (kind === 'H' ? c.h > price : c.l < price));
      if (!swept) out.push({ price, label: `${s.name} ${kind} ${fmtP(price)}`, color: s.line });
    }
  }
  _liqCache = { t: lastT, out: out.slice(-14) }; return _liqCache.out;
}
function fmtTime(t) {
  const d = new Date((t + TEHRAN) * 1000);
  return d.toISOString().slice(5, 10) + ' ' + d.toISOString().slice(11, 16);
}
function draw() {
  const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1;
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0d1117'; ctx.fillRect(0, 0, W, H);
  const axisW = 64, plotW = W - axisW, plotH = H - 22;
  const i0 = Math.max(0, Math.floor(view.start)), i1 = Math.min(candles.length, Math.ceil(view.start + view.count));
  const vis = candles.slice(i0, i1);
  if (!vis.length) return;
  let hi = -Infinity, lo = Infinity;
  for (const c of vis) { hi = Math.max(hi, c.h); lo = Math.min(lo, c.l); }
  const pad = (hi - lo) * 0.08 || 1; hi += pad; lo -= pad;
  const x = i => (i0 + i - view.start + 0.5) / view.count * plotW;
  const y = p => (hi - p) / (hi - lo) * plotH;
  const t2x = t => ((t - vis[0].t) / TFS[tf] + i0 - view.start) / view.count * plotW;
  cv._geom = { plotW, plotH, hi, lo, t0: vis[0].t };
  // grid + price axis
  ctx.font = '11px system-ui'; ctx.textBaseline = 'middle';
  for (let i = 0; i <= 6; i++) {
    const p = lo + (hi - lo) * i / 6, yy = y(p);
    ctx.strokeStyle = '#21262d'; ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke();
    ctx.fillStyle = '#8b949e'; ctx.fillText(fmtP(p), plotW + 6, yy);
  }
  // session boxes
  if (document.getElementById('optSessions').checked) {
    for (const s of sessionInstances(vis[0].t, vis[vis.length - 1].t + TFS[tf])) {
      const a = Math.max(0, t2x(s.t0)), b = Math.min(plotW, t2x(s.t1));
      if (b <= a) continue;
      ctx.fillStyle = s.color; ctx.fillRect(a, 0, b - a, plotH);
      ctx.fillStyle = s.line;
      if (b - a > 46) ctx.fillText(s.name, a + 4, 10);
      if (s.hi != null) for (const p of [s.hi, s.lo]) {
        ctx.strokeStyle = s.line; ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.moveTo(a, y(p)); ctx.lineTo(b, y(p)); ctx.stroke(); ctx.setLineDash([]);
      }
    }
  }
  // leftover liquidity
  if (document.getElementById('optLiq').checked) {
    for (const L of leftoverLiquidity()) {
      if (L.price > hi || L.price < lo) continue;
      ctx.strokeStyle = L.color; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(0, y(L.price)); ctx.lineTo(plotW, y(L.price)); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = L.color; ctx.fillText(L.label, 6, y(L.price) - 8);
    }
  }
  // user zones + lines
  for (const z of drawings.zones) {
    const a = t2x(z.t0), b = t2x(z.t1);
    ctx.fillStyle = 'rgba(240,185,11,.16)'; ctx.fillRect(Math.min(a, b), y(Math.max(z.p0, z.p1)), Math.abs(b - a), Math.abs(y(z.p0) - y(z.p1)));
    ctx.strokeStyle = '#f0b90b'; ctx.strokeRect(Math.min(a, b), y(Math.max(z.p0, z.p1)), Math.abs(b - a), Math.abs(y(z.p0) - y(z.p1)));
  }
  for (const p of drawings.lines) {
    ctx.strokeStyle = '#bc8cff'; ctx.beginPath(); ctx.moveTo(0, y(p)); ctx.lineTo(plotW, y(p)); ctx.stroke();
    ctx.fillStyle = '#bc8cff'; ctx.fillText(fmtP(p), plotW + 6, y(p) - 8);
  }
  if (drag && drag.kind === 'zone') {
    ctx.strokeStyle = '#f0b90b';
    ctx.strokeRect(Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1), Math.abs(drag.x1 - drag.x0), Math.abs(drag.y1 - drag.y0));
  }
  // candles
  const bw = Math.max(1, plotW / view.count * 0.65);
  vis.forEach((c, i) => {
    const up = c.c >= c.o; ctx.fillStyle = ctx.strokeStyle = up ? '#3fb68b' : '#f85149';
    ctx.beginPath(); ctx.moveTo(x(i), y(c.h)); ctx.lineTo(x(i), y(c.l)); ctx.stroke();
    const top = y(Math.max(c.o, c.c)), hgt = Math.max(1, Math.abs(y(c.o) - y(c.c)));
    ctx.fillRect(x(i) - bw / 2, top, bw, hgt);
  });
  // EMA
  if (document.getElementById('optEma').checked) {
    const closes = candles.map(c => c.c);
    for (const [n, col] of [[20, '#f0b90b'], [50, '#388bfd']]) {
      const e = ema(closes, n); ctx.strokeStyle = col; ctx.beginPath();
      vis.forEach((c, i) => { const px = x(i), py = y(e[view.start + i]); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
      ctx.stroke();
    }
  }
  // time axis + crosshair
  ctx.fillStyle = '#8b949e';
  const step = Math.max(1, Math.floor(view.count / 6));
  vis.forEach((c, i) => { if (i % step === 0) ctx.fillText(fmtTime(c.t), x(i) - 24, plotH + 11); });
  if (mouse && mouse.x < plotW && mouse.y < plotH) {
    ctx.strokeStyle = '#484f58'; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(mouse.x, 0); ctx.lineTo(mouse.x, plotH);
    ctx.moveTo(0, mouse.y); ctx.lineTo(plotW, mouse.y); ctx.stroke(); ctx.setLineDash([]);
    const p = hi - mouse.y / plotH * (hi - lo);
    const i = Math.min(vis.length - 1, Math.max(0, Math.floor(view.start + mouse.x / plotW * view.count) - i0));
    const c = vis[i];
    document.getElementById('info').textContent =
      `${tf} · ${fmtTime(c.t)} Tehran · O ${fmtP(c.o)} H ${fmtP(c.h)} L ${fmtP(c.l)} C ${fmtP(c.c)} · cursor ${fmtP(p)} · source: ${sourceLabel}`;
  }
}
function setTF(name) {
  tf = name; candles = aggregate(TFS[tf]);
  view.count = Math.min(220, candles.length);
  view.start = Math.max(0, candles.length - view.count);
  document.querySelectorAll('#tfs button').forEach(b => b.classList.toggle('on', b.textContent === tf));
  draw();
}
function saveDrawings() { localStorage.setItem('kc-drawings-' + symbol, JSON.stringify(drawings)); }
function pos(e) { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function priceAt(yy) { const g = cv._geom; return g.hi - yy / g.plotH * (g.hi - g.lo); }
function timeAt(xx) { const g = cv._geom; return g.t0 + ((view.start - Math.floor(view.start)) + xx / g.plotW * view.count) * TFS[tf]; }

// ---- Pan / zoom: float view window, wheel-to-cursor, drag, pinch, buttons ----
function clampView() {
  view.count = Math.max(15, Math.min(Math.max(15, candles.length), view.count));
  view.start = Math.max(0, Math.min(Math.max(0, candles.length - view.count), view.start));
}
function zoomAt(px, factor) {              // factor<1 zoom in, >1 zoom out; px = cursor x
  const plotW = cv._geom?.plotW || cv.clientWidth - 64;
  const anchor = view.start + (px / plotW) * view.count;   // candle index under cursor
  view.count *= factor;
  clampView();
  view.start = anchor - (px / plotW) * view.count;
  clampView(); draw();
}
function resetView() {
  view.count = Math.min(220, candles.length || 220);
  view.start = Math.max(0, candles.length - view.count);
  draw();
}
const pointers = new Map();
let pinch = null;
cv.addEventListener('pointerdown', e => {
  const p = pos(e); cv.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, p);
  if (pointers.size === 2) {               // start pinch, cancel pan/draw
    const [a, b] = [...pointers.values()];
    pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), count0: view.count, midX: (a.x + b.x) / 2, start0: view.start };
    drag = null; return;
  }
  if (tool === 'zone') drag = { kind: 'zone', x0: p.x, y0: p.y, x1: p.x, y1: p.y };
  else if (tool === 'line') { drawings.lines.push(+priceAt(p.y).toFixed(DEC())); saveDrawings(); setTool(null); draw(); }
  else drag = { kind: 'pan', x0: p.x, start0: view.start };
});
cv.addEventListener('pointermove', e => {
  mouse = pos(e);
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, mouse);
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d > 0) {
      const plotW = cv._geom?.plotW || cv.clientWidth - 64;
      const anchor = pinch.start0 + (pinch.midX / plotW) * pinch.count0;
      view.count = pinch.count0 * (pinch.d0 / d);
      clampView();
      view.start = anchor - (pinch.midX / plotW) * view.count;
      clampView();
    }
    draw(); return;
  }
  if (drag?.kind === 'pan') {
    const per = (cv._geom?.plotW || cv.clientWidth - 64) / view.count;
    view.start = drag.start0 - (mouse.x - drag.x0) / per;
    clampView();
  } else if (drag?.kind === 'zone') { drag.x1 = mouse.x; drag.y1 = mouse.y; }
  draw();
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (drag?.kind === 'zone' && Math.abs(drag.x1 - drag.x0) > 4) {
    drawings.zones.push({ t0: timeAt(drag.x0), t1: timeAt(drag.x1), p0: +priceAt(drag.y0).toFixed(DEC()), p1: +priceAt(drag.y1).toFixed(DEC()) });
    saveDrawings(); setTool(null);
  }
  if (pointers.size === 0) drag = null;
  draw();
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? cv.clientHeight : 1;
  const factor = Math.exp(e.deltaY * unit * 0.0015);
  zoomAt(pos(e).x, Math.max(0.5, Math.min(2, factor)));
}, { passive: false });
cv.addEventListener('dblclick', resetView);
document.getElementById('zoomIn').onclick = () => zoomAt((cv._geom?.plotW || cv.clientWidth) / 2, 0.7);
document.getElementById('zoomOut').onclick = () => zoomAt((cv._geom?.plotW || cv.clientWidth) / 2, 1.43);
document.getElementById('zoomReset').onclick = resetView;
function setTool(t) {
  tool = t;
  document.getElementById('toolZone').classList.toggle('on', t === 'zone');
  document.getElementById('toolLine').classList.toggle('on', t === 'line');
}
document.getElementById('toolZone').onclick = () => setTool(tool === 'zone' ? null : 'zone');
document.getElementById('toolLine').onclick = () => setTool(tool === 'line' ? null : 'line');
document.getElementById('clearDraw').onclick = () => { drawings = { zones: [], lines: [] }; saveDrawings(); draw(); };
for (const id of ['optSessions', 'optLiq', 'optEma']) document.getElementById(id).onchange = draw;
document.getElementById('fileInput').onchange = async e => {
  if (!e.target.files[0]) return;
  const d = await FileAdapter.load(e.target.files[0]);
  m1 = d.candles; sourceLabel = d.source; setTF(tf);
};
addEventListener('resize', draw);

const tfsEl = document.getElementById('tfs');
for (const name of Object.keys(TFS)) {
  const b = document.createElement('button'); b.textContent = name;
  b.onclick = () => setTF(name); tfsEl.appendChild(b);
}
// ---- Live mode + watchlist ----
let liveOn = false;
function applyTick(c) {
  const last = m1[m1.length - 1];
  const atEnd = view.start + view.count >= candles.length - 1;
  if (!last || c.t > last.t) m1.push(c);
  else if (c.t === last.t) m1[m1.length - 1] = c;
  else return;
  if (m1.length > 12000) m1.splice(0, m1.length - 12000);
  _liqCache.t = -1;
  candles = aggregate(TFS[tf]);
  if (atEnd) view.start = Math.max(0, candles.length - view.count);
  draw();
}
async function loadCached() {
  const r = await fetch(SYMBOLS[symbol].cached);
  if (!r.ok) throw new Error('cached fetch ' + r.status);
  const d = await r.json();
  m1 = d.candles;
  sourceLabel = `${d.source || SYMBOLS[symbol].label} · کش‌شده، لایو نیست`;
}
async function setLive(on) {
  const btn = document.getElementById('liveBtn');
  document.getElementById('symbolLabel').textContent = SYMBOLS[symbol].label;
  if (!on) {
    liveOn = false; LiveFeed.stop(); btn.classList.remove('on'); btn.textContent = '● لایو';
    await loadCached();
    document.getElementById('info').textContent = sourceLabel; setTF(tf); return;
  }
  btn.textContent = '● در حال اتصال…';
  try {
    m1 = await LiveFeed.start(symbol, (kind, c) => {
      if (kind === 'tick') applyTick(c);
      else if (kind === 'history') { m1 = c; _liqCache.t = -1; candles = aggregate(TFS[tf]); draw(); }
    });
    liveOn = true; btn.classList.add('on'); btn.textContent = '● لایو روشن';
    sourceLabel = SYMBOLS[symbol].liveLabel;
  } catch (err) {
    liveOn = false; LiveFeed.stop(); btn.classList.remove('on'); btn.textContent = '● لایو (کش‌شده)';
    await loadCached();
    sourceLabel += ' · اتصال لایو نشد: ' + err.message;
  }
  document.getElementById('info').textContent = sourceLabel; setTF(tf);
}
document.getElementById('liveBtn').onclick = () => setLive(!liveOn);
const wlEl = document.getElementById('watchlist');
for (const key of Object.keys(SYMBOLS)) {
  const b = document.createElement('button');
  b.textContent = SYMBOLS[key].label; b.dataset.sym = key;
  b.onclick = () => {
    if (symbol === key) return;
    symbol = key; loadDrawings(); _liqCache.t = -1;
    wlEl.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.sym === key));
    setLive(true);
  };
  wlEl.appendChild(b);
}
wlEl.querySelector('button').classList.add('on');

// Default: live on open (user order 2026-12-27); cached fallback inside setLive.
setTF('M15');
setLive(true);
