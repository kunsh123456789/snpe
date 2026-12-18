// People (enemies, civilians, friendlies, mission targets) and steel plates.
import * as THREE from 'three';
import { slab } from './world.js';
import { clamp, lerp, turnToward } from './util.js';

const matCache = new Map();
function M(c, o) {
  const key = c + (o ? JSON.stringify(o) : '');
  let m = matCache.get(key);
  if (!m) { m = new THREE.MeshLambertMaterial({ color: c, ...(o || {}) }); matCache.set(key, m); }
  return m;
}
let GEO = null;
function geos() {
  if (GEO) return GEO;
  GEO = {
    leg: new THREE.BoxGeometry(0.17, 0.9, 0.19).translate(0, -0.45, 0),
    shoe: new THREE.BoxGeometry(0.17, 0.08, 0.27).translate(0, -0.9, 0.04),
    torso: new THREE.BoxGeometry(0.46, 0.6, 0.26),
    vest: new THREE.BoxGeometry(0.5, 0.42, 0.31),
    skirt: new THREE.BoxGeometry(0.5, 0.55, 0.3),
    arm: new THREE.BoxGeometry(0.12, 0.62, 0.13).translate(0, -0.29, 0),
    hand: new THREE.BoxGeometry(0.09, 0.1, 0.1).translate(0, -0.64, 0),
    head: new THREE.SphereGeometry(0.115, 12, 9),
    hair: new THREE.SphereGeometry(0.12, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.2),
    helmet: new THREE.SphereGeometry(0.14, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    cap: new THREE.CylinderGeometry(0.12, 0.125, 0.09, 12),
    brim: new THREE.BoxGeometry(0.2, 0.02, 0.1),
    beret: new THREE.SphereGeometry(0.13, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.05, 0.45, 1.05),
    scarf: new THREE.CylinderGeometry(0.1, 0.14, 0.11, 12),
    tail: new THREE.BoxGeometry(0.1, 0.32, 0.03),
    rifle: new THREE.BoxGeometry(0.06, 0.09, 1.05),
    case: new THREE.BoxGeometry(0.1, 0.32, 0.44),
    strobe: new THREE.SphereGeometry(0.05, 6, 4),
    pack: new THREE.BoxGeometry(0.38, 0.45, 0.2)
  };
  return GEO;
}
function mesh(g, m, parent) { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = false; parent.add(o); return o; }

// Segment vs sphere; returns t in [0,1] or null.
function segSphere(a, b, c, r) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const fx = a[0] - c[0], fy = a[1] - c[1], fz = a[2] - c[2];
  const A = dx * dx + dy * dy + dz * dz, B = 2 * (fx * dx + fy * dy + fz * dz), C = fx * fx + fy * fy + fz * fz - r * r;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  let t = (-B - s) / (2 * A);
  if (t < 0) t = (-B + s) / (2 * A);
  return t >= 0 && t <= 1 ? t : null;
}

const POSE_Y = { stand: 0, crouch: -0.38, sit: -0.42 };

export class Actor {
  constructor(W, o) {
    this.W = W; this.o = o;
    this.kind = o.kind || 'enemy';
    this.role = o.role || (this.kind === 'enemy' ? 'guard' : this.kind);
    this.name = o.name || ''; this.id = o.id || ''; this.key = !!o.key;
    this.pos = new THREE.Vector3(o.x, 0, o.z);
    this.heading = o.heading ?? 0; this.tHeading = this.heading;
    this.path = o.path || null; this.loop = !!o.loop; this.pi = 0; this.wait = o.wait || 0;
    this.state = o.state || (this.path ? 'patrol' : 'idle');
    this.walk = o.walk || 1.3; this.run = o.run || 3.6; this.speed = 0;
    this.phase = Math.random() * 6; this.seed = Math.random() * 100;
    this.pose = o.pose || 'stand';
    this.alive = true; this.suspicion = 0; this.alertT = 0; this.alertDelay = 0; this.fall = null;
    this.cover = o.cover || null; this.target = o.target || null; this.exits = o.exits || null; this.exit = o.exit || null;
    this.engageR = o.engageR || 45; this.shootBack = !!o.shootBack;
    this.hidden = !!o.hidden; this.talking = !!o.talking; this.aiming = false; this.engaging = false;
    this.vel = new THREE.Vector3();
    this.build(o.look || {});
    W.scene.add(this.root);
    this.root.visible = !this.hidden;
    this.applyPose();
    this.place();
  }

