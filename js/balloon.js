// Weather-balloon flight model driven by real GFS / ECMWF winds from Open-Meteo.
// Wind data tops out at 10 hPa (about 31 km / 103,000 ft). Targets must be below that; any climb past it before burst keeps the highest wind, and the app says so.
import { stdAtm } from './atmo.js'; import { getJSON } from './net.js';
const D2R = Math.PI / 180, R = 6371008.8, G0 = 9.80665, KMH = 1 / 3.6;
export const LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200, 150, 100, 70, 50, 40, 30, 20, 15, 10];
const VARS = LEVELS.flatMap(l => [`wind_speed_${l}hPa`, `wind_direction_${l}hPa`, `geopotential_height_${l}hPa`]).concat('wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m').join(',');
const iso = ms => new Date(ms).toISOString().slice(0, 10), HIST = 'https://historical-forecast-api.open-meteo.com/v1/forecast', FC = 'https://api.open-meteo.com/v1/forecast';
export const HIST_FROM = 2021, FC_DAYS = 15;
const cache = new Map();

export async function fetchColumns(pts, ms0, ms1, model = 'gfs_global') {
  const now = Date.now(), old = ms1 < now - 5 * 864e5, base = old ? HIST : FC, la = pts.map(p => p[0].toFixed(3)).join(), lo = pts.map(p => ((p[1] + 540) % 360 - 180).toFixed(3)).join();
  const url = `${base}?latitude=${la}&longitude=${lo}&hourly=${VARS}&models=${model}&start_date=${iso(ms0)}&end_date=${iso(ms1)}&timezone=GMT`;
  if (cache.has(url)) return cache.get(url);
  const p = (async () => {
    const j = await getJSON(url);
    return (Array.isArray(j) ? j : [j]).map((d, i) => column(d, pts[i]));
  })();
  cache.set(url, p); p.catch(() => cache.delete(url)); return p;
}
/* The forecast exactly as it was issued at one past run time (kept for some months, up to 50 hPa, about 67,000 ft). */
export async function fetchRun(pts, run, model = 'gfs_global') {
  const j = await getJSON(`https://single-runs-api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p[0].toFixed(3))}&longitude=${pts.map(p => p[1].toFixed(3))}&hourly=${LEVELS.filter(l => l >= 50).flatMap(l => [`wind_speed_${l}hPa`, `wind_direction_${l}hPa`, `geopotential_height_${l}hPa`])},wind_speed_10m,wind_direction_10m&models=${model}&run=${new Date(run).toISOString().slice(0, 16)}&forecast_days=5&timezone=GMT`), c = (Array.isArray(j) ? j : [j]).map((d, i) => column(d, pts[i]));
  if (!c.every(k => k.prof.some(p => p.length > 6))) throw new Error('That forecast is no longer kept.'); return c;
}
function column(d, pt) {
  const H = d.hourly, time = H.time.map(t => Date.parse(t + 'Z')), lev = [];
  const uv = (s, a) => s == null || a == null ? null : [-s * KMH * Math.sin(a * D2R), -s * KMH * Math.cos(a * D2R)];
  for (const l of LEVELS) {
    const s = H[`wind_speed_${l}hPa`], a = H[`wind_direction_${l}hPa`], z = H[`geopotential_height_${l}hPa`]; if (!s || !z) continue;
    lev.push(time.map((_, i) => { const w = uv(s[i], a[i]); return w && z[i] != null ? [z[i] * R / (R - z[i]), ...w] : null; }));   // geopotential -> geometric metres
  }
  const el = d.elevation || 0, sfc = time.map((_, i) => { const w = uv(H.wind_speed_10m[i], H.wind_direction_10m[i]); return w ? [el + 10, ...w] : null; });
  const prof = time.map((_, i) => { const p = lev.map(l => l[i]).filter(q => q && q[0] > el + 60); if (sfc[i]) p.unshift(sfc[i]); p.sort((x, y) => x[0] - y[0]); return p; });
  return { lat: pt[0], lon: pt[1], time, prof, gust: H.wind_gusts_10m?.map(g => g == null ? null : g * KMH), sfc, top: Math.min(...prof.map(p => p.length ? p[p.length - 1][0] : 0)), elev: el };
}
const atZ = (p, z) => { const n = p.length; if (!n) return null; if (z <= p[0][0]) return [p[0][1], p[0][2]]; if (z >= p[n - 1][0]) return [p[n - 1][1], p[n - 1][2]]; let i = 1; while (p[i][0] < z) i++; const a = p[i - 1], b = p[i], f = (z - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };
export function windAt(cols, lat, lon, z, ms) {      // metres, UTC ms -> [u, v] m/s
  let U = 0, V = 0, W = 0; const c = Math.cos(lat * D2R);
  for (const k of cols) {
    let i = Math.floor((ms - k.time[0]) / 36e5); i = Math.max(0, Math.min(k.time.length - 2, i)); const f = Math.max(0, Math.min(1, (ms - k.time[i]) / 36e5)), a = atZ(k.prof[i], z), b = atZ(k.prof[i + 1], z) || a; if (!a) continue;
    const dx = ((lon - k.lon + 540) % 360 - 180) * c, dy = lat - k.lat, w = 1 / (dx * dx + dy * dy + 0.01) ** 1.5; U += w * (a[0] + (b[0] - a[0]) * f); V += w * (a[1] + (b[1] - a[1]) * f); W += w;
  } return W ? [U / W, V / W] : [0, 0];
}
const RHO0 = 1.225, fall = (v0, z) => v0 * Math.sqrt(RHO0 / stdAtm(z / 1000).rho);
export const move = (lat, lon, e, n) => [lat + n / R / D2R, lon + e / (R * Math.cos(lat * D2R)) / D2R];
/* cfg: ascent, descent (m/s at sea level), burst (m), ground (m) or ground(lat, lon) */
export function fly(cols, launch, ms, cfg, dt = 10) {
  let { lat, lon, h } = launch, t = ms, up = true; const pts = [{ t, lat, lon, h, up }], g = typeof cfg.ground === 'function' ? cfg.ground : () => cfg.ground ?? 0; let burst = null;
  for (let i = 0; i < 6000; i++) {
    const w = () => up ? cfg.ascent : -fall(cfg.descent, h), v = w(), a = windAt(cols, lat, lon, h, t), [la, lo] = move(lat, lon, a[0] * dt / 2, a[1] * dt / 2), b = windAt(cols, la, lo, h + v * dt / 2, t + dt * 500); let st = dt;
    if (up && h + v * dt >= cfg.burst) st = (cfg.burst - h) / v;
    [lat, lon] = move(lat, lon, b[0] * st, b[1] * st); h += v * st; t += st * 1000;
    if (up && st < dt || up && h >= cfg.burst) { up = false; burst = { t, lat, lon, h }; pts.push({ t, lat, lon, h, up: true }); }
    const gr = g(lat, lon); if (!up && h <= gr) { const p = pts[pts.length - 1], f = p.h > h ? (p.h - gr) / (p.h - h) : 1; pts.push({ t: p.t + (t - p.t) * f, lat: p.lat + (lat - p.lat) * f, lon: p.lon + (lon - p.lon) * f, h: gr, up }); break; }
    if (i % 6 === 5) pts.push({ t, lat, lon, h, up });
  }
  return { pts, burst, landing: pts[pts.length - 1], launch: { ...launch, t: ms } };
}
export function posAtTime(f, t) { const p = f.pts; if (t <= p[0].t) return p[0]; for (let i = 1; i < p.length; i++) if (p[i].t >= t) { const a = p[i - 1], b = p[i], k = (t - a.t) / (b.t - a.t || 1); return { t, lat: a.lat + (b.lat - a.lat) * k, lon: a.lon + (b.lon - a.lon) * k, h: a.h + (b.h - a.h) * k, up: b.up }; } return p[p.length - 1]; }
/* Where to let go so the balloon is at the target point and height at the target time. */
export function solveLaunch(cols, target, ms, cfg, h0 = 0) {
  let lat = target.lat, lon = target.lon, g = typeof h0 === 'function' ? h0(lat, lon) : h0, f = null;
  for (let i = 0; i < 8; i++) {
    const t0 = ms - (target.h - g) / cfg.ascent * 1000; f = fly(cols, { lat, lon, h: g }, t0, cfg, 15); const p = posAtTime(f, ms), dN = target.lat - p.lat, dE = target.lon - p.lon; lat += dN; lon += dE; if (typeof h0 === 'function') g = h0(lat, lon);
    if (Math.abs(dN) + Math.abs(dE) < 2e-4) break;
  } return fly(cols, { lat, lon, h: g }, ms - (target.h - g) / cfg.ascent * 1000, cfg);
}
export const distKm = (a, b) => { const x = Math.sin((b.lat - a.lat) * D2R / 2), y = Math.sin((b.lon - a.lon) * D2R / 2); return 2 * R / 1000 * Math.asin(Math.sqrt(x * x + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * y * y)); };
export const bearing = (a, b) => (Math.atan2(Math.sin((b.lon - a.lon) * D2R) * Math.cos(b.lat * D2R), Math.cos(a.lat * D2R) * Math.sin(b.lat * D2R) - Math.sin(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.cos((b.lon - a.lon) * D2R)) / D2R + 360) % 360;
/* Winds along a rough first track, so the final flight uses the right air everywhere. */
async function along(track, ms0, ms1, model) { const p = track.pts, pick = [0, .25, .5, .75, 1].map(f => p[Math.min(p.length - 1, Math.round(f * (p.length - 1)))]), pts = []; for (const q of pick) if (!pts.some(r => Math.hypot(r[0] - q.lat, (r[1] - q.lon) * Math.cos(q.lat * D2R)) < 0.15)) pts.push([q.lat, q.lon]); return fetchColumns(pts, ms0, ms1, model); }
export async function solveWithWinds(target, ms, cfg, model, h0) {
  const a = ms - 5 * 36e5, b = ms + 5 * 36e5, c0 = await fetchColumns([[target.lat, target.lon]], a, b, model); if (!(c0[0].top > 0)) throw new Error('No wind data for this place and date.');
  if (target.h > c0[0].top + 900) throw new Error(`Wind data ends at ${Math.round(c0[0].top * 3.28084 / 1000)},000 ft here.`);
  const rough = solveLaunch(c0, target, ms, cfg, h0), cols = await along(rough, a, b, model); return { flight: solveLaunch(cols, target, ms, cfg, h0), cols };
}
/* Same calendar date in past years: the honest answer when the eclipse is beyond any forecast. */
export async function ensemble(target, ms, cfg, h0, onOne) {
  const d = new Date(ms), now = Date.now(), jobs = []; const hits = [];
  for (let y = HIST_FROM; y <= new Date(now).getUTCFullYear(); y++) { const t = Date.UTC(y, d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()); if (t > now - 9 * 864e5 || t < Date.UTC(2021, 3, 1)) continue; jobs.push([y, t]); }
  const runs = []; await Promise.all(jobs.map(async ([y, t]) => {
    const cols = await fetchColumns([[target.lat, target.lon]], t - 3.4 * 864e5, t + 3.4 * 864e5, 'gfs_global');
    for (const k of [-3, 0, 3]) { const tt = t + k * 864e5; try { if (target.h > cols[0].top + 900) throw new Error('top'); runs.push({ year: y, day: k, shift: tt - ms, flight: solveLaunch(cols, target, tt, cfg, h0), cols, t: tt }); } catch (e) { hits.push(e); } } onOne?.(runs.length, jobs.length * 3);
  }));
  if (!runs.length) throw new Error('No usable archived winds for this place.'); runs.sort((a, b) => a.t - b.t); return runs;
}
export function sondehubUrl(launch, ms, cfg) {
  const u = new URL('https://predict.sondehub.org/'), s = u.searchParams; s.set('launch_datetime', new Date(ms).toISOString().slice(0, 19) + 'Z'); s.set('launch_latitude', launch.lat.toFixed(4)); s.set('launch_longitude', ((launch.lon + 540) % 360 - 180).toFixed(4)); s.set('launch_altitude', Math.round(launch.h)); s.set('ascent_rate', cfg.ascent); s.set('profile', 'standard_profile'); s.set('prediction_type', 'single'); s.set('burst_altitude', Math.round(cfg.burst)); s.set('descent_rate', cfg.descent); return u.href;
}
