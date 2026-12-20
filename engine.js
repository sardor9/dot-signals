/* ===== Dot-signal engine: port of Pine "Fractal Model [Pro+]" (protected swing ●).
   bars = CLOSED LTF candles [{t,o,h,l,c}], t = open time (ms). ===== */

function sweepMid(h, l, o, c) {
  const lh = Math.log(h), ll = Math.log(l), lo = Math.log(o), lc = Math.log(c);
  const body = Math.abs(lc - lo), up = lh - Math.max(lo, lc), lw = Math.min(lo, lc) - ll;
  let m;
  if (Math.max(up, lw) > body) m = up > lw ? lh - up / 2 : ll + lw / 2;
  else m = (lh + ll) / 2;
  return Math.exp(m);
}

/* ---------- PRO+ : protected swing dot (T-Spot standard + expansive, body-based CISD) ---------- */
function detectCISD(bars, c2, bull, maxJ) {
  const bc = bars[c2];
  let sh = Math.max(bc.o, bc.c), sl = Math.min(bc.o, bc.c);
  let tv = bull ? bc.l : bc.h, tb = c2;
  for (let k = 1; k <= 20; k++) {
    const cb = c2 - k; if (cb < 0) break;
    const x = bars[cb], isBullC = x.c > x.o;
    if (bull ? !isBullC : isBullC) {
      sh = Math.max(sh, Math.max(x.o, x.c)); sl = Math.min(sl, Math.min(x.o, x.c));
      if (bull ? x.l < tv : x.h > tv) { tv = bull ? x.l : x.h; tb = cb; }
    } else break;
  }
  // search forward for the actual close that breaks the CISD level — up to maxJ
  // (the window Pine allows: roughly 2 more HTF periods before invalidation/C4)
  let brk = -1;
  for (let j = c2 + 1; j <= maxJ; j++) {
    const x = bars[j];
    if (bull ? x.c > sh : x.c < sl) { brk = j; break; }
    // invalidation: if price takes out the swing extreme before CISD triggers, this setup is dead
    if (bull ? x.l < tv : x.h > tv) return null;
  }
  if (brk < 0) return null;
  return { brk, tb, tv, level: bull ? sh : sl };
}

function proSignals(bars, htfMs) {
  const out = []; const candles = []; let prevB = null;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i], bk = Math.floor(b.t / htfMs);
    if (bk !== prevB) {
      prevB = bk;
      candles.unshift({ o: b.o, h: b.h, l: b.l, c: b.c, t: b.t, hi: i, li: i });
      if (candles.length > 5) candles.pop();
      if (candles.length >= 4) {
        const L = candles[1], P = candles[2], PP = candles[3];
        const outside = L.h > P.h && L.l < P.l && L.c > P.l && L.c < P.h;
        if (outside) continue;
        const sm = sweepMid(L.h, L.l, L.o, L.c);
        let hit = null;
        if (L.h > P.h && L.c < P.h && L.c < sm) hit = { bull: false, c2: L.hi, kind: 'C2/C3' };
        else if (L.l < P.l && L.c > P.l && L.c > sm) hit = { bull: true, c2: L.li, kind: 'C2/C3' };
        else if (P.h > PP.h && L.c < Math.max(P.o, P.c) && L.c < sm &&
          (P.c >= sweepMid(P.h, P.l, P.o, P.c) || P.c >= PP.h || (P.h > PP.h && P.l < PP.l && P.c > PP.l && P.c < PP.h)))
          hit = { bull: false, c2: P.hi, kind: 'C2/C4' };
        else if (P.l < PP.l && L.c > Math.min(P.o, P.c) && L.c > sm &&
          (P.c <= sweepMid(P.h, P.l, P.o, P.c) || P.c <= PP.l || (P.h > PP.h && P.l < PP.l && P.c > PP.l && P.c < PP.h)))
          hit = { bull: true, c2: P.li, kind: 'C2/C4' };
        if (hit) {
          const htfBars = Math.max(1, Math.round(htfMs / (bars[1] ? bars[1].t - bars[0].t : htfMs)));
          const maxJ = Math.min(bars.length - 1, hit.c2 + htfBars * 3);
          const d = detectCISD(bars, hit.c2, hit.bull, maxJ);
          if (d) {
            const eb = bars[d.brk], entry = eb.c;
            out.push({
              eng: 'PRO', side: hit.bull ? 'BUY' : 'SELL', pattern: hit.kind,
              time: eb.t, entryIdx: d.brk, entry, swing: d.tv, swingTime: bars[d.tb].t,
              level: d.level, brkTime: eb.t, startEval: d.brk + 1
            });
          }
        }
      }
    } else {
      const c = candles[0];
      if (b.h > c.h) { c.h = b.h; c.hi = i; }
      if (b.l < c.l) { c.l = b.l; c.li = i; }
      c.c = b.c;
    }
  }
  return out;
}

/* ---------- outcome tracking: SL = dot swing, TP = R multiples ---------- */
function evalOutcome(sig, bars, r1, r2, ltfMs) {
  const bull = sig.side === 'BUY', R = Math.abs(sig.entry - sig.swing);
  sig.R = R;
  sig.tp1 = bull ? sig.entry + R * r1 : sig.entry - R * r1;
  sig.tp2 = bull ? sig.entry + R * r2 : sig.entry - R * r2;
  sig.sl = sig.swing; sig.tp1Hit = false; sig.status = 'ACTIVE'; sig.closeTime = null;
  for (let j = sig.startEval; j < bars.length; j++) {
    const x = bars[j];
    const slHit = bull ? x.l <= sig.sl : x.h >= sig.sl;
    if (slHit) { sig.status = 'SL'; sig.closeTime = x.t + ltfMs; return sig; }
    if (!sig.tp1Hit && (bull ? x.h >= sig.tp1 : x.l <= sig.tp1)) sig.tp1Hit = true;
    if (bull ? x.h >= sig.tp2 : x.l <= sig.tp2) { sig.status = 'TP2'; sig.closeTime = x.t + ltfMs; return sig; }
  }
  if (sig.tp1Hit) sig.status = 'TP1';
  return sig;
}

function computeAll(bars, htfMs, ltfMs, r1, r2) {
  const sigs = proSignals(bars, htfMs);
  sigs.forEach(s => evalOutcome(s, bars, r1, r2, ltfMs));
  sigs.sort((a, b) => b.time - a.time);
  return sigs;
}

if (typeof module !== 'undefined') module.exports = { computeAll, proSignals, evalOutcome, sweepMid };