  build(L) {
    const g = geos();
    this.root = new THREE.Group();
    const b = this.body = new THREE.Group(); this.root.add(b);
    const skin = M(L.skin ?? 0xc49674), top = M(L.coat ?? L.shirt ?? 0x556b2f), pants = M(L.pants ?? 0x3b3f2a), shoe = M(L.shoes ?? 0x2a2420);
    const hip = this.hip = new THREE.Group(); hip.position.y = 0.9; b.add(hip);
    this.legL = new THREE.Group(); this.legL.position.x = -0.11; hip.add(this.legL);
    this.legR = new THREE.Group(); this.legR.position.x = 0.11; hip.add(this.legR);
    for (const l of [this.legL, this.legR]) { mesh(g.leg, L.coat && L.longCoat ? top : pants, l); mesh(g.shoe, shoe, l); }
    const torso = this.torso = new THREE.Group(); torso.position.y = 0.9; b.add(torso);
    mesh(g.torso, top, torso).position.y = 0.3;
    if (L.coat) mesh(g.skirt, top, torso).position.y = -0.18;
    if (L.vest) mesh(g.vest, M(L.vest), torso).position.y = 0.36;
    if (L.pack) mesh(g.pack, M(L.pack), torso).position.set(0, 0.32, -0.23);
    this.armL = new THREE.Group(); this.armL.position.set(-0.3, 0.56, 0); torso.add(this.armL);
    this.armR = new THREE.Group(); this.armR.position.set(0.3, 0.56, 0); torso.add(this.armR);
    for (const a of [this.armL, this.armR]) { mesh(g.arm, top, a); mesh(g.hand, skin, a); }
    const head = this.head = new THREE.Group(); head.position.y = 0.72; torso.add(head);
    mesh(g.head, skin, head);
    if (L.hair !== undefined && L.hat !== 'helmet' && L.hat !== 'beret') mesh(g.hair, M(L.hair), head).position.y = 0.005;
    if (L.hat === 'helmet') mesh(g.helmet, M(L.hatColor ?? 0x4b5236), head).position.y = 0.01;
    else if (L.hat === 'cap') { mesh(g.cap, M(L.hatColor ?? 0x3a3f2a), head).position.y = 0.08; mesh(g.brim, M(L.hatColor ?? 0x3a3f2a), head).position.set(0, 0.04, 0.12); }
    else if (L.hat === 'beret') { const be = mesh(g.beret, M(L.hatColor ?? 0x151515), head); be.position.set(0.02, 0.05, 0); be.rotation.z = -0.25; }
    else if (L.hat === 'scarfhead') mesh(g.helmet, M(L.hatColor ?? 0x7a5a3a), head).position.y = 0.0;
    if (L.scarf) {
      mesh(g.scarf, M(L.scarf), torso).position.y = 0.62;
      const t = mesh(g.tail, M(L.scarf), torso); t.position.set(0.08, 0.45, 0.14); t.rotation.z = 0.15;
    }
    if (L.case) { this.case = mesh(g.case, M(L.caseColor ?? 0x5a3a1e), this.armR); this.case.position.set(0.02, -0.82, 0); }
    if (L.rifle) {
      this.rifle = mesh(g.rifle, M(0x1e1e1c), torso);
      this.sling();
    }
    if (L.strobe) {
      this.strobe = new THREE.Mesh(g.strobe, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
      this.strobe.position.set(0, 0.16, -0.04); head.add(this.strobe); this.strobe.visible = false;
    }
    this.root.traverse(o => { o.userData.actor = this; });
  }
  sling() { if (!this.rifle) return; this.rifle.position.set(0.02, 0.32, -0.17); this.rifle.rotation.set(0, 0, 0); this.rifle.rotation.x = Math.PI / 2; this.rifle.rotation.y = 0.7; }
  shoulder() { if (!this.rifle) return; this.rifle.position.set(0.08, 0.46, 0.38); this.rifle.rotation.set(0, 0, 0); }

  applyPose() {
    const p = this.pose;
    this.body.position.y = POSE_Y[p] || 0;
    if (p === 'sit') { this.legL.rotation.x = this.legR.rotation.x = -Math.PI / 2; }
    else if (p === 'crouch') { this.legL.rotation.x = -1.3; this.legR.rotation.x = 0.4; }
    else { this.legL.rotation.x = this.legR.rotation.x = 0; }
  }
  setPose(p) { if (this.pose !== p) { this.pose = p; this.applyPose(); } }
  show() { this.hidden = false; this.root.visible = true; this.place(); }
  despawn() { this.hidden = true; this.root.visible = false; this.state = 'gone'; }

  place() {
    this.pos.y = this.W.groundAt(this.pos.x, this.pos.z);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.heading;
  }
  // Where a shooter aims for spotter feedback: centre mass.
  // where this actor will have moved in t seconds, assuming he keeps walking
  leadOffset(t, out) { return out.copy(this.vel).multiplyScalar(t); }
  aimPoint(out = new THREE.Vector3()) { return out.set(this.pos.x, this.pos.y + 1.15 + (POSE_Y[this.pose] || 0), this.pos.z); }

  hitTest(p0, p1, off) {
    if (!this.alive || this.hidden) return null;
    const ox = off ? off.x : 0, oz = off ? off.z : 0;
    const px = this.pos.x + ox, py = this.pos.y, pz = this.pos.z + oz;
    // quick reject using the closest point of the segment to the body centre
    const dx = p1.x - p0.x, dy = p1.y - p0.y, dz = p1.z - p0.z;
    const L2 = dx * dx + dy * dy + dz * dz;
    let t = ((px - p0.x) * dx + (py + 1 - p0.y) * dy + (pz - p0.z) * dz) / (L2 || 1);
    t = clamp(t, 0, 1);
    const cx = p0.x + dx * t - px, cy = p0.y + dy * t - py - 1, cz = p0.z + dz * t - pz;
    if (cx * cx + cy * cy + cz * cz > 2.5) return null;
    const h = this.heading, c = Math.cos(h), s = Math.sin(h);
    const loc = (p) => { const qx = p.x - px, qz = p.z - pz; return [qx * c - qz * s, p.y - py, qx * s + qz * c]; };
    const a = loc(p0), b = loc(p1);
    const yo = POSE_Y[this.pose] || 0;
    let best = null;
    const tH = segSphere(a, b, [0, 1.62 + yo, 0.01], 0.125);
    if (tH !== null) best = { t: tH, part: 'head' };
    const tT = slab(a, b, [-0.3, 0.88 + yo, -0.16], [0.3, 1.5 + yo, 0.16]);
    if (tT !== null && (!best || tT < best.t)) best = { t: tT, part: 'body' };
    let tL;
    if (this.pose === 'sit') tL = slab(a, b, [-0.22, 0, -0.13], [0.22, 0.5, 0.7]);
    else tL = slab(a, b, [-0.22, 0, -0.14], [0.22, 0.9 + yo, 0.14]);
    if (tL !== null && (!best || tL < best.t)) best = { t: tL, part: 'legs' };
    return best;
  }

  kill(dir, part) {
    this.alive = false; this.part = part;
    this.speed = 0; this.aiming = false; this.talking = false; this.engaging = false;
    const h = this.heading, c = Math.cos(h), s = Math.sin(h);
    let lx = dir.x * c - dir.z * s, lz = dir.x * s + dir.z * c;
    const L = Math.hypot(lx, lz) || 1; lx /= L; lz /= L;
    const startY = this.body.position.y;
    this.setPose('stand');
    this.fall = { t: 0, axis: new THREE.Vector3(lz, 0, -lx).normalize(), ang: Math.PI / 2 * (0.93 + Math.random() * 0.05), y0: startY };
    if (this.strobe) this.strobe.visible = false;
  }
  updateFall(dt) {
    const f = this.fall;
    if (!f || f.t >= 1) return;
    f.t = Math.min(1, f.t + dt / 0.7);
    const e = f.t * f.t;
    this.body.quaternion.setFromAxisAngle(f.axis, e * f.ang);
    this.body.position.y = lerp(f.y0 - 0.15 * Math.sin(f.t * Math.PI), 0.13, e);
    this.armL.rotation.x = lerp(this.armL.rotation.x, -2.4, e * 0.3);
    this.armR.rotation.x = lerp(this.armR.rotation.x, -0.6, e * 0.3);
    this.legL.rotation.x = lerp(0, -0.25, e);
  }

  // Sounds, cracks and bodies raise suspicion. Two strikes and they're alert.
  hear(kind, from, G) {
    if (!this.alive || this.hidden) return;
    if (this.kind === 'friendly') return;
    if (this.kind === 'civ') { if (kind !== 'shot' || G.mission.panicOnShot) this.panic(G); return; }
    if (['alert', 'gone', 'flee', 'assault', 'cower'].includes(this.state) || this.alertDelay > 0) return;
    if (this.kind === 'vip') { this.lookAt = from?.clone(); this.alertDelay = 0.4 + Math.random() * 0.4; return; }
    const add = kind === 'body' ? 3 : kind === 'impact' ? 1.2 : kind === 'crack' ? 1.1 : 1;
    this.suspicion += add;
    this.lookAt = from ? from.clone() : null;
    if (this.suspicion >= 2) this.alertDelay = 0.5 + Math.random() * 0.9;
    else if (this.state !== 'suspicious') {
      this.prev = this.state; this.state = 'suspicious'; this.susT = 9;
      G.event('suspicious', this);
    }
  }
  goAlert(G) {
    this.talking = false; this.setPose('stand');
    if (this.kind === 'vip') { this.state = 'flee'; G.event('alert', this); return; }
    this.state = 'alert'; this.alertT = 0;
    G.event('alert', this);
  }
  panic(G) {
    if (['flee', 'cower', 'gone'].includes(this.state)) return;
    this.state = 'flee'; this.setPose('stand');
    G.event('panic', this);
    const ex = this.exits || G.mission.exits;
    if (ex && ex.length) {
      let best = ex[0], bd = 1e9;
      for (const e of ex) { const d = Math.hypot(e[0] - this.pos.x, e[1] - this.pos.z) * (0.7 + Math.random() * 0.6); if (d < bd) { bd = d; best = e; } }
      this.exit = best;
    }
  }

  moveTo(p, speed, dt) {
    const dx = p[0] - this.pos.x, dz = p[1] - this.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.35) { this.speed = 0; this.vel.set(0, 0, 0); return true; }
    this.tHeading = Math.atan2(dx, dz);
    const st = Math.min(d, speed * dt);
    this.pos.x += dx / d * st; this.pos.z += dz / d * st;
    this.speed = speed; this.vel.set(dx / d * speed, 0, dz / d * speed);
    return false;
  }
  follow(dt, G, speed) {
    if (!this.path) { this.speed = 0; this.vel.set(0, 0, 0); return; }
    if (this.wait > 0) {
      this.wait -= dt; this.speed = 0; this.vel.set(0, 0, 0);
      this.head.rotation.y = Math.sin(G.time * 0.5 + this.seed) * 0.6;
      return;
    }
    const wp = this.path[this.pi];
    if (this.moveTo([wp.x, wp.z], wp.run ? this.run : speed, dt)) {
      this.wait = wp.w || 0;
      if (wp.h !== undefined) this.tHeading = wp.h;
      this.talking = !!wp.talk;
      if (wp.ev) G.event(wp.ev, this);
      this.pi++;
      if (this.pi >= this.path.length) {
        if (this.loop) this.pi = 0;
        else { this.path = null; if (this.o.endEvent) G.event(this.o.endEvent, this); }
      }
    } else { this.talking = false; this.head.rotation.y *= 0.9; }
  }

