/* Astro Trading Prediction — UI layer. Engine (engine.js) is frozen; this file is presentation + grading plumbing. */
(function (root) {
'use strict';
const E = (typeof module !== 'undefined' && typeof require === 'function')
  ? require('./engine.js') : root.Engine;

/* ---------------- static vocab ---------------- */
const SIGNS = ['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
const SIGNG = ['♈','♉','♊','♋','♌','♍','♎','♏','♐','♑','♒','♓'];
const NAKS = ['Ashwini','Bharani','Krittika','Rohini','Mrigashira','Ardra','Punarvasu','Pushya','Ashlesha','Magha','P.Phalguni','U.Phalguni','Hasta','Chitra','Swati','Vishakha','Anuradha','Jyeshtha','Mula','P.Ashadha','U.Ashadha','Shravana','Dhanishta','Shatabhisha','P.Bhadrapada','U.Bhadrapada','Revati'];
const PHASEG = ['●','◐','○','◑'];
const MCOLOR = { BULL:'#3FB68B', BEAR:'#E2574C', VOL:'#E0A53F', NEUTRAL:'#6E7CA8' };
const MKT_NAMES = { SPX:'US500 · S&P 500', DOW:'US30 · Dow', NAS:'Nasdaq Comp', GOLD:'Gold', BTC:'Bitcoin', OIL:'Crude Oil (WTI)' };

const PLANET_TXT = [
  { kw:'vitality, leadership, the index heavyweights', m:[0,1] },
  { kw:'crowd mood, short-term flows, timing', m:[] },
  { kw:'news flow, liquidity, trading mechanics', m:[2] },
  { kw:'value, luxury, stores of wealth', m:[3] },
  { kw:'aggression, energy, conflict premium', m:[5] },
  { kw:'expansion, optimism, risk appetite', m:[0,1] },
  { kw:'restriction, gravity, structural pressure', m:[1] },
  { kw:'shock, disruption, technology', m:[2,4] },
  { kw:'fog, speculation, liquids and narratives', m:[5,3] },
  { kw:'leverage, deep transformation, hidden flows', m:[4] },
];
const ASPECT_VERB = [
  'fuses with — the two energies concentrate and fire as one',
  'opens a flowing channel to',
  'grinds against — friction that demands release',
  'harmonizes with — energy moves without resistance toward',
  'polarizes against — a tug-of-war with',
];
const CURATED = {
  '4-7-0':'The volatility ignition switch: sudden, explosive, unscheduled moves. Breakouts and breakdowns alike; gap risk if it fires while markets are closed. The single most reliable shock-timing signature in the toolkit.',
  '0-6-2':'The reality check: authority meets restriction. Rallies get capped, heaviness dominates, support gets tested. Classically the "resistance" aspect for blue-chip indices.',
  '0-6-4':'Authority opposed by restriction — peak-pressure test on trend; often marks exhaustion in the prevailing move.',
  '6-8-0':'A generational fog-meets-structure aspect: dissolution of old frameworks. Slow, structural, repricing regimes rather than trading weeks.',
  '5-6-2':'Expansion strains against restriction — the growth-vs-gravity argument. Choppy, indecisive index behavior.',
  '0-5-0':'Optimism amplified through the heart of the market — classic risk-on window for large caps.',
  '3-5-3':'The classic benefic flow — value and expansion in harmony. Supportive for gold and broad indices.',
  '4-6-2':'Aggression against the wall — frustrated energy, breakdown risk in energy and cyclicals.',
  '4-9-3':'Force with follow-through: directional thrust behind whatever move is in motion. Favors continuation over chop.',
  '4-8-1':'A speculative channel for the aggressive planets — supportive undertone for oil, metals, and risk-spec.',
  '2-6-2':'News flow meets the censor — headlines disappoint, guidance gets walked back, liquidity thins.',
};
function explain(a, b, k) {
  const key = [Math.min(a,b), Math.max(a,b), k].join('-');
  if (CURATED[key]) return CURATED[key];
  return cap(E.BODIES[a]) + ' (' + PLANET_TXT[a].kw + ') ' + ASPECT_VERB[k] + ' ' +
         E.BODIES[b] + ' (' + PLANET_TXT[b].kw + ').';
}
function cap(s){ return s; }
function pairMarkets(a, b) {
  const s = new Set([...PLANET_TXT[a].m, ...PLANET_TXT[b].m]);
  if (!s.size) return ['broad'];
  return [...s].map(i => E.MARKETS[i]);
}

/* Vedic dignity (sidereal sign index) */
const EXALT = { 0:0, 1:1, 2:5, 3:11, 4:9, 5:3, 6:6 };
const OWN = { 0:[4], 1:[3], 2:[2,5], 3:[1,6], 4:[0,7], 5:[8,11], 6:[9,10] };
function dignity(bi, sidSign) {
  if (bi > 6) return null;
  if (EXALT[bi] === sidSign) return ['exalted','ex'];
  if ((EXALT[bi] + 6) % 12 === sidSign) return ['debilitated','de'];
  if ((OWN[bi] || []).includes(sidSign)) return ['own sign','own'];
  return null;
}

/* ---------------- date fmt ---------------- */
const DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function fD(ds){ const d = new Date(ds+'T12:00:00Z'); return DOW[d.getUTCDay()]+' '+MON[d.getUTCMonth()]+' '+d.getUTCDate(); }
function fDshort(ds){ const d = new Date(ds+'T12:00:00Z'); return MON[d.getUTCMonth()]+' '+d.getUTCDate(); }
function etStr(t){ const p = E.etParts(t); return fD(p.date)+' · '+p.hm; }
function sgtStr(t){ const p = E.sgtParts(t); return DOW[p.dow]+' '+p.hm; }
function aspName(ev){ return E.BODIES[ev.a||ev[1]]+'–'+E.BODIES[ev.b||ev[2]]+' '+E.ASPECT[ev.k??ev[3]]; }
function aspGlyph(ev){ const a=ev.a??ev[1], b=ev.b??ev[2], k=ev.k??ev[3]; return E.GLYPH[a]+E.ASPG[k]+E.GLYPH[b]; }

/* ---------------- market data → weekly ---------------- */
// bars {t[],o[],h[],l[],c[]} → map weekStartETDate -> {open, close, high, low, highDate, lowDate, lastClose, days}
function aggregateWeeks(bars) {
  const weeks = new Map();
  for (let i = 0; i < bars.t.length; i++) {
    const etDate = E.etDateStr(bars.t[i] + 6 * 3600); // bar stamp ~session open; +6h guards midnight edge
    const ws = E.etDateStr(E.weekStartFromETDate(etDate) + 12 * 3600);
    let w = weeks.get(ws);
    if (!w) { w = { open: bars.o[i], high: -Infinity, low: Infinity, close: bars.c[i], highDate: etDate, lowDate: etDate, days: 0 }; weeks.set(ws, w); }
    if (bars.h[i] > w.high) { w.high = bars.h[i]; w.highDate = etDate; }
    if (bars.l[i] < w.low)  { w.low = bars.l[i];  w.lowDate = etDate; }
    w.close = bars.c[i]; w.days++;
  }
  return weeks;
}
function median(xs){ if(!xs.length) return null; const s=[...xs].sort((a,b)=>a-b); const m=s.length>>1; return s.length%2?s[m]:(s[m-1]+s[m])/2; }
// per market: ordered week records with ret%, range%, trailing median
function buildOutcomes(weeksMap) {
  const keys = [...weeksMap.keys()].sort();
  const out = new Map();
  for (let i = 0; i < keys.length; i++) {
    const w = weeksMap.get(keys[i]);
    const prev = i > 0 ? weeksMap.get(keys[i-1]) : null;
    const ret = prev ? (w.close / prev.close - 1) * 100 : null;
    const rangePct = prev ? (w.high - w.low) / prev.close * 100 : null;
    const trail = [];
    for (let j = Math.max(0, i - 12); j < i; j++) {
      const pj = j > 0 ? weeksMap.get(keys[j-1]) : null;
      const wj = weeksMap.get(keys[j]);
      if (pj) trail.push((wj.high - wj.low) / pj.close * 100);
    }
    out.set(keys[i], { ...w, ret, rangePct, rangeMed: median(trail),
      prior: prev ? { high: prev.high, low: prev.low, close: prev.close } : null });
  }
  return out;
}
function floorPivots(p){ const P=(p.high+p.low+p.close)/3;
  return { P, R1:2*P-p.low, S1:2*P-p.high, R2:P+(p.high-p.low), S2:P-(p.high-p.low) }; }

/* ---------------- state ---------------- */
const S = {
  ephe: null, quotes: null, quotesErr: null,
  outcomes: {},          // mkt -> Map(weekETDate -> outcome)
  tab: 'week',
  zodiac: (typeof localStorage !== 'undefined' && localStorage.getItem('atp_zodiac')) || 'western',
  weekStart: null,
};

/* ---------------- boot ---------------- */
async function boot() {
  const app = document.getElementById('app');
  app.innerHTML = '<div class="loading">COMPUTING TRANSITS…</div>';
  try {
    const [ephe, quotes] = await Promise.all([
      fetch('data/ephemeris.json').then(r => r.json()),
      fetch('/api/quotes').then(r => r.json()).catch(e => ({ ok:false, error:String(e) })),
    ]);
    S.ephe = ephe;
    applyQuotes(quotes);
    S.weekStart = E.weekStartUnix(Math.floor(Date.now() / 1000));
    render();
  } catch (e) {
    app.innerHTML = '<div class="loading">Failed to load ephemeris: ' + esc(String(e)) + '</div>';
  }
}
function applyQuotes(q) {
  S.quotes = q && q.ok ? q : null;
  S.quotesErr = q && !q.ok ? (q.error || JSON.stringify(q.errors || {})) : (q && q.errors && Object.keys(q.errors).length ? JSON.stringify(q.errors) : null);
  S.outcomes = {};
  if (S.quotes) for (const mk of E.MARKETS) {
    if (S.quotes.data[mk]) S.outcomes[mk] = buildOutcomes(aggregateWeeks(S.quotes.data[mk]));
  }
}
async function retryQuotes() {
  const q = await fetch('/api/quotes').then(r => r.json()).catch(e => ({ ok:false, error:String(e) }));
  applyQuotes(q); render();
}

/* ---------------- render root ---------------- */
function esc(s){ return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function render() {
  const app = document.getElementById('app');
  const wsDate = E.etDateStr(S.weekStart + 12 * 3600);
  const weDate = E.etDateStr(S.weekStart + 6.5 * 86400);
  const nowWs = E.weekStartUnix(Math.floor(Date.now()/1000));
  const era = wsDate >= E.LIVE_EPOCH_ET ? (S.weekStart > nowWs ? 'future' : 'live') : 'backtest';
  const eraTxt = { live:'LIVE', backtest:'BACKTEST', future:'PROJECTION' }[era];

  app.innerHTML = `
    <div class="navrow">
      <div class="tabs" role="tablist">
        ${['week','scorecard','almanac'].map(t =>
          `<button role="tab" data-tab="${t}" class="${S.tab===t?'on':''}">${{week:'THIS WEEK',scorecard:'SCORECARD',almanac:'ALMANAC'}[t]}</button>`).join('')}
      </div>
      <div class="seg" title="Zodiac frame — engine is zodiac-agnostic; this changes the interpretive lens">
        <button data-z="western" class="${S.zodiac==='western'?'on':''}">WESTERN</button>
        <button data-z="vedic" class="${S.zodiac==='vedic'?'on':''}">VEDIC</button>
      </div>
      ${S.tab==='week' ? `
      <div class="wknav">
        <button data-nav="-1" aria-label="previous week">‹</button>
        <span class="range">${fDshort(wsDate)} – ${fDshort(weDate)} ${new Date(wsDate).getUTCFullYear()}</span>
        <button data-nav="1" aria-label="next week">›</button>
        <button data-nav="0">TODAY</button>
        <span class="badge ${era}">${eraTxt}</span>
      </div>` : ''}
    </div>
    <div id="view"></div>
    <p class="foot"><b>Method &amp; honesty line.</b> Positions: Swiss Ephemeris (Moshier), geocentric; aspects exact to the minute (ET, UTC−4/−5 by rule; SGT = UTC+8). Predictions are generated by frozen rule engine <b>v${E.VERSION}</b> — a pure function of the week and the ephemeris, so history cannot be edited, only graded. Weeks before ${fD(E.LIVE_EPOCH_ET)} are <b>BACKTEST</b> (rules applied retroactively); weeks from then on are <b>LIVE</b> commitments. Financial astrology has no demonstrated predictive edge: this site exists to <i>measure</i> whether these signals carry information, not to assume they do. Nothing here is investment advice. Grading thresholds: direction deadband ±${E.TH.dead}%, neutral band ±${E.TH.neuBand}%, vol hit ≥ ${E.TH.volRatio}× trailing 12-wk median range.</p>`;

  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; render(); });
  app.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { S.zodiac = b.dataset.z; try{localStorage.setItem('atp_zodiac', S.zodiac);}catch(e){} render(); });
  app.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => {
    const n = +b.dataset.nav;
    if (n === 0) S.weekStart = E.weekStartUnix(Math.floor(Date.now()/1000));
    else S.weekStart = clampWeek(S.weekStart + n * 7 * 86400);
    render();
  });

  const view = document.getElementById('view');
  if (S.tab === 'week') renderWeek(view);
  else if (S.tab === 'scorecard') renderScorecard(view);
  else renderAlmanac(view);
}
function clampWeek(ws) {
  const lo = E.weekStartFromETDate(E.GENESIS_ET);
  const hi = E.weekStartFromETDate('2027-12-20');
  return Math.max(lo, Math.min(hi, ws));
}

