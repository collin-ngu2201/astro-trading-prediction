import swisseph as swe, json, math
from datetime import datetime, timedelta, timezone

swe.set_ephe_path(None)
FLG = swe.FLG_MOSEPH | swe.FLG_SPEED
swe.set_sid_mode(swe.SIDM_LAHIRI, 0, 0)

BODIES = ['Sun','Moon','Mercury','Venus','Mars','Jupiter','Saturn','Uranus','Neptune','Pluto']
BID = [swe.SUN, swe.MOON, swe.MERCURY, swe.VENUS, swe.MARS, swe.JUPITER,
       swe.SATURN, swe.URANUS, swe.NEPTUNE, swe.PLUTO]
ASPECTS = [(0,'conjunction'),(60,'sextile'),(90,'square'),(120,'trine'),(180,'opposition')]

T0 = datetime(2026,1,1,0,0,tzinfo=timezone.utc)
T1 = datetime(2028,1,4,0,0,tzinfo=timezone.utc)
HOURS = int((T1-T0).total_seconds()//3600)+1

def jd_of(dt): 
    return swe.julday(dt.year,dt.month,dt.day,dt.hour+dt.minute/60+dt.second/3600)
def dt_of_h(h):
    return T0+timedelta(hours=h)
def unix(dt): return int(dt.timestamp())

def n180(x):
    x = x % 360.0
    if x > 180: x -= 360
    return x

# ---- cache hourly longitudes ----
print("caching hourly longitudes...")
LON = [[0.0]*HOURS for _ in BODIES]
for h in range(HOURS):
    j = jd_of(dt_of_h(h))
    for i,b in enumerate(BID):
        LON[i][h] = swe.calc_ut(j,b,FLG)[0][0]
print("cached", HOURS, "hours")

def lon_at(bi, dt):
    return swe.calc_ut(jd_of(dt), BID[bi], FLG)[0][0]

def bisect_aspect(ai,bi,target,lo,hi):
    def g(dt): return n180(lon_at(ai,dt)-lon_at(bi,dt)-target)
    glo = g(lo)
    for _ in range(42):
        mid = lo+(hi-lo)/2
        gm = g(mid)
        if (glo<0)!=(gm<0): hi=mid
        else: lo=mid; glo=gm
    return lo+(hi-lo)/2

# ---- aspects ----
print("scanning aspects...")
aspects=[]
for a in range(len(BODIES)):
    for b in range(a+1,len(BODIES)):
        for k,(ang,nm) in enumerate(ASPECTS):
            targets=[0.0] if ang==0 else ([180.0] if ang==180 else [ang,-ang])
            for tg in targets:
                prev=None
                for h in range(HOURS):
                    d=n180(LON[a][h]-LON[b][h]-tg)
                    if prev is not None and (prev<0)!=(d<0) and abs(prev)<25 and abs(d)<25:
                        t=bisect_aspect(a,b,tg,dt_of_h(h-1),dt_of_h(h))
                        aspects.append([unix(t),a,b,k])
                    prev=d
# dedupe (same pair+aspect within 6h)
aspects.sort()
dedup=[]; 
for ev in aspects:
    if dedup and dedup[-1][1:]==ev[1:] and ev[0]-dedup[-1][0]<6*3600: continue
    dedup.append(ev)
aspects=dedup
print("aspects:",len(aspects))

# ---- lunar phases ----
print("phases...")
phases=[]
prev=None
for h in range(HOURS):
    el=(LON[1][h]-LON[0][h])%360
    cur={}
    for pi,tgt in enumerate([0,90,180,270]):
        cur[pi]=n180(el-tgt)
    if prev:
        for pi in cur:
            if (prev[pi]<0)!=(cur[pi]<0) and abs(prev[pi])<30 and abs(cur[pi])<30:
                lo,hi=dt_of_h(h-1),dt_of_h(h)
                def g(dt,tgt=[0,90,180,270][pi]):
                    return n180((lon_at(1,dt)-lon_at(0,dt))%360 - tgt)
                glo=g(lo)
                for _ in range(40):
                    mid=lo+(hi-lo)/2
                    if (glo<0)!=(g(mid)<0): hi=mid
                    else: lo=mid; glo=g(lo)
                phases.append([unix(lo),pi])
    prev=cur
print("phases:",len(phases))

# ---- daily positions (20:00 UT = 15/16:00 ET) + ayanamsa ----
print("daily positions...")
D0=datetime(2026,1,1,20,0,tzinfo=timezone.utc)
NDAYS=(datetime(2028,1,3,tzinfo=timezone.utc)-D0).days
ayan=[]; dlon=[[ ] for _ in BODIES]
for d in range(NDAYS):
    dt=D0+timedelta(days=d); j=jd_of(dt)
    ayan.append(round(swe.get_ayanamsa_ut(j)*10000))
    for i,b in enumerate(BID):
        dlon[i].append(round(swe.calc_ut(j,b,FLG)[0][0]*10)%3600)

# ---- stations & retro intervals ----
print("stations...")
stations=[]; retro={}
for i,b in enumerate(BID):
    if BODIES[i] in ('Sun','Moon'): continue
    prevs=None; cur_start=None
    # step 6h, look a bit before range start to catch open retro (e.g. none Jan1 26)
    t=T0-timedelta(days=40)
    # initial state
    sp0=swe.calc_ut(jd_of(t),b,FLG)[0][3]
    if sp0<0: cur_start=T0  # clip
    while t<=T1:
        sp=swe.calc_ut(jd_of(t),b,FLG)[0][3]
        if prevs is not None and (prevs<0)!=(sp<0):
            lo,hi=t-timedelta(hours=6),t
            for _ in range(30):
                mid=lo+(hi-lo)/2
                sm=swe.calc_ut(jd_of(mid),b,FLG)[0][3]
                if (prevs<0)!=(sm<0): hi=mid
                else: lo=mid
            st=lo+(hi-lo)/2
            if T0<=st<=T1:
                stations.append([unix(st),i,0 if sp<0 else 1])
            if sp<0: cur_start=max(st,T0)
            else:
                if cur_start is not None and st>=T0:
                    retro.setdefault(i,[]).append([unix(max(cur_start,T0)),unix(min(st,T1))])
                cur_start=None
        prevs=sp; t+=timedelta(hours=6)
    if cur_start is not None:
        retro.setdefault(i,[]).append([unix(max(cur_start,T0)),unix(T1)])
stations.sort()
print("stations:",len(stations))

# ---- ingresses (tropical & sidereal) Sun..Saturn ----
print("ingresses...")
ingress=[]
for zod in (0,1):  # 0 trop, 1 sid
    for i in range(7):  # Sun..Saturn
        if BODIES[i]=='Moon': continue
        prev=None
        for d in range(NDAYS):
            L=dlon[i][d]/10.0
            if zod==1: L=(L-ayan[d]/10000.0)%360
            s=int(L//30)
            if prev is not None and s!=prev:
                # refine hourly within the day
                daydt=D0+timedelta(days=d-1)
                best=daydt
                for hh in range(0,25):
                    tt=daydt+timedelta(hours=hh)
                    LL=lon_at(i,tt)
                    if zod==1: LL=(LL-swe.get_ayanamsa_ut(jd_of(tt)))%360
                    if int(LL//30)==s: best=tt; break
                ingress.append([unix(best),i,s,zod])
            prev=s
ingress.sort()
print("ingresses:",len(ingress))

# ---- eclipses ----
print("eclipses...")
eclipses=[]
try:
    j=jd_of(T0)
    while True:
        r=swe.sol_eclipse_when_glob(j,swe.FLG_MOSEPH,0)
        tmax=r[1][0]
        y,m,dd,fh=swe.revjul(tmax)
        dt=datetime(y,m,dd,tzinfo=timezone.utc)+timedelta(hours=fh)
        if dt>T1: break
        kind = r[0]
        # classify
        k = 0
        if kind & swe.ECL_TOTAL: k=1
        elif kind & swe.ECL_ANNULAR: k=2
        elif kind & swe.ECL_PARTIAL: k=3
        eclipses.append([unix(dt),0,k])
        j=tmax+5
except Exception as e:
    print("solar eclipse calc skipped:",e)
try:
    j=jd_of(T0)
    while True:
        r=swe.lun_eclipse_when(j,swe.FLG_MOSEPH,0)
        tmax=r[1][0]
        y,m,dd,fh=swe.revjul(tmax)
        dt=datetime(y,m,dd,tzinfo=timezone.utc)+timedelta(hours=fh)
        if dt>T1: break
        kind=r[0]; k=0
        if kind & swe.ECL_TOTAL: k=1
        elif kind & swe.ECL_PARTIAL: k=3
        elif kind & swe.ECL_PENUMBRAL: k=4
        eclipses.append([unix(dt),1,k])
        j=tmax+5
except Exception as e:
    print("lunar eclipse calc skipped:",e)
eclipses.sort()
print("eclipses:",len(eclipses))

out={
 "meta":{"generated":datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
         "engine":"Swiss Ephemeris (Moshier) geocentric","range":["2026-01-01","2028-01-03"],
         "bodies":BODIES,"aspects":[a[1] for a in ASPECTS],
         "phases":["New Moon","First Quarter","Full Moon","Last Quarter"],
         "eclipseKind":["-","total","annular","partial","penumbral"]},
 "aspects":aspects,"phases":phases,"stations":stations,"retro":retro,
 "ingress":ingress,"eclipses":eclipses,
 "daily":{"start":"2026-01-01","utcHour":20,"n":NDAYS,"ayan":ayan,
          "lon":{str(i):dlon[i] for i in range(len(BODIES))}}
}
import os
os.makedirs("/home/claude/astro-trading-prediction/data",exist_ok=True)
os.makedirs("/home/claude/astro-trading-prediction/api",exist_ok=True)
p="/home/claude/astro-trading-prediction/data/ephemeris.json"
json.dump(out,open(p,"w"),separators=(",",":"))
import os
print("wrote",p,os.path.getsize(p),"bytes")

# sanity: find Mars-Uranus conj early July 2026
for ev in aspects:
    if BODIES[ev[1]]=='Mars' and BODIES[ev[2]]=='Uranus' and ev[3]==0:
        print("sanity Mars-Uranus conj:",datetime.fromtimestamp(ev[0],tz=timezone.utc))
        break
for ev in aspects:
    if BODIES[ev[1]]=='Sun' and BODIES[ev[2]]=='Saturn' and ev[3]==2 and ev[0]>unix(datetime(2026,7,1,tzinfo=timezone.utc)):
        print("sanity Sun-Saturn sq:",datetime.fromtimestamp(ev[0],tz=timezone.utc))
        break
