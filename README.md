# Dot Signals → Telegram (GitHub Actions)

D1→H1 **PRO ●** signallarini (HTF sweep + CISD) har soat tekshiradi va **Telegramga xabar** yuboradi. Savdo qilmaydi, faqat signal.
Dvigatel (`engine.js`) dashboard (`dot-signals_15.html`) dagi bilan **aynan bir xil**, ma'lumot manbai ham bir xil (Binance Spot), shuning uchun signallar mos keladi.
H4 bot (`h4bot`) kabi: GitHub Actions + Telegram + cron-job.org.

## Qadamlar

**1. Yangi repo.** GitHub → New repository → nom: `dot-signals-bot`. **Dashboard (Pages) bepul hisobda faqat Public repoda ishlaydi** (h4bot kabi). Public bo'lsa signallar ro'yxati ham hamma uchun ochiq bo'ladi (Telegram token/chat esa Secrets da, ko'rinmaydi). Dashboard kerak bo'lmasa Private qiling: Telegram signallari baribir ishlaydi. *Add file → Upload files*: shu papka ichidagi **hamma narsani** (`.github` papkasi ham!) sudrab tashlang → Commit.
> Windows'da `.github` ko'rinadi. Macda ko'rinmasa: `Cmd + Shift + .`

**2. Secrets.** Repo → Settings → Secrets and variables → Actions → New repository secret:
- `TG_TOKEN` — Telegram bot tokeni (h4bot dagisini ishlatsangiz bo'ladi)
- `TG_CHAT` — chat ID

**3. Test.** Actions → "Dot Signals" → Run workflow → `test` ni ✓ qiling → Run. Telegramga "✅ Dot Signals test xabari" kelishi kerak.
Kelmasa: botga avval `/start` yozing, `TG_CHAT` to'g'riligini tekshiring.

**4. Oddiy ishga tushirish.** Run workflow (test belgisiz). Logda `Manba: Binance Spot · 20 so'rov ...` yozuvi chiqadi. Signal bo'lsa Telegramga keladi.

**5. Har soat avtomatik (cron-job.org, h4bot kabi).**
GitHub token: Settings → Developer settings → Fine-grained tokens → faqat shu repo, ruxsat **Actions: Read and write**.
cron-job.org → Create cronjob:
- URL: `https://api.github.com/repos/<GITHUB_USER>/dot-signals-bot/actions/workflows/dot-signals.yml/dispatches`
- Method: `POST`
- Headers: `Authorization: Bearer <TOKEN>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`
- Body: `{"ref":"main"}`
- Jadval: **har soatda, 02-daqiqada** (D1→H1 signali soat boshida shakllanadi). Muvaffaqiyatli javob: 204.

GitHub'ning o'z jadvali (`17 * * * *`) zaxira sifatida yoqilgan. U kechikadi, lekin takror xabar yubormaydi (`state/sent.json` dedupe).

## Dashboard (GitHub Pages)
Har soat Action `docs/data.json` ni yangilaydi, `docs/index.html` shuni ko'rsatadi (statistika, faol signallar P/L, tarix, Tahlil hisoboti, komissiya sozlamalari).
1. Repo → **Settings → Pages → Source: GitHub Actions** (bir marta).
2. Actions → Dot Signals → Run workflow. Tugagach manzil: `https://<GITHUB_USER>.github.io/dot-signals-bot/` (run sahifasida ham ko'rinadi).
3. Sahifa tepasida "yangilangan HH:MM" yozuvi bor. 3 soatdan eski bo'lsa **qizil ogohlantirish** chiqadi: demak Action ishlamayapti.

Dashboard ma'lumotni github.io dan oladi (Binance kerak emas), shuning uchun VPN kerak bo'lmasligi mumkin. Narx har soat yangilanadi. Brauzer Binance'ga ulana olsa, faol signallar narxi har 15 soniyada jonlanadi.

## Signal kelmayapti? Shu tartibda tekshiring
1. **Dashboard** ochilmayaptimi yoki "data.json topilmadi" / "ma'lumot eski" desa, Action ishlamayapti (2–3-bandlar).
2. **Actions** bo'limida "Dot Signals" runlari bormi? Yo'q bo'lsa: `.github` papkasi yuklanmagan yoki cron-job.org ishlamayapti (cron-job.org → History: javob **204** bo'lishi kerak; 401/403 — token, 404 — URL yoki fayl nomi xato).
3. **Run workflow → test ✓** → Telegramga "✅ test" kelmasa: Secrets (`TG_TOKEN`, `TG_CHAT`) yoki botga `/start` yozilmagan.
4. **Run workflow → `max_age_bars` = 72** → oxirgi 3 kundagi *hali faol* signallar yuboriladi. Run logida (yoki "Summary" tabida) **"Faol signallar: N ta"** yozuvi bor:
   - N = 0 → hozir faol signal yo'q (D1→H1 signallari kam, ba'zan bir necha soat jim bo'ladi). Bu xato emas.
   - N > 0 lekin Telegramga kelmadi → logda "Telegram xatosi" qatorini o'qing.
5. Logda hamma manba uchun "HTTP 451/403" chiqsa — ⚠️ xabari keladi (GitHub serverlari bloklangan).

## Nima keladi
```
🟢 BUY BTCUSDT · D1→H1
#DotSignals #PRO #BTCUSDT #BUY

Entry / SL (●) / TP1 (1R) / TP2 (2R)
Leverage ≤ Nx (likvidatsiya ≥ 2×SL, izolyatsiya)
Model: C2/C3 · Vaqt: 19:00 (Toshkent)
```
- Vaqt Toshkent bo'yicha, bugun bo'lmasa sana bilan.
- Har kuni 09:00 (Toshkent) **ovozsiz** "🟢 ishlayapti" xabari: signal bo'lmagan kunlarda ham bot tirikligini bilasiz.
- Hamma ma'lumot manbalari ishlamasa — ⚠️ xabar (6 soatda ko'pi bilan bir marta).

