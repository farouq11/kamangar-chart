// Data layer — adapter interface: load() -> {symbol, source, candles:[{t,o,h,l,c}]}
// t = unix seconds (UTC). Add live feeds by implementing the same shape.
//
// Working now:
//  - SampleAdapter: bundled cached candles (Exness demo snapshots + Dukascopy
//    fallback). NOT live — the header always shows the source and last candle.
//  - FileAdapter: user-picked JSON in the same shape.
// Documented live paths (see README): mt-use daemon HTTP, broker websocket,
//  Dukascopy datafeed refresh script (tools/fetch-dukascopy.mjs).
const SampleAdapter = {
  name: 'cached sample',
  async load() {
    const r = await fetch('data/xauusd-m1.json');
    if (!r.ok) throw new Error('sample data fetch failed: ' + r.status);
    return r.json();
  }
};
const FileAdapter = {
  name: 'file',
  async load(file) {
    const j = JSON.parse(await file.text());
    const rows = Array.isArray(j) ? j : j.candles;
    const candles = rows.map(r => ({
      t: (r.t ?? r.time) > 1e12 ? (r.t ?? r.time) / 1000 : (r.t ?? r.time), o: r.o ?? r.open, h: r.h ?? r.high, l: r.l ?? r.low, c: r.c ?? r.close
    })).filter(c => [c.t, c.o, c.h, c.l, c.c].every(Number.isFinite)).sort((a, b) => a.t - b.t);
    return { symbol: j.symbol || 'XAUUSD', source: 'file: ' + file.name, candles };
  }
};
// Stub: implement against mt-use daemon / broker WS, then set as default.
const LiveAdapter = {
  name: 'live (not wired)',
  async load() { throw new Error('LiveAdapter not wired yet — see README roadmap'); }
};
