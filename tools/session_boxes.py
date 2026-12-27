#!/usr/bin/env python3
"""Session-box indicator for XAUUSD (HUNTING).

Renders M15 candles (resampled from Dukascopy M1 bid JSON) with separate
Asia/Sydney, London and New York session boxes (Tehran time), session
high/low lines, and leftover (unswept) prior-session liquidity levels.
Also prints a JSON summary of session ranges + leftover liquidity.

Usage: python3 session_boxes.py [data/XAUUSD_M1.json] [out.png]
Sessions (Asia/Tehran): Asia 00:45-08:30, London 11:30-20:30, NY 16:30-01:30.
"""
import json, sys
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle
import matplotlib.dates as mdates

TEHRAN = ZoneInfo("Asia/Tehran")
SESSIONS = [  # name, start, end (Tehran), color
    ("Asia", (0, 45), (8, 30), "#3b82f6"),
    ("London", (11, 30), (20, 30), "#f59e0b"),
    ("NewYork", (16, 30), (1, 30), "#ef4444"),
]

def load(path):
    rows = json.load(open(path))
    bars = []
    for r in rows:
        t = datetime.fromtimestamp(r["time"], tz=timezone.utc)
        bars.append((t, r["open"], r["high"], r["low"], r["close"]))
    return sorted(bars)

def resample(bars, minutes=15):
    out = {}
    for t, o, h, l, c in bars:
        k = t.replace(minute=(t.minute // minutes) * minutes, second=0, microsecond=0)
        if k in out:
            b = out[k]; b[1] = max(b[1], h); b[2] = min(b[2], l); b[3] = c
        else:
            out[k] = [o, h, l, c]
    return [(k, *v) for k, v in sorted(out.items())]

def session_windows(first_day, last_day):
    """Yield (name, start_utc, end_utc, color) for Tehran session windows."""
    d = first_day - timedelta(days=1)
    while d <= last_day + timedelta(days=1):
        for name, (sh, sm), (eh, em), color in SESSIONS:
            start = datetime(d.year, d.month, d.day, sh, sm, tzinfo=TEHRAN)
            end = datetime(d.year, d.month, d.day, eh, em, tzinfo=TEHRAN)
            if end <= start:
                end += timedelta(days=1)
            yield name, start.astimezone(timezone.utc), end.astimezone(timezone.utc), color
        d += timedelta(days=1)

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else "data/XAUUSD_M1.json"
    out_png = sys.argv[2] if len(sys.argv) > 2 else "session-boxes.png"
    m1 = load(src)
    m15 = resample(m1, 15)
    # last 6 trading days for readability
    cutoff = m15[-1][0] - timedelta(days=6)
    view = [b for b in m15 if b[0] >= cutoff]
    first_day = view[0][0].astimezone(TEHRAN).date()
    last_day = view[-1][0].astimezone(TEHRAN).date()

    boxes = []
    for name, s, e, color in session_windows(first_day, last_day):
        inside = [b for b in m1 if s <= b[0] < e]
        if len(inside) < 30:
            continue
        hi = max(b[2] for b in inside); lo = min(b[3] for b in inside)
        boxes.append(dict(name=name, start=s, end=e, color=color, high=hi, low=lo,
                          open=inside[0][1], close=inside[-1][4]))

    # leftover liquidity: session high/low not swept by any later M1 bar
    last_t = m1[-1][0]
    for b in boxes:
        later = [x for x in m1 if x[0] >= b["end"]]
        b["high_swept"] = any(x[2] > b["high"] for x in later)
        b["low_swept"] = any(x[3] < b["low"] for x in later)

    fig, ax = plt.subplots(figsize=(20, 9))
    fig.patch.set_facecolor("#0e1116"); ax.set_facecolor("#0e1116")
    for t, o, h, l, c in view:
        col = "#26a69a" if c >= o else "#ef5350"
        x = mdates.date2num(t)
        ax.plot([x, x], [l, h], color=col, lw=0.7, zorder=3)
        ax.add_patch(Rectangle((x - 0.004, min(o, c)), 0.008, max(abs(c - o), 0.05),
                               facecolor=col, edgecolor=col, zorder=3))
    for b in boxes:
        if b["end"] < view[0][0]:
            continue
        x0, x1 = mdates.date2num(b["start"]), mdates.date2num(b["end"])
        ax.add_patch(Rectangle((x0, b["low"]), x1 - x0, b["high"] - b["low"],
                               facecolor=b["color"], alpha=0.10,
                               edgecolor=b["color"], lw=1.0, zorder=1))
        ax.text(x0, b["high"], f" {b['name']} {b['start'].astimezone(TEHRAN):%a %d} "
                f"H{b['high']:.1f} L{b['low']:.1f}", color=b["color"], fontsize=8,
                va="bottom", zorder=4)
        # leftover liquidity: extend unswept session H/L to chart end
        for lvl, swept, tag in [(b["high"], b["high_swept"], "H"), (b["low"], b["low_swept"], "L")]:
            if not swept:
                ax.plot([x1, mdates.date2num(last_t)], [lvl, lvl], color=b["color"],
                        lw=1.1, ls="--", alpha=0.9, zorder=2)
                ax.text(mdates.date2num(last_t), lvl,
                        f" leftover {b['name']} {b['start'].astimezone(TEHRAN):%a}{tag} {lvl:.2f}",
                        color=b["color"], fontsize=8, va="center", zorder=4)
    ax.set_title("XAUUSD M15 — Session Boxes (Tehran) Asia/London/NewYork + leftover liquidity\n"
                 "Source: Exness XAUUSDm M1 snapshots merged (demo feed)",
                 color="white", fontsize=13)
    ax.tick_params(colors="#c9d1d9")
    for s in ax.spines.values():
        s.set_color("#30363d")
    ax.grid(color="#21262d", lw=0.5)
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%a %d %H:%M", tz=TEHRAN))
    fig.autofmt_xdate(rotation=30)
    ax.set_xlim(mdates.date2num(view[0][0]), mdates.date2num(last_t) + 0.35)
    plt.tight_layout(); plt.savefig(out_png, dpi=110, facecolor=fig.get_facecolor())

    summary = dict(
        source="Exness XAUUSDm M1 merged snapshots, resampled M15",
        last_bar_utc=str(m1[-1][0]), last_close=m1[-1][4],
        sessions=[dict(name=b["name"],
                       start_tehran=str(b["start"].astimezone(TEHRAN)),
                       end_tehran=str(b["end"].astimezone(TEHRAN)),
                       high=b["high"], low=b["low"], open=b["open"], close=b["close"],
                       high_swept=b["high_swept"], low_swept=b["low_swept"])
                  for b in boxes])
    print(json.dumps(summary, indent=1))

if __name__ == "__main__":
    main()