  update(dt, G) {
    if (this.hidden) return;
    if (!this.alive) { this.updateFall(dt); return; }
    this.suspicion = Math.max(0, this.suspicion - dt / 25);
    if (this.alertDelay > 0) { this.alertDelay -= dt; if (this.alertDelay <= 0) this.goAlert(G); }
    switch (this.state) {
      case 'idle':
        this.speed = 0; this.vel.set(0, 0, 0);
        this.head.rotation.y = Math.sin(G.time * 0.35 + this.seed) * 0.8;
        break;
      case 'patrol': this.follow(dt, G, this.walk); break;
      case 'suspicious':
        this.speed = 0; this.vel.set(0, 0, 0);
        if (this.lookAt) this.tHeading = Math.atan2(this.lookAt.x - this.pos.x, this.lookAt.z - this.pos.z);
        this.head.rotation.y = Math.sin(G.time * 1.4 + this.seed) * 0.6;
        this.susT -= dt;
        if (this.susT <= 0) this.state = this.prev || 'idle';
        break;
      case 'alert': this.alerted(dt, G); break;
      case 'flee':
        if (!this.exit) { this.state = 'cower'; break; }
        if (this.moveTo(this.exit, this.run, dt)) {
          if (this.kind === 'vip') { this.state = 'scripted'; G.event('escape', this); }
          else { this.state = 'cower'; this.setPose('crouch'); }
        }
        break;
      case 'cower': this.speed = 0; this.vel.set(0, 0, 0); break;
      case 'assault': {
        // run to a firing position, then shoot at the team when it is in range
        const tp = G.teamPos;
        if (this.fp && !this.atFp) {
          this.engaging = false; this.aiming = false; this.setPose('stand');
          if (this.moveTo(this.fp, this.run * 0.8, dt)) this.atFp = true;
          break;
        }
        this.speed = 0; this.vel.set(0, 0, 0);
        if (!tp) { this.engaging = false; break; }
        const d = Math.hypot(tp.x - this.pos.x, tp.z - this.pos.z);
        this.engaging = d < this.engageR && !G.flags.done;
        this.aiming = true; this.setPose(this.engaging ? 'crouch' : 'stand');
        this.tHeading = Math.atan2(tp.x - this.pos.x, tp.z - this.pos.z);
        break;
      }
      case 'follow': {
        const L = this.lead && this.lead.alive ? this.lead : this.lead?.lead && this.lead.lead.alive ? this.lead.lead : null;
        if (!L) { this.speed = 0; this.vel.set(0, 0, 0); break; }
        const d = Math.hypot(L.pos.x - this.pos.x, L.pos.z - this.pos.z);
        if (d > 3.6) this.moveTo([L.pos.x, L.pos.z], Math.min(this.walk * 1.25, d), dt);
        else { this.speed = 0; this.vel.set(0, 0, 0); this.tHeading = L.heading; }
        break;
      }
      case 'scripted': default: this.speed = 0; this.vel.set(0, 0, 0); break;
      case 'walkto':
        if (this.moveTo(this.target, this.walk, dt)) { this.state = 'idle'; if (this.o.arriveEvent) G.event(this.o.arriveEvent, this); }
        break;
    }
    this.heading = turnToward(this.heading, this.tHeading, dt * 5);
    this.animate(dt, G);
    this.place();
  }

