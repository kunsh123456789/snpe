// Point-mass external ballistics: gravity plus quadratic air drag computed
// against the air (so wind drift falls out of the physics naturally).
import * as THREE from 'three';

export const G = 9.81;
export const SIM_DT = 1 / 500;      // fixed integration step (s)
export const SIGHT_H = 0.065;       // scope axis sits 6.5 cm above the bore

// k = 0.5 * rho * Cd * A / m  (1/m). Tuned so velocity decay matches
// real-world loads: .308 175 gr halves its speed around 900 m, .338 LM keeps
// supersonic past 1,400 m.
export const RIFLES = {
  r7: {
    id: 'r7', name: 'R7 Marksman .308', short: 'R7 .308', v0: 820, k: 7.6e-4, mag: 5, mags: 6,
    cycle: 1.15, reload: 3.0, disp: 0.00015, suppressed: false, zeroMin: 100, zeroMax: 1000, magMin: 4, magMax: 18,
    desc: '.308 Winchester, 175 gr match, 820 m/s, 5-round magazine. Supersonic to about 900 m.'
  },
  r7s: {
    id: 'r7s', name: 'R7-S Suppressed .308', short: 'R7-S .308', v0: 800, k: 7.6e-4, mag: 5, mags: 5,
    cycle: 1.15, reload: 3.0, disp: 0.00017, suppressed: true, zeroMin: 100, zeroMax: 1000, magMin: 4, magMax: 18,
    desc: '.308 Winchester with a sound suppressor, 800 m/s. The muzzle blast is muffled, but the supersonic crack of the bullet still carries along its path.'
  },
  lr: {
    id: 'lr', name: 'LR-338 Long Range', short: 'LR-338', v0: 900, k: 4.4e-4, mag: 5, mags: 3,
    cycle: 1.3, reload: 3.4, disp: 0.00011, suppressed: false, zeroMin: 100, zeroMax: 1600, magMin: 5, magMax: 30,
    desc: '.338 Lapua Magnum, 250 gr, 900 m/s, 5-round magazine. Built for shots past a kilometre.'
  }
};

export function makeBullet(pos, dir, rifle) {
  return {
    pos: pos.clone(), prev: pos.clone(), origin: pos.clone(),
    vel: dir.clone().multiplyScalar(rifle.v0), k: rifle.k, t: 0, acc: 0,
    alive: true, path: [pos.x, pos.y, pos.z], heard: new Set()
  };
}

export function step(b, wind, dt) {
  const rx = b.vel.x - wind.x, ry = b.vel.y, rz = b.vel.z - wind.z;
  const s = Math.sqrt(rx * rx + ry * ry + rz * rz);
  const kk = b.k * s;
  b.prev.copy(b.pos);
  b.vel.x += -kk * rx * dt;
  b.vel.y += (-kk * ry - G) * dt;
  b.vel.z += -kk * rz * dt;
  b.pos.x += b.vel.x * dt;
  b.pos.y += b.vel.y * dt;
  b.pos.z += b.vel.z * dt;
  b.t += dt;
}

// 2D flight in a vertical plane for zero solving and the briefing tables.
function flight(rifle, theta, range) {
  let x = 0, y = -SIGHT_H, t = 0;
  let vx = rifle.v0 * Math.cos(theta), vy = rifle.v0 * Math.sin(theta);
  let px = 0, py = y;
  const dt = SIM_DT;
  while (x < range && t < 8) {
    const s = Math.sqrt(vx * vx + vy * vy);
    vx -= rifle.k * s * vx * dt;
    vy -= (rifle.k * s * vy + G) * dt;
    px = x; py = y;
    x += vx * dt; y += vy * dt; t += dt;
  }
  const f = x > px ? (range - px) / (x - px) : 0;
  return { y: py + (y - py) * f, t: t - dt + dt * f, v: Math.hypot(vx, vy) };
}

const zeroCache = new Map();
// Bore elevation (rad, above sight line) that puts the bullet on the line of
// sight at `range` metres.
export function zeroAngle(rifle, range) {
  const key = rifle.id + ':' + range;
  if (zeroCache.has(key)) return zeroCache.get(key);
  let lo = -0.01, hi = 0.09;
  for (let i = 0; i < 44; i++) {
    const mid = (lo + hi) / 2;
    if (flight(rifle, mid, range).y > 0) hi = mid; else lo = mid;
  }
  const th = (lo + hi) / 2;
  zeroCache.set(key, th);
  return th;
}

// Drop below the sight line (mils) and time of flight at `range` with a zero.
export function solution(rifle, zero, range) {
  const f = flight(rifle, zeroAngle(rifle, zero), range);
  return { mil: (-f.y / range) * 1000, t: f.t, v: f.v };
}

export const tmpV = new THREE.Vector3();

// Time of flight (s) to `range` metres, read from a per-rifle table.
const tofCache = new Map();
export function tof(rifle, range) {
  let tab = tofCache.get(rifle.id);
  if (!tab) {
    tab = [0];
    let x = 0, y = 0, t = 0, vx = rifle.v0, vy = 0;
    for (let r = 10; r <= 3000; r += 10) {
      while (x < r && t < 10) {
        const s = Math.sqrt(vx * vx + vy * vy);
        vx -= rifle.k * s * vx * SIM_DT; vy -= (rifle.k * s * vy + G) * SIM_DT;
        x += vx * SIM_DT; y += vy * SIM_DT; t += SIM_DT;
      }
      tab.push(t);
    }
    tofCache.set(rifle.id, tab);
  }
  const f = Math.max(0, Math.min(range, 2999)) / 10, i = Math.floor(f);
  return tab[i] + (tab[i + 1] - tab[i]) * (f - i);
}
