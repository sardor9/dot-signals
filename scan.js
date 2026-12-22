'use strict';
/* Dot Signals → Telegram (GitHub Actions uchun). PRO ● signallari (HTF sweep + CISD), faqat xabar yuboradi — savdo qilmaydi.
   Dvigatel (engine.js) dashboard (dot-signals_15.html) dagi bilan bir xil. */
const fs = require('fs'); const path = require('path');
const engine = require('./engine');

const MS = { '5m': 3e5, '15m': 9e5, '1h': 36e5, '4h': 144e5, '1d': 864e5 };
const PAIRS = { d1h1: { name: 'D1→H1', htf: '1d', ltf: '1h' }, h4m15: { name: 'H4→M15', htf: '4h', ltf: '15m' }, h1m5: { name: 'H1→M5', htf: '1h', ltf: '5m' } };
const STABLE_RE = /^(USD1|U|RLUSD|USDC|USDE|USDS|USDP|USDD|FDUSD|TUSD|BUSD|DAI|PYUSD|AEUR|EURI|EUR|TRY|BFUSD|XUSD|USDX|UST|SUSD|GUSD|LUSD|CUSD|AUSD)$|USD$/;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function loadConfig(env = process.env) {
  const n = (k, d) => (env[k] !== undefined && env[k] !== '' ? +env[k] : d), s = (k, d) => (env[k] !== undefined && env[k] !== '' ? env[k] : d);
  return {
    tgToken: s('TG_TOKEN', ''), tgChat: s('TG_CHAT', ''), tgBase: s('TG_BASE', 'https://api.telegram.org'), dryRun: s('DRY_RUN', '') === '1', testMessage: s('TEST_MESSAGE', '') === 'true',
    pairs: s('PAIRS', 'd1h1').split(',').map(x => x.trim()).filter(x => PAIRS[x]), topN: n('TOP_N', 20), maxAgeBars: n('MAX_AGE_BARS', 3), r1: n('R1', 1), r2: n('R2', 2), maxLev: n('MAX_LEV', 25),
    sources: s('SOURCES', 'bs,bitget,bf,by').split(',').map(x => x.trim()).filter(Boolean),
    bases: { bs: s('BS_BASE', 'https://data-api.binance.vision'), bf: s('BF_BASE', 'https://fapi.binance.com'), by: s('BY_BASE', 'https://api.bybit.com'), bitget: s('BITGET_BASE', 'https://api.bitget.com') },
    block: s('BLOCK', 'USD1,U,RLUSD,USDC,USDE,FDUSD,NVDAB,SOXLB'), stateFile: s('STATE_FILE', path.join(__dirname, 'state', 'sent.json')),
    heartbeatHour: n('HEARTBEAT_UTC_HOUR', 4), concurrency: n('CONCURRENCY', 5),
    dataFile: s('DATA_FILE', path.join(__dirname, 'docs', 'data.json')), historyDays: n('HISTORY_DAYS', 14), summaryFile: s('GITHUB_STEP_SUMMARY', ''),
  };
}

async function getJson(url, { retries = 2, timeoutMs = 15000 } = {}) {
  for (let a = 0; ; a++) {
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'dot-signals-bot' } });
      if (r.ok) return await r.json();
      const e = new Error('HTTP ' + r.status); e.status = r.status; throw e;
    } catch (e) {
      const st = e.status; const retry = (!st || st === 429 || st >= 500) && a < retries;   // 451/403 (geo-blok) — qayta urinmaymiz
      if (!retry) throw e; await sleep(700 * (a + 1));
    } finally { clearTimeout(tm); }
  }
}

