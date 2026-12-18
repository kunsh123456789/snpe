// Long Shadow: game state, input, the loop, shooting, menus and saving.
import * as THREE from 'three';
import { World } from './world.js';
import { Actor, Plate } from './actors.js';
import * as B from './ballistics.js';
import * as A from './audio.js';
import * as H from './hud.js';
import { MISSIONS, PROLOGUE, ENDINGS } from './missions.js';
import { clamp, lerp, angleDiff } from './util.js';

const $ = id => document.getElementById(id);
const UP = new THREE.Vector3(0, 1, 0);
const BASE_FOV = 62, SCOPE_BASE = 50; // scope FOV (deg) = SCOPE_BASE / magnification
const pick = a => a[(Math.random() * a.length) | 0];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- renderer
const canvas = $('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
} catch (e) {
  $('loadmsg').textContent = 'Long Shadow needs WebGL, which this browser or device has turned off.';
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 9000);

// ---------------------------------------------------------------- save data
const SAVE_KEY = 'longshadow.save.v1';
const save = { ver: 2, unlocked: 1, endings: [], best: {}, settings: { difficulty: 'recruit', sens: 1, vol: 0.8, bulletCam: true, invert: false, voice: false } };
function loadSave(d) {
  if (!d || typeof d !== 'object') return;
  if (Number.isInteger(d.unlocked)) save.unlocked = clamp(d.unlocked, 1, MISSIONS.length);
  if (Array.isArray(d.endings)) save.endings = d.endings.filter(e => ENDINGS[e]);
  if (d.best && typeof d.best === 'object') save.best = d.best;
  if (d.settings && typeof d.settings === 'object') Object.assign(save.settings, d.settings);
  // Version 1 saves defaulted to the old Standard; move them to the new, friendlier default once.
  if (!d.ver && save.settings.difficulty === 'standard') save.settings.difficulty = 'recruit';
  if (!['recruit', 'standard', 'realistic'].includes(save.settings.difficulty)) save.settings.difficulty = 'recruit';
  save.ver = 2;
}
try { loadSave(JSON.parse(localStorage.getItem(SAVE_KEY) || 'null')); } catch (e) { /* storage unavailable */ }
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* storage unavailable */ } }

// ---------------------------------------------------------------- state
const S = {
  screen: 'loading', world: null, mission: null, mi: 0, actors: [], bullets: [], sched: [],
  time: 0, yaw: 0, pitch: 0, eye: new THREE.Vector3(), scoped: false, mag: 10, zero: 100,
  rifle: B.RIFLES.r7, ammo: 5, mags: 3, cycleT: 0, reloadT: 0,
  breath: 1, holding: false, holdT: 0, gasp: 0, hr: 70, hbT: 0, swayT: 0, sway: { x: 0, y: 0 },
  recoil: 0, recoilV: 0, recoilYaw: 0, health: 100, nv: false, range: null,
  wind: { x: 0, z: 0 }, windSpeed: 0, windDir: 0, windBase: { dir: 90, speed: 2, gust: 0.5 },
  timer: null, ended: false, endIn: 0, cam: null, stats: {}, objectives: [], menuT: 0,
  breathKey: false, touchBreath: false, lastCall: '', hudT: 0, witnessT: 0,
  score: 0, chain: 0, lastKillT: -99, pred: null, predT: 0, autoRange: null
};
let G = null;

// The rifle you see in the unscoped view.
const rifleModel = (() => {
  const g = new THREE.Group();
  const olive = new THREE.MeshLambertMaterial({ color: 0x6b6f55, emissive: 0x1a1b14 }), dark = new THREE.MeshLambertMaterial({ color: 0x34383a, emissive: 0x0c0d0e }), metal = new THREE.MeshLambertMaterial({ color: 0x4a4e52, emissive: 0x0e0f10 });
  const add = (geo, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
  add(new THREE.BoxGeometry(0.07, 0.12, 0.4), olive, 0, -0.03, 0.14);
  add(new THREE.BoxGeometry(0.068, 0.085, 0.38), olive, 0, -0.005, -0.25);
  add(new THREE.BoxGeometry(0.058, 0.07, 0.24), metal, 0, 0.035, -0.04);
  add(new THREE.CylinderGeometry(0.011, 0.014, 0.72, 10), metal, 0, 0.035, -0.78, Math.PI / 2);
  g.userData.can = add(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 12), dark, 0, 0.035, -1.24, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.021, 0.021, 0.32, 14), dark, 0, 0.105, -0.07, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.031, 0.023, 0.1, 14), dark, 0, 0.105, -0.27, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.024, 0.027, 0.07, 14), dark, 0, 0.105, 0.12, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.013, 0.013, 0.04, 10), dark, 0, 0.138, -0.06);
  add(new THREE.CylinderGeometry(0.013, 0.013, 0.04, 10), dark, 0.03, 0.105, -0.06).rotation.z = Math.PI / 2;
  add(new THREE.BoxGeometry(0.012, 0.012, 0.09), metal, 0.045, 0.045, 0.0).rotation.y = 0.3;
  for (const s of [-1, 1]) { const l = add(new THREE.BoxGeometry(0.012, 0.22, 0.012), metal, s * 0.04, -0.12, -0.38); l.rotation.z = s * 0.35; l.rotation.x = -0.25; }
  g.position.set(0.16, -0.2, -0.1);
  g.rotation.set(0.05, 0.12, -0.05);
  return g;
})();
camera.add(rifleModel);

const bulletMesh = (() => {
  const g = new THREE.Group();
  const brass = new THREE.MeshLambertMaterial({ color: 0xc9a25a, emissive: 0x3a2a10 });
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.024, 12), brass); c.rotation.x = Math.PI / 2; g.add(c);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0055, 0.018, 12), brass); tip.rotation.x = -Math.PI / 2; tip.position.z = -0.021; g.add(tip);
  g.scale.setScalar(2.2); g.visible = false;
  return g;
})();

// ---------------------------------------------------------------- helpers
function schedule(delay, fn) { S.sched.push({ t: S.time + delay, fn }); }
function runSchedule() {
  for (let i = S.sched.length - 1; i >= 0; i--) {
    if (S.sched[i].t <= S.time) { const f = S.sched[i].fn; S.sched.splice(i, 1); f(); }
  }
}
function distPointSeg(px, py, pz, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const L = dx * dx + dy * dy + dz * dz || 1;
  const t = clamp(((px - a.x) * dx + (py - a.y) * dy + (pz - a.z) * dz) / L, 0, 1);
  return Math.hypot(a.x + dx * t - px, a.y + dy * t - py, a.z + dz * t - pz);
}
const real = () => save.settings.difficulty === 'realistic';
const recruit = () => save.settings.difficulty === 'recruit';

function updateWind(t) {
  const wb = S.windBase;
  const g = 0.22 * Math.sin(t * 0.21) + 0.14 * Math.sin(t * 0.53 + 1.7) + 0.08 * Math.sin(t * 1.31 + 0.4);
  const speed = Math.max(0, wb.speed + g * wb.gust * 3);
  const dir = (wb.dir + 9 * Math.sin(t * 0.13 + 0.5)) * Math.PI / 180;
  S.wind.x = Math.sin(dir) * speed; S.wind.z = -Math.cos(dir) * speed;
  S.windSpeed = speed; S.windDir = dir;
}

function applyCamera() {
  camera.position.copy(S.eye);
  camera.rotation.set(S.pitch + S.sway.y + S.recoil, S.yaw + S.sway.x + S.recoilYaw * S.recoil * 10, 0, 'YXZ');
  camera.fov = S.scoped ? SCOPE_BASE / S.mag : BASE_FOV;
  camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- the G api missions script against
function makeG(m) {
  const g = {
    mission: m, flags: {}, result: {}, stats: S.stats, world: S.world, player: S.eye, nv: false, teamPos: null, assist: !real(), recruit: recruit(),
    get time() { return S.time; }, get timer() { return S.timer; }, get actors() { return S.actors; },
    say: (who, text, gap = 0) => H.say(who, text, gap),
    hint: (t, d) => H.hint(t, d),
    actor: o => { const a = new Actor(S.world, o); if (o.fp) a.fp = o.fp; S.actors.push(a); return a; },
    plate: o => { const p = new Plate(S.world, o); S.actors.push(p); return p; },
    byId: id => S.actors.find(a => a.id === id),
    obj: id => S.objectives.find(o => o.id === id),
    setObj: (id, props) => {
      const o = g.obj(id); if (!o) return;
      const changed = Object.keys(props).some(k => o[k] !== props[k]);
      Object.assign(o, props); if (changed) refreshObj();
    },
    refreshObj: () => refreshObj(),
    complete: (delay = 4) => endMission(true, '', delay),
    fail: (reason, delay = 3) => endMission(false, reason, delay),
    timerStop: () => { S.timer = null; H.setTimer(null); },
    event: (ev, a) => onEvent(ev, a),
    hr: n => { S.hr = Math.min(150, S.hr + n); },
    killBy: (a) => {
      if (!a.alive) return;
      a.kill(new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5), 'body');
      afterDeath(a);
    },
    muzzle: a => muzzleFlash(a),
    bonus: (pts, head, tags) => { addScore(pts); H.popup(head, pts, tags); A.hitConfirm(false, true); },
    teamFire: list => muzzleFlash(pick(list))
  };
  return g;
}
function refreshObj() { H.setObjectives(S.objectives); }
function onEvent(ev, a) {
  if (ev === 'alert' && a.kind === 'enemy') S.hr = Math.min(150, S.hr + 5);
  S.mission.onEvent?.(ev, a, G);
}
function muzzleFlash(a) {
  if (!a || !a.alive) return;
  const f = new THREE.Vector3(Math.sin(a.heading), 0, Math.cos(a.heading));
  const p = a.pos.clone().add(new THREE.Vector3(0, a.pose === 'crouch' ? 1.0 : 1.35, 0)).addScaledVector(f, 0.9);
  S.world.puff(p, 0xffd07a, 1, 0.7, 0, 0.07, 0, 0.3);
}

