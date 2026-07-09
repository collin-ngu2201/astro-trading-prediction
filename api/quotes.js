// /api/quotes — daily OHLC for the six tracked instruments via Yahoo Finance chart API.
// Yahoo's CDN sends no CORS headers, so (like Strikeboard's Cboe proxy) the browser
// must go through this serverless function. Zero dependencies (Node 18+ global fetch).

const SYMBOLS = {
  SPX:  '^GSPC',
  DOW:  '^DJI',
  NAS:  '^IXIC',
  GOLD: 'GC=F',
  BTC:  'BTC-USD',
  OIL:  'CL=F',
};

const HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

async function fetchSymbol(ysym) {
  const period1 = Math.floor(Date.parse('2025-10-06T00:00:00Z') / 1000); // 13 wks pre-genesis for range baselines
  const period2 = Math.floor(Date.now() / 1000) + 86400;
  const path = `/v8/finance/chart/${encodeURIComponent(ysym)}?period1=${period1}&period2=${period2}&interval=1d&events=history`;
  let lastErr = null;
  for (const host of HOSTS) {
    try {
      const r = await fetch(`https://${host}${path}`, {
        headers: { 'User-Agent': UA, 'Accept': 'application/json' },
      });
      if (!r.ok) { lastErr = `HTTP ${r.status}`; continue; }
      const j = await r.json();
      const res = j?.chart?.result?.[0];
      if (!res) { lastErr = j?.chart?.error?.description || 'empty result'; continue; }
      const q = res.indicators?.quote?.[0] || {};
      const t = res.timestamp || [];
      const out = { t: [], o: [], h: [], l: [], c: [], gmtoffset: res.meta?.gmtoffset ?? 0 };
      for (let i = 0; i < t.length; i++) {
        const c = q.close?.[i];
        if (c == null) continue; // drop null bars
        out.t.push(t[i]);
        out.o.push(round(q.open?.[i] ?? c));
        out.h.push(round(q.high?.[i] ?? c));
        out.l.push(round(q.low?.[i] ?? c));
        out.c.push(round(c));
      }
      if (!out.t.length) { lastErr = 'no bars'; continue; }
      return { ok: true, data: out };
    } catch (e) {
      lastErr = String(e && e.message || e);
    }
  }
  return { ok: false, error: lastErr || 'unknown' };
}

function round(x) { return Math.round(x * 100) / 100; }

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate=3600');
  try {
    const entries = await Promise.all(
      Object.entries(SYMBOLS).map(async ([key, ysym]) => [key, await fetchSymbol(ysym)])
    );
    const data = {}, errors = {};
    for (const [key, r] of entries) {
      if (r.ok) data[key] = r.data; else errors[key] = r.error;
    }
    res.status(200).json({ ok: Object.keys(data).length > 0, asOf: new Date().toISOString(), data, errors });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e && e.message || e) });
  }
};
