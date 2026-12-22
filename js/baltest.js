// Tests the flight model on real weather balloons. Their measured winds (Iowa State's public sounding archive) give the track they really flew;
// the model then flies the same balloon with (a) the archived winds and (b) the forecasts issued days before launch.
import { fetchColumns, fetchRun, fly, posAtTime, distKm } from './balloon.js';
const R = 6371008.8, KT = .514444, IEM = 'https://mesonet.agron.iastate.edu/'; export const REF = 20000, CLIMB = 5, LEADS = [1, 3];
let net = null; const json = async u => { const r = await fetch(u); if (!r.ok) throw new Error('Sounding archive: ' + r.status); return r.json(); };
export const stations = () => net ||= json(IEM + 'geojson/network.py?network=RAOB').then(j => j.features.filter(f => f.properties.online && f.id[0] !== '_').map(f => ({ id: f.id, name: f.properties.sname.replace(/\s+([A-Z]{2}\/)?[A-Z]{2}\s*$/, '').replace(/\s+(Intl|Int)?\s*Arp$/i, '').trim(), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], elev: f.properties.elevation || 0 }))).catch(e => { net = null; throw e; });
export async function sounding(st, ms) {
  const j = await json(`${IEM}json/raob.py?ts=${new Date(ms).toISOString().slice(0, 16).replace(/[-:T]/g, '')}&station=${st.id}`), p = []; let gap = false;
  for (const l of j.profiles?.[0]?.profile || []) { if (l.sknt == null || l.drct == null || l.hght == null || gap) continue; const z = l.hght * R / (R - l.hght), a = l.drct * Math.PI / 180, q = p.at(-1); if (q && z <= q[0] + 1) continue; if (q && z - q[0] > 3200) { gap = true; continue; } p.push([z, -l.sknt * KT * Math.sin(a), -l.sknt * KT * Math.cos(a)]); }
  return p;
}
/* The balloon's real ascent, rebuilt from the wind it measured at every level. */
export function realTrack(st, prof, t0) { const c = [{ lat: st.lat, lon: st.lon, time: [t0 - 864e5, t0 + 864e5], prof: [prof, prof] }], top = prof.at(-1)[0], h = Math.max(prof[0][0] - 1, 0); return { top, h, fl: fly(c, { lat: st.lat, lon: st.lon, h }, t0, { ascent: CLIMB, descent: 5, burst: top, ground: h }) }; }
export async function testOne(st, ms) {
  const prof = await sounding(st, ms); if (prof.length < 15 || prof.at(-1)[0] < 24000) return null; const t0 = ms - 55 * 6e4, real = realTrack(st, prof, t0), b = real.fl.burst, at = h => posAtTime(real.fl, t0 + (h - real.h) / CLIMB * 1000), m = at(REF);
  const far = (a, p) => Math.hypot(a[0] - p[0], a[1] - p[1]) > .15, pts = [[st.lat, st.lon], [m.lat, m.lon], [b.lat, b.lon]].filter((p, i, A) => A.slice(0, i).every(q => far(p, q))), cfg = { ascent: CLIMB, descent: 5, burst: real.top, ground: real.h }, L = { lat: st.lat, lon: st.lon, h: real.h };
  const go = async (cols, h) => { const f = fly(cols, L, t0, cfg), p = posAtTime(f, t0 + (h - real.h) / CLIMB * 1000); return { f, miss: distKm(p, at(h)) }; }, cols = await fetchColumns(pts, t0 - 36e5, t0 + 4 * 36e5), after = await go(cols, REF), top = Math.min(real.top, cols[0].top + 900), full = await go(cols, top);
  /* what the forecast said d days earlier: slow to fetch, so only when asked */
  const lead = {}, ask = async () => { for (const d of LEADS) if (lead[d] === undefined) { try { lead[d] = await go(await fetchRun(pts.slice(0, 2), Math.floor((t0 - d * 864e5) / 216e5) * 216e5), REF); } catch (e) { lead[d] = null; } } };
  return { st, ms, t0, top, real: real.fl, drift: distKm(st, at(REF)), driftTop: distKm(st, at(top)), after, full: full.miss, lead, ask };
}
const PICK = 'KFWD KOAX KTOP KOKX CYQD KSLC KTBW KTUS KBIS KGSO KOAK KDDC CYYT KBNA KABQ KGRB KLBF CYXY KILX TJSJ KBUF KRIW'.split(' ');
export async function sample(ms, n, onOne) {
  const S = await stations(), k = Math.floor(ms / 432e5) % PICK.length, L = [...PICK.slice(k), ...PICK.slice(0, k)].map(i => S.find(s => s.id === i)).filter(Boolean), out = []; let i = 0, err = null;
  const run = async () => { while (i < L.length && out.length < n) { try { const r = await testOne(L[i++], ms); if (r && out.length < n) { out.push(r); onOne?.(out); } } catch (e) { err = e; if (/limit/.test(e.message)) return; } } }; await Promise.all([run(), run()]);
  if (!out.length) throw err || new Error('No full-height balloon data for that time. Try an earlier date.'); return out;
}
export const median = a => { const s = a.filter(x => x != null).sort((x, y) => x - y), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : null; };
/* Newest standard launch time (00 or 12 UTC) whose data should be complete. */
export const newest = () => Math.floor((Date.now() - 9 * 36e5) / 432e5) * 432e5;