/* ---------------- WEEK VIEW ---------------- */
function renderWeek(view) {
  const r = E.scoreWeek(S.weekStart, S.ephe);
  const wsDate = E.etDateStr(S.weekStart + 12 * 3600);

  // flags
  let flags = '';
  for (const bi of r.flags.rx) flags += `<span class="flag rx">${E.GLYPH[bi]} ${E.BODIES[bi]} RETROGRADE</span>`;
  if (r.flags.phase) for (const p of r.flags.phase)
    flags += `<span class="flag">${PHASEG[p.k]} <b>${S.ephe.meta.phases[p.k]}</b> ${etStr(p.t)} ET</span>`;
  flags += `<span class="flag">☽ ${r.flags.waning ? 'Waning (momentum bleeds)' : 'Waxing (momentum builds)'}</span>`;
  if (r.flags.eclipse) flags += `<span class="flag ecl">ECLIPSE WINDOW — vol elevated</span>`;
  if (r.flags.gap) flags += `<span class="flag gap">⚠ GAP RISK — major aspect exact while US markets closed</span>`;
  for (const st of r.flags.stations) flags += `<span class="flag rx">${E.GLYPH[st.body]} STATION ${etStr(st.t)} ET</span>`;

  // aspects table (this week, sorted)
  const evs = r.aspects.slice().sort((a,b)=>a.t-b.t);
  const rows = evs.map(ev => {
    const major = ev.w >= 0.5;
    const mkts = major ? pairMarkets(ev.a, ev.b).map(m=>`<span class="mtag">${m}</span>`).join('') : '';
    return `<tr class="${major?'major':''}"><td class="g" style="color:${major?'#9B8CFF':'#48566F'}">${aspGlyph(ev)}</td>
      <td class="nm">${aspName(ev)}${ev.closure&&major?' <span class="gapb">closed-mkt</span>':''}</td>
      <td>${etStr(ev.t)}</td><td>${sgtStr(ev.t)}</td>
      <td>${major ? mkts + esc(explain(ev.a, ev.b, ev.k)) : '<span style="color:#48566F">lunar timing tick</span>'}</td></tr>`;
  }).join('');

  // positions (Monday of week)
  const di = Math.max(0, Math.min(S.ephe.daily.n - 1,
    Math.round((S.weekStart - Date.parse(S.ephe.daily.start + 'T20:00:00Z')/1000) / 86400)));
  const ayan = S.ephe.daily.ayan[di] / 10000;
  let pos = '';
  for (let bi = 0; bi < 10; bi++) {
    const lt = S.ephe.daily.lon[String(bi)][di] / 10;
    const ls = ((lt - ayan) % 360 + 360) % 360;
    const L = S.zodiac === 'vedic' ? ls : lt;
    const sg = Math.floor(L / 30), dg = (L % 30).toFixed(1);
    const isRx = (S.ephe.retro[String(bi)] || []).some(([s,e]) => S.weekStart >= s && S.weekStart <= e);
    let extra = '';
    if (S.zodiac === 'vedic') {
      const nk = NAKS[Math.floor(ls / (360/27))];
      const d = dignity(bi, Math.floor(ls/30));
      extra = `<div class="p2">${nk}${d ? ` · <span class="dig ${d[1]}">${d[0]}</span>` : ''}</div>`;
    }
    pos += `<div class="pos"><div class="p1"><span><span class="glyph">${E.GLYPH[bi]}</span> ${E.BODIES[bi]}${isRx?' <span class="rx">℞</span>':''}</span>
      <span class="deg">${dg}° ${SIGNG[sg]} ${SIGNS[sg]}</span></div>${extra}</div>`;
  }

  // market cards
  const prevWs = E.etDateStr(S.weekStart - 6.5 * 86400);
  let cards = '';
  for (const mk of E.MARKETS) {
    const m = r.markets[mk];
    const col = MCOLOR[m.label];
    const dPct = Math.min(100, Math.abs(m.D) / (E.TH.D * 2) * 100);
    const vPct = Math.min(100, m.V / (E.TH.V * 2) * 100);
    const drv = m.drivers.map(d =>
      `<div class="d"><span class="sig" style="color:${d.dD>=0?'#3FB68B':'#E2574C'}">${d.dD>=0?'+':'−'}</span>
       <span style="color:#9B8CFF">${E.GLYPH[d.a]}${E.ASPG[d.k]}${E.GLYPH[d.b]}</span>
       <span>${aspName(d)}</span></div>`).join('') || '<div class="d">no major drivers — lunar noise only</div>';
    // price grid from prior completed week
    let grid = '<div class="pgrid"><div class="r"><span>price grid</span><b style="color:#48566F">awaiting market data</b></div></div>';
    const oc = S.outcomes[mk];
    if (oc && oc.get(prevWs) && oc.get(prevWs).high != null) {
      const p = oc.get(prevWs); const g = floorPivots(p);
      const f = x => x >= 1000 ? x.toFixed(0) : x.toFixed(2);
      grid = `<div class="pgrid">
        <div class="r"><span>R2</span><b>${f(g.R2)}</b></div>
        <div class="r"><span>R1</span><b>${f(g.R1)}</b></div>
        <div class="r piv"><span>Pivot (wk of ${fDshort(prevWs)})</span><b>${f(g.P)}</b></div>
        <div class="r"><span>S1</span><b>${f(g.S1)}</b></div>
        <div class="r"><span>S2</span><b>${f(g.S2)}</b></div></div>`;
    }
    const tp = r.pivots.map(p => `<b>${fDshort(E.etDateStr(p.t))}</b>`).join(' · ');
    cards += `<div class="mcard">
      <div class="top"><span class="sym">${mk}</span>
        <span class="chip ${m.label}">${m.label}${m.sublean ? ' · '+m.sublean.toUpperCase()+'-LEAN' : ''}</span>
        ${m.gap ? '<span class="gapb">GAP</span>' : ''}
        <span class="conf">CONF ${m.conf}</span></div>
      <div style="font-size:10px;color:#48566F;margin-bottom:6px">${MKT_NAMES[mk]}</div>
      <div class="mrow"><span>direction ${m.D>=0?'+':''}${m.D.toFixed(2)}</span><span>volatility ${m.V.toFixed(2)}</span></div>
      <div class="meter"><i style="width:${dPct}%;background:${m.D>=0?'#3FB68B':'#E2574C'}"></i></div>
      <div class="meter"><i style="width:${vPct}%;background:#E0A53F"></i></div>
      <div class="drivers">${drv}</div>
      <div class="tpiv">time-pivots: ${tp || '—'}</div>
      ${grid}</div>`;
  }

  view.innerHTML = `
    <div class="flags">${flags}</div>
    <div class="card timeline"><h2><span class="dot"></span>Transit strip · week of ${fD(wsDate)} (ET)</h2>
      ${timelineSVG(r)}</div>
    <div class="mgrid">${cards}</div>
    <div class="card" style="margin-top:14px"><h2><span class="dot"></span>Aspect log — exact times, ET &amp; SGT</h2>
      <div class="scroll"><table><thead><tr><th></th><th>aspect</th><th>ET</th><th>SGT</th><th>read</th></tr></thead>
      <tbody>${rows || '<tr><td colspan=5>quiet week — no exact aspects</td></tr>'}</tbody></table></div></div>
    <div class="card"><h2><span class="dot"></span>Positions — Monday snapshot · ${S.zodiac === 'vedic' ? 'sidereal (Lahiri)' : 'tropical'}</h2>
      <div class="poswrap">${pos}</div>
      ${S.zodiac==='vedic' ? '<p class="note">Vedic lens: sidereal longitudes (Lahiri ayanamsa '+ayan.toFixed(2)+'°), nakshatra placement, and classical dignities. The engine itself is zodiac-agnostic — aspects are angular geometry, identical in both frames — so predictions and the scorecard are one immutable series regardless of lens.</p>' : ''}</div>`;
}

