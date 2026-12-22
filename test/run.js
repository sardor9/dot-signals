'use strict';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const engine = require('../engine'); const S = require('../scan');
const tests = []; const test = (n, f) => tests.push([n, f]);
const H = 36e5, D = 864e5;
const END = Date.UTC(2026, 11, 20, 4, 0, 0), NOW = END + 20e3;     // 04:00:20 UTC = 09:00 Toshkent

function genBars(seed, n = 1000, flat = false) {
  let s = seed, r = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296, p = flat ? 1 : 100, a = [];
  for (let i = 0; i < n; i++) { const o = p, vol = flat ? 0.0002 : 0.25, c = flat ? 1 + (r() - .5) * 0.0004 : o + (r() - .5) * vol * 8, h = Math.max(o, c) + r() * vol * (flat ? .2 : 3), l = Math.min(o, c) - r() * vol * (flat ? .2 : 3); a.push({ t: END - (n - i) * H, o, h, l, c }); p = c; }
  return a;
}
const forming = b => b.concat([{ t: END, o: b[b.length - 1].c, h: b[b.length - 1].c + .1, l: b[b.length - 1].c - .1, c: b[b.length - 1].c }]);
function findFresh() {
  for (let seed = 1; seed < 6000; seed++) { const bars = genBars(seed), f = engine.computeAll(bars, D, H, 1, 2).find(x => x.status === 'ACTIVE' && (NOW - (x.time + H)) / H <= 1); if (f) return { seed, bars, sig: f }; }
  throw new Error('seed topilmadi');
}
const F = findFresh();

async function mock() {
  const m = { tg: [], reqs: [], bsDown: false, bgDown: false, tgFail: 0 };
  const data = { AAAUSDT: forming(F.bars), BBBUSDT: forming(genBars(777777)), CCCUSDT: forming(genBars(888888)), XYZUSDT: forming(genBars(5, 1000, true)), USD1USDT: forming(genBars(6, 1000, true)), NVDABUSDT: forming(genBars(7)) };
  const vol = { AAAUSDT: 9, BBBUSDT: 8, CCCUSDT: 7, XYZUSDT: 6, USD1USDT: 10, NVDABUSDT: 5 };
  m.server = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      const u = new URL(req.url, 'http://x'), p = u.pathname; m.reqs.push(p + u.search);
      const send = (j, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
      if (p.startsWith('/tg/bot')) { if (m.tgFail > 0) { m.tgFail--; return send({ ok: false, description: 'Bad Request: chat not found' }, 400); } m.tg.push(JSON.parse(body)); return send({ ok: true, result: {} }); }
      if (p.startsWith('/bs/')) {
        if (m.bsDown) return send({ msg: 'Service unavailable from a restricted location' }, 451);
        if (p === '/bs/api/v3/ticker/24hr') return send(Object.keys(data).map(s => ({ symbol: s, quoteVolume: String(vol[s] * 1e9) })).concat([{ symbol: 'BTCUPUSDT', quoteVolume: '1e12' }]));
        if (p === '/bs/api/v3/klines') return send((data[u.searchParams.get('symbol')] || []).map(b => [b.t, String(b.o), String(b.h), String(b.l), String(b.c), '1', b.t + H - 1]));
      }
      if (p.startsWith('/bg/')) {
        if (m.bgDown) return send({ code: '40001', msg: 'down' }, 503);
        if (p === '/bg/api/v2/mix/market/tickers') return send({ code: '00000', data: Object.keys(data).map(s => ({ symbol: s, usdtVolume: String(vol[s] * 1e9) })) });
        if (p === '/bg/api/v2/mix/market/candles') return send({ code: '00000', data: (data[u.searchParams.get('symbol')] || []).map(b => [String(b.t), String(b.o), String(b.h), String(b.l), String(b.c), '1', '1']) });
      }
      send({ error: 'unknown' }, 404);
    });
  });
  await new Promise(r => m.server.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + m.server.address().port;
  m.env = { TG_TOKEN: 'TOK', TG_CHAT: '42', TG_BASE: base + '/tg', BS_BASE: base + '/bs', BITGET_BASE: base + '/bg', HEARTBEAT_UTC_HOUR: '-1', SOURCES: 'bs,bitget', TOP_N: '5', STATE_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ds-')), 'sent.json'), DATA_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dd-')), 'data.json') };
  m.cfg = over => S.loadConfig({ ...m.env, ...over }); m.stop = () => new Promise(r => m.server.close(r));
  return m;
}