// ---------------------------------------------------------------- missions
function buildMission(i) {
  const m = MISSIONS[i];
  S.mi = i; S.mission = m;
  if (S.world) S.world.dispose();
  H.clearRadio(); H.hint('', 0.01);
  for (const b of S.bullets) if (b.trail) b.trail.geometry.dispose();
  const W = new World();
  W.setup(m.env, m.terrain);
  m.build(W);
  S.world = W;
  W.scene.add(camera); W.scene.add(bulletMesh);
  S.actors = []; S.bullets = []; S.sched = [];
  S.rifle = B.RIFLES[m.rifle];
  S.ammo = S.rifle.mag; S.mags = S.rifle.mags; S.zero = !real() && m.assistZero ? m.assistZero : m.zero; S.mag = Math.min(S.rifle.magMax, 10);
  S.scoped = false; S.cycleT = 0; S.reloadT = 0; S.breath = 1; S.holding = false; S.gasp = 0; S.hr = 72; S.health = 100;
  S.recoil = 0; S.recoilV = 0; S.sway = { x: 0, y: 0 }; S.time = 0; S.lastHurt = -99; S.ended = false; S.cam = null; S.range = null; S.lastCall = '';
  S.windBase = { ...m.wind }; updateWind(0);
  const p = m.player;
  S.eye.set(p.x, W.heightAt(p.x, p.z) + 0.45, p.z); S.yaw = p.yaw; S.pitch = p.pitch;
  S.stats = { shots: 0, hits: 0, kills: 0, heads: 0, longest: 0, civs: 0, hitsTaken: 0 };
  S.score = 0; S.chain = 0; S.lastKillT = -99; S.pred = null; S.autoRange = null; S.leads = null; H.setScore(0);
  S.objectives = m.objectives.map(o => ({ ...o }));
  G = makeG(m);
  m.spawn(G);
  H.setMissionTitle(`${m.code} · ${m.title}`); refreshObj();
  S.timer = m.timer ?? null; H.setTimer(S.timer);
  rifleModel.userData.can.visible = S.rifle.suppressed;
  setNV(false);
  setScope(false, true);
  renderer.toneMappingExposure = m.env.exposure ?? 1;
  A.setAmbience({ wind: m.wind.speed, ...m.ambience });
  m.start(G);
  W.update(0.016, S.wind, camera);
}

function buildMenuWorld() {
  const m = MISSIONS[4];
  if (S.world) S.world.dispose();
  const W = new World();
  W.setup(m.env, m.terrain);
  m.build(W);
  S.world = W; W.scene.add(camera); W.scene.add(bulletMesh);
  S.actors = []; S.bullets = []; S.mission = null;
  S.windBase = { ...m.wind }; updateWind(0);
  S.eye.set(m.player.x, W.heightAt(m.player.x, m.player.z) + 1.6, m.player.z);
  setNV(false); setScope(false, true);
  renderer.toneMappingExposure = 1;
}

function startMission(i) {
  A.initAudio();
  H.show(false);
  show('loading'); $('loadmsg').textContent = `Deploying to ${MISSIONS[i].place}…`;
  S.screen = 'loading';
  setTimeout(() => {
    try { buildMission(i); } catch (e) { console.error(e); $('loadmsg').textContent = 'Something went wrong building the mission: ' + e.message; return; }
    show(null);
    H.show(true);
    $('touch').hidden = !isTouch;
    S.screen = 'play'; S.lockedOnce = false;
  }, 40);
}

function endMission(ok, reason, delay) {
  if (S.ended) return;
  S.ended = true; S.endOk = ok; S.endReason = reason; S.endIn = delay;
  if (ok) H.toast(S.mission.final ? 'The shot is taken' : 'Mission complete', 3.5);
  else { A.fail(); H.toast('Mission failed', 3.5); if (reason) H.hint(reason, 6); }
}