function timelineSVG(r) {
  const W = 1000, H = 150, mL = 8, mR = 8, top = 44, base = 118;
  const iW = W - mL - mR;
  const X = h => mL + (h / 168) * iW;
  let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Weekly transit strip">`;
  // base band
  s += `<rect x="${mL}" y="${top}" width="${iW}" height="${base-top}" fill="#0B1120"/>`;
  // day cells + RTH strips
  for (let d = 0; d < 7; d++) {
    const dayDate = E.etDateStr(S.weekStart + d * 86400 + 12 * 3600);
    const trading = E.isTradingDay(dayDate);
    if (trading) {
      s += `<rect x="${X(d*24+9.5).toFixed(1)}" y="${top}" width="${(X(d*24+16)-X(d*24+9.5)).toFixed(1)}" height="${base-top}" fill="#101B2E"/>`;
      s += `<rect x="${X(d*24+9.5).toFixed(1)}" y="${base-3}" width="${(X(d*24+16)-X(d*24+9.5)).toFixed(1)}" height="3" fill="#1D3B2C"/>`;
    } else {
      s += `<rect x="${X(d*24).toFixed(1)}" y="${top}" width="${(X(d*24+24)-X(d*24)).toFixed(1)}" height="${base-top}" fill="url(#hx)" opacity=".5"/>`;
    }
    s += `<line x1="${X(d*24).toFixed(1)}" y1="${top}" x2="${X(d*24).toFixed(1)}" y2="${base}" stroke="#1E2A3E"/>`;
    s += `<text class="tl-day" x="${X(d*24+12).toFixed(1)}" y="${base+16}" text-anchor="middle">${DOW[(d+1)%7].toUpperCase()} ${fDshort(dayDate).split(' ')[1]}</text>`;
  }
  s += `<defs><pattern id="hx" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="0" y2="6" stroke="#141D2E"/></pattern></defs>`;
  // events
  const laneY = [top-30, top-16];
  let li = 0;
  for (const ev of r.aspects) {
    const x = X((ev.t - r.weekStart) / 3600);
    const col = ev.w >= 0.5 ? '#9B8CFF' : '#33405A';
    if (ev.w >= 0.5) {
      const hard = ev.k === 0 || ev.k === 2 || ev.k === 4;
      s += `<line x1="${x.toFixed(1)}" y1="${top}" x2="${x.toFixed(1)}" y2="${base}" stroke="${col}" stroke-width="${ev.w>=1?2.2:1.3}" ${hard?'':'stroke-dasharray="3 3"'} opacity=".9"/>`;
      const y = laneY[li++ % 2];
      s += `<text class="tl-lbl" x="${x.toFixed(1)}" y="${y}" text-anchor="middle" fill="${col}">${aspGlyph(ev)}</text>`;
      s += `<text class="tl-sub" x="${x.toFixed(1)}" y="${y+10}" text-anchor="middle" fill="#7E8CA6">${E.etParts(ev.t).hm}</text>`;
    } else {
      s += `<line x1="${x.toFixed(1)}" y1="${base-14}" x2="${x.toFixed(1)}" y2="${base}" stroke="${col}" stroke-width="1" opacity=".7"/>`;
    }
  }
  for (const p of (r.flags.phase || [])) {
    const x = X((p.t - r.weekStart) / 3600);
    s += `<text x="${x.toFixed(1)}" y="${top-4}" text-anchor="middle" fill="#E0A53F" font-size="11">${PHASEG[p.k]}</text>`;
  }
  for (const st of r.flags.stations) {
    const x = X((st.t - r.weekStart) / 3600);
    s += `<text x="${x.toFixed(1)}" y="${top-4}" text-anchor="middle" fill="#E0A53F" font-size="10">${E.GLYPH[st.body]}℞</text>`;
  }
  s += `<text class="tl-note" x="${mL}" y="${H-2}">SHADED = US MARKETS CLOSED · ▮ RTH 09:30–16:00 ET · VIOLET = MAJOR ASPECT · TICKS = LUNAR</text>`;
  s += `</svg>`;
  return s;
}

