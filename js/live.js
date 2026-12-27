// Live feeds per symbol. Honest labels: proxies/delayed sources say so in UI.
// Binance public data mirror (CORS ok): PAXGUSDT gold proxy, EURUSDT euro proxy.
// Yahoo chart API (GBPUSD=X, NQ=F, YM=F): no CORS header, so browser fetch
// usually fails -> caller falls back to bundled cached snapshot, labeled.
'use strict';
const SYMBOLS = {
  XAUUSD: { label: 'طلا XAUUSD', decimals: 2, kind: 'binance', pair: 'PAXGUSDT',
    liveLabel: 'PAXG لایو (پروکسی طلا، بایننس) — ۲۴/۷؛ قیمت دقیق اسپات نیست',
    cached: 'data/xauusd-m1.json' },
  EURUSD: { label: 'یورو EURUSD', decimals: 5, kind: 'binance', pair: 'EURUSDT',
    liveLabel: 'EURUSDT لایو (پروکسی یورو، بایننس) — نزدیک به EURUSD، دقیقاً اسپات نیست',
    cached: 'data/eurusd-m1.json' },
  GBPUSD: { label: 'پوند GBPUSD', decimals: 5, kind: 'yahoo', pair: 'GBPUSD=X',
    liveLabel: 'Yahoo GBPUSD=X (ممکن است با تأخیر باشد)',
    cached: 'data/gbpusd-m1.json' },
  NASDAQ: { label: 'نزدک NASDAQ', decimals: 2, kind: 'yahoo', pair: 'NQ=F',
    liveLabel: 'Yahoo NQ=F فیوچرز نزدک (ممکن است با تأخیر باشد)',
    cached: 'data/nasdaq-m1.json' },
  DOW: { label: 'داو DOW', decimals: 2, kind: 'yahoo', pair: 'YM=F',
    liveLabel: 'Yahoo YM=F فیوچرز داو (ممکن است با تأخیر باشد)',
    cached: 'data/dow-m1.json' },
};
const LiveFeed = (() => {
  const REST = 'https://data-api.binance.vision/api/v3/klines';
  let ws = null, pollTimer = null, reconTimer = null, backoff = 1000, active = false, onTick = null, sym = null;

  async function binanceHistory(pair, pages = 5) {
    const out = []; let end = Date.now();
    for (let i = 0; i < pages; i++) {
      const r = await fetch(`${REST}?symbol=${pair}&interval=1m&limit=1000&endTime=${end}`);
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
  async function yahooHistory(pair) {
    const u = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(pair)}?interval=1m&range=5d`;
    const r = await fetch(u);
    if (!r.ok) throw new Error('Yahoo ' + r.status);
    const d = await r.json();
    const res = d?.chart?.result?.[0];
    if (!res?.timestamp) throw new Error('Yahoo empty');
    const q = res.indicators.quote[0], out = [];
    res.timestamp.forEach((t, i) => {
      const [o, h, l, c] = [q.open[i], q.high[i], q.low[i], q.close[i]];
      if ([o, h, l, c].every(Number.isFinite)) out.push({ t, o, h, l, c });
    });
    if (!out.length) throw new Error('Yahoo empty');
    return out;
  }
  function connectWS() {
    if (!active || sym.kind !== 'binance') return;
    try { ws = new WebSocket(`wss://data-stream.binance.vision/ws/${sym.pair.toLowerCase()}@kline_1m`); }
    catch { return scheduleReconnect(); }
    ws.onopen = () => { backoff = 1000; };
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
    if (!active || reconTimer) return;
    reconTimer = setTimeout(() => { reconTimer = null; connectWS(); }, backoff);
    backoff = Math.min(30000, backoff * 2);
  }
  function startPoll() {
    if (pollTimer) return;
    const ms = sym.kind === 'binance' ? 10000 : 60000;
    pollTimer = setInterval(async () => {
      try {
        if (sym.kind === 'binance') {
          const r = await fetch(`${REST}?symbol=${sym.pair}&interval=1m&limit=2`);
          for (const k of await r.json()) onTick?.('tick', { t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4] });
        } else {
          const rows = await yahooHistory(sym.pair);
          onTick?.('history', rows);
        }
      } catch {}
    }, ms);
  }
  return {
    async start(symbolKey, cb) {
      this.stop();
      sym = SYMBOLS[symbolKey]; onTick = cb; active = true;
      const candles = sym.kind === 'binance' ? await binanceHistory(sym.pair) : await yahooHistory(sym.pair);
      connectWS(); startPoll();
      return candles;
    },
    stop() {
      active = false; clearInterval(pollTimer); pollTimer = null;
      clearTimeout(reconTimer); reconTimer = null;
      try { ws?.close(); } catch {} ws = null;
    },
    get active() { return active; }
  };
})();
