/* Offline support. App files are cached on install; map, terrain and star tiles you have already seen are kept up to a limit. */
const V = 'shadowline-586cf772be', TILES = 'shadowline-tiles', MAX = 2500;
const SHELL = ["./","css/app.css","data/catalog.json","data/clim01.bin","data/clim02.bin","data/clim03.bin","data/clim04.bin","data/clim05.bin","data/clim06.bin","data/clim07.bin","data/clim08.bin","data/clim09.bin","data/clim10.bin","data/clim11.bin","data/clim12.bin","data/eph.bin","data/eph.json","data/limb.bin","data/moon.jpg","data/stars.json","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable.png","js/app.js","js/atmo.js","js/balloon.js","js/baltest.js","js/dem.js","js/engine.js","js/map.js","js/net.js","js/pathgeo.js","js/rig.js","js/view/luts.js","js/view/shaders.js","js/view/sim.js","js/view/terrain.js","js/weather.js","js/worker.js","vendor/astronomy.browser.min.js","vendor/maplibre-gl.css","vendor/maplibre-gl.js","vendor/polygon-clipping.js","vendor/three.module.min.js","vendor/tz-lookup.js","manifest.webmanifest"];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(async c => { for (let i = 0; i < SHELL.length; i += 6) await Promise.all(SHELL.slice(i, i + 6).map(u => c.add(new Request(u, { cache: 'reload' })))); }).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('shadowline-') && x !== V && x !== TILES).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
let puts = 0;
async function trim() { const c = await caches.open(TILES), k = await c.keys(); for (let i = 0; i < k.length - MAX; i++) await c.delete(k[i]); }
const isTile = u => /arcgisonline\.com$/.test(u.hostname) && /\/tile\//.test(u.pathname) || /elevation-tiles-prod/.test(u.pathname);
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return; const u = new URL(e.request.url);
  if (u.origin === location.origin) { e.respondWith(caches.open(V).then(async c => (await c.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' && await c.match('./')) || fetch(e.request))); return; }
  if (isTile(u)) e.respondWith(caches.open(TILES).then(async c => { const hit = await c.match(e.request.url); if (hit) return hit; const r = await fetch(e.request.mode === 'no-cors' ? new Request(e.request.url, { mode: 'cors', credentials: 'omit' }) : e.request); if (r.ok) { const k = r.clone(); e.waitUntil(c.put(e.request.url, k).then(() => ++puts % 200 ? 0 : trim()).catch(() => { })); } return r; }));
});
