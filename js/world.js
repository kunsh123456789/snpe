// The 3D world: terrain, sky, lights, procedural props, collision, effects.
import * as THREE from 'three';
import { clamp, rng, periodicNoise, makeNoise } from './util.js';

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

let TEX = null;
export function textures() {
  if (TEX) return TEX;
  const r = rng(5);
  const oct = [4, 8, 16, 32, 64].map(p => [p, periodicNoise(p, r)]);
  TEX = {
    ground: canvasTex(512, 512, (g, w, h) => {
      const d = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let s = 0, a = 1, t = 0;
        for (const [p, f] of oct) { s += f(x / w * p, y / h * p) * a; t += a; a *= 0.6; }
        const v = Math.round(255 * (0.7 + 0.3 * (s / t) + (r() - 0.5) * 0.05));
        const i = (y * w + x) * 4;
        d.data[i] = d.data[i + 1] = d.data[i + 2] = clamp(v, 0, 255); d.data[i + 3] = 255;
      }
      g.putImageData(d, 0, 0);
    }),
    facade: canvasTex(128, 128, (g) => {
      g.fillStyle = '#f2f0ec'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.05})`; g.fillRect(r() * 128, r() * 128, 2, 2); }
      g.fillStyle = '#d9d4ca'; g.fillRect(34, 28, 60, 70);
      g.fillStyle = '#242a30'; g.fillRect(39, 33, 50, 60);
      g.fillStyle = '#3a434b'; g.fillRect(39, 33, 50, 14);
      g.fillStyle = '#d9d4ca'; g.fillRect(62, 33, 4, 60);
      g.fillStyle = '#c9c3b8'; g.fillRect(30, 96, 68, 6);
      g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, 122, 128, 6);
    }),
    roof: canvasTex(64, 64, (g) => {
      g.fillStyle = '#f0ebe4'; g.fillRect(0, 0, 64, 64);
      for (let y = 0; y < 64; y += 16) {
        g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, y + 13, 64, 3);
        for (let x = (y / 16) % 2 ? 8 : 0; x < 64; x += 16) { g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x, y, 2, 16); }
      }
    }),
    soft: canvasTex(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    }, false),
    stripe: canvasTex(64, 16, (g) => {
      for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#f4f4f0' : '#c3241c'; g.fillRect(i * 16, 0, 16, 16); }
    }),
    sandbag: canvasTex(64, 64, (g) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
      for (let y = 0; y < 64; y += 16) for (let x = (y / 16) % 2 ? -16 : 0; x < 64; x += 32) {
        g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 2; g.beginPath(); g.roundRect(x + 1, y + 1, 30, 14, 6); g.stroke();
      }
    })
  };
  return TEX;
}

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// Scale box UVs by face size so façade windows tile per storey/bay.
function scaleBoxUV(geo, w, h, d, tu, tv) {
  const uv = geo.attributes.uv;
  const spans = [[d, h], [d, h], null, null, [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    if (!spans[f]) { uv.setXY(i, 0.04, 0.04); continue; }
    uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(spans[f][0] / tu)), uv.getY(i) * Math.max(1, Math.round(spans[f][1] / tv)));
  }
  uv.needsUpdate = true;
}

function prismGeo(len, width, height, over = 0.4) {
  const s = new THREE.Shape();
  s.moveTo(-width / 2 - over, 0); s.lineTo(width / 2 + over, 0); s.lineTo(0, height); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len + over * 2, bevelEnabled: false });
  g.translate(0, 0, -(len + over * 2) / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

export class World {
  constructor() {
    this.scene = new THREE.Scene();
    this.solids = []; this.platforms = []; this.flags = []; this.anims = []; this.disp = [];
    this.mats = new Map(); this.time = 0; this.waterY = -1e9; this.waterRect = null;
    this.wheelGeo = null;
  }
  track(o) { this.disp.push(o); return o; }
  mat(color, o = {}) {
    const key = color + '|' + Object.keys(o).map(k => k + ':' + (o[k]?.uuid || o[k])).join(',');
    let m = this.mats.get(key);
    if (!m) { m = new THREE.MeshLambertMaterial({ color, ...o }); this.mats.set(key, m); this.disp.push(m); }
    return m;
  }

  // ---------- environment ----------
  setup(env, T) {
    const s = this.scene;
    this.env = env;
    s.fog = new THREE.Fog(env.fog, env.fogNear, env.fogFar);
    s.background = new THREE.Color(env.fog);
    const el = THREE.MathUtils.degToRad(env.sunEl), az = THREE.MathUtils.degToRad(env.sunAz);
    this.sunDir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();

    // Sky dome: raw sRGB output so its horizon matches the fog exactly.
    const hex = h => { const c = new THREE.Color(); c.setHex(h, THREE.LinearSRGBColorSpace); return new THREE.Vector3(c.r, c.g, c.b); };
    const skyMat = this.track(new THREE.ShaderMaterial({
      uniforms: {
        top: { value: hex(env.zenith) }, hor: { value: hex(env.fog) }, bot: { value: hex(env.groundHaze ?? env.fog) },
        sunDir: { value: this.sunDir }, sunCol: { value: hex(env.sunGlow) }, disc: { value: env.sunDisc ?? 1 }
      },
      vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top,hor,bot,sunDir,sunCol; uniform float disc; varying vec3 vD;
        void main(){ vec3 d=normalize(vD); float h=d.y;
          vec3 c = h>0.0 ? mix(hor, top, pow(min(1.0,h*1.5),0.6)) : mix(hor, bot, min(1.0,-h*8.0));
          float s=max(dot(d,normalize(sunDir)),0.0);
          c += sunCol*(pow(s,5.0)*0.22 + pow(s,60.0)*0.35);
          c = mix(c, vec3(1.0,0.97,0.9)*max(disc,0.0001)+sunCol*0.3, smoothstep(0.99955,0.99975,s)*min(disc,1.0));
          gl_FragColor=vec4(c,1.0); }`,
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false
    }));
    this.sky = new THREE.Mesh(this.track(new THREE.SphereGeometry(1000, 32, 16)), skyMat);
    this.sky.renderOrder = -1000; this.sky.frustumCulled = false;
    s.add(this.sky);

    this.hemi = new THREE.HemisphereLight(env.skyLight, env.groundLight, env.hemi);
    s.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(env.sunColor, env.sunI);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -170; sc.right = 170; sc.top = 170; sc.bottom = -170; sc.near = 10; sc.far = 3200;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
    s.add(sun); s.add(sun.target);
    this.setFocus(0, 0, -500);

    this.buildTerrain(T);
    if (env.stars) this.makeStars(env);
    if (env.rain) this.makeRain();
    this.initFx();
  }
  // Night vision: an image-intensifier sees ambient starlight as a bright, flat
  // grey-green world. Lift the ambient light, fog and sky together so the
  // horizon still matches, and restore everything when it goes off.
  setNV(on) {
    const u = this.sky.material.uniforms, f = this.scene.fog;
    if (!this.nv0) this.nv0 = { fog: f.color.clone(), bg: this.scene.background.clone(), top: u.top.value.clone(), hor: u.hor.value.clone(), bot: u.bot.value.clone(), hi: this.hemi.intensity, hc: this.hemi.color.clone(), hg: this.hemi.groundColor.clone(), si: this.sun.intensity };
    const o = this.nv0;
    const raw = h => { const c = new THREE.Color(); c.setHex(h, THREE.LinearSRGBColorSpace); return new THREE.Vector3(c.r, c.g, c.b); };
    if (on) {
      f.color.setHex(0x3c423c); this.scene.background.setHex(0x3c423c);
      u.top.value.copy(raw(0x1c201c)); u.hor.value.copy(raw(0x3c423c)); u.bot.value.copy(raw(0x3c423c));
      this.hemi.color.setHex(0xd8ddd8); this.hemi.groundColor.setHex(0x5a5a5a); this.hemi.intensity = 2.4;
      this.sun.intensity = o.si * 2.2;
    } else {
      f.color.copy(o.fog); this.scene.background.copy(o.bg);
      u.top.value.copy(o.top); u.hor.value.copy(o.hor); u.bot.value.copy(o.bot);
      this.hemi.color.copy(o.hc); this.hemi.groundColor.copy(o.hg); this.hemi.intensity = o.hi; this.sun.intensity = o.si;
    }
  }
  setFocus(x, y, z) {
    this.sun.target.position.set(x, y, z);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir.y > 0.02 ? this.sunDir : new THREE.Vector3(0.3, 0.8, 0.2).normalize(), 1500);
    this.sun.target.updateMatrixWorld();
  }

  buildTerrain(T) {
    const size = T.size || 5000, seg = T.seg || 400, N = seg + 1, step = size / seg, half = size / 2;
    const H = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = T.height(-half + i * step, -half + j * step);
    this.T = { H, N, step, half, size };
    const geo = this.track(new THREE.PlaneGeometry(size, size, seg, seg));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let k = 0; k < N * N; k++) pos.setY(k, H[k]);
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal;
    const col = new Float32Array(N * N * 3);
    const P = T.palette;
    const c = new THREE.Color(), a = new THREE.Color(), b = new THREE.Color();
    const nz = makeNoise(T.seed + 101);
    for (let k = 0; k < N * N; k++) {
      const x = pos.getX(k), z = pos.getZ(k), y = H[k];
      const slope = 1 - nrm.getY(k);
      const n1 = nz.fbm(x * 0.006, z * 0.006, 3), n2 = nz.fbm(x * 0.03 + 9, z * 0.03, 2);
      a.setHex(P.grass); b.setHex(P.grass2);
      c.copy(a).lerp(b, clamp(0.5 + n1 * 1.4, 0, 1));
      if (P.dirt !== undefined) c.lerp(a.setHex(P.dirt), clamp((n2 - 0.15) * 3, 0, 0.8));
      c.lerp(a.setHex(P.rock), clamp((slope - 0.18) * 4.5, 0, 1));
      if (P.snowLine !== undefined && y > P.snowLine) c.lerp(a.setHex(0xe8edf2), clamp((y - P.snowLine) / 60, 0, 1) * clamp(1 - slope * 1.6, 0, 1));
      if (T.colorFn) T.colorFn(x, z, y, slope, c);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const tex = textures().ground;
    tex.repeat.set(size / 36, size / 36);
    const m = this.track(new THREE.MeshLambertMaterial({ vertexColors: true, map: tex }));
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.terrain = mesh;
  }

  // Height exactly matching the rendered triangles of PlaneGeometry.
  heightAt(x, z) {
    const T = this.T;
    let fx = (x + T.half) / T.step, fz = (z + T.half) / T.step;
    fx = clamp(fx, 0, T.N - 1.0001); fz = clamp(fz, 0, T.N - 1.0001);
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, N = T.N, H = T.H;
    const a = H[j * N + i], d = H[j * N + i + 1], b = H[(j + 1) * N + i], c = H[(j + 1) * N + i + 1];
    if (tx + tz <= 1) return a + (d - a) * tx + (b - a) * tz;
    return c + (b - c) * (1 - tx) + (d - c) * (1 - tz);
  }
  groundAt(x, z) {
    for (const p of this.platforms) if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return p.y;
    return this.heightAt(x, z);
  }
  baseY(x, z, w, d, rot) {
    let m = this.heightAt(x, z);
    const c = Math.cos(rot), s = Math.sin(rot);
    for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
      m = Math.min(m, this.heightAt(x + lx * c + lz * s, z - lx * s + lz * c));
    }
    return m;
  }

  // ---------- collision ----------
  addSolid(cx, cz, hw, hd, rot, y0, y1, kind = 'hard') {
    const s = { cx, cz, hw, hd, rot, y0, y1, kind, c: Math.cos(rot), s: Math.sin(rot), r: Math.hypot(hw, hd) };
    this.solids.push(s);
    return s;
  }
  removeSolid(s) { const i = this.solids.indexOf(s); if (i >= 0) this.solids.splice(i, 1); }
  segSolids(p0, p1) {
    let best = null;
    const L = p0.distanceTo(p1);
    for (const S of this.solids) {
      const qx = p0.x - S.cx, qz = p0.z - S.cz;
      if (qx * qx + qz * qz > (S.r + L + 1) * (S.r + L + 1)) continue;
      const ax = qx * S.c - qz * S.s, az = qx * S.s + qz * S.c;
      const ex = p1.x - S.cx, ez = p1.z - S.cz;
      const bx = ex * S.c - ez * S.s, bz = ex * S.s + ez * S.c;
      const t = slab([ax, p0.y, az], [bx, p1.y, bz], [-S.hw, S.y0, -S.hd], [S.hw, S.y1, S.hd]);
      if (t !== null && (!best || t < best.t)) best = { t, kind: S.kind };
    }
    return best;
  }

  // ---------- builders ----------
  box(w, h, d, color, x, y, z, parent, o = {}) {
    const g = this.track(new THREE.BoxGeometry(w, h, d));
    const m = new THREE.Mesh(g, o.material || this.mat(color, o.mat || {}));
    m.position.set(x, y, z);
    m.castShadow = o.cast !== false; m.receiveShadow = true;
    (parent || this.scene).add(m);
    return m;
  }
  cyl(rt, rb, h, color, x, y, z, parent, seg = 10) {
    const m = new THREE.Mesh(this.track(new THREE.CylinderGeometry(rt, rb, h, seg)), this.mat(color));
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    (parent || this.scene).add(m);
    return m;
  }
  group(x, z, rot = 0, y) {
    const g = new THREE.Group();
    g.position.set(x, y ?? this.heightAt(x, z), z); g.rotation.y = rot;
    this.scene.add(g);
    return g;
  }

  house(x, z, { w = 8, d = 7, h = 6, rot = 0, wall = 0xd9cfbd, roof = 0x9a4a32, type = 'gable', lit = 0, solid = true } = {}) {
    const y = this.baseY(x, z, w, d, rot) - 0.5;
    const g = this.group(x, z, rot, y);
    const H = h + 0.5;
    const geo = this.track(new THREE.BoxGeometry(w, H, d));
    scaleBoxUV(geo, w, H, d, 3.4, 3.0);
    const m = new THREE.Mesh(geo, this.mat(wall, { map: textures().facade }));
    m.position.y = H / 2; m.castShadow = true; m.receiveShadow = true; g.add(m);
    let top = H;
    if (type === 'gable') {
      const rh = Math.min(w, d) * 0.32;
      const r = new THREE.Mesh(this.track(prismGeo(w, d, rh)), this.mat(roof, { map: textures().roof }));
      r.position.y = H; r.castShadow = true; r.receiveShadow = true; g.add(r);
      top += rh;
    } else {
      this.box(w + 0.3, 0.5, d + 0.3, wall, 0, H + 0.1, 0, g, { mat: {} });
      top += 0.4;
    }
    if (lit) {
      const rr = rng(Math.round(x * 13 + z * 7));
      const wm = this.mat(0xffb85c, { emissive: 0xffa040, emissiveIntensity: 1.6 });
      for (let i = 0; i < lit; i++) {
        const side = rr() < 0.5 ? 1 : -1;
        const px = (rr() - 0.5) * (w - 2), py = 1.4 + Math.floor(rr() * Math.max(1, h / 3)) * 3;
        const win = new THREE.Mesh(this.track(new THREE.PlaneGeometry(1.1, 1.3)), wm);
        win.position.set(px, py, side * (d / 2 + 0.03)); if (side < 0) win.rotation.y = Math.PI;
        g.add(win);
      }
    }
    if (solid) this.addSolid(x, z, w / 2, d / 2, rot, y, y + top, 'hard');
    return g;
  }

  vehicle(x, z, rot, { type = 'truck', color = 0x4b5320, y } = {}) {
    const g = this.group(x, z, rot, y);
    if (!this.wheelGeo) this.wheelGeo = this.track(new THREE.CylinderGeometry(1, 1, 1, 14).rotateZ(Math.PI / 2));
    const wheel = (r, wx, wz, wd = 0.32) => {
      const m = new THREE.Mesh(this.wheelGeo, this.mat(0x1b1b1b)); m.scale.set(wd, r, r); m.position.set(wx, r, wz); m.castShadow = true; g.add(m);
    };
    const glass = 0x1b252c;
    let hw = 1.2, hl = 3, top = 3;
    if (type === 'truck') {
      this.box(2.3, 0.5, 6.4, 0x222222, 0, 0.9, 0, g);
      this.box(2.4, 2.0, 2.1, color, 0, 2.0, 2.3, g);
      this.box(2.25, 0.7, 0.06, glass, 0, 2.45, 3.36, g);
      this.box(2.4, 0.9, 4.1, color, 0, 1.6, -0.9, g);
      this.box(2.44, 1.7, 4.0, 0x5c5a40, 0, 2.9, -0.9, g);
      for (const wz of [2.3, -0.6, -2.1]) { wheel(0.52, 1.15, wz); wheel(0.52, -1.15, wz); }
      hl = 3.2; top = 3.8;
    } else if (type === 'suv') {
      this.box(1.95, 0.95, 4.7, color, 0, 0.95, 0, g);
      this.box(1.85, 0.75, 3.0, color, 0, 1.8, -0.35, g);
      this.box(1.88, 0.5, 2.6, glass, 0, 1.85, -0.3, g);
      for (const wz of [1.5, -1.5]) { wheel(0.42, 0.95, wz); wheel(0.42, -0.95, wz); }
      hw = 1; hl = 2.4; top = 2.2;
    } else if (type === 'jeep') {
      this.box(1.8, 0.8, 4.0, color, 0, 0.95, 0, g);
      this.box(1.7, 0.08, 0.6, glass, 0, 1.75, 0.6, g).rotation.x = -0.3;
      this.box(1.75, 0.08, 2.0, 0x4a4a36, 0, 2.05, -0.6, g);
      for (const wz of [1.3, -1.3]) { wheel(0.42, 0.9, wz); wheel(0.42, -0.9, wz); }
      hw = 0.95; hl = 2.1; top = 2.1;
    } else {
      this.box(1.82, 0.72, 4.5, color, 0, 0.72, 0, g);
      this.box(1.62, 0.6, 2.3, color, 0, 1.38, -0.25, g);
      this.box(1.65, 0.42, 2.1, glass, 0, 1.4, -0.25, g);
      for (const wz of [1.4, -1.45]) { wheel(0.33, 0.88, wz, 0.24); wheel(0.33, -0.88, wz, 0.24); }
      hw = 0.92; hl = 2.3; top = 1.7;
    }
    g.userData.solid = this.addSolid(x, z, hw, hl, rot, g.position.y, g.position.y + top, 'hard');
    return g;
  }

  sandbags(x, z, len, rot = 0, h = 0.9) {
    const g = this.group(x, z, rot);
    const geo = this.track(new THREE.BoxGeometry(len, h, 0.75));
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 2, uv.getY(i) * h / 1.1);
    const m = new THREE.Mesh(geo, this.mat(0xa8977a, { map: textures().sandbag }));
    m.position.y = h / 2 - 0.05; m.castShadow = true; m.receiveShadow = true; g.add(m);
    this.addSolid(x, z, len / 2, 0.38, rot, g.position.y - 0.2, g.position.y + h, 'soft');
    return g;
  }
  tent(x, z, rot = 0, color = 0x5d5f45, len = 5, width = 4, h = 2.6) {
    const g = this.group(x, z, rot);
    const m = new THREE.Mesh(this.track(prismGeo(len, width, h, 0.05)), this.mat(color));
    m.castShadow = true; m.receiveShadow = true; g.add(m);
    this.addSolid(x, z, len / 2, width / 2, rot, g.position.y, g.position.y + h * 0.7, 'soft');
    return g;
  }
  watchtower(x, z, h = 5, rot = 0) {
    const g = this.group(x, z, rot);
    const y = g.position.y;
    for (const [lx, lz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) this.box(0.2, h + 3, 0.2, 0x5a4632, lx, (h + 3) / 2, lz, g);
    this.box(3.2, 0.2, 3.2, 0x6b5238, 0, h, 0, g);
    this.box(3.2, 1.0, 0.08, 0x6b5238, 0, h + 0.6, 1.6, g);
    this.box(3.2, 1.0, 0.08, 0x6b5238, 0, h + 0.6, -1.6, g);
    this.box(0.08, 1.0, 3.2, 0x6b5238, 1.6, h + 0.6, 0, g);
    this.box(0.08, 1.0, 3.2, 0x6b5238, -1.6, h + 0.6, 0, g);
    const r = new THREE.Mesh(this.track(prismGeo(3.4, 3.4, 1.0, 0.2)), this.mat(0x4c4a3a)); r.position.y = h + 3; r.castShadow = true; g.add(r);
    this.platforms.push({ x0: x - 1.5, x1: x + 1.5, z0: z - 1.5, z1: z + 1.5, y: y + h + 0.1 });
    for (const [cx, cz, hw, hd] of [[0, 1.6, 1.6, 0.05], [0, -1.6, 1.6, 0.05], [1.6, 0, 0.05, 1.6], [-1.6, 0, 0.05, 1.6]]) {
      this.addSolid(x + cx, z + cz, hw, hd, 0, y + h, y + h + 1.1, 'wood');
    }
    this.addSolid(x, z, 1.6, 1.6, 0, y + h - 0.1, y + h + 0.1, 'wood');
    return g;
  }
  barrier(x, z, len = 6, rot = 0) {
    const g = this.group(x, z, rot);
    this.box(0.3, 1.1, 0.3, 0x777777, -len / 2, 0.55, 0, g);
    this.box(0.25, 0.9, 0.25, 0x777777, len / 2, 0.45, 0, g);
    const geo = this.track(new THREE.BoxGeometry(len, 0.12, 0.12));
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 1.2);
    const bar = new THREE.Mesh(geo, this.mat(0xffffff, { map: textures().stripe }));
    bar.position.y = 0.95; bar.castShadow = true; g.add(bar);
    return g;
  }
  stall(x, z, rot = 0, canopy = 0xb5462f) {
    const g = this.group(x, z, rot);
    for (const [lx, lz] of [[-1.3, -0.8], [1.3, -0.8], [-1.3, 0.8], [1.3, 0.8]]) this.box(0.06, 2.3, 0.06, 0x6e5a44, lx, 1.15, lz, g, { cast: false });
    this.box(2.4, 0.08, 1.3, 0x7a5c3c, 0, 0.85, 0, g);
    const c = this.box(2.9, 0.06, 1.9, canopy, 0, 2.35, 0, g); c.rotation.x = 0.12;
    const rr = rng(Math.round(x * 31 + z * 17));
    const goods = [0xd9a23a, 0x8bb04a, 0xc8462e, 0xe0d4b0, 0x9a6b3b];
    for (let i = 0; i < 6; i++) this.box(0.32, 0.22, 0.32, goods[(rr() * goods.length) | 0], -0.9 + i * 0.36, 1.0, (rr() - 0.5) * 0.6, g, { cast: false });
    this.addSolid(x, z, 1.2, 0.65, rot, g.position.y, g.position.y + 0.9, 'wood');
    return g;
  }
  fountain(x, z) {
    const g = this.group(x, z);
    this.cyl(3, 3.1, 0.6, 0xb8ad98, 0, 0.3, 0, g, 24);
    const w = this.cyl(2.75, 2.75, 0.05, 0x5d7f8f, 0, 0.58, 0, g, 24); w.castShadow = false;
    this.cyl(0.35, 0.45, 2.0, 0xb8ad98, 0, 1, 0, g, 12);
    this.cyl(0.9, 0.5, 0.25, 0xb8ad98, 0, 2.0, 0, g, 16);
    this.addSolid(x, z, 2.8, 2.8, 0, g.position.y, g.position.y + 0.6, 'hard');
    return g;
  }
  lamp(x, z, h = 6, lit = false, y) {
    const g = this.group(x, z, 0, y);
    this.cyl(0.07, 0.1, h, 0x2f3236, 0, h / 2, 0, g, 6);
    this.box(0.9, 0.08, 0.08, 0x2f3236, 0.4, h, 0, g);
    const head = this.box(0.35, 0.15, 0.25, lit ? 0xffe2a8 : 0x555555, 0.8, h - 0.08, 0, g, { mat: lit ? { emissive: 0xffd28a, emissiveIntensity: 2 } : {} });
    head.castShadow = false;
    return g;
  }
  pole(x, z, h = 9) {
    const g = this.group(x, z);
    this.cyl(0.12, 0.16, h, 0x5b4a39, 0, h / 2, 0, g, 6);
    this.box(1.8, 0.12, 0.12, 0x5b4a39, 0, h - 0.6, 0, g);
    return g;
  }
  powerLine(points, h = 9) {
    const tops = [];
    for (const [x, z] of points) { this.pole(x, z, h); tops.push(new THREE.Vector3(x, this.heightAt(x, z) + h - 0.55, z)); }
    for (const off of [-0.8, 0.8]) {
      const pts = [];
      for (let i = 0; i < tops.length - 1; i++) {
        for (let k = 0; k <= 8; k++) {
          const t = k / 8, p = tops[i].clone().lerp(tops[i + 1], t);
          p.y -= Math.sin(t * Math.PI) * 1.2; p.x += off; pts.push(p);
        }
      }
      const line = new THREE.Line(this.track(new THREE.BufferGeometry().setFromPoints(pts)), this.track(new THREE.LineBasicMaterial({ color: 0x222222 })));
      this.scene.add(line);
    }
  }
  wall(x, z, len, h, rot = 0, color = 0xb9ae98, kind = 'hard') {
    const y = this.baseY(x, z, len, 0.5, rot) - 0.3;
    const g = this.group(x, z, rot, y);
    this.box(len, h + 0.3, 0.5, color, 0, (h + 0.3) / 2, 0, g);
    this.addSolid(x, z, len / 2, 0.25, rot, y, y + h + 0.3, kind);
    return g;
  }
  fence(x0, z0, x1, z1, h = 1.3) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(len / 3));
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
      this.box(0.1, h, 0.1, 0x6a5a48, x, this.heightAt(x, z) + h / 2, z, null, { cast: false });
    }
    const pts = [];
    for (let i = 0; i <= n * 3; i++) { const x = x0 + (x1 - x0) * i / (n * 3), z = z0 + (z1 - z0) * i / (n * 3); pts.push(new THREE.Vector3(x, this.heightAt(x, z) + h * 0.8, z)); }
    this.scene.add(new THREE.Line(this.track(new THREE.BufferGeometry().setFromPoints(pts)), this.track(new THREE.LineBasicMaterial({ color: 0x3b342c }))));
  }
  crate(x, z, s = 1, rot = 0, color = 0x7a6040) {
    const g = this.group(x, z, rot);
    this.box(s, s, s, color, 0, s / 2, 0, g);
    this.addSolid(x, z, s / 2, s / 2, rot, g.position.y, g.position.y + s, 'wood');
    return g;
  }
  barrel(x, z, color = 0x3d5a3a) {
    const g = this.group(x, z);
    this.cyl(0.3, 0.3, 0.9, color, 0, 0.45, 0, g, 12);
    this.addSolid(x, z, 0.3, 0.3, 0, g.position.y, g.position.y + 0.9, 'hard');
    return g;
  }
  sign(x, z, text, rot = 0, color = '#f2efe6') {
    const g = this.group(x, z, rot);
    this.box(0.1, 1.6, 0.1, 0x5a4a38, 0, 0.8, 0, g);
    const tex = this.track(canvasTex(128, 64, (c) => {
      c.fillStyle = color; c.fillRect(0, 0, 128, 64); c.fillStyle = '#111'; c.font = 'bold 40px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 64, 34);
    }, false));
    const m = new THREE.Mesh(this.track(new THREE.PlaneGeometry(1.2, 0.6)), this.track(new THREE.MeshLambertMaterial({ map: tex })));
    m.position.y = 1.7; g.add(m);
    return g;
  }
  flag(x, z, h = 7, color = 0xc0392b, y) {
    const g = this.group(x, z, 0, y);
    this.cyl(0.04, 0.06, h, 0xcfcfcf, 0, h / 2, 0, g, 6);
    const pivot = new THREE.Group(); pivot.position.y = h - 0.05; g.add(pivot);
    const droop = new THREE.Group(); pivot.add(droop);
    const geo = this.track(new THREE.PlaneGeometry(1.6, 1.0, 12, 6));
    geo.translate(0.8, -0.5, 0);
    const cloth = new THREE.Mesh(geo, this.track(new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide })));
    cloth.castShadow = true;
    droop.add(cloth);
    this.flags.push({ pivot, droop, geo, base: Float32Array.from(geo.attributes.position.array), phase: Math.random() * 6 });
    return g;
  }
  windsock(x, z, h = 6, y) {
    const g = this.group(x, z, 0, y);
    this.cyl(0.05, 0.07, h, 0xdddddd, 0, h / 2, 0, g, 6);
    const pivot = new THREE.Group(); pivot.position.y = h; g.add(pivot);
    const droop = new THREE.Group(); pivot.add(droop);
    const geo = this.track(new THREE.CylinderGeometry(0.35, 0.18, 2.2, 10, 6, true).rotateZ(-Math.PI / 2).translate(1.1, 0, 0));
    const sock = new THREE.Mesh(geo, this.track(new THREE.MeshLambertMaterial({ color: 0xff6a1a, side: THREE.DoubleSide })));
    droop.add(sock);
    this.flags.push({ pivot, droop, geo, base: Float32Array.from(geo.attributes.position.array), phase: 0, sock: true });
    return g;
  }
  road(points, w = 7, color = 0x56544e) {
    const pts = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, az] = points[i], [bx, bz] = points[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4));
      for (let k = 0; k < n; k++) pts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
    }
    pts.push(points[points.length - 1]);
    const v = [], idx = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
      let dx = q[0] - o[0], dz = q[1] - o[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const nx = -dz * w / 2, nz = dx * w / 2;
      for (const s of [-1, 1]) {
        const x = p[0] + nx * s, z = p[1] + nz * s;
        v.push(x, this.heightAt(x, z) + 0.18, z);
      }
      if (i < pts.length - 1) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, this.mat(color, { side: THREE.DoubleSide }));
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }
  water(x0, x1, z0, z1, y, color = 0x3d5866) {
    const geo = this.track(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2));
    const m = new THREE.Mesh(geo, this.track(new THREE.MeshPhongMaterial({ color, shininess: 90, specular: 0x9fb3bf, transparent: true, opacity: 0.93 })));
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.receiveShadow = true;
    this.scene.add(m);
    this.waterY = y; this.waterRect = [x0, x1, z0, z1];
    return m;
  }

  // Instanced vegetation and rocks.
  forest(n, seed, { area, avoid, kind = 'pine', hMin = 8, hMax = 16, crown = 0x2f4a2c, trunk = 0x4a3a2a, maxSlope = 2 }) {
    const r = rng(seed);
    const trunkGeo = this.track(new THREE.CylinderGeometry(0.12, 0.22, 1, 5).translate(0, 0.5, 0));
    let crownGeo;
    if (kind === 'pine') crownGeo = new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0);
    else if (kind === 'cypress') crownGeo = new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0);
    else crownGeo = new THREE.IcosahedronGeometry(1, 1).translate(0, 0.6, 0);
    this.track(crownGeo);
    const tm = new THREE.InstancedMesh(trunkGeo, this.mat(trunk), n);
    const cm = new THREE.InstancedMesh(crownGeo, this.mat(0xffffff), n);
    const c = new THREE.Color(), base = new THREE.Color(crown);
    let placed = 0, tries = 0;
    while (placed < n && tries < n * 30) {
      tries++;
      const x = area[0] + r() * (area[1] - area[0]), z = area[2] + r() * (area[3] - area[2]);
      if (avoid && avoid(x, z)) continue;
      const y = this.heightAt(x, z);
      if (Math.abs(this.heightAt(x + 3, z) - y) > maxSlope * 3 || Math.abs(this.heightAt(x, z + 3) - y) > maxSlope * 3) continue;
      if (this.waterRect && y < this.waterY + 0.5) continue;
      const h = hMin + r() * (hMax - hMin);
      const rot = r() * 6.28;
      tmpQ.setFromAxisAngle(UP, rot);
      let th, cr, ch, cy;
      if (kind === 'pine') { th = h * 0.35; cr = h * 0.24; ch = h * 0.8; cy = h * 0.2; }
      else if (kind === 'cypress') { th = h * 0.2; cr = h * 0.12; ch = h * 0.92; cy = h * 0.08; }
      else if (kind === 'olive') { th = h * 0.45; cr = h * 0.48; ch = h * 0.42; cy = h * 0.35; }
      else { th = h * 0.45; cr = h * 0.36; ch = h * 0.55; cy = h * 0.38; }
      tmpM.compose(tmpP.set(x, y - 0.2, z), tmpQ, tmpS.set(1 + h * 0.04, th, 1 + h * 0.04)); tm.setMatrixAt(placed, tmpM);
      tmpM.compose(tmpP.set(x, y + cy, z), tmpQ, tmpS.set(cr, ch, cr)); cm.setMatrixAt(placed, tmpM);
      c.copy(base).offsetHSL((r() - 0.5) * 0.04, (r() - 0.5) * 0.1, (r() - 0.5) * 0.08);
      cm.setColorAt(placed, c);
      placed++;
    }
    tm.count = cm.count = placed;
    cm.castShadow = true; tm.castShadow = true; cm.receiveShadow = true;
    this.scene.add(tm); this.scene.add(cm);
  }
  rocks(n, seed, { area, avoid, sMin = 0.5, sMax = 3, color = 0x8a8478 }) {
    const r = rng(seed);
    const geo = this.track(new THREE.DodecahedronGeometry(1, 0));
    const m = new THREE.InstancedMesh(geo, this.mat(0xffffff), n);
    const c = new THREE.Color(), base = new THREE.Color(color);
    let placed = 0;
    for (let i = 0; i < n * 10 && placed < n; i++) {
      const x = area[0] + r() * (area[1] - area[0]), z = area[2] + r() * (area[3] - area[2]);
      if (avoid && avoid(x, z)) continue;
      const s = sMin + r() * (sMax - sMin);
      tmpQ.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
      tmpM.compose(tmpP.set(x, this.heightAt(x, z), z), tmpQ, tmpS.set(s, s * (0.5 + r() * 0.4), s * (0.7 + r() * 0.5)));
      m.setMatrixAt(placed, tmpM);
      c.copy(base).offsetHSL(0, 0, (r() - 0.5) * 0.12); m.setColorAt(placed, c);
      placed++;
    }
    m.count = placed; m.castShadow = true; m.receiveShadow = true;
    this.scene.add(m);
  }
  // Grass tufts in the foreground around the shooter.
  grass(cx, cz, n, radius, color = 0x6d7a45, seed = 9) {
    const r = rng(seed);
    const geo = this.track(new THREE.ConeGeometry(0.07, 0.22, 4).translate(0, 0.1, 0));
    const m = new THREE.InstancedMesh(geo, this.mat(0xffffff), n);
    const c = new THREE.Color(), base = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = 3 + Math.sqrt(r()) * radius;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      tmpQ.setFromEuler(new THREE.Euler((r() - 0.5) * 0.5, r() * 6, (r() - 0.5) * 0.5));
      const s = 0.7 + r() * 0.8;
      tmpM.compose(tmpP.set(x, this.heightAt(x, z) - 0.04, z), tmpQ, tmpS.set(s * 1.6, s * (0.6 + r() * 0.7), s * 1.6));
      m.setMatrixAt(i, tmpM);
      c.copy(base).offsetHSL((r() - 0.5) * 0.05, 0, (r() - 0.5) * 0.15); m.setColorAt(i, c);
    }
    this.scene.add(m);
  }

  makeStars(env) {
    const r = rng(42), n = 1600, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, y = 0.05 + r() * 0.95, s = Math.sqrt(1 - y * y);
      p[i * 3] = Math.cos(a) * s * 900; p[i * 3 + 1] = y * 900; p[i * 3 + 2] = Math.sin(a) * s * 900;
    }
    const geo = this.track(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.stars = new THREE.Points(geo, this.track(new THREE.PointsMaterial({ color: 0xc8d4ff, size: 1.6, sizeAttenuation: false, fog: false, depthTest: false, depthWrite: false })));
    this.stars.renderOrder = -999; this.stars.frustumCulled = false;
    this.scene.add(this.stars);
    if (env.moon) {
      const sm = this.track(new THREE.SpriteMaterial({ map: textures().soft, color: 0xe8eeff, fog: false, depthWrite: false }));
      this.moon = new THREE.Sprite(sm); this.moon.scale.setScalar(70); this.moon.renderOrder = -998;
      this.moonDir = new THREE.Vector3(...env.moon).normalize();
      this.scene.add(this.moon);
    }
  }
  makeRain() {
    const n = 3500, p = new Float32Array(n * 6), r = rng(8);
    for (let i = 0; i < n; i++) {
      const x = (r() - 0.5) * 80, y = r() * 36, z = (r() - 0.5) * 80;
      p.set([x, y, z, x, y - 0.55, z], i * 6);
    }
    const geo = this.track(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.rain = new THREE.LineSegments(geo, this.track(new THREE.LineBasicMaterial({ color: 0x8d99a8, transparent: true, opacity: 0.45 })));
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  // ---------- effects ----------
  initFx() {
    this.fx = []; this.fxi = 0;
    for (let i = 0; i < 120; i++) {
      const m = this.track(new THREE.SpriteMaterial({ map: textures().soft, transparent: true, depthWrite: false, opacity: 0 }));
      const sp = new THREE.Sprite(m); sp.visible = false; this.scene.add(sp);
      this.fx.push({ sp, life: 0, max: 1, vel: new THREE.Vector3(), size: 1, grow: 1.8, fade: 0.85 });
    }
  }
  puff(pos, color, n = 6, size = 0.8, spread = 1.2, life = 1.4, up = 0.8, grow = 1.8) {
    for (let k = 0; k < n; k++) {
      const f = this.fx[this.fxi++ % this.fx.length];
      f.sp.position.copy(pos);
      f.sp.material.color.set(color);
      f.sp.material.opacity = 0.85;
      f.vel.set((Math.random() - 0.5) * spread, up * (0.4 + Math.random()), (Math.random() - 0.5) * spread);
      f.life = 0; f.max = life * (0.7 + Math.random() * 0.6); f.size = size * (0.6 + Math.random() * 0.6); f.grow = grow;
      f.sp.scale.setScalar(f.size); f.sp.visible = true;
    }
  }
  updateFx(dt) {
    for (const f of this.fx) {
      if (!f.sp.visible) continue;
      f.life += dt;
      const t = f.life / f.max;
      if (t >= 1) { f.sp.visible = false; continue; }
      f.sp.position.addScaledVector(f.vel, dt);
      f.vel.multiplyScalar(Math.pow(0.3, dt)); f.vel.y -= 0.4 * dt;
      f.sp.scale.setScalar(f.size * (1 + t * f.grow));
      f.sp.material.opacity = (1 - t) * 0.85;
    }
  }

  update(dt, wind, cam) {
    this.time += dt;
    const t = this.time, ws = Math.hypot(wind.x, wind.z);
    const ang = Math.atan2(-wind.z, wind.x);
    for (const f of this.flags) {
      f.pivot.rotation.y = ang;
      const lift = clamp(ws / 7, 0, 1);
      f.droop.rotation.z = -(1 - lift) * (f.sock ? 0.9 : 1.25);
      const a = f.geo.attributes.position, b = f.base;
      for (let i = 0; i < a.count; i++) {
        const x = b[i * 3];
        const wave = Math.sin(x * 3.2 - t * (5 + ws * 1.2) + f.phase) * (0.05 + 0.03 * ws) * x * (f.sock ? 0.25 : 1);
        a.setZ(i, b[i * 3 + 2] + wave);
      }
      a.needsUpdate = true;
    }
    for (const fn of this.anims) fn(dt, t);
    this.updateFx(dt);
    if (cam) {
      this.sky.position.copy(cam.position);
      if (this.stars) this.stars.position.copy(cam.position);
      if (this.moon) this.moon.position.copy(cam.position).addScaledVector(this.moonDir, 800);
      if (this.rain) {
        this.rain.position.set(cam.position.x, cam.position.y - 12, cam.position.z);
        const a = this.rain.geometry.attributes.position, arr = a.array;
        const dy = 22 * dt, dx = wind.x * dt * 0.8, dz = wind.z * dt * 0.8;
        const sx = wind.x * 0.03, sz = wind.z * 0.03;
        for (let i = 0; i < arr.length; i += 6) {
          let y = arr[i + 1] - dy, x = arr[i] + dx, z = arr[i + 2] + dz;
          if (y < 0) y += 36;
          if (x > 40) x -= 80; else if (x < -40) x += 80;
          if (z > 40) z -= 80; else if (z < -40) z += 80;
          arr[i] = x; arr[i + 1] = y; arr[i + 2] = z;
          arr[i + 3] = x - sx; arr[i + 4] = y - 0.6; arr[i + 5] = z - sz;
        }
        a.needsUpdate = true;
      }
    }
  }

  dispose() {
    this.scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
    for (const d of this.disp) d.dispose?.();
    this.disp = []; this.mats.clear();
  }
}

// Ray/segment vs axis-aligned box, returns entry parameter t in [0,1] or null.
export function slab(a, b, mn, mx) {
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i];
    if (Math.abs(d) < 1e-9) { if (a[i] < mn[i] || a[i] > mx[i]) return null; continue; }
    let ta = (mn[i] - a[i]) / d, tb = (mx[i] - a[i]) / d;
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return null;
  }
  return t0;
}