  alerted(dt, G) {
    this.alertT += dt;
    if (this.role === 'radio' && this.target) {
      this.aiming = false;
      if (this.moveTo(this.target, this.run, dt)) { this.state = 'scripted'; G.event('alarm', this); }
      return;
    }
    if (this.cover && !this.inCover) {
      if (this.moveTo(this.cover, this.run, dt)) this.inCover = true;
      return;
    }
    this.speed = 0; this.vel.set(0, 0, 0);
    this.setPose('crouch');
    this.aiming = true;
    const look = this.lookAt || G.player;
    this.tHeading = Math.atan2(look.x - this.pos.x, look.z - this.pos.z);
  }

  animate(dt, G) {
    const sp = this.speed;
    this.phase += dt * sp * 3.3;
    const amp = Math.min(1, sp / 1.3) * (sp > 2.5 ? 0.85 : 0.5);
    if (this.pose === 'stand') {
      const sw = Math.sin(this.phase) * amp;
      this.legL.rotation.x = sw; this.legR.rotation.x = -sw;
      this.body.position.y = Math.abs(Math.cos(this.phase)) * 0.035 * amp;
      this.armL.rotation.x = -sw * 0.8; this.armR.rotation.x = sw * 0.8;
      this.torso.rotation.x = sp > 2.5 ? 0.18 : 0;
    }
    if (this.case && this.pose === 'stand') this.armR.rotation.x *= 0.35;
    if (this.talking && sp === 0) {
      this.armR.rotation.x = -0.6 - 0.35 * Math.sin(G.time * 2.1 + this.seed);
      this.armR.rotation.z = 0.2;
      this.head.rotation.y = Math.sin(G.time * 0.7 + this.seed) * 0.25;
    } else this.armR.rotation.z = 0;
    if (this.aiming) {
      this.armL.rotation.x = -1.45; this.armR.rotation.x = -1.35; this.armL.rotation.z = 0.35;
      this.shoulder();
    } else if (this.rifle && this.rifle.position.z > 0) { this.sling(); this.armL.rotation.z = 0; }
    if (this.strobe) this.strobe.visible = G.nv && Math.floor(G.time * 2.5 + this.seed) % 2 === 0;
  }
}

