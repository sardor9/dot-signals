#!/usr/bin/env python3
"""DOT SIGNALS scanner. Port of the supplied Fractal Model [Pro+] logic."""
import os, json, time, math, hashlib, urllib.request, urllib.parse
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "public" / "signals.json"
STATE = ROOT / "state" / "notified.json"
STATE.parent.mkdir(exist_ok=True)
OUT.parent.mkdir(exist_ok=True)

PAIRS = [
    ("h4", "4h", "15m", "H4→M15"),
    ("d1", "1d", "1h", "D1→H1"),
    ("h1", "1h", "5m", "H1→M5"),
]
MS = {"5m":300000,"15m":900000,"1h":3600000,"4h":14400000,"1d":86400000}
BYBIT_INTERVAL = {"5m":"5","15m":"15","1h":"60","4h":"240","1d":"D"}

def env_bool(name, default=False):
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.lower() in ("1","true","yes","on")

def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent":"dot-signals/1.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode())

def sweep_mid(h,l,o,c):
    lh,ll,lo,lc=map(math.log,(h,l,o,c))
    body=abs(lc-lo); up=lh-max(lo,lc); lw=min(lo,lc)-ll
    if max(up,lw)>body: m=lh-up/2 if up>lw else ll+lw/2
    else: m=(lh+ll)/2
    return math.exp(m)

def detect_cisd(bars,c2,bull,maxj):
    bc=bars[c2]; sh=max(bc["o"],bc["c"]); sl=min(bc["o"],bc["c"])
    tv=bc["l"] if bull else bc["h"]; tb=c2
    for k in range(1,21):
        cb=c2-k
        if cb<0: break
        x=bars[cb]; is_bull=x["c"]>x["o"]
        if (not is_bull) if bull else is_bull:
            sh=max(sh,x["o"],x["c"]); sl=min(sl,x["o"],x["c"])
            if (x["l"]<tv) if bull else (x["h"]>tv):
                tv=x["l"] if bull else x["h"]; tb=cb
        else: break
    brk=-1
    for j in range(c2+1,min(maxj,len(bars)-1)+1):
        x=bars[j]
        if (x["c"]>sh) if bull else (x["c"]<sl): brk=j; break
        if (x["l"]<tv) if bull else (x["h"]>tv): return None
    return None if brk<0 else {"brk":brk,"tb":tb,"tv":tv,"level":sh if bull else sl}

def pro_signals(bars,htf_ms):
    out=[]; candles=[]; prev=None
    for i,b in enumerate(bars):
        bk=b["t"]//htf_ms
        if bk!=prev:
            prev=bk
            candles.insert(0,{"o":b["o"],"h":b["h"],"l":b["l"],"c":b["c"],"t":b["t"],"hi":i,"li":i})
            candles=candles[:5]
            if len(candles)>=4:
                L,P,PP=candles[1],candles[2],candles[3]
                outside=L["h"]>P["h"] and L["l"]<P["l"] and L["c"]>P["l"] and L["c"]<P["h"]
                if outside: continue
                sm=sweep_mid(L["h"],L["l"],L["o"],L["c"]); hit=None
                if L["h"]>P["h"] and L["c"]<P["h"] and L["c"]<sm: hit={"bull":False,"c2":L["hi"],"kind":"C2/C3"}
                elif L["l"]<P["l"] and L["c"]>P["l"] and L["c"]>sm: hit={"bull":True,"c2":L["li"],"kind":"C2/C3"}
                elif P["h"]>PP["h"] and L["c"]<max(P["o"],P["c"]) and L["c"]<sm and (P["c"]>=sweep_mid(P["h"],P["l"],P["o"],P["c"]) or P["c"]>=PP["h"] or (P["h"]>PP["h"] and P["l"]<PP["l"] and P["c"]>PP["l"] and P["c"]<PP["h"])):
                    hit={"bull":False,"c2":P["hi"],"kind":"C2/C4"}
                elif P["l"]<PP["l"] and L["c"]>min(P["o"],P["c"]) and L["c"]>sm and (P["c"]<=sweep_mid(P["h"],P["l"],P["o"],P["c"]) or P["c"]<=PP["l"] or (P["h"]>PP["h"] and P["l"]<PP["l"] and P["c"]>PP["l"] and P["c"]<PP["h"])):
                    hit={"bull":True,"c2":P["li"],"kind":"C2/C4"}
                if hit:
                    step=bars[1]["t"]-bars[0]["t"] if len(bars)>1 else htf_ms
                    maxj=min(len(bars)-1,hit["c2"]+max(1,round(htf_ms/step))*3)
                    d=detect_cisd(bars,hit["c2"],hit["bull"],maxj)
                    if d:
                        eb=bars[d["brk"]]
                        out.append({"eng":"PRO","side":"BUY" if hit["bull"] else "SELL","pattern":hit["kind"],"time":eb["t"],"entryIdx":d["brk"],"entry":eb["c"],"swing":d["tv"],"swingTime":bars[d["tb"]]["t"],"level":d["level"],"brkTime":eb["t"],"startEval":d["brk"]+1})
        else:
            c=candles[0]
            if b["h"]>c["h"]: c["h"]=b["h"]; c["hi"]=i
            if b["l"]<c["l"]: c["l"]=b["l"]; c["li"]=i
            c["c"]=b["c"]
    return out

