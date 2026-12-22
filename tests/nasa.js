// Every central eclipse against NASA's catalogue: the length at NASA's greatest-eclipse point. Usage: node tests/nasa.js <folder with cat_*.html> [part] [parts]
import fs from 'fs'; import { data } from './load.js'; const [dir, k = 0, n = 1] = process.argv.slice(2), mon = 'JanFebMarAprMayJunJulAugSepOctNovDec', cat = JSON.parse(fs.readFileSync(new URL('../data/catalog.json', import.meta.url))), res = [];
let i = 0; for (const c of ['1901-2000', '2001-2100', '2101-2200']) for (const l of fs.readFileSync(`${dir}/cat_${c}.html`, 'latin1').replace(/<[^>]*>/g, '').split('\n')) {
  const m = l.match(/^\s*\d{5}\s+(\d{4}) (\w{3}) (\d\d)\s+(\d\d):(\d\d):(\d\d)\s+.*?(\d\d)m(\d\d)s\s*$/); if (!m || i++ % n != k) continue;
  const td = Date.UTC(+m[1], mon.indexOf(m[2]) / 3, +m[3], +m[4], +m[5], +m[6]), e = cat.find(x => Math.abs(x.ms - td) < 6 * 36e5); if (!e?.gelat) continue; const L = data.eclipse(e.i).local(e.gelat, e.gelon, 0); res.push([(L.dur || 0) - (m[7] * 60 + +m[8]), (L.real || 0) - (m[7] * 60 + +m[8]), l.slice(8, 20)]);
}
const md = a => { a = a.map(Math.abs).sort((x, y) => x - y); return `median ${a[a.length >> 1].toFixed(1)} s, 95% within ${a[a.length * .95 | 0].toFixed(1)} s, worst ${a.at(-1).toFixed(1)} s`; };
console.log(res.length, 'eclipses. Shown length:', md(res.map(r => r[0])), '| with real limb:', md(res.map(r => r[1])), '| worst', res.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).slice(0, 3).map(r => r[2] + ' ' + r[0].toFixed(1)).join(', '));