// Steel plate on a post. Rings and swings when hit.
export class Plate {
  constructor(W, { x, z, r = 0.3, label, id, move }) {
    this.W = W; this.kind = 'plate'; this.id = id; this.alive = true; this.hit = false; this.r = r; this.label = label;
    const y = W.heightAt(x, z);
    this.pos = new THREE.Vector3(x, y, z);
    this.root = W.group(x, z, 0);
    W.box(0.12, 1.5, 0.12, 0x5a4a38, -r - 0.35, 0.75, 0, this.root);
    W.box(0.12, 1.5, 0.12, 0x5a4a38, r + 0.35, 0.75, 0, this.root);
    W.box(r * 2 + 0.85, 0.1, 0.1, 0x5a4a38, 0, 1.55, 0, this.root);
    this.swing = new THREE.Group(); this.swing.position.set(0, 1.5, 0); this.root.add(this.swing);
    const disc = new THREE.Mesh(W.track(new THREE.CylinderGeometry(r, r, 0.03, 24).rotateX(Math.PI / 2)), W.mat(0xe9e6df));
    disc.position.y = -0.2 - r; disc.castShadow = true; this.swing.add(disc);
    this.disc = disc;
    this.center = new THREE.Vector3(x, y + 1.3 - r, z);
    this.sw = 0; this.swv = 0;
    this.speed = 0; this.vel = new THREE.Vector3(); this.heading = 0; this.pose = 'stand';
    // a target sled running side to side on a rail
    this.move = move || null; this.x0 = x; this.mt = 0;
    if (move) W.box(move.amp * 2 + 3, 0.12, 0.3, 0x6a6258, x, y + 0.06, z + 0.4);
  }
  aimPoint(out = new THREE.Vector3()) { return out.copy(this.center); }
  // steady speed across the rail with a short stop at each end: [x, vx] at time u
  sled(u) {
    const { amp, speed, pause } = this.move, run = 2 * amp / speed, cyc = 2 * (run + pause);
    u %= cyc;
    if (u < run) return [this.x0 - amp + speed * u, speed];
    if (u < run + pause) return [this.x0 + amp, 0];
    if (u < 2 * run + pause) return [this.x0 + amp - speed * (u - run - pause), -speed];
    return [this.x0 - amp, 0];
  }
  leadOffset(t, out) { out.set(this.move ? this.sled(this.mt + t)[0] - this.center.x : 0, 0, 0); return out; }
  hitTest(p0, p1, off) {
    // plane z = center.z, disc radius r
    const dz = p1.z - p0.z;
    if (Math.abs(dz) < 1e-6) return null;
    const cz = this.center.z + (off ? off.z : 0), cx = this.center.x + (off ? off.x : 0);
    const t = (cz - p0.z) / dz;
    if (t < 0 || t > 1) return null;
    const x = p0.x + (p1.x - p0.x) * t - cx, y = p0.y + (p1.y - p0.y) * t - this.center.y;
    return x * x + y * y <= this.r * this.r ? { t, part: 'plate' } : null;
  }
  ring() {
    this.swv += 4; this.hit = true;
    this.disc.material = this.W.mat(0xff6a3d);
  }
  update(dt) {
    if (this.move) {
      this.mt += dt;
      const [x, v] = this.sled(this.mt);
      this.vel.x = v; this.speed = Math.abs(v);
      this.root.position.x = x; this.center.x = x; this.pos.x = x;
    }
    this.swv += (-30 * this.sw - 1.5 * this.swv) * dt;
    this.sw += this.swv * dt;
    this.swing.rotation.x = -this.sw * 0.5;
  }
  hear() {}
}