function showResult() {
  S.screen = 'result';
  exitCam();
  if (document.pointerLockElement) document.exitPointerLock();
  H.show(false); setScope(false, true); setNV(false); H.clearRadio();
  A.stopAmbience();
  const m = S.mission, ok = S.endOk, st = S.stats;
  $('rKicker').textContent = `Mission ${m.code} · ${m.title}`;
  $('rTitle').textContent = ok ? (m.final ? 'Kazar Dam' : 'Mission complete') : 'Mission failed';
  $('rReason').textContent = ok ? (m.final ? 'Finch packs the rifle in silence. Below, the dam lights flicker on one by one.' : '') : S.endReason;
  const acc = st.shots ? Math.round(st.hits / st.shots * 100) : 0;
  const mins = Math.floor(S.time / 60), secs = Math.floor(S.time % 60);
  let stars = 1;
  if (ok) { stars = 1 + (acc >= 60 ? 1 : 0) + (acc >= 85 && st.hitsTaken === 0 ? 1 : 0); }
  const bonus = ok ? 500 + acc * 5 + Math.max(0, Math.round(S.health)) * 2 : 0;
  const total = Math.round(S.score + bonus);
  const prevBest = save.best[m.id]?.score || 0;
  const cells = [
    [total.toLocaleString('en'), ok ? `Score (incl. ${bonus.toLocaleString('en')} mission bonus)` : 'Score'],
    [total > prevBest && ok ? 'New best!' : prevBest ? prevBest.toLocaleString('en') : '—', 'Best score'],
    [`${mins}:${String(secs).padStart(2, '0')}`, 'Time'], [st.shots, 'Shots fired'], [`${acc}%`, 'Accuracy'],
    [m.id === 'm1' ? st.hits : st.kills, m.id === 'm1' ? 'Plates rung' : 'Targets down'], [st.heads, 'Headshots'],
    [st.longest ? Math.round(st.longest) + ' m' : '—', 'Longest hit'], [ok ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '—', 'Rating']
  ].filter(c => !(m.id === 'm1' && c[1] === 'Headshots'));
  $('rStats').innerHTML = cells.map(([v, l]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');
  const text = ok ? m.debrief : ['FINCH: "We go again. Same rifle, same wind. Breathe out, find the pause, squeeze."'];
  $('rText').innerHTML = text.map(p => `<p>${esc(p)}</p>`).join('');
  const next = $('rNext');
  if (ok) {
    save.unlocked = Math.max(save.unlocked, Math.min(MISSIONS.length, S.mi + 2));
    const prev = save.best[m.id] || {};
    save.best[m.id] = { stars: Math.max(stars, prev.stars || 0), acc: Math.max(acc, prev.acc || 0), score: Math.max(total, prev.score || 0) };
    if (m.final) {
      const e = G.result.ending || 'none';
      if (!save.endings.includes(e)) save.endings.push(e);
      S.ending = e;
    }
    persist();
    next.hidden = false;
    next.textContent = m.final ? 'Epilogue' : 'Next mission';
  } else next.hidden = true;
  show('result');
}

function showEnding() {
  const e = ENDINGS[S.ending || 'none'];
  $('eTitle').textContent = e.title;
  $('eText').innerHTML = e.body.map(p => `<p>${esc(p)}</p>`).join('');
  $('eFound').textContent = `Endings found: ${save.endings.length} of 4. Replay mission 05 and choose differently to see the others.`;
  S.screen = 'ending';
  show('ending');
}

// ---------------------------------------------------------------- shooting
function setScope(on, silent) {
  if (on === S.scoped && !silent) return;
  S.scoped = on;
  $('hud').classList.toggle('scoped', on);
  rifleModel.visible = !on;
  H.scopeVisible(on);
  if (!silent) { A.zoomTick(); H.fade(true); setTimeout(() => H.fade(false), 90); }
  if (!on) { S.holding = false; S.pred = null; S.autoRange = null; S.leads = null; }
}
function toggleScope() { if (!S.cam) setScope(!S.scoped); }
function zoom(dir) {
  if (!S.scoped) return;
  const R = S.rifle;
  const nm = clamp(S.mag * (dir > 0 ? 1.12 : 1 / 1.12), R.magMin, R.magMax);
  if (nm !== S.mag) { S.mag = nm; A.zoomTick(); }
}
function zeroAdj(dir) {
  const R = S.rifle;
  const z = clamp(S.zero + dir * 50, R.zeroMin, R.zeroMax);
  if (z !== S.zero) { S.zero = z; A.turret(); }
  H.toast(`Zero ${S.zero} m`, 1.1);
}
function reload() {
  if (S.reloadT > 0 || S.ended || S.ammo === S.rifle.mag) return;
  if (S.mags <= 0) { H.toast('No magazines left', 1.5); return; }
  S.mags--; S.reloadT = S.rifle.reload; S.ammo = 0; A.reload();
}
function setNV(on) {
  S.nv = on;
  if (G) G.nv = on;
  $('nvfx').classList.toggle('on', on);
  canvas.style.filter = on ? 'grayscale(1) contrast(1.25) brightness(1.15)' : '';
  if (S.mission) renderer.toneMappingExposure = on ? 1.5 : (S.mission.env.exposure ?? 1);
  if (S.world?.sky) S.world.setNV(on);
}
function toggleNV() {
  if (!S.mission?.nightVision) { H.toast('No night vision fitted for this mission', 1.6); return; }
  setNV(!S.nv); A.nvOn();
  if (S.nv) H.hint("", 0.01);
}

function fire() {
  if (S.screen !== 'play' || S.ended || S.cam) return;
  if (S.cycleT > 0 || S.reloadT > 0) return;
  if (S.ammo <= 0) { A.dry(); H.toast(S.mags > 0 ? 'Empty. Press R to reload' : 'Out of ammunition', 1.6); return; }
  const R = S.rifle;
  S.ammo--; S.stats.shots++;
  A.shot(R.suppressed);
  applyCamera(); camera.updateMatrixWorld();
  const q = camera.quaternion;
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  const dir = f.clone().applyAxisAngle(right, B.zeroAngle(R, S.zero));
  if (recruit()) autoLead(dir);
  const rr = Math.sqrt(Math.random()) * R.disp, ra = Math.random() * Math.PI * 2;
  dir.applyAxisAngle(up, Math.cos(ra) * rr).applyAxisAngle(right, Math.sin(ra) * rr).normalize();
  const pos = camera.position.clone().addScaledVector(up, -B.SIGHT_H);
  const b = B.makeBullet(pos, dir, R);
  b.trail = makeTrail(); S.world.scene.add(b.trail);
  S.bullets.push(b);
  if (!R.suppressed) for (const a of S.actors) {
    if (!a.alive || a.kind === 'plate') continue;
    const d = a.pos.distanceTo(pos);
    schedule(d / 343, () => a.hear('shot', pos, G));
  }
  S.recoilV += R.id === 'lr' ? 0.62 : 0.46;
  S.recoilYaw = (Math.random() - 0.5) * 0.06;
  S.cycleT = R.cycle; A.bolt(0.45);
  S.hr = Math.min(150, S.hr + 4);
  H.flash(S.scoped ? 0.1 : 0.22);
  S.world.puff(pos.clone().addScaledVector(f, 1.6).addScaledVector(up, -0.35), 0xb5a68a, 3, 0.45, 1.4, 0.7, 0.2);
  S.mission.onShot?.(G);
  if (save.settings.bulletCam) maybeBulletCam(b, pos, dir);
}

// Recruit: if the diamond sits on a moving target, swing the shot ahead of him
// by the distance he will walk while the round is in the air.
function autoLead(dir) {
  const p = predictShot(S.wind, false);
  if (!p || !p.actor || !moving(p.actor) || !(isHostile(p.actor) || p.actor.kind === 'plate')) return;
  const want = p.land.clone().add(p.actor.leadOffset(p.t, new THREE.Vector3()));
  const u0 = p.land.sub(p.muzzle).normalize(), u1 = want.sub(p.muzzle).normalize();
  dir.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(u0, u1)).normalize();
}

function makeTrail() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xeeeeee, transparent: true, opacity: 0.3, depthWrite: false }));
  l.frustumCulled = false;
  return l;
}

function updateBullets(dt) {
  const tmp = new THREE.Vector3();
  for (const b of S.bullets) {
    if (b.alive) {
      b.acc += dt;
      while (b.acc >= B.SIM_DT && b.alive) {
        b.acc -= B.SIM_DT;
        B.step(b, S.wind, B.SIM_DT);
        if ((b.n = (b.n || 0) + 1) % 4 === 0) b.path.push(b.pos.x, b.pos.y, b.pos.z);
        collide(b);
        if (b.alive && (b.t > 7 || b.pos.y < -200)) { b.alive = false; b.fade = 0.2; }
      }
    }
    if (b.trail) {
      const a = b.trail.geometry.attributes.position;
      if (b.alive) {
        tmp.copy(b.vel).normalize();
        const len = Math.min(16, b.pos.distanceTo(b.origin));
        a.setXYZ(0, b.pos.x, b.pos.y, b.pos.z);
        a.setXYZ(1, b.pos.x - tmp.x * len, b.pos.y - tmp.y * len, b.pos.z - tmp.z * len);
        a.needsUpdate = true;
      } else {
        b.fade -= dt;
        b.trail.material.opacity = Math.max(0, b.fade) * 1.2;
        if (b.fade <= 0) { S.world.scene.remove(b.trail); b.trail.geometry.dispose(); b.trail.material.dispose(); b.trail = null; }
      }
    }
  }
  S.bullets = S.bullets.filter(b => b.alive || b.trail);
}

function collide(b) {
  const p0 = b.prev, p1 = b.pos;
  for (const a of S.actors) {
    if (!a.alive || a.hidden || a.kind === 'plate' || b.heard.has(a)) continue;
    if (distPointSeg(a.pos.x, a.pos.y + 1.2, a.pos.z, p0, p1) < 7) { b.heard.add(a); a.hear('crack', b.origin, G); }
  }
  let best = null;
  for (const a of S.actors) {
    const h = a.hitTest(p0, p1);
    if (h && (!best || h.t < best.t)) best = { t: h.t, part: h.part, actor: a };
  }
  const s = S.world.segSolids(p0, p1);
  if (s && (!best || s.t < best.t)) best = { t: s.t, kind: s.kind };
  const W = S.world;
  if (p1.y < W.heightAt(p1.x, p1.z)) {
    let lo = 0, hi = 1;
    const pt = new THREE.Vector3();
    for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; pt.lerpVectors(p0, p1, mid); if (pt.y < W.heightAt(pt.x, pt.z)) hi = mid; else lo = mid; }
    if (!best || hi < best.t) best = { t: hi, kind: 'ground' };
  }
  const wr = W.waterRect;
  if (wr && p0.y >= W.waterY && p1.y < W.waterY && p1.x > wr[0] && p1.x < wr[1] && p1.z > wr[2] && p1.z < wr[3]) {
    const t = (p0.y - W.waterY) / (p0.y - p1.y);
    if (!best || t < best.t) best = { t, kind: 'water' };
  }
  if (!best) return;
  const pt = p0.clone().lerp(p1, best.t);
  b.alive = false; b.fade = 0.25; b.pos.copy(pt);
  const dist = pt.distanceTo(b.origin);
  if (best.actor) hitActor(best.actor, best.part, pt, b, dist);
  else impact(pt, best.kind, b, dist);
}

function addScore(n) { S.score = Math.max(0, S.score + n); H.setScore(S.score, n > 0); }

// Points for a hit, shown big under the crosshair.
function award(a, part, dist, moving, unaware) {
  if (a.kind === 'civ' || a.kind === 'friendly') {
    addScore(-500); S.chain = 0;
    H.popup(a.kind === 'civ' ? 'CIVILIAN HIT' : 'FRIENDLY FIRE', -500, '', true);
    return;
  }
  const tags = [];
  let pts = 100, head = 'KILL';
  if (part === 'head') { pts += 100; head = 'HEADSHOT'; }
  if (a.key) { pts += 250; head = part === 'head' ? 'TARGET · HEADSHOT' : 'TARGET DOWN'; }
  if (dist >= 300) { const b = Math.round((dist - 200) / 10) * 5; pts += b; tags.push(`Long shot ${Math.round(dist)} m +${b}`); }
  else tags.push(`${Math.round(dist)} m`);
  if (moving) { pts += 75; tags.push('Moving +75'); }
  if (unaware) { pts += 50; tags.push('Unaware +50'); }
  S.chain = S.time - S.lastKillT < 6 ? S.chain + 1 : 1;
  S.lastKillT = S.time;
  if (S.chain >= 2) {
    const b = 100 * (S.chain - 1); pts += b;
    if (part === 'head') tags.unshift('Headshot +100');
    head = S.chain === 2 ? 'DOUBLE KILL' : S.chain === 3 ? 'TRIPLE KILL' : 'MULTI KILL ×' + S.chain;
    tags.push(`Chain +${b}`);
  }
  addScore(pts);
  H.popup(head, pts, tags.join('  ·  '));
  A.hitConfirm(true, part === 'head' || a.key || S.chain >= 2);
}

