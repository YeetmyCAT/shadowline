// Fills the service worker's file list and gives it a version from the files' contents. Run before every publish: node tools/release.js
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const root = path.resolve(import.meta.dirname, '..'), out = [], h = createHash('sha256');
const walk = d => { for (const f of fs.readdirSync(path.join(root, d)).sort()) { const p = d ? d + '/' + f : f; if (fs.statSync(path.join(root, p)).isDirectory()) walk(p); else out.push(p); } };
for (const d of ['css', 'data', 'icons', 'js', 'vendor']) walk(d); out.push('index.html', 'manifest.webmanifest'); for (const f of out) h.update(f).update(fs.readFileSync(path.join(root, f)));
const v = h.digest('hex').slice(0, 10), p = path.join(root, 'sw.js'), s = fs.readFileSync(p, 'utf8'), list = ['./', ...out.filter(f => f !== 'index.html')];
fs.writeFileSync(p, s.replace(/const V = '[^']*'/, `const V = 'shadowline-${v}'`).replace(/const SHELL = \[.*\];/, `const SHELL = ${JSON.stringify(list)};`)); console.log(v, list.length, 'files', (out.reduce((a, f) => a + fs.statSync(path.join(root, f)).size, 0) / 1e6).toFixed(1), 'MB');