/* ---------- ma'lumot manbalari (hammasi ochiq, kalitsiz) ---------- */
const okSym = s => /^[A-Z0-9]+USDT$/.test(s) && !/(UP|DOWN|BULL|BEAR)USDT$/.test(s);
function makeSources(cfg) {
  const B = cfg.bases;
  const byIv = { '5m': '5', '15m': '15', '1h': '60' }, bgIv = { '5m': '5m', '15m': '15m', '1h': '1H' };
  return {
    bs: { name: 'Binance Spot', tvT: 'BINANCE:{s}',
      universe: async () => (await getJson(B.bs + '/api/v3/ticker/24hr')).filter(x => okSym(x.symbol)).sort((a, b) => +b.quoteVolume - +a.quoteVolume).map(x => x.symbol),
      klines: async (s, tf) => (await getJson(`${B.bs}/api/v3/klines?symbol=${s}&interval=${tf}&limit=1000`)).map(x => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })) },
    bitget: { name: 'Bitget', tvT: 'BITGET:{s}.P',
      universe: async () => (await getJson(B.bitget + '/api/v2/mix/market/tickers?productType=usdt-futures')).data.filter(x => okSym(x.symbol)).sort((a, b) => +(b.usdtVolume ?? b.quoteVolume) - +(a.usdtVolume ?? a.quoteVolume)).map(x => x.symbol),
      klines: async (s, tf) => (await getJson(`${B.bitget}/api/v2/mix/market/candles?symbol=${s}&productType=usdt-futures&granularity=${bgIv[tf]}&limit=1000`)).data.map(x => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })).sort((a, b) => a.t - b.t) },
    bf: { name: 'Binance Futures', tvT: 'BINANCE:{s}.P',
      universe: async () => (await getJson(B.bf + '/fapi/v1/ticker/24hr')).filter(x => okSym(x.symbol)).sort((a, b) => +b.quoteVolume - +a.quoteVolume).map(x => x.symbol),
      klines: async (s, tf) => (await getJson(`${B.bf}/fapi/v1/klines?symbol=${s}&interval=${tf}&limit=1000`)).map(x => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })) },
    by: { name: 'Bybit', tvT: 'BYBIT:{s}.P',
      universe: async () => (await getJson(B.by + '/v5/market/tickers?category=linear')).result.list.filter(x => okSym(x.symbol)).sort((a, b) => +b.turnover24h - +a.turnover24h).map(x => x.symbol),
      klines: async (s, tf) => (await getJson(`${B.by}/v5/market/kline?category=linear&symbol=${s}&interval=${byIv[tf]}&limit=1000`)).result.list.map(x => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })).sort((a, b) => a.t - b.t) },
  };
}
const looksStable = bars => { let hi = -Infinity, lo = Infinity, sum = 0; for (const b of bars) { if (b.h > hi) hi = b.h; if (b.l < lo) lo = b.l; sum += b.c; } const avg = sum / bars.length; return avg > 0.97 && avg < 1.03 && (hi / lo - 1) < 0.02; };

/* ---------- Telegram ---------- */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function sendTg(cfg, text, { silent = false, url } = {}) {
  if (cfg.dryRun) { console.log(`[DRY ${silent ? 'silent' : 'notify'}]\n${text}\n`); return true; }
  const body = { chat_id: cfg.tgChat, text, parse_mode: 'HTML', disable_web_page_preview: true, disable_notification: !!silent };
  if (url) body.reply_markup = { inline_keyboard: [[{ text: '📈 TradingView', url }]] };
  try {
    const r = await fetch(`${cfg.tgBase}/bot${cfg.tgToken}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.ok) { console.error('Telegram xatosi:', r.status, j && j.description); return false; }
    return true;
  } catch (e) { console.error('Telegram ga ulanib bo\'lmadi:', e.message); return false; }
}

/* Toshkent vaqti: bugun bo'lsa faqat soat, aks holda sana bilan */
function tashkent(t) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).map(x => [x.type, x.value])); return { day: p.year + '-' + p.month + '-' + p.day, dm: p.day + '.' + p.month, hm: p.hour + ':' + p.minute }; }
function tmLabel(t, now) { const a = tashkent(t), b = tashkent(now); return (a.day === b.day ? a.hm : a.dm + ' ' + a.hm) + ' (Toshkent)'; }
function fmt(p) { const a = Math.abs(p); const d = a >= 1000 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 5 : 8; return (+p.toFixed(d)).toString(); }

function buildMessage(g, cfg, srcName, now, conflict) {
  const bull = g.side === 'BUY', slPct = Math.abs(g.entry - g.sl) / g.entry;
  const lev = Math.max(1, Math.min(cfg.maxLev, Math.floor(1 / (2 * slPct + 0.005))));
  return [
    `${bull ? '🟢' : '🔴'} <b>${g.side} ${esc(g.sym)}</b> · ${esc(g.pair)}`,
    `#DotSignals #PRO #${esc(g.sym)} #${g.side}`, '',
    `Entry: <code>${fmt(g.entry)}</code>`,
    `SL (●): <code>${fmt(g.sl)}</code> (${bull ? '−' : '+'}${(slPct * 100).toFixed(2)}%)`,
    `TP1 (${cfg.r1}R): <code>${fmt(g.tp1)}</code>`,
    `TP2 (${cfg.r2}R): <code>${fmt(g.tp2)}</code>`, '',
    `Leverage ≤ ${lev}x (likvidatsiya ≥ 2×SL, izolyatsiya)`,
    `Model: ${esc(g.pattern || '')} · Vaqt: ${tmLabel(g.time, now)}`,
    `Manba: ${esc(srcName)}`,
    ...(conflict ? ['⚠️ Shu coinda qarama-qarshi signal ham bor'] : []),
  ].join('\n');
}

/* ---------- holat ---------- */
function loadState(file) { try { const s = JSON.parse(fs.readFileSync(file, 'utf8')); s.sent = s.sent || {}; s.meta = s.meta || {}; return s; } catch (e) { return { sent: {}, meta: {} }; } }
function saveState(file, st) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(st, null, 1) + '\n'); }