function hitActor(a, part, pt, b, dist) {
  S.stats.hits++;
  H.hitMark(a.kind !== 'plate');
  if (a.kind === 'plate') {
    A.impact(dist, 'steel');
    if (!a.hit) {
      const clean = S.stats.hits === S.stats.shots;
      const pts = 50 + Math.round(dist / 20) * 5 + (clean ? 50 : 0) + (a.move ? 150 : 0);
      addScore(pts);
      H.popup(a.move ? 'MOVING STEEL' : 'STEEL', pts, `${Math.round(dist)} m` + (a.move ? '  ·  Moving +150' : '') + (clean ? '  ·  Every round on target +50' : ''));
      A.hitConfirm(false, dist > 800);
    }
    S.world.puff(pt, 0xd8d0c0, 4, 0.3, 0.6, 0.6, 0.2);
    S.stats.longest = Math.max(S.stats.longest, dist);
    S.mission.onPlate?.(a, G);
    a.ring();
    return;
  }
  A.impact(dist, 'flesh');
  S.world.puff(pt, 0x5a1812, 4, 0.3, 0.7, 0.6, 0.3, 1.0);
  const moving = a.speed > 0.6, unaware = ['idle', 'patrol', 'scripted', 'walkto', 'follow'].includes(a.state) && a.kind !== 'vip' && a.role !== 'attacker';
  a.kill(b.vel.clone().normalize(), part);
  award(a, part, dist, moving, unaware);
  S.stats.kills++;
  if (part === 'head') S.stats.heads++;
  if (a.kind !== 'civ' && a.kind !== 'friendly') S.stats.longest = Math.max(S.stats.longest, dist);
  if (a.kind === 'civ') S.stats.civs++;
  afterDeath(a);
  S.mission.onKill?.(a, { part, dist }, G);
}

function afterDeath(a) {
  for (const o of S.actors) {
    if (o === a || !o.alive || o.hidden || o.kind === 'plate') continue;
    const d = o.pos.distanceTo(a.pos);
    if (o.kind === 'civ' ? d < 45 : d < 30) {
      a.seenBy = a.seenBy || new Set(); a.seenBy.add(o);
      schedule(0.4 + Math.random() * 0.9, () => o.hear('body', a.pos, G));
    }
  }
}
// Patrols that wander past a body later still notice it.
function witnessCheck(dt) {
  if ((S.witnessT -= dt) > 0) return;
  S.witnessT = 0.5;
  const dead = S.actors.filter(a => !a.alive && a.kind !== 'plate' && !a.hidden);
  if (!dead.length) return;
  for (const o of S.actors) {
    if (!o.alive || o.hidden || o.kind === 'plate' || o.kind === 'friendly') continue;
    for (const d of dead) {
      if (d.seenBy?.has(o)) continue;
      if (o.pos.distanceTo(d.pos) < 22) { d.seenBy = d.seenBy || new Set(); d.seenBy.add(o); o.hear('body', d.pos, G); }
    }
  }
}

function impact(pt, kind, b, dist) {
  const dust = S.mission.env.dust ?? (S.mission.id === 'm4' ? 0x5a5a52 : 0xa0927a);
  if (kind === 'water') S.world.puff(pt, 0xe6eef0, 6, 0.4, 0.4, 1.1, 2.4, 0.8);
  else S.world.puff(pt, kind === 'ground' ? dust : kind === 'wood' ? 0x8a6a48 : kind === 'soft' ? 0xb0a080 : 0xc0bab0, 7, 0.75, 1.3, 1.6, 0.9);
  A.impact(dist, kind === 'ground' || kind === 'soft' ? 'dirt' : kind === 'water' ? 'water' : 'hard');
  for (const a of S.actors) if (a.alive && !a.hidden && a.kind !== 'plate' && a.pos.distanceTo(pt) < 12) a.hear('impact', b.origin, G);
  spotterMiss(b, pt);
}

// Finch reads the trace and calls the miss in mils relative to the target.
function spotterMiss(b, pt) {
  const o = b.origin;
  const vi = pt.clone().sub(o).normalize();
  let best = null, bestAng = 0.01;
  const ap = new THREE.Vector3(), va = new THREE.Vector3();
  for (const a of S.actors) {
    if (!a.alive || a.hidden || a.kind === 'civ' || a.kind === 'friendly') continue;
    if (a.kind === 'plate' && a.hit) continue;
    a.aimPoint(ap);
    va.copy(ap).sub(o).normalize();
    const ang = Math.acos(clamp(vi.dot(va), -1, 1));
    if (ang < bestAng) { bestAng = ang; best = a; }
  }
  if (!best) { if (Math.random() < 0.6) H.say('FINCH', pick(['Miss. Lost the trace.', 'Impact, nowhere near anything.', 'Miss.'])); return; }
  best.aimPoint(ap);
  const td = Math.hypot(ap.x - o.x, ap.z - o.z);
  const cross = pt.clone();
  const P = b.path;
  if (Math.hypot(pt.x - o.x, pt.z - o.z) > td) {
    for (let i = 3; i < P.length; i += 3) {
      const d1 = Math.hypot(P[i] - o.x, P[i + 2] - o.z);
      if (d1 >= td) {
        const d0 = Math.hypot(P[i - 3] - o.x, P[i - 1] - o.z), f = (td - d0) / ((d1 - d0) || 1);
        cross.set(P[i - 3] + (P[i] - P[i - 3]) * f, P[i - 2] + (P[i + 1] - P[i - 2]) * f, P[i - 1] + (P[i + 2] - P[i - 1]) * f);
        break;
      }
    }
  }
  const az = v => Math.atan2(v.x - o.x, -(v.z - o.z));
  const el = v => Math.atan2(v.y - o.y, Math.hypot(v.x - o.x, v.z - o.z));
  const dx = angleDiff(az(ap), az(cross)) * 1000, dy = (el(cross) - el(ap)) * 1000;
  const r = real();
  const fmt = v => r ? (Math.max(0.5, Math.round(Math.abs(v) * 2) / 2)).toFixed(1) : Math.abs(v).toFixed(1);
  const parts = [];
  if (Math.abs(dy) >= (r ? 0.35 : 0.15)) parts.push(`${dy < 0 ? 'low' : 'high'} ${fmt(dy)}`);
  if (Math.abs(dx) >= (r ? 0.35 : 0.15)) parts.push(`${dx < 0 ? 'left' : 'right'} ${fmt(dx)}`);
  let msg = parts.length ? `Miss. ${parts.join(', ')} mil.`.replace('Miss. l', 'Miss. L').replace('Miss. h', 'Miss. H').replace('Miss. r', 'Miss. R') : 'Miss by a hair. Same hold, smoother trigger.';
  if (best.speed > 0.3 && !recruit()) {
    const lead = best.speed * B.tof(S.rifle, td) / td * 1000;
    const side = angleDiff(az(ap), az(ap.clone().add(best.vel))) > 0 ? 'right' : 'left';
    msg += best.kind === 'plate' ? ` It's moving. Hold ${lead.toFixed(1)} mil ${side} of it.` : ` He's moving. Hold ${lead.toFixed(1)} mil ${side} of him.`;
    if (!real()) msg += ' Put the diamond in the blue lead ring.';
  }
  H.say('FINCH', msg);
}

