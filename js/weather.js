import { getJSON } from './net.js';
// Cloud and wind: bundled ERA5 climatology (1990-2019), plus year-by-year history and live forecasts from Open-Meteo.
const W = 512, H = 256, clim = new Map();
export function month(m) { if (!clim.has(m)) { const p = fetch(`data/clim${String(m + 1).padStart(2, '0')}.bin`).then(r => r.arrayBuffer()).then(b => new Uint8Array(b)); clim.set(m, p); p.catch(() => clim.delete(m)); } return clim.get(m); }
const smp = (a, base, lat, lon) => { const x = ((lon % 360 + 360) % 360) / 360 * W, y = Math.max(0, Math.min(H - 1.001, (90 - lat) / 180 * H - .5)), i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, k = (r, c) => a[base + r * W + (c % W)]; return (k(j, i) * (1 - f) + k(j, i + 1) * f) * (1 - g) + (k(j + 1, i) * (1 - f) + k(j + 1, i + 1) * f) * g; };
/* Climate for a moment: interpolated between months and between 00/06/12/18 UTC. */
export async function climate(ms) {
  const d = new Date(ms), md = d.getUTCMonth() + (d.getUTCDate() - 15) / 30.4, m0 = (Math.floor(md) + 12) % 12, fm = md - Math.floor(md), [A, B] = await Promise.all([month(m0), month((m0 + 1) % 12)]), hr = d.getUTCHours() + d.getUTCMinutes() / 60, h0 = Math.floor(hr / 6) % 4, h1 = (h0 + 1) % 4, fh = hr / 6 - Math.floor(hr / 6), S = W * H;
  const v = (o, la, lo) => { const q = (a, h) => smp(a, (o * 4 + h) * S, la, lo); return (q(A, h0) * (1 - fh) + q(A, h1) * fh) * (1 - fm) + (q(B, h0) * (1 - fh) + q(B, h1) * fh) * fm; };
  return { cloud: (la, lo) => v(0, la, lo), wind: (la, lo) => v(1, la, lo) / 10 };
}
const get = async u => { const r = await fetch(u), j = await r.json(); if (!r.ok || j.error) throw new Error(r.status === 429 ? 'Weather service limit reached. Try again later.' : j.reason || r.status); return j; };
const iso = t => new Date(t).toISOString().slice(0, 10), V = 'cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,temperature_2m';
/* What satellites saw at this hour (NASA CERES, 2001 on): was the Sun out, dimmed or blocked? Judged by direct sunlight against a clear sky. */
export async function satellite(lat, lon, ms) {
  const d = new Date(ms), H = d.getUTCHours(), Y = [], days = [], years = [], z = t => iso(t).replace(/-/g, ''); lon = ((lon + 540) % 360) - 180; let bad = 0;
  for (let y = 2001; y <= new Date().getUTCFullYear(); y++) { const t = Date.UTC(y, d.getUTCMonth(), d.getUTCDate()); if (t + 4 * 864e5 < Date.now()) Y.push([y, t]); }
  await Promise.all([0, 1, 2, 3].map(async () => { while (Y.length) { const [y, t] = Y.shift(); try {
    const r = await fetch(`https://power.larc.nasa.gov/api/temporal/hourly/point?parameters=CLOUD_AMT,ALLSKY_SFC_SW_DNI,CLRSKY_SFC_SW_DNI&community=RE&longitude=${lon.toFixed(3)}&latitude=${lat.toFixed(3)}&format=JSON&time-standard=UTC&start=${z(t - 4 * 864e5)}&end=${z(t + 4 * 864e5)}`, { signal: AbortSignal.timeout(20000) }), p = (await r.json()).properties.parameter, o = [];
    for (const k in p.CLOUD_AMT) if (+k.slice(8) === H && p.CLOUD_AMT[k] >= 0) { const a = p.ALLSKY_SFC_SW_DNI[k], c = p.CLRSKY_SFC_SW_DNI[k]; o.push({ c: p.CLOUD_AMT[k], s: a >= 0 && c > 40 ? a / c : null }); }
    if (o.length) { days.push(...o); years.push({ y, c: o.reduce((a, x) => a + x.c, 0) / o.length }); } } catch { bad++; } } }));
  if (days.length < 60) throw new Error('No satellite record here.'); const s = days.filter(x => x.s !== null), sun = s.length > days.length * .6, f = (a, g) => a.filter(g).length / a.length;
  return { n: sun ? s.length : days.length, sun, cloud: days.reduce((a, x) => a + x.c, 0) / days.length, out: sun ? f(s, x => x.s >= .75) : f(days, x => x.c < 25), blocked: sun ? f(s, x => x.s < .25) : f(days, x => x.c > 80), years: years.sort((a, b) => a.y - b.y), bad };
}
export async function history(lat, lon, ms, years = 14) { // same hour, +-4 days, each past year (ERA5)
  const d = new Date(ms), now = Date.now(), last = new Date(now - 10 * 864e5).getUTCFullYear(), jobs = []; lon = ((lon + 540) % 360) - 180;
  for (let y = last; y > last - years; y--) { const t = Date.UTC(y, d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()); if (t + 4 * 864e5 > now - 6 * 864e5) continue; jobs.push([y, t]); }
  const out = await Promise.all(jobs.map(async ([y, t]) => { const j = await getJSON(`https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&start_date=${iso(t - 4 * 864e5)}&end_date=${iso(t + 4 * 864e5)}&hourly=${V}&timezone=GMT&wind_speed_unit=ms`), h = j.hourly, o = []; h.time.forEach((q, i) => { const T = Date.parse(q + 'Z'), dt = Math.abs(((T - t) % 864e5 + 864e5 * 1.5) % 864e5 - 432e5); if (dt <= 18e5) o.push({ c: h.cloud_cover[i], lo: h.cloud_cover_low[i], mi: h.cloud_cover_mid[i], hi: h.cloud_cover_high[i], w: h.wind_speed_10m[i], T: h.temperature_2m[i], day: Math.round((T - t) / 864e5) }); }); return { y, o }; }));
  const all = out.flatMap(r => r.o).filter(o => o.c != null), m = k => all.reduce((a, o) => a + o[k], 0) / all.length; if (!all.length) throw new Error('No history here.');
  return { n: all.length, cloud: m('c'), low: m('lo'), mid: m('mi'), high: m('hi'), wind: m('w'), temp: m('T'), clear: all.filter(o => o.c < 25).length / all.length, over: all.filter(o => o.c > 80).length / all.length, years: out.map(r => ({ y: r.y, c: r.o.reduce((a, o) => a + o.c, 0) / (r.o.length || 1), day: r.o.find(o => !o.day)?.c })).sort((a, b) => a.y - b.y) };
}
export async function forecast(lat, lon, ms) {
  if (ms < Date.now() - 36e5 || ms > Date.now() + 15 * 864e5) return null; const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${(((lon + 540) % 360) - 180).toFixed(3)}&start_date=${iso(ms)}&end_date=${iso(ms + 36e5)}&hourly=${V}&timezone=GMT&wind_speed_unit=ms`), i = j.hourly.time.findIndex(t => Math.abs(Date.parse(t + 'Z') - ms) <= 18e5); const h = j.hourly;
  return i < 0 ? null : { cloud: h.cloud_cover[i], low: h.cloud_cover_low[i], mid: h.cloud_cover_mid[i], high: h.cloud_cover_high[i], wind: h.wind_speed_10m[i], temp: h.temperature_2m[i] };
}
export async function geocode(q) { const j = await get(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=en&q=${encodeURIComponent(q)}`); return j.map(r => ({ name: r.display_name, lat: +r.lat, lon: +r.lon })); }
export async function placeName(lat, lon) { const j = await get(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=en&lat=${lat.toFixed(4)}&lon=${(((lon + 540) % 360) - 180).toFixed(4)}`), a = j.address || {}; const p = a.city || a.town || a.village || a.municipality || a.county || a.state; return p ? [p, a.state && a.state !== p ? a.state : null, a.country].filter(Boolean).join(', ') : j.display_name || null; }
