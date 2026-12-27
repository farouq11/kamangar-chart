# Kamangar Chart — تردینگ‌ویوی داخلی ما

چارت داخلی و همیشگی خودمان برای XAUUSD و مدل HUNTING؛ بدون وابستگی به TradingView، بدون CDN، آفلاین کار می‌کند.

Internal, permanent TradingView-like chart for XAUUSD / HUNTING. Zero dependencies, no CDN, works offline.

## اجرا / Run

```sh
cd kamangar-chart
python3 -m http.server 8765
# open http://localhost:8765
```

(باز کردن مستقیم فایل با `file://` کار نمی‌کند چون مرورگر fetch داده را بلاک می‌کند.)

## امکانات / Features

- کندل XAUUSD با تایم‌فریم M1 / M5 / M15 / H1 (از داده M1 ساخته می‌شود)
- باکس سشن جدا: آسیا ۰۰:۴۵–۰۸:۳۰، لندن ۱۱:۳۰–۲۰:۳۰، نیویورک ۱۶:۳۰–۰۱:۳۰ (تهران) + سقف/کف هر سشن
- خط نقدینگی جامانده: سقف/کف سشن‌های ۵ روز اخیر که هنوز هانت نشده‌اند
- رسم زون/POI مستطیلی و خط افقی، ذخیره در localStorage
- EMA 20/50، کراس‌هیر با OHLC، پن با درگ، زوم با اسکرول به سمت نشانگر، پینچ دو انگشتی، دکمه‌های +/−/⌂ و دابل‌کلیک برای بازنشانی
- واچ‌لیست: طلا، یورو، پوند، نزدک، داو — زون‌های هر نماد جدا ذخیره می‌شود
- بارگذاری فایل JSON کندل از دکمه 📂

## داده / Data — صادقانه

- لایو طلا: Binance PAXGUSDT (پروکسی)، یورو: Binance EURUSDT (پروکسی). پوند/نزدک/داو: Yahoo ‏(GBPUSD=X / NQ=F / YM=F)؛ یاهو هدر CORS نمی‌دهد، پس در مرورگر معمولاً اتصال مستقیم نمی‌شود و اسنپ‌شات کش‌شده همراه پروژه با برچسب «کش‌شده، لایو نیست» نشان داده می‌شود. هیچ قیمت جعلی به اسم لایو نداریم.

- داده همراه پروژه (`data/xauusd-m1.json`) **کش‌شده و غیرزنده** است: اسنپ‌شات فید دموی اکسنس + فال‌بک Dukascopy، تا ۲۴ دسامبر ۲۰۲۶. هدر چارت همیشه منبع و آخرین کندل را نشان می‌دهد؛ قیمت زنده جعلی نداریم.
- تازه‌سازی داده عمومی: `node tools/fetch-dukascopy.mjs` (Dukascopy datafeed، کندل M1 بید؛ فید و اسپردش با اکسنس فرق دارد).
- `tools/session_boxes.py` همان اندیکاتور باکس سشن پایتونی برای خروجی تصویری/گزارش است.

## معماری / Architecture

```
index.html      UI shell
js/data.js      adapter interface: load() -> {symbol, source, candles[{t,o,h,l,c}]}
js/chart.js     canvas renderer, sessions, liquidity, drawings (no deps)
data/           bundled cached candles
tools/          data refresh + python session boxes
```

آداپترها: `SampleAdapter` (داده همراه آفلاین)، `FileAdapter` (فایل کاربر)، `LivePAXG` در `js/live.js` (لایو، پیش‌فرض روشن).

## نقشه راه / Roadmap

1. فید اسپات واقعی XAUUSD از دیمن mt-use (HTTP) یا وب‌سوکت بروکر، جایگزین پروکسی PAXG.
2. نمادهای بیشتر (EURUSD, GBPUSD, Dow, Nasdaq) و واچ‌لیست.
3. ابزار بیشتر: فیبوناچی، خط روند، لیبل زون، خروجی عکس چارت برای ژورنال/X.
4. سینک زون‌های کشیده‌شده با نقشه سشن شکارها (خواندن/نوشتن JSON مشترک).
5. PWA برای نصب روی گوشی.

## مجوز / License

MIT


## حالت لایو
با باز کردن لینک، حالت لایو خودکار روشن است: تاریخچه M1 و تیک زنده از بایننس
(`data-api.binance.vision` + وب‌سوکت `data-stream.binance.vision`) برای
**PAXGUSDT** — طلای توکنیزه، پروکسی نزدیک اسپات، معامله ۲۴/۷ (آخر هفته هم،
وقتی XAUUSD بسته است). روی چارت با برچسب «PAXG لایو (پروکسی طلا)» مشخص است؛
قیمت دقیق اسپات نیست. دکمه «● لایو» خاموشش می‌کند و داده کش‌شده اکسنس برمی‌گردد.
اگر وب‌سوکت قطع شود، پولینگ REST هر ۱۰ ثانیه ادامه می‌دهد و اتصال با بک‌آف برمی‌گردد.
لینک دائمی: https://farouq11.github.io/kamangar-chart/
