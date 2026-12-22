import fs from 'fs'; import { Data } from '../js/engine.js';
const b = f => { const x = fs.readFileSync(new URL('../data/' + f, import.meta.url)); return x.buffer.slice(x.byteOffset, x.byteOffset + x.length); };
export const data = new Data(b('eph.bin'), JSON.parse(Buffer.from(b('eph.json')).toString()), b('limb.bin'));
export const find = d => { const jd = Date.parse(d) / 864e5 + 2440587.5; let k = 0; data.meta.t0.forEach((t, i) => { if (Math.abs(t - jd) < Math.abs(data.meta.t0[k] - jd)) k = i; }); return k; };
