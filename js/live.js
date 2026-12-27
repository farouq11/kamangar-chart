// Live mode — Binance PAXGUSDT (tokenized gold) via public data endpoints.
// PAXG is a PROXY for spot gold: trades 24/7 (incl. weekends when XAUUSD is
// closed), price tracks spot closely but is not identical. UI labels it so.
// api.binance.com is geo-restricted in some regions; data-api.binance.vision
// is Binance's public market-data mirror and works where the main API doesn't.
'use strict';
const LivePAXG = (() => {
  const REST = 'https://data-api.binance.vision/api/v3/klines';
  const WS_URL = 'wss://data-stream.binance.vision/ws/paxgusdt@kline_1m';
  let ws = null, pollTimer = null, reconTimer = null, backoff = 1000, active = false, onTick = null;

  async function history(pages = 5) {           // 5×1000 M1 ≈ 3.5 days
    const out = []; let end = Date.now();
    for (let i = 0; i < pages; i++) {
      const r = await fetch(`${REST}?symbol=PAXGUSDT&interval=1m&limit=1000&endTime=${end}`);
      if (!r.ok) throw new Error('Binance REST ' + r.status);
      const rows = await r.json();
      if (!rows.length) break;
      for (const k of rows) out.push({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4] });
      end = rows[0][0] - 1;
      if (rows.length < 1000) break;
    }
    const seen = new Map(out.map(c => [c.t, c]));
    return [...seen.values()].sort((a, b) => a.t - b.t);
  }
  function connectWS() {
    if (!active) return;
    try { ws = new WebSocket(WS_URL); } catch { return scheduleReconnect(); }
    ws.onopen = () => { backoff = 1000; onTick?.('ws'); };
    ws.onmessage = ev => {
      try {
        const k = JSON.parse(ev.data).k; if (!k) return;
        onTick?.('tick', { t: k.t / 1000, o: +k.o, h: +k.h, l: +k.l, c: +k.c });
      } catch {}
    };
    ws.onclose = scheduleReconnect;
    ws.onerror = () => { try { ws.close(); } catch {} };
  }
  function scheduleReconnect() {
    if (!active) return;
    if (reconTimer) return;
    reconTimer = setTimeout(() => { reconTimer = null; connectWS(); }, backoff);
    backoff = Math.min(30000, backoff * 2);
  }
  function startPoll() {
    if (pollTimer) return;
    pollTimer = setInterval(async () => {
      try {
        const r = await fetch(`${REST}?symbol=PAXGUSDT&interval=1m&limit=2`);
        const rows = await r.json();
        for (const k of rows) onTick?.('tick', { t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4] });
      } catch {}
    }, 10000);   // REST heartbeat: WS is silent when PAXG has no trades
  }
  function stopPoll() { clearInterval(pollTimer); pollTimer = null; }
  return {
    label: 'PAXG لایو (پروکسی طلا، بایننس) — ۲۴/۷، آخر هفته هم معامله می‌شود؛ قیمت دقیق اسپات نیست',
    async start(cb) {
      onTick = cb; active = true;
      const candles = await history();
      connectWS(); startPoll();
      return candles;
    },
    stop() { active = false; stopPoll(); clearTimeout(reconTimer); reconTimer = null; try { ws?.close(); } catch {} ws = null; },
    get active() { return active; }
  };
})();
