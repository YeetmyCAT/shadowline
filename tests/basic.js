import { data, find } from './load.js'; import { bending, horizonApp, horizonTrue, liftKm } from '../js/atmo.js';
const D = Math.PI / 180; console.log('refr arcmin 0:', bending(0, 0) / D * 60, '10deg', bending(0, 10 * D) / D * 60, '45', bending(0, 45 * D) / D * 60, 'dip30km', horizonApp(30.48) / D, horizonTrue(30.48) / D, 'lift', liftKm(0, -.5 * D), liftKm(0, 5 * D));
const t = s => new Date(s).toISOString().slice(0, 23);
for (const [d, ...sites] of [['2026-08-12', [43.36, -5.85, 'Oviedo'], [64.147, -21.94, 'Reykjavik'], [41.65, -.88, 'Zaragoza']], ['2024-04-08', [32.7767, -96.797, 'Dallas'], [41.4993, -81.6944, 'Cleveland']], ['2027-08-02', [25.687, 32.64, 'Luxor']]]) {
  const e = data.eclipse(find(d)); console.log(d, 'dT', e.dT);
  for (const [la, lo, n] of sites) { let s = Date.now(); const l = e.local(la, lo, 0.05); console.log(n, l.kind, 'dur', l.dur?.toFixed(1), 'smooth', l.smooth && (l.smooth[1] - l.smooth[0]).toFixed(1), 'C2', l.C2 && t(e.ms(l.C2)), 'C3', l.C3 && t(e.ms(l.C3)), 'alt', l.at.Max.app.toFixed(2), Date.now() - s, 'ms'); }
  let s = Date.now(); const p = e.path(0); console.log('path', Date.now() - s, 'ms', p.branches.map(b => [b.length, b.filter(r => r.A && r.B).length, b.filter(r => r.poly).length])); s = Date.now(); const b = e.best(0); console.log('gd', b.gd.lat.toFixed(2), b.gd.lon.toFixed(2), b.gd.dur.toFixed(1), 'ge', b.ge.lat.toFixed(2), b.ge.lon.toFixed(2), b.ge.dur.toFixed(1), Date.now() - s, 'ms');
}
