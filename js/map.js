// The map: MapLibre in Mercator by default, optional globe, real imagery and elevation.
import { climate } from './weather.js'; import { x2lon, y2lat } from './dem.js'; import { wrapLon } from './engine.js';
const E = 'https://server.arcgisonline.com/ArcGIS/rest/services/', ras = (n, a, mz = 19) => ({ type: 'raster', tiles: [`${E}${n}/MapServer/tile/{z}/{y}/{x}`], tileSize: 256, maxzoom: mz, attribution: a });
const fc = f => ({ type: 'FeatureCollection', features: f }), ft = (type, coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type, coordinates } }), EMPTY = fc([]);
export const COL = { ground: '#ffb454', air: '#4fd8ff', sun: '#ff5d73', ann: '#ff8a3d', good: '#7be0a3', bad: '#ff6b6b' };
let map, climNow = null; const listeners = {};
export const get = () => map;
const layers = {};
export function init(el, on) {
  Object.assign(listeners, on);
  maplibregl.addProtocol('clim', async p => {
    const [z, x, y] = p.url.slice(7).split('?')[0].split('/').map(Number), n = 64, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n);
    if (climNow) for (let j = 0; j < n; j++) { const la = y2lat(y + (j + .5) / n, z); for (let i = 0; i < n; i++) { const v = climNow.cloud(la, x2lon(x + (i + .5) / n, z)), k = 4 * (j * n + i), t = Math.max(0, Math.min(1, v / 100)); // clear = deep blue, cloudy = white
      im.data[k] = 20 + 225 * t ** 1.5; im.data[k + 1] = 70 + 178 * t ** 1.2; im.data[k + 2] = 165 + 88 * t; im.data[k + 3] = 255; } }
    g.putImageData(im, 0, 0); const b = await new Promise(r => c.toBlob(r)); return { data: await b.arrayBuffer() };
  });
  const vis = v => ({ visibility: v ? 'visible' : 'none' });
  map = new maplibregl.Map({
    container: el, center: [-10, 45], zoom: 2.2, maxPitch: 75, attributionControl: { compact: true }, fadeDuration: 100, renderWorldCopies: true, dragRotate: true,
    style: {
      version: 8, projection: { type: 'mercator' }, sky: { 'sky-color': '#0a1222', 'horizon-color': '#6f8fb5', 'fog-color': '#0a1222', 'atmosphere-blend': 0.6 },
      sources: { sat: ras('World_Imagery', 'Imagery: Esri, Maxar, Earthstar Geographics'), topo: ras('World_Topo_Map', 'Map: Esri and contributors'), street: ras('World_Street_Map', 'Map: Esri and contributors'), lab: ras('Reference/World_Boundaries_and_Places', '', 16), road: ras('Reference/World_Transportation', '', 16), dem: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 13, attribution: 'Elevation: Mapzen/AWS Terrain Tiles' }, dem2: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 13 } },
      layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#060a14' } }, { id: 'sat', type: 'raster', source: 'sat', layout: vis(1), paint: { 'raster-saturation': -0.12, 'raster-brightness-max': 0.92 } }, { id: 'topo', type: 'raster', source: 'topo', layout: vis(0) }, { id: 'street', type: 'raster', source: 'street', layout: vis(0) }, { id: 'hill', type: 'hillshade', source: 'dem', layout: vis(1), paint: { 'hillshade-exaggeration': 0.28 } }, { id: 'road', type: 'raster', source: 'road', layout: vis(0) }, { id: 'lab', type: 'raster', source: 'lab', layout: vis(1) }],
    },
  });
  map.touchPitch?.enable(); map.on('styleimagemissing', e => { if (e.id.startsWith('t:')) label(e.id); });
  map.once('style.load', () => { setup(); listeners.ready?.(); setTimeout(() => map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), 6000); });
  map.on('click', e => { const hit = map.queryRenderedFeatures([[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], { layers: ['cand'] })[0]; if (hit) listeners.cand?.(hit.properties.k); else listeners.tap?.(e.lngLat.lat, wrapLon(e.lngLat.lng)); });
  map.on('moveend', () => listeners.move?.()); return map;
}
function label(id) {
  const [, col, ...t] = id.split(':'), text = t.join(':'), c = document.createElement('canvas'), g = c.getContext('2d'), s = 2; g.font = `600 ${12 * s}px system-ui, sans-serif`; const w = Math.ceil(g.measureText(text).width) + 12 * s; c.width = w; c.height = 20 * s; g.font = `600 ${12 * s}px system-ui, sans-serif`;
  g.fillStyle = 'rgba(6,10,20,.82)'; g.beginPath(); g.roundRect(0, 0, w, 20 * s, 5 * s); g.fill(); g.fillStyle = col; g.textBaseline = 'middle'; g.fillText(text, 6 * s, 10.5 * s); if (!map.hasImage(id)) map.addImage(id, g.getImageData(0, 0, w, 20 * s), { pixelRatio: s });
}
const LINE = (id, src, color, width, extra = {}, layout = {}, more = {}) => map.addLayer({ id, type: 'line', source: src, layout: { 'line-join': 'round', 'line-cap': 'round', ...layout }, paint: { 'line-color': color, 'line-width': width, ...extra }, ...more });
function setup() {
  for (const s of ['g', 'gl', 'gd', 'gdl', 'a', 'al', 'ad', 'unc', 'marks', 'sh', 'shl', 'rings', 'shift', 'traj', 'trajp', 'cands', 'night']) map.addSource(s, { type: 'geojson', data: EMPTY, tolerance: 0.05 });
  map.addSource('clim', { type: 'raster', tiles: ['clim://{z}/{x}/{y}?0'], tileSize: 256, maxzoom: 4 }); map.addLayer({ id: 'clim', type: 'raster', source: 'clim', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.68, 'raster-fade-duration': 150 } }, 'hill');
  const F = (id, src, c, o, more = {}) => map.addLayer({ id, type: 'fill', source: src, paint: { 'fill-color': c, 'fill-opacity': o, 'fill-antialias': false }, ...more });
  F('night', 'night', '#02040a', 0.38); LINE('rings', 'rings', '#dfe7f5', ['case', ['==', ['get', 'm'], 0], 1.4, 0.8], { 'line-opacity': 0.55, 'line-dasharray': [3, 3] });
  F('g', 'g', COL.ground, 0.26, { maxzoom: 7.5 }); F('gd', 'gd', COL.ground, 0.24, { minzoom: 7.5 }); F('a', 'a', COL.air, 0.22);
  LINE('unc', 'unc', '#ffffff', 1, { 'line-dasharray': [2, 3], 'line-opacity': 0.75 }); LINE('gl', 'gl', COL.ground, 1.5, {}, {}, { maxzoom: 7.5, filter: ['!=', 'k', 'c'] }); LINE('gdl', 'gdl', COL.ground, 2, {}, {}, { minzoom: 7.5 });
  LINE('gc', 'gl', '#fff0d6', 1.6, { 'line-opacity': 0.9 }, {}, { filter: ['==', 'k', 'c'] }); LINE('al', 'al', COL.air, 1.6, {}, {}, { filter: ['!=', 'k', 'c'] }); LINE('ac', 'al', '#d8f6ff', 1.6, { 'line-dasharray': [4, 2] }, {}, { filter: ['==', 'k', 'c'] });
  F('sh', 'sh', ['get', 'c'], 0.72); LINE('shl', 'shl', ['get', 'c'], 1.5); LINE('shift', 'shift', '#ffffff', 2, { 'line-dasharray': [1, 2] });
  LINE('traj', 'traj', ['get', 'c'], ['get', 'w'], { 'line-opacity': ['get', 'o'] }); map.addLayer({ id: 'trajp', type: 'circle', source: 'trajp', paint: { 'circle-radius': ['get', 'r'], 'circle-color': ['get', 'c'], 'circle-stroke-color': '#060a14', 'circle-stroke-width': 1.5, 'circle-opacity': ['get', 'o'], 'circle-stroke-opacity': ['get', 'o'] } });
  map.addLayer({ id: 'marks', type: 'symbol', source: 'marks', layout: { 'icon-image': ['concat', 't:', ['get', 'c'], ':', ['get', 't']], 'icon-anchor': 'left', 'icon-offset': [8, 0], 'icon-allow-overlap': false, 'icon-padding': 6 } });
  map.addLayer({ id: 'cand', type: 'symbol', source: 'cands', layout: { 'icon-image': ['concat', 't:', ['get', 'c'], ':', ['get', 't']], 'icon-allow-overlap': true } });
}
export const set = (s, f) => map.getSource(s)?.setData(fc(f));
export { ft };
const lines = g => [...g.A.map(c => ft('LineString', c, { k: 'a' })), ...g.B.map(c => ft('LineString', c, { k: 'b' })), ...g.center.filter(c => c.length > 1).map(c => ft('LineString', c.map(p => [p.lon, p.lat]), { k: 'c' }))];
export function drawPath(which, g, fmt) {            // which: 'g' ground or 'a' altitude
  if (!g) { set(which, []); set(which + 'l', []); if (which === 'g') { set('unc', []); set('marks', []); } return; }
  if (which === 'g' && main !== g) { main = g; drawDetail(null); } set(which, g.fill.map(c => ft('Polygon', c))); set(which + 'l', lines(g));
  if (which === 'g') {
    const s = g.sigma * 15.041 / 3600; set('unc', s > 0.003 ? [-s, s].flatMap(d => [...g.A, ...g.B].map(c => ft('LineString', c.map(p => [p[0] + d, p[1]])))) : []);
    const m = [], c = g.center.filter(x => x.length > 2).flat(), step = c.length ? ((c.at(-1).T - c[0].T) > 5000 ? 600 : 300) * 1000 : 0; let last = null; for (const p of c) { const k = Math.floor(fmt.ms(p.T) / step); if (last !== null && k !== last) m.push(ft('Point', [p.lon, p.lat], { t: fmt.hm(k * step), c: '#fff0d6' })); last = k; } set('marks', m);
  }
}
let main = null; export function drawDetail(g) { g ||= main; set('gd', g ? g.fill.map(c => ft('Polygon', c)) : []); set('gdl', g ? lines(g).filter(f => f.properties.k !== 'c') : []); }
export function drawShadow(polys, rings) { set('sh', polys.map(p => ft('Polygon', [[...p.r, p.r[0]]], { c: p.c }))); set('shl', polys.map(p => ft('LineString', [...p.r, p.r[0]], { c: p.e }))); set('rings', rings.flatMap(r => r.lines.map(l => ft('LineString', l, { m: r.m })))); }
export function drawNight(sunLat, sunLon) { const r = [], D = Math.PI / 180, s = Math.abs(sunLat) < .1 ? .1 : sunLat; for (let l = -180; l <= 180; l += 3) r.push([l, Math.max(-85, Math.min(85, Math.atan(-Math.cos((l - sunLon) * D) / Math.tan(s * D)) / D))]); const p = s > 0 ? -85.05 : 85.05; set('night', [ft('Polygon', [[...r, [180, p], [-180, p], r[0]]])]); }
export function base(k) { for (const l of ['sat', 'topo', 'street']) map.setLayoutProperty(l, 'visibility', l === k ? 'visible' : 'none'); map.setLayoutProperty('lab', 'visibility', k === 'sat' ? 'visible' : 'none'); }
export const show = (l, on) => map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none');
export function globe(on) { map.setProjection({ type: on ? 'globe' : 'mercator' }); }
export function terrain(on) { map.setTerrain(on ? { source: 'dem2', exaggeration: 1.25 } : null); if (on && map.getPitch() < 30) map.easeTo({ pitch: 60, duration: 800 }); if (!on) map.easeTo({ pitch: 0, bearing: 0, duration: 500 }); }
export async function clouds(on, ms) { if (on) { climNow = await climate(ms); map.getSource('clim').setTiles([`clim://{z}/{x}/{y}?${ms}`]); } show('clim', on); }
let pin; export function spot(lat, lon) { if (!pin) { const e = document.createElement('div'); e.className = 'pin'; pin = new maplibregl.Marker({ element: e }).setLngLat([lon, lat]).addTo(map); } else pin.setLngLat([lon, lat]); }
export function fit(g, pad) { const p = g.center.flat(); if (!p.length) return; let a = 999, b = 99, c = -999, d = -99; for (const q of p) { a = Math.min(a, q.lon); c = Math.max(c, q.lon); b = Math.min(b, q.lat); d = Math.max(d, q.lat); } map.fitBounds([[a, Math.max(-80, b)], [c, Math.min(80, d)]], { padding: pad, duration: 900, maxZoom: 5 }); }
