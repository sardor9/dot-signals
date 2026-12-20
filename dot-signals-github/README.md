# DOT SIGNALS — GitHub Actions edition

This package keeps the supplied DOT SIGNALS dashboard design and adds a scheduled Python scanner.

## What runs in the cloud
- GitHub Actions runs `scanner.py` on a 5-minute schedule (and on manual dispatch).
- Scanner reads **closed** Binance USDⓈ-M Futures candles.
- Strategy logic is ported from the supplied HTML: H4→M15, D1→H1 and H1→M5, including C2/C3, C2/C4, CISD and protected swing.
- Telegram sends only new active/TP1 signals.
- `state/notified.json` is committed to the repository to prevent duplicate alerts.
- `public/signals.json` is the latest cloud snapshot.
- `public/index.html` is the original dashboard design with a small cloud-snapshot status indicator.

## 1. Create a GitHub repository
Create a **private** repository (recommended), upload all files from this folder, and use the `main` branch.

## 2. Add GitHub Secrets
Repository → Settings → Secrets and variables → Actions → New repository secret:
- `TELEGRAM_BOT_TOKEN` = your bot token
- `TELEGRAM_CHAT_ID` = your chat ID

Never put bot tokens in HTML, Python source, or a public repository.

## 3. Optional Actions Variables
Repository → Settings → Secrets and variables → Actions → Variables:
- `TOP_N` = `20`
- `COINS` = `BTCUSDT,ETHUSDT,SOLUSDT,BNBUSDT,XRPUSDT` (leave blank to use top volume pairs)
- `TP1_R` = `1`
- `TP2_R` = `2`
- `SIGNAL_AGE_DAYS` = `3`
- `PAIR_H4` = `true`
- `PAIR_D1` = `true`
- `PAIR_H1` = `true`

The default scan list is the five symbols above. To scan top volume symbols instead, set `COINS` to an empty value and `TOP_N` to the desired count.

## 4. Enable GitHub Actions
Repository → Actions → enable workflows. Open “DOT SIGNALS scanner” → Run workflow to test immediately.
GitHub scheduled jobs are best-effort and can be delayed; GitHub Actions is not a guaranteed real-time 24/7 server. Public repositories may have different scheduling behavior; a private repo is recommended for secrets.

## 5. Publish the dashboard
Repository → Settings → Pages:
- Source: Deploy from a branch
- Branch: `main`
- Folder: `/public`
Save. After GitHub Pages publishes, open the Pages URL. The dashboard design is retained. The `signals.json` snapshot is written by the scanner workflow.

## Important behavior and limitations
- The Python backend currently scans Binance USDⓈ-M Futures only. The supplied HTML had Binance Futures, Binance Spot and Bybit auto-fallback; this cloud port deliberately uses Binance Futures as the stable scheduled source. It does not yet port the UI's fee/position-size analytics into the Python scanner.
- Strategy detection is ported from the supplied HTML's JavaScript engine. Compare sample signals against TradingView before relying on them.
- The dashboard's original browser-side scanner remains in the HTML as a local fallback; the cloud workflow independently sends Telegram alerts.
- `signals.json` is a snapshot for inspection; this first version does not replace all dashboard cards/history with the cloud snapshot.
- No order execution is performed. Alerts are informational, not financial advice.

## Troubleshooting
- No Telegram message: verify the bot token/chat ID secrets, start a conversation with the bot, then use Run workflow.
- No signals: this is normal until the strategy conditions occur.
- Workflow failed: open Actions → latest run → scanner step and inspect logs.
- Duplicate alerts: `state/notified.json` is the persistent deduplication store. Do not delete it unless you intentionally want old signals to notify again.