// ---------------------------------------------------------------- bullet camera
function maybeBulletCam(b, pos, dir) {
  const cands = S.actors.filter(a => a.alive && !a.hidden && (a.kind === 'enemy' || a.kind === 'vip'));
  if (!cands.length) return;
  const enemiesLeft = cands.filter(a => a.kind === 'enemy').length;
  const lucky = Math.random() < 0.5;
  const sim = { pos: pos.clone(), prev: pos.clone(), vel: dir.clone().multiplyScalar(S.rifle.v0), k: S.rifle.k, t: 0 };
  const off = new THREE.Vector3();
  for (let i = 0; i < 3500; i++) {
    B.step(sim, S.wind, B.SIM_DT);
    if (sim.pos.y < S.world.heightAt(sim.pos.x, sim.pos.z)) return;
    if (i % 2 === 0 && S.world.segSolids(sim.prev, sim.pos)) return;
    for (const a of cands) {
      off.copy(a.vel).multiplyScalar(sim.t);
      const h = a.hitTest(sim.prev, sim.pos, off);
      if (h) {
        const d = sim.pos.distanceTo(pos);
        const last = a.kind === 'enemy' && enemiesLeft === 1;
        if (d < 200 || !(a.key || h.part === 'head' || last || (d >= 450 && lucky))) return;
        S.cam = { b, target: a, flight: sim.t, hold: 0, lastPos: new THREE.Vector3(), lastLook: new THREE.Vector3() };
        A.slowmo();
        H.letterbox(true); H.scopeVisible(false); rifleModel.visible = false; bulletMesh.visible = true;
        document.getElementById('hud').classList.add('cine');
        return;
      }
    }
  }
}
function camTimeScale(rdt) {
  const c = S.cam, b = c.b;
  if (!b.alive) { c.hold += rdt; if (c.hold > 2.6) exitCam(); return 0.3; }
  const tgt = c.target.aimPoint(new THREE.Vector3());
  const rem = b.pos.distanceTo(tgt);
  if (b.t < 0.05) return 0.07;
  if (rem < 25) return 0.03;
  return clamp(c.flight / 1.4, 0.25, 1.4);
}
function applyCamCamera(rdt) {
  const c = S.cam, b = c.b;
  if (b.alive) {
    const vd = b.vel.clone().normalize();
    const rgt = new THREE.Vector3().crossVectors(vd, UP).normalize();
    camera.position.copy(b.pos).addScaledVector(vd, -0.75).addScaledVector(rgt, 0.1).addScaledVector(UP, 0.06);
    c.lastLook.copy(b.pos).addScaledVector(vd, 12);
    camera.lookAt(c.lastLook);
    c.lastPos.copy(camera.position);
    bulletMesh.position.copy(b.pos);
    bulletMesh.lookAt(b.pos.clone().sub(vd));
  } else {
    // after impact: drift round the target in slow motion
    if (!c.orbit) {
      const ctr = c.target.aimPoint(new THREE.Vector3()), off = c.lastPos.clone().sub(ctr);
      c.orbit = { ctr, a: Math.atan2(off.x, off.z), r: Math.max(1, Math.hypot(off.x, off.z)), y: off.y };
    }
    const o = c.orbit;
    o.a += rdt * 0.45; o.r = lerp(o.r, 4.2, Math.min(1, rdt * 1.4)); o.y = lerp(o.y, 0.6, Math.min(1, rdt * 1.4));
    camera.position.set(o.ctr.x + Math.sin(o.a) * o.r, o.ctr.y + o.y, o.ctr.z + Math.cos(o.a) * o.r);
    const gy = S.world.heightAt(camera.position.x, camera.position.z) + 0.4;
    if (camera.position.y < gy) camera.position.y = gy;
    c.lastLook.lerp(o.ctr.clone().setY(o.ctr.y - 0.5), 0.12);
    camera.lookAt(c.lastLook);
    bulletMesh.visible = false;
  }
  camera.fov = 38; camera.updateProjectionMatrix();
}
function exitCam() {
  if (!S.cam) return;
  S.cam = null;
  H.letterbox(false); bulletMesh.visible = false;
  document.getElementById('hud').classList.remove('cine');
  H.scopeVisible(S.scoped && S.screen === 'play'); rifleModel.visible = !S.scoped;
}

// ---------------------------------------------------------------- shooter body
function updateShooter(dt) {
  const r = real();
  const wantHold = (S.breathKey || S.touchBreath) && S.scoped;
  if (wantHold && !S.holding && S.breath > 0.2 && S.gasp <= 0) { S.holding = true; S.holdT = 0; }
  if (!wantHold) S.holding = false;
  let amp = 0.00105 * (r ? 1.35 : recruit() ? 0.7 : 1) * Math.pow(S.hr / 70, 1.5);
  if (S.holding) {
    S.holdT += dt; S.breath -= dt / 8;
    amp *= S.holdT < 0.7 ? lerp(1, 0.13, S.holdT / 0.7) : S.holdT < 5 ? 0.13 : lerp(0.13, 1.6, clamp((S.holdT - 5) / 3, 0, 1));
    if ((S.hbT -= dt) <= 0) { A.heartbeat(S.hr); S.hbT = 60 / S.hr; }
    if (S.breath <= 0) { S.breath = 0; S.holding = false; S.gasp = 2.5; H.toast('Out of breath', 1.4); }
  } else S.breath = Math.min(1, S.breath + dt / (S.gasp > 0 ? 10 : 4.5));
  if (S.gasp > 0) { S.gasp -= dt; amp *= 1.9; S.hr = Math.min(150, S.hr + dt * 3); }
  S.hr += (70 - S.hr) * dt * 0.05;
  const t = (S.swayT += dt);
  const bx = Math.sin(t * 0.61) * 0.85 + Math.sin(t * 1.73 + 1.3) * 0.35 + Math.sin(t * 7.3) * 0.05;
  let by = Math.sin(t * 1.22 + 0.4) * 0.5 + Math.sin(t * 0.37) * 0.4 + Math.sin(t * 8.1 + 2) * 0.05;
  if (!S.holding) by += Math.sin(t * Math.PI * 2 / 4.2) * 0.9;
  const k = Math.min(1, dt * 6);
  S.sway.x += (bx * amp - S.sway.x) * k;
  S.sway.y += (by * amp - S.sway.y) * k;
  S.recoilV += (-70 * S.recoil - 13 * S.recoilV) * dt;
  S.recoil += S.recoilV * dt;
  if (S.cycleT > 0) S.cycleT -= dt;
  if (S.reloadT > 0) { S.reloadT -= dt; if (S.reloadT <= 0) S.ammo = S.rifle.mag; }
}

// Enemies who are alert and have time to find you shoot back.
function updateCombat(dt) {
  if (!S.mission.shootBack || S.ended) return;
  // off Realistic, wounds settle if you go a few seconds without being hit
  if (!real() && S.health < 100 && S.health > 0 && S.time - (S.lastHurt ?? -99) > 6) S.health = Math.min(100, S.health + dt * 5);
  for (const a of S.actors) {
    if (!a.alive || a.kind !== 'enemy' || a.state !== 'alert' || !a.aiming || !a.shootBack) continue;
    a.fireT = (a.fireT ?? 1.5 + Math.random() * 2) - dt;
    if (a.fireT > 0) continue;
    a.fireT = 2.4 + Math.random() * 2.8;
    a.shots = (a.shots || 0) + 1;
    muzzleFlash(a);
    const d = a.pos.distanceTo(S.eye);
    A.distantShot(d);
    const located = a.alertT > 9;
    const p = located ? Math.min(0.3, 0.03 + 0.035 * a.shots) : 0.01;
    schedule(d / 760, () => {
      if (S.ended || !a.alive) return;
      if (Math.random() < p * (recruit() ? 0.7 : 1)) {
        const dmg = (18 + Math.random() * 14) * (recruit() ? 0.6 : real() ? 1 : 0.85);
        S.health -= dmg; S.stats.hitsTaken++; S.lastHurt = S.time;
        H.damage(); A.crack(); S.hr = Math.min(160, S.hr + 22); S.recoilV += 0.5;
        if (S.health <= 0) G.fail('Wren was hit. Finch drags you off the ridge, and the checkpoint stays in Black Ridge hands.', 2);
        else H.say('FINCH', S.health < 45 ? 'You\'re bleeding badly, Wren! Finish this!' : 'You\'re hit! Stay down, keep shooting!');
      } else if (located || Math.random() < 0.4) {
        A.crack();
        const off = new THREE.Vector3((Math.random() - 0.5) * 8, 0, -3 - Math.random() * 10).applyAxisAngle(UP, S.yaw);
        const pp = S.eye.clone().add(off); pp.y = S.world.heightAt(pp.x, pp.z);
        S.world.puff(pp, 0xa0927a, 5, 0.5, 1, 1.2, 0.8);
        if (!G.flags.incoming) { G.flags.incoming = 1; H.say('FINCH', 'Incoming! They\'ve got our general direction.'); }
      }
    });
  }
}

// ---------------------------------------------------------------- ranging
// First thing a ray from o along d meets: { d: distance, actor } or null.
const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _pt = new THREE.Vector3();
function rangeAlong(o, d, max = 3200) {
  for (let s = 3; s < max; s += 3) {
    _p0.copy(o).addScaledVector(d, s - 3); _p1.copy(o).addScaledVector(d, s);
    let t = null, actor = null;
    if (_p1.y < S.world.heightAt(_p1.x, _p1.z)) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; _pt.lerpVectors(_p0, _p1, m); if (_pt.y < S.world.heightAt(_pt.x, _pt.z)) hi = m; else lo = m; }
      t = hi;
    }
    const sh = S.world.segSolids(_p0, _p1); if (sh && (t === null || sh.t < t)) t = sh.t;
    for (const a of S.actors) { const h = a.hitTest(_p0, _p1); if (h && (t === null || h.t < t)) { t = h.t; actor = a; } }
    if (t !== null) return { d: s - 3 + 3 * t, actor };
  }
  return null;
}
function boreDir(out) {
  const q = camera.quaternion;
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  return out.set(0, 0, -1).applyQuaternion(q).applyAxisAngle(right, B.zeroAngle(S.rifle, S.zero));
}