test('signal → bitta Telegram xabari (H4 bot uslubida); 2-marta ishga tushirishda takror yo\'q', async () => {
  const m = await mock(); const r1 = await S.run(m.cfg(), { now: NOW });
  assert.strictEqual(r1.exitCode, 0); assert(m.tg.length >= 1, 'xabar yo\'q');
  const msg = m.tg.find(x => x.text.includes('AAAUSDT')); assert(msg, 'AAAUSDT xabari yo\'q');
  assert(/^(🟢|🔴) <b>(BUY|SELL) AAAUSDT<\/b> · D1→H1/.test(msg.text), msg.text); assert(msg.text.includes('#DotSignals #PRO #AAAUSDT'));
  for (const k of ['Entry:', 'SL (●):', 'TP1 (1R):', 'TP2 (2R):', 'Leverage ≤', 'Manba: Binance Spot', '(Toshkent)']) assert(msg.text.includes(k), k);
  assert.strictEqual(msg.chat_id, '42'); assert.strictEqual(msg.parse_mode, 'HTML'); assert(msg.reply_markup.inline_keyboard[0][0].url.includes('BINANCE:AAAUSDT'));
  const n1 = m.tg.length; const r2 = await S.run(m.cfg(), { now: NOW + 600e3 }); assert.strictEqual(m.tg.length, n1, 'takror xabar'); assert.strictEqual(r2.sent, 0); await m.stop();
});
test('Telegram xato bersa signal "yuborildi" deb belgilanmaydi va keyingi safar qayta uriniladi', async () => {
  const m = await mock(); m.tgFail = 1000; await S.run(m.cfg(), { now: NOW }); assert.strictEqual(m.tg.length, 0);
  const st = JSON.parse(fs.readFileSync(m.env.STATE_FILE, 'utf8')); assert.deepStrictEqual(st.sent, {});
  m.tgFail = 0; await S.run(m.cfg(), { now: NOW + 600e3 }); assert(m.tg.some(x => x.text.includes('AAAUSDT')), 'qayta urinish ishlamadi'); await m.stop();
});
test('birinchi manba (Binance) 451 bersa Bitget ga o\'tadi', async () => {
  const m = await mock(); m.bsDown = true; const r = await S.run(m.cfg(), { now: NOW });
  assert.strictEqual(r.exitCode, 0); assert.strictEqual(r.source, 'Bitget'); const msg = m.tg.find(x => x.text.includes('AAAUSDT')); assert(msg && msg.text.includes('Manba: Bitget') && msg.reply_markup.inline_keyboard[0][0].url.includes('BITGET:AAAUSDT.P')); await m.stop();
});
test('hamma manba ishlamasa: xato kodi 1, ogohlantirish 6 soatda bir marta', async () => {
  const m = await mock(); m.bsDown = true; m.bgDown = true; const r1 = await S.run(m.cfg(), { now: NOW }); assert.strictEqual(r1.exitCode, 1);
  assert.strictEqual(m.tg.length, 1); assert(m.tg[0].text.includes('ma\'lumot manbalari ochilmadi'));
  await S.run(m.cfg(), { now: NOW + 3600e3 }); assert.strictEqual(m.tg.length, 1, '6 soat ichida ikkinchi ogohlantirish'); await S.run(m.cfg(), { now: NOW + 7 * 3600e3 }); assert.strictEqual(m.tg.length, 2); await m.stop();
});
test('kunlik "ishlayapman" xabari: faqat belgilangan soatda, kuniga bir marta, ovozsiz', async () => {
  const m = await mock(); const c = m.cfg({ HEARTBEAT_UTC_HOUR: '4' }); await S.run(c, { now: NOW });
  const hb = m.tg.filter(x => x.text.startsWith('🟢 Dot Signals ishlayapti')); assert.strictEqual(hb.length, 1); assert.strictEqual(hb[0].disable_notification, true);
  await S.run(c, { now: NOW + 600e3 }); assert.strictEqual(m.tg.filter(x => x.text.startsWith('🟢 Dot Signals ishlayapti')).length, 1, 'bir kunda ikki marta');
  const m2 = await mock(); await S.run(m2.cfg({ HEARTBEAT_UTC_HOUR: '9' }), { now: NOW }); assert.strictEqual(m2.tg.filter(x => x.text.startsWith('🟢 Dot')).length, 0, 'noto\'g\'ri soatda'); await m.stop(); await m2.stop();
});
test('stabil/qora ro\'yxatdagi coinlar so\'ralmaydi yoki o\'tkazib yuboriladi', async () => {
  const m = await mock(); await S.run(m.cfg({ TOP_N: '10' }), { now: NOW });
  assert(!m.reqs.some(r => /USD1USDT|NVDABUSDT|BTCUPUSDT/.test(r)), 'taqiqlangan coin so\'ralgan'); assert(!m.tg.some(x => /XYZUSDT|USD1/.test(x.text))); await m.stop();
});
test('vaqt: bugun bo\'lsa faqat soat, boshqa kun bo\'lsa sana bilan (Toshkent, UTC+5)', () => {
  assert.strictEqual(S.tmLabel(END - 3600e3, NOW), '08:00 (Toshkent)'); assert.strictEqual(S.tmLabel(END - 14 * 3600e3, NOW), '19.12 19:00 (Toshkent)');
});
test('eski yozuvlar (7 kundan) tozalanadi, yangilari qoladi', async () => {
  const m = await mock(); fs.writeFileSync(m.env.STATE_FILE, JSON.stringify({ sent: { old: NOW - 8 * D, fresh: NOW - D }, meta: {} })); await S.run(m.cfg(), { now: NOW });
  const st = JSON.parse(fs.readFileSync(m.env.STATE_FILE, 'utf8')); assert(!('old' in st.sent) && 'fresh' in st.sent); await m.stop();
});
test('TG_TOKEN/TG_CHAT yo\'q bo\'lsa aniq xabar bilan to\'xtaydi; DRY_RUN tarmoqqa Telegram so\'rovi yubormaydi', async () => {
  const m = await mock(); assert.strictEqual((await S.run(m.cfg({ TG_TOKEN: '' }), { now: NOW })).exitCode, 1);
  const r = await S.run(m.cfg({ TG_TOKEN: '', TG_CHAT: '', DRY_RUN: '1' }), { now: NOW }); assert.strictEqual(r.exitCode, 0); assert.strictEqual(m.tg.length, 0); await m.stop();
});
test('test xabari rejimi (TEST_MESSAGE=true) skanersiz xabar yuboradi', async () => {
  const m = await mock(); const r = await S.run(m.cfg({ TEST_MESSAGE: 'true' }), { now: NOW }); assert.strictEqual(r.exitCode, 0); assert.strictEqual(m.tg.length, 1); assert(m.tg[0].text.includes('test xabari')); assert(!m.reqs.some(x => x.includes('klines'))); await m.stop();
});
test('xabar: qarama-qarshi signal ogohlantirishi va HTML himoyasi', () => {
  const g = { side: 'BUY', sym: '<b>X', pair: 'D1→H1', entry: 100, sl: 98, tp1: 102, tp2: 104, pattern: 'C2/C3', time: NOW - H };
  const t = S.buildMessage(g, S.loadConfig({}), 'Binance Spot', NOW, true); assert(t.includes('&lt;b&gt;X') && !t.includes('<b>X') && t.includes('⚠️ Shu coinda qarama-qarshi'));
});
test('data.json (dashboard uchun): maydonlar, narxlar, stabil coin yo\'q', async () => {
  const m = await mock(); await S.run(m.cfg(), { now: NOW }); const d = JSON.parse(fs.readFileSync(m.env.DATA_FILE, 'utf8'));
  if (process.env.DASH_OUT) fs.copyFileSync(m.env.DATA_FILE, process.env.DASH_OUT);   // dashboard testi uchun namuna
  assert.strictEqual(d.updated, NOW); assert.strictEqual(d.source, 'Binance Spot'); assert.strictEqual(d.srcKey, 'bs'); assert.strictEqual(d.tvTemplate, 'BINANCE:{s}'); assert.deepStrictEqual(d.pairs, ['D1→H1']);
  const g = d.signals.find(x => x.sym === 'AAAUSDT'); assert(g, 'AAAUSDT signali yo\'q'); for (const k of ['id', 'eng', 'side', 'entry', 'sl', 'tp1', 'tp2', 'R', 'time', 'status', 'pair', 'ltfMs', 'pattern']) assert(k in g, k + ' yo\'q');
  assert(Math.abs(d.prices.AAAUSDT - F.bars[F.bars.length - 1].c) < 1e-9, 'narx oxirgi yopilgan sham'); assert(!('XYZUSDT' in d.prices) && !('USD1USDT' in d.prices));
  assert(d.signals.every(x => NOW - x.time <= 14 * D)); await m.stop();
});
test('MAX_AGE_BARS katta bo\'lsa eski faol signallar ham yuboriladi (tekshiruv uchun), holat belgilanadi', async () => {
  const a = await mock(); await S.run(a.cfg(), { now: NOW }); const b = await mock(); await S.run(b.cfg({ MAX_AGE_BARS: '600' }), { now: NOW });
  assert(b.tg.length >= a.tg.length, `katta oynada kamroq: ${b.tg.length} < ${a.tg.length}`); await a.stop(); await b.stop();
});
test('Actions step summary yoziladi', async () => {
  const m = await mock(); const f = path.join(os.tmpdir(), 'sum-' + Date.now() + '.md'); const r = await S.run(m.cfg({ GITHUB_STEP_SUMMARY: f }), { now: NOW });
  const txt = fs.readFileSync(f, 'utf8'); assert(txt.includes('### Dot Signals') && txt.includes('Binance Spot') && /Faol signallar/.test(txt)); assert(typeof r.active === 'number'); await m.stop();
});
(async () => {
  let f = 0; for (const [n, fn] of tests) { try { await fn(); console.log('  ✓', n); } catch (e) { f++; console.log('  ✗', n, '\n     ', String(e.message).split('\n')[0]); if (process.env.V) console.log(e.stack); } }
  console.log(f ? `\n${f} ta test YIQILDI` : `\nBarcha ${tests.length} ta test o'tdi`); process.exit(f ? 1 : 0);
})();
