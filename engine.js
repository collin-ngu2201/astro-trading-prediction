/* ============================================================
   ASTRO TRADING PREDICTION — RULE ENGINE
   Version 1.0.0 — FROZEN 2026-07-08
   ------------------------------------------------------------
   The prediction for any week is a pure function of:
     (week start, this file's rules, ephemeris data).
   That determinism IS the audit trail: past predictions cannot
   be edited without changing the engine version. Any future
   rule change MUST ship as a new version; weeks are always
   graded under the engine version that was live at their start.
   Weeks before LIVE_EPOCH are labelled BACKTEST (rules applied
   retroactively); weeks from LIVE_EPOCH on are LIVE commitments.
   ============================================================ */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  const VERSION = '1.0.0';
  const LIVE_EPOCH_ET = '2026-07-06'; // Mon; weeks >= this are LIVE
  const GENESIS_ET = '2026-01-05';    // first scored week (backtest)

  const BODIES = ['Sun','Moon','Mercury','Venus','Mars','Jupiter','Saturn','Uranus','Neptune','Pluto'];
  const GLYPH  = ['☉','☽','☿','♀','♂','♃','♄','♅','♆','♇'];
  const ASPECT = ['conjunction','sextile','square','trine','opposition'];
  const ASPG   = ['☌','⚹','□','△','☍'];
  const MARKETS = ['SPX','DOW','NAS','GOLD','BTC','OIL'];

  // ---- planetary nature (benefic +1 … malefic −1) ----
  const NATURE = [0.3, 0.0, 0.0, 0.8, -0.7, 1.0, -0.8, -0.2, -0.1, -0.3];
  // ---- volatility affinity ----
  const VOLAFF = [0.2, 0.15, 0.3, 0.2, 0.8, 0.2, 0.4, 0.9, 0.5, 0.7];
  // ---- planet → market relevance (0..1), the transparent core map ----
  //            SPX  DOW  NAS  GOLD BTC  OIL
  const REL = [
    /*Sun */ [0.7, 0.7, 0.5, 0.5, 0.2, 0.3],
    /*Moon*/ [0.3, 0.3, 0.3, 0.4, 0.3, 0.3],
    /*Merc*/ [0.5, 0.4, 0.7, 0.2, 0.5, 0.2],
    /*Ven */ [0.4, 0.4, 0.3, 0.9, 0.2, 0.2],
    /*Mars*/ [0.4, 0.4, 0.5, 0.3, 0.5, 0.9],
    /*Jup */ [0.8, 0.8, 0.7, 0.5, 0.5, 0.4],
    /*Sat */ [0.6, 0.9, 0.4, 0.4, 0.3, 0.4],
    /*Ura */ [0.5, 0.3, 0.9, 0.3, 0.9, 0.5],
    /*Nep */ [0.3, 0.2, 0.4, 0.7, 0.5, 0.9],
    /*Plu */ [0.4, 0.3, 0.5, 0.5, 0.9, 0.6],
  ];

  // ---- thresholds (calibrated once on 2026 H1, then frozen) ----
  const TH = { D: 0.38, V: 1.60, dead: 0.30, neuBand: 0.75, volRatio: 1.25 };

  // ---- ET timezone helpers (fixed-rule US DST, 2026–2027) ----
  const DST = { 2026: ['2026-03-08','2026-11-01'], 2027: ['2027-03-14','2027-11-07'] };
  function etOffsetHours(unixSec) {
    const d = new Date(unixSec * 1000);
    const y = d.getUTCFullYear();
    const r = DST[y];
    if (!r) return -5;
    const s = Date.parse(r[0] + 'T07:00:00Z') / 1000;   // 2am EST
    const e = Date.parse(r[1] + 'T06:00:00Z') / 1000;   // 2am EDT
    return (unixSec >= s && unixSec < e) ? -4 : -5;
  }
  function toET(unixSec) { return new Date((unixSec + etOffsetHours(unixSec) * 3600) * 1000); }
  function etDateStr(unixSec) { return toET(unixSec).toISOString().slice(0, 10); }
  function etParts(unixSec) {
    const d = toET(unixSec);
    return { date: d.toISOString().slice(0,10),
             hm: d.toISOString().slice(11,16),
             dow: d.getUTCDay() };
  }
  function sgtParts(unixSec) {
    const d = new Date((unixSec + 8 * 3600) * 1000);
    return { date: d.toISOString().slice(0,10), hm: d.toISOString().slice(11,16), dow: d.getUTCDay() };
  }
  // Monday 00:00 ET of the week containing unixSec
  function weekStartUnix(unixSec) {
    const off = etOffsetHours(unixSec);
    const et = new Date((unixSec + off * 3600) * 1000);
    const dow = (et.getUTCDay() + 6) % 7; // Mon=0
    et.setUTCHours(0,0,0,0);
    et.setUTCDate(et.getUTCDate() - dow);
    // back to unix: ET wallclock -> unix (offset of that moment, 1-pass ok away from 2am)
    let guess = et.getTime() / 1000 - etOffsetHours(et.getTime()/1000) * 3600;
    return guess;
  }
  function weekStartFromETDate(dateStr) {
    const noonUnix = Date.parse(dateStr + 'T17:00:00Z') / 1000; // ~noon ET either offset
    return weekStartUnix(noonUnix);
  }

  const HOLIDAYS = new Set([
    '2026-01-01','2026-01-19','2026-02-16','2026-04-03','2026-05-25','2026-06-19',
    '2026-07-03','2026-09-07','2026-11-26','2026-12-25',
    '2027-01-01','2027-01-18','2027-02-15','2027-03-26','2027-05-31','2027-06-18',
    '2027-07-05','2027-09-06','2027-11-25','2027-12-24',
  ]);
  function isTradingDay(etDate) {
    const dow = new Date(etDate + 'T12:00:00Z').getUTCDay();
    return dow >= 1 && dow <= 5 && !HOLIDAYS.has(etDate);
  }
  // is US equity market closed at this instant (weekend, holiday, or outside RTH not needed — closure = whole day for gap logic + Fri16:00→Mon09:30)
  function inClosureWindow(unixSec) {
    const p = etParts(unixSec);
    if (!isTradingDay(p.date)) return true;
    const mins = +p.hm.slice(0,2) * 60 + +p.hm.slice(3,5);
    if (p.dow === 1 && mins < 570) return true;            // Mon pre-open
    if (p.dow === 5 && mins >= 960) return true;           // Fri post-close
    return false;
  }

  const clamp01 = x => Math.max(0, Math.min(1, x));

  function pairWeight(a, b) {
    if (a === 1 || b === 1) return 0.12;                    // Moon
    const slowA = a >= 5, slowB = b >= 5;
    if (slowA && slowB) return 1.6;                         // structural
    if (slowA || slowB) return 1.0;
    return 0.7;                                             // personal-personal
  }

  // ---------- core weekly scorer ----------
  // ephe = parsed ephemeris.json
  function scoreWeek(weekStart, ephe) {
    const weekEnd = weekStart + 7 * 86400;
    const evs = ephe.aspects.filter(e => e[0] >= weekStart && e[0] < weekEnd);
    const phases = ephe.phases.filter(e => e[0] >= weekStart && e[0] < weekEnd);
    const stations = ephe.stations.filter(e => e[0] >= weekStart && e[0] < weekEnd);
    const eclipses = ephe.eclipses.filter(e => e[0] >= weekStart - 2*86400 && e[0] < weekEnd + 2*86400);

    const D = MARKETS.map(() => 0), V = MARKETS.map(() => 0);
    const drivers = MARKETS.map(() => []);
    const gapFlag = MARKETS.map(() => false);
    const enriched = [];

    for (const [t, a, b, k] of evs) {
      const w = pairWeight(a, b);
      const nA = NATURE[a], nB = NATURE[b];
      const benAvg = (nA + nB) / 2;
      const malShare = clamp01(0.5 - benAvg);
      const vAvg = (VOLAFF[a] + VOLAFF[b]) / 2;
      const lift = 0.3 + 0.7 * clamp01(benAvg * 0.5 + 0.5);
      const closure = inClosureWindow(t);
      const perMkt = [];

      for (let m = 0; m < MARKETS.length; m++) {
        const rel = Math.max(REL[a][m], REL[b][m]);
        let dD = 0, dV = 0;
        if (k === 0) { dD = w * rel * benAvg;                    dV = w * rel * vAvg * 1.2; }
        else if (k === 3) { dD = w * rel * lift * 0.8;           dV = w * rel * malShare * 0.35; }
        else if (k === 1) { dD = w * rel * lift * 0.5;           dV = w * rel * malShare * 0.2; }
        else if (k === 2) { dD = -w * rel * (0.4 + 0.6*malShare) * 0.9; dV = w * rel * (0.45 + 0.55*vAvg) * 0.9; }
        else if (k === 4) { dD = -w * rel * (0.4 + 0.6*malShare) * 0.8; dV = w * rel * (0.45 + 0.55*vAvg) * 1.0; }
        if (a === 1 || b === 1) dV *= 0.3;               // lunar aspects: timing, not regime
        if (closure && w >= 0.5 && m !== 4) { dV += w * rel * 0.3; if (dV > 0.25) gapFlag[m] = true; }
        D[m] += dD; V[m] += dV;
        perMkt.push(dD);
        if (w >= 0.5) drivers[m].push({ t, a, b, k, dD, dV, w });
      }
      enriched.push({ t, a, b, k, w, closure });
    }

    // ---- modifiers ----
    const flags = { rx: [], phase: null, waning: false, eclipse: eclipses.length > 0, stations: [], gap: gapFlag.some(x=>x) };
    // Mercury (and any) retro overlap
    for (const bi in (ephe.retro || {})) {
      for (const [s, e] of ephe.retro[bi]) {
        if (s < weekEnd && e > weekStart) flags.rx.push(+bi);
      }
    }
    const mercRx = flags.rx.includes(2);
    if (mercRx) for (let m = 0; m < 6; m++) { D[m] *= 0.6; if (m !== 3 && m !== 5) V[m] += 0.2; }
    // waxing/waning at midweek from daily longitudes
    const mid = weekStart + 3.5 * 86400;
    const di = Math.max(0, Math.min(ephe.daily.n - 1,
      Math.floor((mid - Date.parse(ephe.daily.start + 'T20:00:00Z')/1000) / 86400)));
    const sunL = ephe.daily.lon['0'][di] / 10, moonL = ephe.daily.lon['1'][di] / 10;
    const elong = ((moonL - sunL) % 360 + 360) % 360;
    flags.waning = elong >= 180;
    if (flags.waning) for (let m = 0; m < 6; m++) D[m] *= 0.85;
    if (flags.eclipse) for (let m = 0; m < 6; m++) V[m] += 0.9;
    for (const [t, bi] of stations) {
      flags.stations.push({ t, body: bi });
      for (let m = 0; m < 6; m++) V[m] += 0.6 * REL[bi][m];
      for (let m = 0; m < 6; m++) D[m] *= 0.9;
    }
    if (phases.length) flags.phase = phases.map(p => ({ t: p[0], k: p[1] }));

    // ---- labels ----
    const markets = {};
    MARKETS.forEach((mk, m) => {
      const d = D[m], v = V[m];
      let label, sublean = null;
      if (v >= TH.V) {
        label = 'VOL';
        if (d >= TH.D * 0.6) sublean = 'bull'; else if (d <= -TH.D * 0.6) sublean = 'bear';
      } else if (d >= TH.D) label = 'BULL';
      else if (d <= -TH.D) label = 'BEAR';
      else label = 'NEUTRAL';
      const raw = Math.max(Math.abs(d) / (TH.D * 2), v / (TH.V * 2));
      const conf = raw < 0.5 ? 'LOW' : 'MODERATE'; // hard cap at MODERATE — no demonstrated edge
      const top = drivers[m].slice().sort((x, y) => (Math.abs(y.dD) + y.dV) - (Math.abs(x.dD) + x.dV)).slice(0, 3);
      markets[mk] = { D: +d.toFixed(3), V: +v.toFixed(3), label, sublean, conf, gap: gapFlag[m], drivers: top };
    });

    // ---- time pivots ----
    const pivots = [];
    for (const e of enriched) {
      const hard = e.k === 0 || e.k === 2 || e.k === 4;
      if ((e.w >= 1.0) || (e.w >= 0.5 && hard)) pivots.push({ t: e.t, kind: 'aspect', a: e.a, b: e.b, k: e.k, w: e.w });
    }
    for (const s of flags.stations) pivots.push({ t: s.t, kind: 'station', body: s.body, w: 1.2 });
    for (const ec of eclipses) if (ec[0] >= weekStart && ec[0] < weekEnd) pivots.push({ t: ec[0], kind: 'eclipse', solar: ec[1] === 0, w: 1.5 });
    for (const p of (flags.phase || [])) if (p.k === 0 || p.k === 2) pivots.push({ t: p.t, kind: 'phase', k: p.k, w: 0.5 });
    pivots.sort((x, y) => y.w - x.w || x.t - y.t);
    const pivotsTop = pivots.slice(0, 6).sort((x, y) => x.t - y.t);

    return { version: VERSION, weekStart, weekEnd, markets, pivots: pivotsTop, flags, aspects: enriched, mercRx };
  }

  // ---------- grading (pure, thresholds frozen with engine) ----------
  // wk = {ret, range, rangeMed, highDate, lowDate}  pred = markets[mk]  pivots = engine pivots
  function gradeDirection(label, ret) {
    if (ret == null) return 'na';
    const dir = ret > TH.dead ? 'UP' : ret < -TH.dead ? 'DOWN' : 'FLAT';
    if (label === 'BULL') return dir === 'UP' ? 'hit' : dir === 'DOWN' ? 'miss' : 'push';
    if (label === 'BEAR') return dir === 'DOWN' ? 'hit' : dir === 'UP' ? 'miss' : 'push';
    if (label === 'NEUTRAL') return Math.abs(ret) <= TH.neuBand ? 'hit' : 'miss';
    return 'na'; // VOL graded on range
  }
  function gradeVol(label, range, rangeMed) {
    if (label !== 'VOL') return 'na';
    if (range == null || rangeMed == null) return 'na';
    return range >= TH.volRatio * rangeMed ? 'hit' : 'miss';
  }
  function nextTradingDay(etDate, dir) {
    let d = new Date(etDate + 'T12:00:00Z');
    do { d.setUTCDate(d.getUTCDate() + dir); } while (!isTradingDay(d.toISOString().slice(0,10)));
    return d.toISOString().slice(0,10);
  }
  function gradePivots(pivots, highDate, lowDate, isCrypto) {
    if (!pivots.length || (!highDate && !lowDate)) return 'na';
    const targets = [highDate, lowDate].filter(Boolean);
    for (const p of pivots) {
      const pd = etDateStr(p.t);
      const windows = new Set([pd]);
      if (isCrypto) {
        const d = new Date(pd + 'T12:00:00Z');
        for (const step of [-1, 1]) { const x = new Date(d); x.setUTCDate(x.getUTCDate() + step); windows.add(x.toISOString().slice(0,10)); }
      } else {
        const base = isTradingDay(pd) ? pd : nextTradingDay(pd, 1);
        windows.add(base); windows.add(nextTradingDay(base, 1)); windows.add(nextTradingDay(base, -1));
      }
      if (targets.some(t => windows.has(t))) return 'hit';
    }
    return 'miss';
  }

  return { VERSION, LIVE_EPOCH_ET, GENESIS_ET, TH, BODIES, GLYPH, ASPECT, ASPG, MARKETS,
           NATURE, VOLAFF, REL, HOLIDAYS,
           etOffsetHours, toET, etDateStr, etParts, sgtParts,
           weekStartUnix, weekStartFromETDate, isTradingDay, inClosureWindow,
           scoreWeek, gradeDirection, gradeVol, gradePivots, nextTradingDay };
});