// On Recruit and Marksman the scope shows where the round will land: the
// bullet's real path (drop always, wind too on Recruit) traced to the first
// thing it would strike. A walking man covers a metre or more while the round
// is in the air, so moving targets need care:
//  - Recruit leads for you: put the diamond on him and the shot is steered to
//    where he will be.
//  - Marksman shows a lead ring ahead of each moving target. The diamond turns
//    red only when the round will meet him there.
const _off = new THREE.Vector3();
function isHostile(a) { return a && a.alive && (a.kind === 'enemy' || a.kind === 'vip' || (a.kind === 'plate' && !a.hit)); }
function moving(a) { return !!a.vel && (a.speed > 0.05 || !!a.move); }
function traceSeg(p0, p1, tB, lead) {
  let best = null;
  for (const a of S.actors) {
    const h = a.hitTest(p0, p1);
    if (h && (!best || h.t < best.t)) best = { t: h.t, actor: a, fut: false };
    if (lead && moving(a)) {
      const hf = a.hitTest(p0, p1, a.leadOffset(tB, _off));
      if (hf && (!best || hf.t <= best.t)) best = { t: hf.t, actor: a, fut: true };
    }
  }
  const sh = S.world.segSolids(p0, p1); if (sh && (!best || sh.t < best.t)) best = { t: sh.t };
  const W = S.world;
  if (p1.y < W.heightAt(p1.x, p1.z)) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; _pt.lerpVectors(p0, p1, m); if (_pt.y < W.heightAt(_pt.x, _pt.z)) hi = m; else lo = m; }
    if (!best || hi < best.t) best = { t: hi };
  }
  const wr = W.waterRect;
  if (wr && p0.y >= W.waterY && p1.y < W.waterY && p1.x > wr[0] && p1.x < wr[1] && p1.z > wr[2] && p1.z < wr[3]) {
    const t = (p0.y - W.waterY) / (p0.y - p1.y); if (!best || t < best.t) best = { t };
  }
  return best;
}
// Fly a copy of the round from the bore as the rifle points now.
function predictShot(wind, lead) {
  applyCamera(); camera.updateMatrixWorld();
  const q = camera.quaternion, o = camera.position;
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  const sim = { pos: o.clone().addScaledVector(up, -B.SIGHT_H), prev: new THREE.Vector3(), vel: boreDir(new THREE.Vector3()).multiplyScalar(S.rifle.v0), k: S.rifle.k, t: 0 };
  const from = sim.pos.clone(), muzzle = sim.pos.clone();
  for (let i = 1; i <= 2400; i++) {
    B.step(sim, wind, B.SIM_DT);
    if (i % 4 && i !== 2400) continue;
    const h = traceSeg(from, sim.pos, sim.t, lead);
    if (h) {
      const t0 = sim.t - B.SIM_DT * 4;
      return { land: from.clone().lerp(sim.pos, h.t), actor: h.actor || null, fut: !!h.fut, t: t0 + (sim.t - t0) * h.t, muzzle };
    }
    from.copy(sim.pos);
  }
  return null;
}
function updatePredict(dt) {
  if (!S.scoped || S.cam || real() || S.screen !== 'play') { S.pred = null; S.autoRange = null; S.leads = null; return; }
  updateLeads();
  if ((S.predT -= dt) > 0) return;
  S.predT = 0.1;
  const rec = recruit();
  const p = predictShot(rec ? S.wind : { x: 0, z: 0 }, !rec);
  if (!p) { S.pred = null; S.autoRange = null; return; }
  const o = camera.position, q = camera.quaternion;
  S.autoRange = p.land.distanceTo(o);
  const loc = p.land.clone().sub(o).applyQuaternion(q.clone().invert());
  const a = p.actor;
  // a moving target only counts on Marksman when the round meets him where he will be
  const onTarget = isHostile(a) && (rec || p.fut || !moving(a));
  S.pred = { ax: Math.atan2(loc.x, -loc.z), ay: Math.atan2(loc.y, -loc.z), onTarget, auto: rec && onTarget && moving(a) };
}
// Marksman: a ring where each moving target will be when a round sent now arrives.
function updateLeads() {
  if (recruit()) { S.leads = null; return; }
  const o = camera.position, qi = camera.quaternion.clone().invert(), list = [];
  const ap = new THREE.Vector3(), fp = new THREE.Vector3();
  for (const a of S.actors) {
    if (!isHostile(a) || a.hidden || !moving(a) || (a.speed < 0.3 && !a.move)) continue;
    a.aimPoint(ap);
    const d = ap.distanceTo(o);
    if (d < 60) continue;
    a.leadOffset(B.tof(S.rifle, d), fp).add(ap);
    const l0 = ap.sub(o).applyQuaternion(qi), l1 = fp.sub(o).applyQuaternion(qi);
    if (l0.z > 0) continue;
    list.push({ bx: Math.atan2(l0.x, -l0.z), by: Math.atan2(l0.y, -l0.z), ax: Math.atan2(l1.x, -l1.z), ay: Math.atan2(l1.y, -l1.z), r: Math.atan2(0.3, d) });
  }
  S.leads = list;
}

// Finch's markers over everyone he has called out.
const _mv = new THREE.Vector3();
function updateMarks() {
  if (S.screen !== 'play' || S.cam || real() || !S.mission) { if (S.marksOn) { H.drawMarks(null); S.marksOn = false; } return; }
  S.marksOn = true;
  const w = window.innerWidth, h = window.innerHeight, list = [];
  for (const a of S.actors) {
    if (!a.alive || a.hidden || a.kind === 'civ') continue;
    if (a.kind === 'plate') { if (a.hit) continue; _mv.copy(a.center); _mv.y += a.r + 0.35; }
    else _mv.set(a.pos.x, a.pos.y + (a.pose === 'stand' ? 2.0 : 1.6), a.pos.z);
    const d = _mv.distanceTo(S.eye);
    _mv.project(camera);
    if (_mv.z > 1 || Math.abs(_mv.x) > 1.05 || Math.abs(_mv.y) > 1.05) continue;
    const st = a.state === 'alert' || a.engaging || (a.state === 'flee' && a.kind === 'vip') ? 'alert' : a.state === 'suspicious' ? 'suspicious' : '';
    let label = '';
    if (a.kind === 'vip') label = a.name || 'Target';
    else if (a.kind === 'plate') label = S.scoped ? `${Math.round(d)} m` : '';
    else if (S.scoped && a.kind === 'enemy') label = `${Math.round(d)} m`;
    list.push({ x: (_mv.x + 1) / 2 * w, y: (1 - _mv.y) / 2 * h, kind: a.kind, label, state: a.kind === 'friendly' ? '' : st });
  }
  H.drawMarks(list);
}

// ---------------------------------------------------------------- spotter calls
function laser() {
  if (S.screen !== 'play') return;
  applyCamera(); camera.updateMatrixWorld();
  const hit = rangeAlong(camera.position.clone(), new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion));
  const res = hit ? hit.d : null;
  S.range = res; A.laser();
  H.toast(res ? `Range ${Math.round(res)} m` : 'No return', 1.6);
}
function windCall() {
  const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw); // view direction
  const cross = S.wind.x * -fz + S.wind.z * fx;      // + = blowing left to right
  const head = -(S.wind.x * fx + S.wind.z * fz);     // + = blowing toward you
  const r = real();
  const spd = r ? Math.max(1, Math.round(S.windSpeed + (Math.random() - 0.5) * 1.6)) : Math.round(S.windSpeed * 2) / 2;
  const frac = Math.abs(cross) / Math.max(0.01, S.windSpeed);
  const value = frac > 0.8 ? 'full value' : frac > 0.4 ? 'about half value' : 'barely any crosswind';
  const from = Math.abs(cross) > Math.abs(head) ? (cross > 0 ? 'left to right' : 'right to left') : head > 0 ? 'in our faces' : 'at our backs';
  const txt = `Wind ${from}, ${r ? 'call it ' : ''}${spd} metres a second, ${value}.`;
  S.lastCall = `${from}, ~${spd} m/s`;
  H.say('FINCH', txt);
}

// ---------------------------------------------------------------- HUD per frame
function updateHud(dt) {
  if ((S.hudT -= dt) > 0) return;
  S.hudT = 0.1;
  const rel = (S.windDir + S.yaw) * 180 / Math.PI;
  H.setWind(rel, S.windSpeed, !real(), S.lastCall || 'V: ask Finch');
  H.setCompass(-S.yaw * 180 / Math.PI);
  const st = S.reloadT > 0 ? 'Reloading…' : S.cycleT > 0 ? 'Cycling bolt' : S.ammo === 0 ? (S.mags > 0 ? 'Empty · press R' : 'Out of ammo') : S.holding ? 'Holding breath' : S.gasp > 0 ? 'Catching breath' : '';
  H.setRifle({ name: S.rifle.short, ammo: S.ammo, mag: S.rifle.mag, reserve: S.mags, zero: S.zero, zoom: S.scoped ? S.mag.toFixed(1) + '×' : '1×', range: S.autoRange ? Math.round(S.autoRange) + ' m' : S.range ? Math.round(S.range) + ' m' : '—', state: st });
  H.setVitals(S.hr, S.breath, S.health);
}

