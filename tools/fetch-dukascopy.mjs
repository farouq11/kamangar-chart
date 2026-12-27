#!/usr/bin/env node
// Fetch Dukascopy XAUUSD M1 bid candles (daily .bi5, LZMA) and decode to JSON.
// Dukascopy URL month is zero-based. Record: >5if = timeOffsetSec, open,
// close, low, high (int, price*1000), volume float. Day boundary is UTC.
// Read-only public data; no account access.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const exec = promisify(execFile);
const OUT = new URL('./data/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const START = process.env.BT_START || '2026-06-22';
const END = process.env.BT_END || '2026-12-18'; // last completed trading day

function* days(start, end) {
  const d = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (d <= last) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) yield new Date(d);
    d.setUTCDate(d.getUTCDate() + 1);
  }
}

async function fetchDay(d) {
  const y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
  const url = `https://datafeed.dukascopy.com/datafeed/XAUUSD/${y}/${String(m).padStart(2, '0')}/${String(day).padStart(2, '0')}/BID_candles_min_1.bi5`;
  const iso = d.toISOString().slice(0, 10);
  const bi5 = path.join(OUT, `XAUUSD_M1_${iso}.bi5`);
  if (!fs.existsSync(bi5) || fs.statSync(bi5).size < 1000) {
    // Dukascopy rate-limits (HTTP 429) under concurrency: sequential fetch
    // with backoff. curl -w captures status; retry up to 8 times.
    let ok = false;
    for (let attempt = 0; attempt < 8 && !ok; attempt++) {
      const { stdout } = await exec('curl', ['-s', '-w', '%{http_code}', '--max-time', '60', '-o', bi5, url]);
      const code = stdout.trim();
      if (code === '200' && fs.statSync(bi5).size > 1000) ok = true;
      else await new Promise((r) => setTimeout(r, Math.min(60000, 5000 * 2 ** attempt)));
    }
    if (!ok) throw new Error(`fetch failed after retries: ${url}`);
    await new Promise((r) => setTimeout(r, 600)); // polite pacing
  }
  const raw = fs.readFileSync(bi5);
  // .bi5 is LZMA-Alone; node zlib has no lzma, use python3 stdlib.
  const { stdout } = await exec('python3', ['-c', `
import lzma, struct, sys, json
data = lzma.decompress(open(sys.argv[1],'rb').read(), format=lzma.FORMAT_ALONE)
out = []
for i in range(len(data)//24):
    t,o,c,l,h,v = struct.unpack_from('>5if', data, i*24)
    out.append([t,o/1000,c/1000,l/1000,h/1000,v])
print(json.dumps(out))`, bi5], { maxBuffer: 64 * 1024 * 1024 });
  const rows = JSON.parse(stdout);
  const dayStart = Math.floor(d.getTime() / 1000);
  return rows
    .filter((r) => r[5] > 0) // drop zero-volume flat filler (market closed)
    .map(([t, o, c, l, h, v]) => ({ time: dayStart + t, open: o, high: h, low: l, close: c, volume: v }));
}

const all = [];
const dayList = [...days(START, END)];
let done = 0, failed = [];
const CONCURRENCY = 3;
async function worker(queue) {
  while (queue.length) {
    const d = queue.shift();
    try {
      const candles = await fetchDay(d);
      all.push(...candles);
    } catch (e) {
      failed.push({ day: d.toISOString().slice(0, 10), error: String(e.message || e).slice(0, 200) });
    }
    if (++done % 20 === 0) console.log(`${done}/${dayList.length} days, ${all.length} candles`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, () => worker(dayList)));
all.sort((a, b) => a.time - b.time);
// dedupe by time
const deduped = all.filter((c, i) => i === 0 || c.time !== all[i - 1].time);
fs.writeFileSync(path.join(OUT, 'XAUUSD_M1.json'), JSON.stringify(deduped));
const manifest = {
  source: 'Dukascopy public datafeed (BID_candles_min_1.bi5), fallback because Exness demo mt-use daemon was down (stale socket, ECONNREFUSED) and starting it requires credential-file handling with trading enabled, out of scope for read-only backtest',
  symbol: 'XAUUSD (Dukascopy) vs XAUUSDm (Exness demo) — same underlying, feed/spread differ',
  timeframe: 'M1 bid candles, UTC day boundary, zero-volume filler dropped',
  requested_range: [START, END],
  actual_range: deduped.length ? [new Date(deduped[0].time * 1000).toISOString(), new Date(deduped[deduped.length - 1].time * 1000).toISOString()] : null,
  candle_count: deduped.length,
  failed_days: failed,
  fetched_at: new Date().toISOString(),
};
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest, null, 2));