/* ---------------- SCORECARD ---------------- */
function renderScorecard(view) {
  if (!S.quotes) {
    view.innerHTML = `<div class="card"><h2><span class="dot"></span>Scorecard</h2>
      <p class="note">Market data unavailable${S.quotesErr ? ' — ' + esc(S.quotesErr) : ''}. Predictions still render on THIS WEEK; grading needs actuals.</p>
      <button class="retry" id="retryBtn">RETRY DATA FEED</button></div>`;
    const b = document.getElementById('retryBtn'); if (b) b.onclick = retryQuotes;
    return;
  }
  const nowWs = E.weekStartUnix(Math.floor(Date.now()/1000));
  const genesis = E.weekStartFromETDate(E.GENESIS_ET);
  const rows = []; const stats = {};
  for (const mk of E.MARKETS) stats[mk] = { dir:{h:0,m:0}, vol:{h:0,m:0}, piv:{h:0,m:0}, liveDir:{h:0,m:0} };

  for (let ws = genesis; ws < nowWs; ws += 7 * 86400) {
    const wsDate = E.etDateStr(ws + 12 * 3600);
    const pred = E.scoreWeek(ws, S.ephe);
    const era = wsDate >= E.LIVE_EPOCH_ET ? 'live' : 'bt';
    const cells = [];
    let pivAgg = { h:0, n:0 };
    for (const mk of E.MARKETS) {
      const m = pred.markets[mk];
      const oc = S.outcomes[mk] && S.outcomes[mk].get(wsDate);
      let dirG = 'na', volG = 'na', pivG = 'na', retTxt = '·';
      if (oc && oc.ret != null) {
        dirG = E.gradeDirection(m.label, oc.ret);
        volG = E.gradeVol(m.label, oc.rangePct, oc.rangeMed);
        pivG = E.gradePivots(pred.pivots, oc.highDate, oc.lowDate, mk === 'BTC');
        retTxt = (oc.ret >= 0 ? '+' : '') + oc.ret.toFixed(1) + '%';
        const g = m.label === 'VOL' ? volG : dirG;
        if (g === 'hit') { stats[mk][m.label==='VOL'?'vol':'dir'].h++; if (era==='live'&&m.label!=='VOL') stats[mk].liveDir.h++; }
        if (g === 'miss'){ stats[mk][m.label==='VOL'?'vol':'dir'].m++; if (era==='live'&&m.label!=='VOL') stats[mk].liveDir.m++; }
        if (pivG === 'hit') { stats[mk].piv.h++; pivAgg.h++; }
        if (pivG === 'miss') stats[mk].piv.m++;
        if (pivG !== 'na') pivAgg.n++;
      }
      const g = m.label === 'VOL' ? volG : dirG;
      const mark = { hit:'✓', miss:'✗', push:'—', na:'·' }[g];
      cells.push(`<td class="sc-cell" title="${mk} pred ${m.label}${m.sublean?'·'+m.sublean:''} | actual ${retTxt}${oc&&oc.rangePct!=null?' rng '+oc.rangePct.toFixed(1)+'%':''} | pivot ${pivG}">
        <span class="chip sm ${m.label}">${m.label.slice(0,4)}</span>
        <span style="color:#7E8CA6">${retTxt}</span>
        <span class="oc ${g}">${mark}</span></td>`);
    }
    rows.push(`<tr><td style="white-space:nowrap">${fDshort(wsDate)}
      <span class="${era==='live'?'wk-live':'wk-bt'}">${era==='live'?'LIVE':'BT'}</span></td>
      ${cells.join('')}<td class="sc-cell">${pivAgg.n ? pivAgg.h+'/'+pivAgg.n : '·'}</td></tr>`);
  }
  rows.reverse();

  const pct = o => (o.h + o.m) ? Math.round(o.h / (o.h + o.m) * 100) + '%' : '—';
  const statCards = E.MARKETS.map(mk => {
    const s = stats[mk];
    return `<div class="stat"><div class="k">${mk}</div>
      <div class="v" style="color:${(s.dir.h+s.dir.m)&&s.dir.h/(s.dir.h+s.dir.m)>=0.5?'#3FB68B':'#E8EEF9'}">${pct(s.dir)}</div>
      <div class="s">direction (n=${s.dir.h+s.dir.m}) · vol ${pct(s.vol)} (n=${s.vol.h+s.vol.m}) · pivot ${pct(s.piv)}</div></div>`;
  }).join('');

  view.innerHTML = `
    <div class="statgrid">${statCards}</div>
    <div class="card"><h2><span class="dot"></span>Week-by-week ledger — immutable, misses included</h2>
      <div class="scroll"><table><thead><tr><th>week (Mon)</th>${E.MARKETS.map(m=>`<th>${m}</th>`).join('')}<th>pivot timing</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table></div>
      <p class="note"><b>How grading works.</b> Direction: BULL hits if weekly close-to-close > +${E.TH.dead}%, BEAR mirrors, push in the deadband; NEUTRAL hits inside ±${E.TH.neuBand}%. VOL hits if the week's realized range ≥ ${E.TH.volRatio}× the trailing 12-week median range — so blanket-predicting volatility loses. Pivot timing hits when the week's high-day or low-day lands within ±1 trading day (±1 calendar for BTC) of an engine time-pivot. Every row is regenerated from engine v${E.VERSION} + ephemeris on load — there is no edit path, and misses are displayed forever. BACKTEST rows apply today's frozen rules retroactively; LIVE rows (from ${fD(E.LIVE_EPOCH_ET)}) were published before their week traded. Note: the week of Jun 29 also had a manually-published forecast (AstroSPX dashboard); its engine grade here still counts as backtest since v${E.VERSION} postdates it.</p></div>`;
}