// ---------------------------------------------------------------- loop
// Drop the render resolution on slow machines so aiming stays smooth.
const perf = { t0: 0, frames: 0, ratio: Math.min(window.devicePixelRatio || 1, 1.75) };
function adaptResolution(now) {
  if (!perf.t0) { perf.t0 = now; perf.frames = 0; return; }
  perf.frames++;
  const el = now - perf.t0;
  if (el < 2500) return;
  const fps = perf.frames * 1000 / el;
  perf.t0 = now; perf.frames = 0;
  if (document.hidden || S.screen !== 'play') return;
  let r = perf.ratio;
  if (fps < 40 && r > 0.6) r = Math.max(0.6, r - 0.2);
  else if (fps > 58 && r < Math.min(window.devicePixelRatio || 1, 1.75) - 0.01) r = Math.min(Math.min(window.devicePixelRatio || 1, 1.75), r + 0.1);
  if (r !== perf.ratio) { perf.ratio = r; renderer.setPixelRatio(r); resize(); }
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const rdt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!S.world) return;
  if (S.screen === 'play') {
    const ts = S.cam ? camTimeScale(rdt) : 1;
    const dt = rdt * ts;
    S.time += dt;
    updateWind(S.time);
    updateShooter(rdt);
    updatePredict(rdt);
    if (S.timer !== null && !S.ended) {
      S.timer -= dt; H.setTimer(S.timer);
      if (S.timer <= 0) { S.timer = null; S.mission.onTimeout?.(G); }
    }
    runSchedule();
    for (const a of S.actors) a.update(dt, G);
    witnessCheck(dt);
    S.mission.update?.(dt, G);
    updateCombat(dt);
    updateBullets(dt);
    S.world.update(dt, S.wind, camera);
    H.update(rdt);
    updateHud(rdt);
    A.updateAmbience(S.windSpeed);
    if (!S.ended && S.ammo === 0 && S.mags === 0 && S.reloadT <= 0 && !S.bullets.length && !S.cam) {
      G.fail('Out of ammunition. Finch: "That\'s the last box, Wren."', 3);
    }
    if (S.ended) { S.endIn -= rdt; if (S.endIn <= 0) showResult(); }
  } else if (S.screen !== 'pause') {
    // menu backdrop: a slow look across the valley
    S.menuT += rdt;
    S.world.update(rdt, S.wind, camera);
    camera.position.copy(S.eye);
    camera.rotation.set(-0.03 + Math.sin(S.menuT * 0.05) * 0.01, 0.12 + Math.sin(S.menuT * 0.04) * 0.1, 0, 'YXZ');
    camera.fov = 34; camera.updateProjectionMatrix();
    rifleModel.visible = false;
  }
  if (S.screen === 'play' || S.screen === 'pause') {
    if (S.cam) applyCamCamera(rdt); else applyCamera();
  }
  renderer.render(S.world.scene, camera);
  updateMarks();
  adaptResolution(now);
  if (S.scoped && S.screen === 'play' && !S.cam) {
    H.drawScope({ fov: THREE.MathUtils.degToRad(camera.fov), mag: S.mag, nv: S.nv, lit: !!S.mission?.nightVision && !S.nv, rangeTxt: S.autoRange ? `${Math.round(S.autoRange)} m` : S.range ? `${Math.round(S.range)} m` : '', pred: S.pred, leads: S.leads });
  }
}

// ---------------------------------------------------------------- input
const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
if (isTouch) document.body.classList.add('touch');
let drag = null;
let locked = false;
function requestLock() {
  if (isTouch || S.noLock) return;
  try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { S.noLock = true; }); } catch (e) { S.noLock = true; }
}
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked) { S.lockedOnce = true; H.hint('', 0.01); }
  else if (S.screen === 'play' && S.lockedOnce && !S.ended) pause();
});
document.addEventListener('pointerlockerror', () => { S.noLock = true; H.hint('Drag to look around · click to fire · right-click to scope', 6); });
function look(dx, dy) {
  const k = 0.0021 * save.settings.sens * (S.scoped ? (SCOPE_BASE / S.mag) / BASE_FOV : 1);
  S.yaw -= dx * k;
  S.pitch -= dy * k * (save.settings.invert ? -1 : 1);
  S.pitch = clamp(S.pitch, -1.1, 0.8);
}
canvas.addEventListener('click', () => { if (S.screen === 'play' && !locked) requestLock(); });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  if (S.screen !== 'play') return;
  A.initAudio();
  if (e.pointerType === 'mouse') {
    if (e.button === 2) { toggleScope(); e.preventDefault(); return; }
    if (e.button !== 0) return;
    if (S.cam) { exitCam(); return; }
    if (locked) { fire(); return; }
  }
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, mouse: e.pointerType === 'mouse' };
});
window.addEventListener('pointermove', e => {
  if (S.screen !== 'play') return;
  if (locked) { look(e.movementX, e.movementY); return; }
  if (drag && e.pointerId === drag.id) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    look(dx * (drag.mouse ? 1 : 1.4), dy * (drag.mouse ? 1 : 1.4));
  }
});
window.addEventListener('pointerup', e => {
  if (drag && e.pointerId === drag.id) {
    if (drag.mouse && drag.moved < 5 && S.noLock) fire();
    drag = null;
  }
});
canvas.addEventListener('wheel', e => { if (S.screen === 'play') { zoom(e.deltaY < 0 ? 1 : -1); e.preventDefault(); } }, { passive: false });

window.addEventListener('keydown', e => {
  if (S.screen === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) { resume(); return; }
  if (S.screen !== 'play') return;
  if (['ArrowUp', 'ArrowDown', 'Space', 'PageUp', 'PageDown', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.code === 'Enter' || e.code === 'Tab' || e.code === 'NumpadEnter') { H.skipRadio(); return; }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'Space') { S.breathKey = true; return; }
  if (e.repeat) return;
  A.initAudio();
  switch (e.code) {
    case 'KeyE': toggleScope(); break;
    case 'KeyR': reload(); break;
    case 'KeyF': laser(); break;
    case 'KeyV': windCall(); break;
    case 'KeyN': toggleNV(); break;
    case 'ArrowUp': case 'PageUp': zeroAdj(1); break;
    case 'ArrowDown': case 'PageDown': zeroAdj(-1); break;
    case 'Equal': case 'NumpadAdd': zoom(1); break;
    case 'Minus': case 'NumpadSubtract': zoom(-1); break;
    case 'Escape': case 'KeyP': pause(); break;
  }
});
window.addEventListener('keyup', e => { if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'Space') S.breathKey = false; });
window.addEventListener('blur', () => { S.breathKey = false; });

for (const btn of document.querySelectorAll('#touch button')) {
  const t = btn.dataset.t;
  btn.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation(); A.initAudio();
    ({
      fire: () => (S.cam ? exitCam() : fire()), scope: toggleScope, zoomin: () => zoom(1), zoomout: () => zoom(-1), zeroup: () => zeroAdj(1), zerodn: () => zeroAdj(-1),
      range: laser, reload, nv: toggleNV, pause, breath: () => { S.touchBreath = true; }
    })[t]?.();
  });
  if (t === 'breath') for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) btn.addEventListener(ev, () => { S.touchBreath = false; });
}

// ---------------------------------------------------------------- screens
const SCREENS = ['loading', 'title', 'story', 'missions', 'settings', 'controls', 'briefing', 'pause', 'result', 'ending'];
function show(id) { for (const s of SCREENS) $(s).classList.toggle('show', s === id); }
let backTo = 'title';

function pause() {
  if (S.screen !== 'play' || S.ended) return;
  S.screen = 'pause'; S.breathKey = false;
  if (document.pointerLockElement) document.exitPointerLock();
  const left = S.objectives.filter(o => !o.done && !o.optional && !o.hidden).map(o => o.text);
  $('pauseObj').textContent = left.length ? 'Objective: ' + left.join(' · ') : '';
  show('pause');
}
function resume() { show(null); S.screen = 'play'; requestLock(); }
function toTitle() {
  if (document.pointerLockElement) document.exitPointerLock();
  H.show(false); H.clearRadio(); A.stopAmbience(); exitCam();
  buildMenuWorld();
  S.screen = 'title';
  refreshTitle();
  show('title');
}
function refreshTitle() {
  const c = $('btnContinue');
  c.textContent = save.unlocked > 1 ? `Continue: ${MISSIONS[save.unlocked - 1].code} ${MISSIONS[save.unlocked - 1].title}` : 'Start campaign';
}
function showStory(card, next) {
  $('storyKicker').textContent = card.kicker; $('storyTitle').textContent = card.title;
  $('storyBody').innerHTML = card.body.map(p => `<p>${esc(p)}</p>`).join('');
  $('storyNext').onclick = next;
  show('story'); S.screen = 'story';
}