def eval_outcome(sig,bars,r1,r2,ltf_ms):
    bull=sig["side"]=="BUY"; R=abs(sig["entry"]-sig["swing"])
    sig.update({"R":R,"tp1":sig["entry"]+(R*r1 if bull else -R*r1),"tp2":sig["entry"]+(R*r2 if bull else -R*r2),"sl":sig["swing"],"tp1Hit":False,"status":"ACTIVE","closeTime":None})
    for x in bars[sig["startEval"]:]:
        slhit=x["l"]<=sig["sl"] if bull else x["h"]>=sig["sl"]
        if slhit: sig["status"]="SL"; sig["closeTime"]=x["t"]+ltf_ms; return sig
        if not sig["tp1Hit"] and (x["h"]>=sig["tp1"] if bull else x["l"]<=sig["tp1"]): sig["tp1Hit"]=True
        if x["h"]>=sig["tp2"] if bull else x["l"]<=sig["tp2"]:
            sig["status"]="TP2"; sig["closeTime"]=x["t"]+ltf_ms; return sig
    if sig["tp1Hit"]: sig["status"]="TP1"
    return sig

def fetch_binance(symbol, tf, limit=1500):
    url=f"https://fapi.binance.com/fapi/v1/klines?symbol={symbol}&interval={tf}&limit={limit}"
    raw=get_json(url); now=int(time.time()*1000); step=MS[tf]
    return [{"t":int(x[0]),"o":float(x[1]),"h":float(x[2]),"l":float(x[3]),"c":float(x[4])} for x in raw if int(x[0])+step<=now]

def universe(top, coins):
    if coins.strip():
        wanted=[x.strip().upper() for x in coins.replace(";",",").split(",") if x.strip()]
        return [x if x.endswith("USDT") else x+"USDT" for x in wanted]
    tickers=get_json("https://fapi.binance.com/fapi/v1/ticker/24hr")
    excluded=("UPUSDT","DOWNUSDT","BULLUSDT","BEARUSDT")
    rows=[x for x in tickers if x["symbol"].endswith("USDT") and not x["symbol"].endswith(("USDCUSDT","BUSDUSDT","FDUSDUSDT")) and not x["symbol"].endswith(excluded)]
    rows.sort(key=lambda x:float(x.get("quoteVolume",0)),reverse=True)
    return [x["symbol"] for x in rows[:top]]

def telegram(message, url, token, chat):
    if not token or not chat: return False
    data=urllib.parse.urlencode({"chat_id":chat,"text":message,"disable_web_page_preview":"true"}).encode()
    req=urllib.request.Request(f"https://api.telegram.org/bot{token}/sendMessage",data=data)
    try:
        with urllib.request.urlopen(req,timeout=15) as r: return r.status==200
    except Exception as e:
        print("Telegram error:",e); return False

def main():
    top=int(os.getenv("TOP_N","20")); coins=os.getenv("COINS","BTCUSDT,ETHUSDT,SOLUSDT,BNBUSDT,XRPUSDT")
    pairs_on={k:env_bool("PAIR_"+k.upper(),True) for k in ("h4","d1","h1")}
    r1=float(os.getenv("TP1_R","1")); r2=float(os.getenv("TP2_R","2")); age=int(os.getenv("SIGNAL_AGE_DAYS","3"))
    token=os.getenv("TELEGRAM_BOT_TOKEN",""); chat=os.getenv("TELEGRAM_CHAT_ID","")
    notified=set(json.loads(STATE.read_text()) if STATE.exists() else [])
    symbols=universe(top,coins); all_signals=[]; errors=[]
    for sym in symbols:
        for key,htf,ltf,label in PAIRS:
            if not pairs_on[key]: continue
            try:
                bars=fetch_binance(sym,ltf)
                if len(bars)<50: continue
                sigs=pro_signals(bars,MS[htf])
                for s in sigs:
                    eval_outcome(s,bars,r1,r2,MS[ltf])
                    s.update({"sym":sym,"pair":label,"htf":htf,"ltf":ltf,"ltfMs":MS[ltf]})
                    s["id"]="|".join(map(str,[sym,key,s["eng"],s["side"],s["swingTime"],s["brkTime"]]))
                    all_signals.append(s)
            except Exception as e:
                errors.append(f"{sym} {label}: {e}")
    cutoff=int(time.time()*1000)-age*86400000
    all_signals=[s for s in all_signals if s["time"]>=cutoff]
    all_signals.sort(key=lambda x:x["time"],reverse=True)
    fresh=[s for s in all_signals if s["id"] not in notified and s["status"] in ("ACTIVE","TP1") and s["time"]>=int(time.time()*1000)-max(2*s["ltfMs"],1800000)]
    for s in fresh:
        msg=(f"{'🔵' if s['side']=='BUY' else '🔴'} {s['side']} {s['sym']} [PRO · {s['pattern']}]\nTF: {s['pair']}\nEntry: {s['entry']}\nSL (●): {s['sl']}\nTP1 ({r1}R): {s['tp1']}\nTP2 ({r2}R): {s['tp2']}\nVaqt: {datetime.fromtimestamp(s['time']/1000,timezone.utc).isoformat()}")
        if telegram(msg,f"https://www.tradingview.com/chart/?symbol=BINANCE:{s['sym']}.P",token,chat):
            notified.add(s["id"])
    STATE.write_text(json.dumps(sorted(notified)[-500:],indent=2))
    payload={"updated_at":datetime.now(timezone.utc).isoformat(),"source":"Binance Futures","symbols_scanned":len(symbols),"signals":all_signals,"errors":errors[:30]}
    OUT.write_text(json.dumps(payload,indent=2),encoding="utf-8")
    print(f"Scanned {len(symbols)} symbols; {len(all_signals)} signals; {len(fresh)} new notifications; {len(errors)} errors.")

if __name__=="__main__": main()