/* ---------------- ALMANAC ---------------- */
function structuralEvents() {
  const out = [];
  for (const [t,a,b,k] of S.ephe.aspects) {
    const w = (a>=5&&b>=5) ? 1.6 : ((a>=5||b>=5)?1.0:0.7);
    const hard = k===0||k===2||k===4;
    if (w >= 1.6 || (w >= 1.0 && hard && (a===0||a===4||b===0||b===4)))
      out.push({ t, kind:'aspect', a, b, k });
  }
  for (const [t, s, kind] of S.ephe.eclipses) out.push({ t, kind:'eclipse', solar: s===0, k:kind });
  for (const [t, bi, dir] of S.ephe.stations) if (bi===2||bi===3||bi===4||bi===5||bi===6) out.push({ t, kind:'station', bi, dir });
  for (const [t, bi, sg, z] of S.ephe.ingress) if (z===0 && (bi===5||bi===6)) out.push({ t, kind:'ingress', bi, sg });
  out.sort((x,y)=>x.t-y.t);
  return out;
}
function renderAlmanac(view) {
  const evs = structuralEvents();
  const list = evs.map(e => {
    const dt = `<span class="dt">${fD(E.etDateStr(e.t))}<span class="sg">${E.etParts(e.t).hm} ET · ${sgtStr(e.t)} SGT</span></span>`;
    if (e.kind === 'aspect') {
      const mk = pairMarkets(e.a, e.b).map(m=>`<span class="mtag">${m}</span>`).join('');
      return `<div class="ev">${dt}<span class="gl">${aspGlyph(e)}</span>
        <span class="tx"><b>${aspName(e)}</b> — ${mk} ${esc(explain(e.a, e.b, e.k))}</span></div>`;
    }
    if (e.kind === 'eclipse')
      return `<div class="ev">${dt}<span class="gl">${e.solar?'☉☽':'☽'}</span>
        <span class="tx"><b>${S.ephe.meta.eclipseKind[e.k]} ${e.solar?'solar':'lunar'} eclipse</b> — <span class="mtag">ALL</span> classic volatility window ±1 week; trend changes cluster near eclipse pairs.</span></div>`;
    if (e.kind === 'station')
      return `<div class="ev">${dt}<span class="gl">${E.GLYPH[e.bi]}℞</span>
        <span class="tx"><b>${E.BODIES[e.bi]} stations ${e.dir? 'direct':'retrograde'}</b> — ${e.bi===2?'<span class="mtag">ALL</span> the chop switch: failed breakouts, reversals, news-driven whipsaw while retrograde.':'trend inflection window for its ruled markets.'}</span></div>`;
    return `<div class="ev">${dt}<span class="gl">${E.GLYPH[e.bi]}→${SIGNG[e.sg]}</span>
      <span class="tx"><b>${E.BODIES[e.bi]} enters ${SIGNS[e.sg]}</b> — multi-month tone shift for ${E.BODIES[e.bi]==='Jupiter'?'risk appetite and index leadership':'structural pressure themes'}.</span></div>`;
  }).join('');

  const relRows = E.BODIES.map((b,i) =>
    `<tr><td>${E.GLYPH[i]} ${b}</td>${E.REL[i].map(v => {
      const a = Math.round(v*100);
      return `<td><span class="heat" style="background:rgba(155,140,255,${(v*0.55).toFixed(2)});color:${v>=0.6?'#E8EEF9':'#7E8CA6'}">${a}</span></td>`;
    }).join('')}</tr>`).join('');

  view.innerHTML = `
    <div class="card alm"><h2><span class="dot"></span>Critical aspects — structural events, 2026–2027 (auto-generated from ephemeris)</h2>
      ${list}</div>
    <div class="card"><h2><span class="dot"></span>Planet → market relevance map (engine v${E.VERSION}, frozen)</h2>
      <div class="scroll"><table class="relgrid"><thead><tr><th>planet</th>${E.MARKETS.map(m=>`<th>${m}</th>`).join('')}</tr></thead>
      <tbody>${relRows}</tbody></table></div>
      <p class="note">These weights are the engine's entire opinion about which planets matter to which markets — published so every prediction is auditable. Highlights: <b>Uranus → Nasdaq &amp; BTC</b> (shock/technology), <b>Saturn → Dow</b> (structural gravity on old-economy blue chips), <b>Venus → Gold</b> (store-of-value), <b>Neptune &amp; Mars → Crude Oil</b> (liquids, fog, conflict premium), <b>Pluto → BTC</b> (leverage, hidden flows), <b>Jupiter → broad indices</b> (risk appetite).</p></div>
    <div class="card"><h2><span class="dot"></span>Reading the signals</h2>
      <p class="note"><b>Aspect types.</b> ☌ conjunction fuses two planets — direction takes the pair's nature, volatility concentrates. △ trine / ⚹ sextile are flow — supportive drift. □ square / ☍ opposition are friction — pressure, vol, downside tilt when malefics are involved. Hard aspects between slow planets (Jupiter–Pluto) are structural; the same geometry with the Moon is an intraday timing tick.</p>
      <p class="note"><b>Mercury retrograde</b> (~3× yearly): the engine cuts all direction conviction 40% and adds baseline vol to indices — the historical signature is failed breakouts and reversal-prone tape, not crashes.</p>
      <p class="note"><b>Eclipses</b> mark the strongest classical vol windows; the engine adds a flat volatility premium to every market in eclipse weeks.</p>
      <p class="note"><b>Closed-market detonations.</b> When a major aspect is exact while US markets are closed (weekend/holiday), indices can't price it in real time — the engine flags <b>GAP RISK</b> and shifts weight from direction to volatility. BTC, trading 24/7, absorbs those events live.</p>
      <p class="note"><b>Vedic lens.</b> Sidereal (Lahiri) positions shift signs ~24° behind tropical; nakshatras (27 lunar mansions) refine placement; dignities (exaltation / debilitation / own sign) grade planetary strength — e.g., Jupiter is exalted in sidereal Cancer through mid-2026, a classical support signature. Aspects are angular geometry and identical in both frames, so the engine, predictions, and scorecard are one series; the toggle changes interpretation, not history.</p></div>`;
}

/* ---------------- exports / boot ---------------- */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { aggregateWeeks, buildOutcomes, floorPivots, explain, pairMarkets, dignity, structuralPreview: null };
} else {
  document.addEventListener('DOMContentLoaded', boot);
}
})(typeof self !== 'undefined' ? self : this);