/* ---------- dashboard uchun data.json (GitHub Pages) ---------- */
function writeData(cfg, src, key, r, now) {
  if (!cfg.dataFile) return;
  const signals = r.hist.sort((a, b) => b.time - a.time).map(g => { const o = { ...g }; delete o.ageBars; return o; });
  const out = { version: 1, updated: now, source: src.name, srcKey: key, tvTemplate: src.tvT, pairs: cfg.pairs.map(p => PAIRS[p].name), topN: cfg.topN, block: cfg.block, maxAgeBars: cfg.maxAgeBars, historyDays: cfg.historyDays, prices: r.prices, signals };
  fs.mkdirSync(path.dirname(cfg.dataFile), { recursive: true }); fs.writeFileSync(cfg.dataFile, JSON.stringify(out));
}

/* ---------- skaner ---------- */
async function scanWith(src, universe, cfg, now) {
  const found = [], hist = [], prices = {}; let total = 0, fails = 0;
  for (const pk of cfg.pairs) {
    const P = PAIRS[pk], ltfMs = MS[P.ltf], htfMs = MS[P.htf]; const queue = universe.slice();
    const worker = async () => {
      for (let sym = queue.shift(); sym; sym = queue.shift()) {
        total++;
        let bars; try { bars = (await src.klines(sym, P.ltf)).filter(b => b.t + ltfMs <= now); } catch (e) { fails++; continue; }
        if (bars.length < 100 || looksStable(bars)) continue;
        prices[sym] = bars[bars.length - 1].c;
        for (const s of engine.computeAll(bars, htfMs, ltfMs, cfg.r1, cfg.r2)) {
          const g = { ...s, sym, pairKey: pk, pair: P.name, htf: P.htf, ltf: P.ltf, ltfMs, id: [sym, pk, s.side, s.brkTime].join('|') };
          g.ageBars = (now - (s.time + ltfMs)) / ltfMs;
          if (g.ageBars < 0) continue;
          if (now - s.time <= cfg.historyDays * 864e5) hist.push(g);
          if (s.status === 'ACTIVE' && g.ageBars <= cfg.maxAgeBars) found.push(g);
        }
      }
    };
    await Promise.all(Array.from({ length: cfg.concurrency }, worker));
  }
  return { found, hist, prices, total, fails };
}