**Muhim:** Entry — signal shamining yopilish narxi. Xabar kelganda narx allaqachon uzoqlashgan bo'lishi mumkin; kirishdan oldin hozirgi narxni va SL masofasini tekshiring.

## Sozlamalar (`.github/workflows/dot-signals.yml` → `env`)
| Nom | Standart | Ma'nosi |
|---|---|---|
| `PAIRS` | `d1h1` | `d1h1`, `h4m15`, `h1m5` (vergul bilan). H4→M15 va H1→M5 uchun jadvalni tez-tez qiling |
| `TOP_N` | `20` | hajm bo'yicha eng katta N ta coin |
| `MAX_AGE_BARS` | `3` | signal shuncha shamdan eski bo'lsa yuborilmaydi |
| `MAX_LEV` | `25` | xabardagi leverage chegarasi |
| `HEARTBEAT_UTC_HOUR` | `4` | kunlik "ishlayapti" soati (UTC). `-1` — o'chirish |
| `SOURCES` | `bs,bitget,bf,by` | manba tartibi: Binance Spot, Bitget, Binance Futures, Bybit |
| `BLOCK` | `USD1,U,RLUSD,...` | taqiqlangan coinlar (stabil coinlar avtomatik chiqariladi) |

## Muammolar
- **Logda "Manba ishlamadi — Binance Spot: HTTP 451"**: normal. GitHub serverlari AQSHda, ba'zi manbalar ularni bloklaydi. Bot keyingi manbaga o'tadi (logda qaysi manba ishlatilgani ko'rinadi).
- **"Holatni saqlash" qadami xato**: Settings → Actions → General → Workflow permissions → **Read and write**.
- **Signal keldi, lekin dashboardda boshqacha**: manba boshqa bo'lishi mumkin (xabar oxirida "Manba: …" yozilgan).
