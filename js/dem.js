// Real terrain heights from the public Terrarium elevation tiles (Mapzen / AWS). Works on the page and in workers.
const URLT = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const store = new Map(), MAX = 260;
export const lon2x = (lon, z) => (lon + 180) / 360 * 2 ** z, lat2y = (lat, z) => (1 - Math.asinh(Math.tan(Math.max(-85.05, Math.min(85.05, lat)) * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
export const x2lon = (x, z) => x / 2 ** z * 360 - 180, y2lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
async function decode(blob) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), w = bmp.width;
  let c; if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(w, w); else { c = document.createElement('canvas'); c.width = c.height = w; }
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0); const d = g.getImageData(0, 0, w, w).data, h = new Float32Array(w * w); for (let i = 0; i < h.length; i++) h[i] = d[4 * i] * 256 + d[4 * i + 1] + d[4 * i + 2] / 256 - 32768; bmp.close?.(); return h;
}
export function tile(z, x, y) {                      // -> Promise<Float32Array(256*256) metres>
  const n = 2 ** z; x = ((x % n) + n) % n; y = Math.max(0, Math.min(n - 1, y)); const k = `${z}/${x}/${y}`; let e = store.get(k);
  if (e) { store.delete(k); store.set(k, e); return e.p; }
  e = { h: null }; e.p = fetch(URLT(z, x, y)).then(r => { if (!r.ok) throw new Error('dem ' + r.status); return r.blob(); }).then(decode).then(h => e.h = h); e.p.catch(() => store.delete(k)); store.set(k, e);
  if (store.size > MAX) store.delete(store.keys().next().value); return e.p;
}
export function sample(lat, lon, z) {                // metres from loaded tiles, or null
  const n = 2 ** z, X = lon2x(lon, z), Y = lat2y(lat, z), tx = Math.floor(X), ty = Math.floor(Y), e = store.get(`${z}/${((tx % n) + n) % n}/${ty}`); if (!e || !e.h) return null;
  const fx = Math.max(0, Math.min(254.999, (X - tx) * 256 - .5)), fy = Math.max(0, Math.min(254.999, (Y - ty) * 256 - .5)), i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, h = e.h, k = j * 256 + i;
  return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + 256] * (1 - a) + h[k + 257] * a) * b;
}
export async function height(lat, lon, z = 11) { try { await tile(z, Math.floor(lon2x(lon, z)), Math.floor(lat2y(lat, z))); return sample(lat, lon, z); } catch { return null; } }
export async function preload(pts, z, limit = 90) { // pts [lon, lat]
  const s = new Set(); for (const [lo, la] of pts) if (Math.abs(la) < 85) s.add(Math.floor(lon2x(lo, z)) + ',' + Math.floor(lat2y(la, z))); const L = [...s].slice(0, limit); let i = 0;
  const run = async () => { while (i < L.length) { const [x, y] = L[i++].split(',').map(Number); try { await tile(z, x, y); } catch { } } }; await Promise.all(Array.from({ length: 10 }, run)); return L.length;
}
/* Terrain skyline towards one azimuth: highest apparent angle (deg), with curvature and standard refraction. */
export async function skyline(lat, lon, h, az) {
  const pts = [], c = Math.cos(lat * Math.PI / 180), a = az * Math.PI / 180, at = d => [lat + d * Math.cos(a) / 111.2, lon + d * Math.sin(a) / 111.2 / c];
  for (let d = 0.15; d < 120; d *= 1.05) { const z = d < 12 ? 12 : d < 45 ? 10 : 8; pts.push([d, z, ...at(d)]); } for (const z of [12, 10, 8]) await preload(pts.filter(p => p[1] === z).map(p => [p[3], p[2]]), z, 20);
  let best = -90, dist = 0; for (const [d, z, la, lo] of pts) { const e = sample(la, lo, z); if (e == null) continue; const t = Math.atan2((Math.max(0, e) - h * 1000) - d * d * 1e6 / (2 * 6371000 / 0.87), d * 1000) * 180 / Math.PI; if (t > best) { best = t; dist = d; } } return { deg: best, km: dist };
}