async function run(cfg, { now = Date.now() } = {}) {
  if (!cfg.dryRun && (!cfg.tgToken || !cfg.tgChat)) { console.error('TG_TOKEN va TG_CHAT topilmadi. GitHub: Settings → Secrets and variables → Actions ga qo\'shing.'); return { exitCode: 1 }; }
  const st = loadState(cfg.stateFile); const SRC = makeSources(cfg); const today = tashkent(now).day;
  if (cfg.testMessage) { const ok = await sendTg(cfg, '✅ Dot Signals test xabari: Telegram ulanishi ishlayapti.', { silent: true }); console.log('Test xabari:', ok ? 'yuborildi' : 'YUBORILMADI'); return { exitCode: ok ? 0 : 1 }; }
  const block = new Set(cfg.block.toUpperCase().split(/[\s,;]+/).filter(Boolean).map(x => x.replace(/USDT$/, '')));
  let used = null, result = null, lastErr = null, usedKey = null;
  for (const key of cfg.sources) {
    const src = SRC[key]; if (!src) continue;
    let uni;
    try { uni = (await src.universe()).filter(s => !block.has(s.replace(/USDT$/, '')) && !STABLE_RE.test(s.replace(/USDT$/, ''))).slice(0, cfg.topN); if (!uni.length) throw new Error('coinlar ro\'yxati bo\'sh'); }
    catch (e) { lastErr = `${src.name}: ${e.message}`; console.log('Manba ishlamadi —', lastErr); continue; }
    const r = await scanWith(src, uni, cfg, now);
    if (r.total && r.fails / r.total > 0.5) { lastErr = `${src.name}: ${r.fails}/${r.total} so'rov xato`; console.log('Manba ishlamadi —', lastErr); continue; }
    used = src; usedKey = key; result = r; break;
  }
  if (!used) {
    console.error('Hamma ma\'lumot manbalari ishlamadi. Oxirgi xato:', lastErr);
    if (!st.meta.lastErrorAt || now - st.meta.lastErrorAt > 6 * 36e5) { if (await sendTg(cfg, `⚠️ Dot Signals: ma'lumot manbalari ochilmadi.\n${esc(lastErr || '')}`)) st.meta.lastErrorAt = now; }
    saveState(cfg.stateFile, st); return { exitCode: 1 };
  }
  console.log(`Manba: ${used.name} · ${result.total} so'rov, ${result.fails} xato · yangi signal nomzodlari (yoshi ≤ ${cfg.maxAgeBars} sham): ${result.found.length}`);
  const act = result.hist.filter(g => g.status === 'ACTIVE' || g.status === 'TP1').sort((a, b) => b.time - a.time);
  console.log(`Faol signallar (yoshidan qat'i nazar): ${act.length} ta` + (act.length ? ' — ' + act.slice(0, 8).map(g => `${g.sym} ${g.side} (${(g.ageBars * (MS[g.ltf] / 36e5)).toFixed(1)} soat oldin)`).join(', ') : ''));
  writeData(cfg, used, usedKey, result, now);
  const sides = {}; for (const g of result.found) (sides[g.sym] = sides[g.sym] || new Set()).add(g.side);
  let sentNow = 0;
  for (const g of result.found.filter(x => !st.sent[x.id]).sort((a, b) => a.time - b.time)) {
    const ok = await sendTg(cfg, buildMessage(g, cfg, used.name, now, sides[g.sym].size > 1), { url: 'https://www.tradingview.com/chart/?symbol=' + used.tvT.replace('{s}', g.sym) });
    if (ok) { st.sent[g.id] = now; sentNow++; console.log('Yuborildi:', g.id); } else console.log('Yuborilmadi (keyingi safar qayta uriniladi):', g.id);
  }
  for (const [id, t] of Object.entries(st.sent)) if (now - t > 7 * 864e5) delete st.sent[id];   // 7 kundan eskilarini tozalaymiz
  if (cfg.heartbeatHour >= 0 && new Date(now).getUTCHours() === cfg.heartbeatHour && st.meta.lastHeartbeatDay !== today) {
    const last24 = Object.values(st.sent).filter(t => now - t <= 864e5).length;
    if (await sendTg(cfg, `🟢 Dot Signals ishlayapti\nManba: ${esc(used.name)} · Top ${cfg.topN} · ${cfg.pairs.map(p => PAIRS[p].name).join(' + ')}\nOxirgi 24 soatda: ${last24} ta signal`, { silent: true })) st.meta.lastHeartbeatDay = today;
  }
  saveState(cfg.stateFile, st);
  if (cfg.summaryFile) { try { fs.appendFileSync(cfg.summaryFile, `### Dot Signals\n- Manba: **${used.name}** · ${result.total} so'rov, ${result.fails} xato\n- Yangi signal nomzodlari (yoshi ≤ ${cfg.maxAgeBars} sham): **${result.found.length}**, yuborildi: **${sentNow}**\n- Faol signallar (har qanday yosh): **${act.length}**\n` + (act.length ? '\n| Coin | Tomon | Yosh |\n|---|---|---|\n' + act.slice(0, 10).map(g => `| ${g.sym} | ${g.side} | ${(g.ageBars * (MS[g.ltf] / 36e5)).toFixed(1)} soat |`).join('\n') + '\n' : '')); } catch (e) { /* */ } }
  return { exitCode: 0, sent: sentNow, source: used.name, candidates: result.found.length, active: act.length };
}

if (require.main === module) run(loadConfig()).then(r => process.exit(r.exitCode)).catch(e => { console.error('FATAL:', e.message); process.exit(1); });
module.exports = { run, loadConfig, buildMessage, tmLabel, tashkent, fmt, makeSources, PAIRS, MS };
