// Real ground: satellite imagery draped on elevation tiles, a quadtree that reaches the horizon from any height.
import * as THREE from '../../vendor/three.module.min.js'; import { geo2ecef } from '../engine.js'; import * as dem from '../dem.js'; import { TERR_V, TERR_F } from './shaders.js';
const IMG = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`, N = 32, D = Math.PI / 180;
export class Terrain {
  constructor(scene, uniforms, quality) { this.scene = scene; this.U = uniforms; this.q = quality; this.nodes = new Map(); this.queue = []; this.busy = 0; this.loader = new THREE.TextureLoader(); this.loader.setCrossOrigin('anonymous'); this.index = this.makeIndex(); this.rot = new THREE.Matrix3(); this.dead = false; this.done = 0; }
  makeIndex() { const a = [], w = N + 3; for (let j = 0; j < N + 2; j++) for (let i = 0; i < N + 2; i++) { const p = j * w + i; a.push(p, p + w, p + 1, p + 1, p + w, p + w + 1); } return new THREE.BufferAttribute(new Uint16Array(a), 1); }
  frame(lat, lon, h) {                              // set camera; returns ENU basis
    const la = lat * D, lo = lon * D, sl = Math.sin(la), cl = Math.cos(la), so = Math.sin(lo), co = Math.cos(lo); this.cam = geo2ecef(lat, lon, h); this.lat = lat; this.lon = lon; this.h = h; this.M = [-so, co, 0, -sl * co, -sl * so, cl, cl * co, cl * so, sl]; this.rot.set(...this.M);
    const m = this.M, c = this.cam; for (const n of this.nodes.values()) if (n.mesh) this.place(n, m, c);
  }
  place(n, m, c) { const d = [n.c[0] - c[0], n.c[1] - c[1], n.c[2] - c[2]], e = n.mesh.matrix.elements; e[0] = m[0]; e[1] = m[3]; e[2] = m[6]; e[4] = m[1]; e[5] = m[4]; e[6] = m[7]; e[8] = m[2]; e[9] = m[5]; e[10] = m[8]; e[12] = m[0] * d[0] + m[1] * d[1] + m[2] * d[2]; e[13] = m[3] * d[0] + m[4] * d[1] + m[5] * d[2]; e[14] = m[6] * d[0] + m[7] * d[1] + m[8] * d[2]; e[15] = 1; n.mesh.matrixWorld.copy(n.mesh.matrix); n.mesh.matrixWorldNeedsUpdate = false; }
  node(z, x, y) { const k = z + '/' + x + '/' + y; let n = this.nodes.get(k); if (!n) { const lon = dem.x2lon(x + .5, z), la = dem.y2lat(y + .5, z), c = geo2ecef(la, lon, 0), size = 40075 * Math.cos(la * D) / 2 ** z; n = { k, z, x, y, c, size, state: 0, used: 0 }; this.nodes.set(k, n); } return n; }
  dist(n) { const d = Math.hypot(n.c[0] - this.cam[0], n.c[1] - this.cam[1], n.c[2] - this.cam[2]); return Math.max(d - n.size * .6, Math.max(0.002, this.h - (this.ground || 0)) * .9); }
  update() {
    this.tick = (this.tick || 0) + 1; const want = [], show = [], horizon = Math.sqrt(2 * 6371 * Math.max(.005, this.h)) + 230, maxZ = 16;
    const visit = n => {
      n.used = this.tick; const d = this.dist(n); if (d > horizon && n.z > 3) return true; const split = n.z < 4 || (n.z < maxZ && d < n.size * this.q);
      if (split) { const kids = [0, 1, 2, 3].map(i => this.node(n.z + 1, n.x * 2 + (i & 1), n.y * 2 + (i >> 1))); const ready = kids.every(c => { const o = this.dist(c) > horizon && c.z > 3; return o || c.state === 2; }); for (const c of kids) { c.used = this.tick; if (c.state === 0 && !(this.dist(c) > horizon && c.z > 3)) want.push([this.dist(c) / c.size + (c.z < 9 ? -5 : 0), c]); } if (ready || n.z < 3) { kids.forEach(visit); return; } }
      if (n.state === 2) show.push(n); else if (n.state === 0) want.push([-9, n]);
    };
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) visit(this.node(2, x, y)); const s = new Set(show); for (const n of this.nodes.values()) if (n.mesh) n.mesh.visible = s.has(n);
    want.sort((a, b) => a[0] - b[0]); this.queue = want.map(w => w[1]); this.pump(); this.shown = show.length;
    if (this.nodes.size > 520) for (const [k, n] of this.nodes) if (n.used < this.tick - 40 && n.state !== 1 && n.z > 3) { this.drop(n); this.nodes.delete(k); }
  }
  drop(n) { if (n.mesh) { this.scene.remove(n.mesh); n.mesh.geometry.dispose(); n.mesh.material.uniforms.tMap.value?.dispose?.(); n.mesh.material.dispose(); n.mesh = null; } }
  pump() { while (this.busy < 10 && this.queue.length) { const n = this.queue.shift(); if (n.state) continue; n.state = 1; this.busy++; this.load(n).catch(() => { n.state = 0; n.fail = (n.fail || 0) + 1; if (n.fail > 2) n.state = 3; }).finally(() => { this.busy--; this.done++; if (!this.dead) this.pump(); }); } }
  async load(n) {
    const dz = Math.min(n.z, 13), s = 2 ** (n.z - dz), up = Math.max(0, n.z >= 13 ? 0 : 0), h = dem.tile(dz - up, Math.floor(n.x / s), Math.floor(n.y / s)).catch(() => null), t = new Promise((ok, no) => this.loader.load(IMG(n.z, n.x, n.y), ok, undefined, no)).catch(() => null); await h; const tex = await t; if (this.dead) return;
    const w = N + 3, P = new Float32Array(w * w * 3), U = new Float32Array(w * w * 2), E = new Float32Array(w * w), H = (la, lo) => Math.max(0, dem.sample(la, lo, dz) ?? 0) / 1000, sk = Math.min(6, n.size * .02 + .01), g = [];
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const edge = i === 0 || j === 0 || i === w - 1 || j === w - 1, a = Math.min(N, Math.max(0, i - 1)) / N, b = Math.min(N, Math.max(0, j - 1)) / N, eps = 1e-6, la = dem.y2lat(n.y + Math.min(1 - eps, Math.max(eps, b)), n.z), lo = dem.x2lon(n.x + Math.min(1 - eps, Math.max(eps, a)), n.z), e = H(la, lo), p = geo2ecef(la, lo, e - (edge ? sk : 0)), k = j * w + i; g.push(edge ? null : p); P[3 * k] = p[0] - n.c[0]; P[3 * k + 1] = p[1] - n.c[1]; P[3 * k + 2] = p[2] - n.c[2]; U[2 * k] = a; U[2 * k + 1] = 1 - b; E[k] = e; }
    const G = new THREE.BufferGeometry(), Q = new Float32Array(w * w * 3); for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const x = Math.min(w - 2, Math.max(1, i)), y = Math.min(w - 2, Math.max(1, j)), at = (a, b) => g[Math.min(w - 2, Math.max(1, b)) * w + Math.min(w - 2, Math.max(1, a))], l = at(x - 1, y), r = at(x + 1, y), u = at(x, y - 1), d = at(x, y + 1), ax = r[0] - l[0], ay = r[1] - l[1], az = r[2] - l[2], bx = u[0] - d[0], by = u[1] - d[1], bz = u[2] - d[2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const L = Math.hypot(nx, ny, nz) || 1, k = 3 * (j * w + i); Q[k] = nx / L; Q[k + 1] = ny / L; Q[k + 2] = nz / L; }
    G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); G.setAttribute('uv', new THREE.BufferAttribute(U, 2)); G.setAttribute('elev', new THREE.BufferAttribute(E, 1)); G.setIndex(this.index); G.computeBoundingSphere();
    if (tex) { tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; }
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: TERR_V, fragmentShader: TERR_F, uniforms: { ...this.U, tMap: { value: tex }, uHas: { value: tex ? 1 : 0 }, uRot: { value: this.rot } }, side: THREE.DoubleSide });
    n.mesh = new THREE.Mesh(G, m); n.mesh.matrixAutoUpdate = false; n.mesh.matrixWorldAutoUpdate = false; n.mesh.visible = false; this.place(n, this.M, this.cam); this.scene.add(n.mesh); n.state = 2; this.dirty = true;
  }
  dispose() { this.dead = true; for (const n of this.nodes.values()) this.drop(n); this.nodes.clear(); }
}
