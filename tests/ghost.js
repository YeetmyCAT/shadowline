// For every eclipse, at several heights and Sun positions down to the horizon: the simulator must draw exactly one Sun.
import fs from 'fs'; import { data } from './load.js'; import { bending, horizonApp, trueToApp } from '../js/atmo.js';
const cat = JSON.parse(fs.readFileSync(new URL('../data/catalog.json', import.meta.url))), cl = (x, a, b) => Math.max(a, Math.min(b, x)), de = .0045; let n = 0, bad = 0, old = 0; const seen = new Set();
const suns = (x, y, lim) => { let c = 0, p = null; for (let a = -.65; a <= .65; a += .0005) { const q = lim ? cl(a, -de, de) : a, v = a * x + q * q * y; if (p !== null && (p < 0) !== (v < 0)) c++; p = v; } return c; };
for (const c of cat) { const e = data.eclipse(c.i); for (const h of [.01, 1.5, 15, 30.48, 45]) { const l = e.local(c.lat, c.lon, h), lo = horizonApp(h), f = a => a - bending(h, Math.max(lo, a)), base = l.at ? l.at.Max.app * Math.PI / 180 : .5;
  for (const alt of [base, lo + .002, lo + .006, lo + .012, lo + .03, lo + .06]) { const t1 = f(alt + de), t0 = f(alt), t_ = f(alt - de), x = cl((t1 - t_) / (2 * de), .5, 3), y = alt - de > lo ? cl((t1 + t_ - 2 * t0) / (2 * de * de), -60, 60) : 0; n++; if (suns(x, y, true) !== 1) bad++; if (suns(x, y, false) !== 1) { old++; seen.add(c.i); } } } }
console.log(cat.length, 'eclipses,', n, 'cases: second Sun in', bad, '| with the old formula', old); process.exit(bad ? 1 : 0);