function drawMap(m) {
  const c = $('bMap'), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = 360, Hh = 260;
  c.width = W * dpr; c.height = Hh * dpr;
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#121815'; g.fillRect(0, 0, W, Hh);
  const M = m.map, ox = W / 2, oy = Hh - 18, sc = (Hh - 40) / M.range;
  const X = x => ox + x * sc, Y = z => oy + z * sc;
  g.strokeStyle = 'rgba(235,230,218,.12)'; g.fillStyle = 'rgba(235,230,218,.45)'; g.font = '11px Barlow, sans-serif'; g.lineWidth = 1;
  const step = M.range > 1200 ? 500 : M.range > 700 ? 250 : 200;
  for (let r = step; r <= M.range; r += step) { g.beginPath(); g.arc(ox, oy, r * sc, Math.PI * 1.08, Math.PI * 1.92); g.stroke(); g.fillText(r + ' m', ox + 4, oy - r * sc + 12); }
  g.strokeStyle = 'rgba(235,230,218,.3)'; g.lineWidth = 3;
  for (const road of M.roads || []) { g.beginPath(); road.forEach(([x, z], i) => i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.stroke(); }
  g.fillStyle = 'rgba(235,230,218,.22)';
  for (const [x, z, w, d] of M.boxes || []) g.fillRect(X(x) - w * sc / 2, Y(z) - d * sc / 2, Math.max(2, w * sc), Math.max(2, d * sc));
  for (const [x, z] of M.flags || []) { g.fillStyle = '#e0512f'; g.fillRect(X(x), Y(z) - 7, 6, 4); g.fillRect(X(x), Y(z) - 7, 1, 8); }
  for (const [x, z, k, label] of M.marks || []) {
    const px = X(x), py = Y(z);
    if (k === 'e') { g.fillStyle = '#e0512f'; g.beginPath(); g.moveTo(px, py - 5); g.lineTo(px + 5, py); g.lineTo(px, py + 5); g.lineTo(px - 5, py); g.fill(); }
    else if (k === 't') { g.strokeStyle = '#ebe6da'; g.lineWidth = 2; g.beginPath(); g.arc(px, py, 4, 0, 7); g.stroke(); }
    else if (k === 'x') { g.strokeStyle = '#ffcf5a'; g.lineWidth = 2; g.beginPath(); g.moveTo(px - 5, py - 5); g.lineTo(px + 5, py + 5); g.moveTo(px + 5, py - 5); g.lineTo(px - 5, py + 5); g.stroke(); }
    else if (k === 'f') { g.fillStyle = '#7fb0ff'; g.beginPath(); g.arc(px, py, 5, 0, 7); g.fill(); }
    else { g.fillStyle = 'rgba(235,230,218,.5)'; g.fillRect(px - 3, py - 3, 6, 6); }
    if (label) { g.fillStyle = '#ebe6da'; g.fillText(label, px + 8, py + 4); }
  }
  g.fillStyle = '#9fce7a'; g.beginPath(); g.moveTo(ox, oy - 8); g.lineTo(ox + 6, oy + 5); g.lineTo(ox - 6, oy + 5); g.fill();
  g.fillStyle = '#ebe6da'; g.fillText('Wren & Finch', ox + 10, oy + 4);
  g.fillText('N ↑', W - 30, 16);
}

function showBriefing(i) {
  const m = MISSIONS[i]; S.mi = i; S.screen = 'briefing';
  $('bCode').textContent = `Mission ${m.code} of 05`;
  $('bTitle').textContent = m.title;
  $('bPlace').textContent = `${m.place} · ${m.time}`;
  $('bText').innerHTML = m.briefing.map(p => p.startsWith('<p') ? p : `<p>${p}</p>`).join('');
  $('bObj').innerHTML = m.objectives.filter(o => !o.hidden).map(o => `<li class="${o.optional ? 'opt' : ''}">${esc(o.text)}</li>`).join('');
  const R = B.RIFLES[m.rifle];
  const dope = [200, 400, 600, 800, 1000, 1200, 1400].filter(r => r <= R.zeroMax).map(r => `${r} m: ${B.solution(R, 100, r).mil.toFixed(1)}`).join(' · ');
  $('bRifle').textContent = `${R.name}. ${R.desc} Starts zeroed at ${!real() && m.assistZero ? m.assistZero : m.zero} m. Drop below a 100 m zero, in mils: ${dope}.`;
  $('bCond').textContent = m.conditions;
  drawMap(m);
  show('briefing');
}

function renderMissionList() {
  const ol = $('missionList');
  ol.innerHTML = MISSIONS.map((m, i) => {
    const locked = i >= save.unlocked;
    const best = save.best[m.id];
    return `<li class="${locked ? 'locked' : ''}"><span class="num">${m.code}</span><div><b>${esc(m.title)}</b><small>${esc(m.place)}${best ? ' · ' + '★'.repeat(best.stars) + (best.score ? ' · best ' + best.score.toLocaleString('en') : '') : ''}</small></div><button data-i="${i}" ${locked ? 'disabled' : ''}>${locked ? 'Locked' : 'Brief'}</button></li>`;
  }).join('');
  for (const b of ol.querySelectorAll('button[data-i]')) b.onclick = () => showBriefing(+b.dataset.i);
}

function bindUI() {
  $('btnContinue').onclick = () => { A.initAudio(); if (save.unlocked > 1) showBriefing(save.unlocked - 1); else showStory(PROLOGUE, () => showBriefing(0)); };
  $('btnNew').onclick = () => { A.initAudio(); showStory(PROLOGUE, () => showBriefing(0)); };
  $('btnMissions').onclick = () => { renderMissionList(); show('missions'); };
  $('btnSettings').onclick = () => { backTo = 'title'; show('settings'); };
  $('btnControls').onclick = () => { backTo = 'title'; show('controls'); };
  for (const b of document.querySelectorAll('.back')) b.onclick = () => { show(backTo); if (backTo === 'title') refreshTitle(); };
  $('bBack').onclick = () => { show('title'); S.screen = 'title'; };
  $('bDeploy').onclick = () => startMission(S.mi);
  $('pResume').onclick = resume;
  $('pRestart').onclick = () => { show(null); startMission(S.mi); };
  $('pControls').onclick = () => { backTo = 'pause'; show('controls'); };
  $('pSettings').onclick = () => { backTo = 'pause'; show('settings'); };
  $('pQuit').onclick = toTitle;
  $('rMenu').onclick = toTitle;
  $('rRetry').onclick = () => startMission(S.mi);
  $('rNext').onclick = () => { if (S.mission.final) showEnding(); else showBriefing(S.mi + 1); };
  $('eMenu').onclick = toTitle;
  const st = save.settings;
  $('setDiff').value = st.difficulty; $('setSens').value = st.sens; $('sensOut').textContent = (+st.sens).toFixed(1);
  $('setVol').value = Math.round(st.vol * 100); $('volOut').textContent = Math.round(st.vol * 100);
  $('setCam').checked = st.bulletCam; $('setInv').checked = st.invert; $('setVoice').checked = st.voice;
  $('setDiff').onchange = e => { st.difficulty = e.target.value; $('bDiff').value = st.difficulty; persist(); };
  $('bDiff').value = st.difficulty;
  $('bDiff').onchange = e => { st.difficulty = e.target.value; $('setDiff').value = st.difficulty; persist(); };
  $('setSens').oninput = e => { st.sens = +e.target.value; $('sensOut').textContent = st.sens.toFixed(1); persist(); };
  $('setVol').oninput = e => { st.vol = +e.target.value / 100; $('volOut').textContent = e.target.value; A.setVolume(st.vol); persist(); };
  $('setCam').onchange = e => { st.bulletCam = e.target.checked; persist(); };
  $('setInv').onchange = e => { st.invert = e.target.checked; persist(); };
  $('setVoice').onchange = e => { st.voice = e.target.checked; H.radioConfig(A.radioBeep, st.voice); persist(); };
  H.radioConfig(A.radioBeep, st.voice);
  A.setVolume(st.vol);
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  H.resize();
}
window.addEventListener('resize', resize);

function start(data) {
  if (data?.save) loadSave(data.save);
  try {
    resize();
    bindUI();
    buildMenuWorld();
    refreshTitle();
    S.screen = 'title';
    show('title');
    requestAnimationFrame(frame);
  } catch (e) {
    console.error(e);
    $('loadmsg').textContent = 'Long Shadow could not start: ' + e.message;
  }
}
window.claude?.hot?.snapshot?.(() => ({ save }));
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});

// Exposed for automated testing and the curious.
window.LongShadow = { S, MISSIONS, startMission, fire, laser, setScope, zeroAdj, windCall, get G() { return G; }, camera, B, radioLog: H.radioLog };
