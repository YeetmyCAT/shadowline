// Balloon size, payload, gas and parachute -> burst height, landing speed and fill.
// Burst diameters and drag: published maker data (Kaymont/Totex, Hwoyee), the same figures the CUSF burst calculator uses.
import { stdAtm } from './atmo.js';
const G = 9.80665, RHO = 1.225, GAS = { he: 0.1786 * 273.15 / 288.15, h2: 0.0899 * 273.15 / 288.15 }; // gas density at 15 °C, 1 atm
const T = (p, s) => s.split(' ').map(x => { const [m, d, c] = x.split('/').map(Number); return [p + m, { m, d, c }]; });
export const BALLOONS = Object.fromEntries([...T('k', '200/3/.25 300/3.78/.25 350/4.12/.25 450/4.72/.25 500/4.99/.25 600/6.02/.3 700/6.53/.3 800/7/.3 1000/7.86/.3 1200/8.63/.25 1500/9.44/.25 2000/10.54/.25 3000/13/.25'), ...T('h', '200/3/.25 300/3.8/.25 350/4.1/.25 500/5/.25 600/5.8/.3 750/6.5/.3 800/6.8/.3 1000/7.5/.3 1200/8.5/.25 1500/9.5/.25 1600/10.5/.25 2000/11/.25 3000/12.5/.25')]);
export const RIG0 = { on: true, size: 'k1200', payload: 1000, chute: 90, gas: 'he' };
const CHUTE_CD = 1.5;
export function rig(r, climb) {
  const b = BALLOONS[r.size] || BALLOONS.k1200, mp = r.payload / 1000, mb = b.m / 1000, dr = RHO - GAS[r.gas === 'h2' ? 'h2' : 'he'], lift = x => dr * 4 / 3 * Math.PI * x ** 3 - (mp + mb) - .5 * RHO * b.c * Math.PI * x * x * climb * climb / G;
  let lo = .05, hi = 10; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; lift(m) > 0 ? hi = m : lo = m; } const R = hi, V = 4 / 3 * Math.PI * R ** 3, Vb = Math.PI / 6 * b.d ** 3;
  // the gas swells exactly as the air around it thins
  let a = 0, z = 48; if (V >= Vb) z = 0; else for (let i = 0; i < 50; i++) { const m = (a + z) / 2; stdAtm(m).rho / RHO > V / Vb ? a = m : z = m; }
  return { burst: z * 1000, landing: Math.sqrt(2 * mp * G / (RHO * CHUTE_CD * Math.PI * (r.chute / 200) ** 2)), volume: V, neck: dr * V - mb, free: dr * V - mb - mp, diameter: 2 * R, burstDiameter: b.d };
}
/* Smallest balloon of the same make that carries this payload past a height (m). */
export function smallest(r, climb, h) { for (const k of Object.keys(BALLOONS)) if (k[0] === r.size[0] && rig({ ...r, size: k }, climb).burst > h) return k; return null; }
