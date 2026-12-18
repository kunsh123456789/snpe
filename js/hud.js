// HUD: scope overlay drawing, readouts, radio subtitles, popups.
const $ = id => document.getElementById(id);
const sc = $('scope');
const g2 = sc.getContext('2d');
const mk = $('marks');
const gm = mk.getContext('2d');
let dpr = 1, W = 0, H = 0;

export function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  sc.width = Math.round(W * dpr); sc.height = Math.round(H * dpr);
  mk.width = sc.width; mk.height = sc.height;
}

// Markers Finch has called out. Each item: { x, y } in pixels, kind, label, state.
const COL = { enemy: '#ff4a2a', vip: '#ffcf5a', friendly: '#6fb3ff', plate: '#ffffff' };
export function drawMarks(list) {
  const c = gm;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  if (!list) return;
  c.lineJoin = 'round';
  const taken = [];
  for (const m of list) {
    const col = COL[m.kind] || '#fff';
    const s = m.kind === 'friendly' ? 5 : m.kind === 'vip' ? 8 : 7;
    const y = m.y - 6;
    c.strokeStyle = 'rgba(0,0,0,.75)'; c.lineWidth = 3;
    c.fillStyle = col;
    c.beginPath();
    if (m.kind === 'friendly') { c.moveTo(m.x, y - s); c.lineTo(m.x + s, y); c.lineTo(m.x, y + s); c.lineTo(m.x - s, y); }
    else if (m.kind === 'plate') { c.arc(m.x, y, 5, 0, Math.PI * 2); }
    else { c.moveTo(m.x - s, y - s * 1.3); c.lineTo(m.x + s, y - s * 1.3); c.lineTo(m.x, y); }
    c.closePath(); c.stroke();
    if (m.kind === 'plate') { c.strokeStyle = col; c.lineWidth = 2; c.stroke(); } else c.fill();
    c.font = '700 13px Barlow Condensed, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom';
    // labels that would collide with one already drawn are left off
    const crowded = taken.some(t => Math.abs(t.x - m.x) < 58 && Math.abs(t.y - m.y) < 18);
    const lab = (m.state === 'alert' ? '!' : m.state === 'suspicious' ? '?' : '') + (crowded || !m.label ? '' : (m.state ? ' ' : '') + m.label);
    if (!crowded && m.label) taken.push(m);
    if (lab) {
      c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.8)'; c.strokeText(lab, m.x, y - s * 1.4 - 2);
      c.fillStyle = m.state === 'alert' ? '#ff4a2a' : m.state === 'suspicious' ? '#ffcf5a' : col;
      c.fillText(lab, m.x, y - s * 1.4 - 2);
    }
  }
}

export function scopeVisible(on) { sc.style.display = on ? 'block' : 'none'; $('dot').style.display = on ? 'none' : 'block'; }

// First-focal-plane mil reticle: marks stay true at every magnification.
export function drawScope({ fov, mag, nv, lit, rangeTxt, pred, leads }) {
  const c = g2;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.46;
  // eyepiece shadow and lens edge
  const grad = c.createRadialGradient(cx, cy, R * 0.72, cx, cy, R);
  grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(0.85, 'rgba(0,0,0,.55)'); grad.addColorStop(1, 'rgba(0,0,0,.95)');
  c.fillStyle = grad; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#000'; c.beginPath(); c.rect(0, 0, W, H); c.arc(cx, cy, R, 0, Math.PI * 2, true); c.fill('evenodd');
  c.strokeStyle = 'rgba(40,46,44,.9)'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();

  const ppm = (H / 2) / Math.tan(fov / 2) * 0.001; // pixels per mil
  const ink = nv ? 'rgba(10,30,10,.95)' : 'rgba(8,8,8,.95)';
  const glow = lit ? 'rgba(255,60,40,.95)' : ink;
  c.strokeStyle = ink; c.fillStyle = ink;
  // thick posts
  const inner = Math.min(R * 0.5, ppm * 10.5);
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(cx - R, cy); c.lineTo(cx - inner, cy);
  c.moveTo(cx + inner, cy); c.lineTo(cx + R, cy);
  c.moveTo(cx, cy + inner); c.lineTo(cx, cy + R);
  c.moveTo(cx, cy - inner); c.lineTo(cx, cy - R);
  c.stroke();
  // fine crosshair
  c.strokeStyle = glow; c.lineWidth = 1.1;
  c.beginPath(); c.moveTo(cx - inner, cy); c.lineTo(cx + inner, cy); c.moveTo(cx, cy - inner); c.lineTo(cx, cy + inner); c.stroke();
  // mil dots and half-mil hashes
  c.fillStyle = glow;
  const dotR = Math.max(1.2, Math.min(2.6, ppm * 0.09));
  for (let i = 1; i <= 10; i++) {
    const d = i * ppm;
    if (d > inner - 1) break;
    for (const [x, y] of [[cx + d, cy], [cx - d, cy], [cx, cy + d], [cx, cy - d]]) { c.beginPath(); c.arc(x, y, dotR, 0, Math.PI * 2); c.fill(); }
    if (ppm > 14) {
      const h = (i - 0.5) * ppm;
      c.lineWidth = 1; c.strokeStyle = glow; c.beginPath();
      c.moveTo(cx - 4, cy + h); c.lineTo(cx + 4, cy + h);
      c.moveTo(cx + h, cy - 4); c.lineTo(cx + h, cy + 4);
      c.moveTo(cx - h, cy - 4); c.lineTo(cx - h, cy + 4);
      c.stroke();
    }
    if (i % 2 === 0 && ppm > 9) {
      c.font = '600 11px Barlow, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
      c.fillText(String(i), cx + 8, cy + d);
    }
  }
  // centre aiming dot when illuminated
  if (lit) { c.beginPath(); c.arc(cx, cy, 1.6, 0, Math.PI * 2); c.fill(); }
  // lead rings: where each moving target will be when a round sent now arrives
  if (leads) for (const l of leads) {
    const bx = cx + l.bx * 1000 * ppm, by = cy - l.by * 1000 * ppm;
    const lx = cx + l.ax * 1000 * ppm, ly = cy - l.ay * 1000 * ppm;
    if (Math.hypot(lx - cx, ly - cy) > R * 0.95 && Math.hypot(bx - cx, by - cy) > R * 0.95) continue;
    const rr = Math.max(7, l.r * 1000 * ppm);
    c.save();
    c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.clip();
    c.setLineDash([3, 3]); c.lineWidth = 1.2; c.strokeStyle = 'rgba(120,220,255,.8)';
    c.beginPath(); c.moveTo(bx, by); c.lineTo(lx, ly); c.stroke();
    c.setLineDash([]);
    c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.6)'; c.beginPath(); c.arc(lx, ly, rr, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 1.6; c.strokeStyle = '#7fdcff'; c.stroke();
    c.font = '600 11px Barlow Condensed, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
    c.fillStyle = '#7fdcff'; c.fillText('LEAD', lx, ly + rr + 3);
    c.restore();
  }
  // predicted point of impact for whatever the diamond covers
  if (pred) {
    const px = cx + pred.ax * 1000 * ppm, py = cy - pred.ay * 1000 * ppm;
    if (Math.hypot(px - cx, py - cy) < R * 0.95) {
      const s = 6;
      c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.7)';
      c.beginPath(); c.moveTo(px, py - s); c.lineTo(px + s, py); c.lineTo(px, py + s); c.lineTo(px - s, py); c.closePath(); c.stroke();
      c.lineWidth = 1.6; c.strokeStyle = pred.onTarget ? '#ff4a2a' : '#ff9a2a';
      c.stroke();
      if (pred.onTarget) { c.fillStyle = 'rgba(255,74,42,.55)'; c.fill(); }
      c.beginPath(); c.arc(px, py, 1.3, 0, Math.PI * 2); c.fillStyle = '#ff9a2a'; c.fill();
      if (pred.auto) {
        c.font = '600 11px Barlow Condensed, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
        c.fillStyle = '#ff9a2a'; c.fillText('AUTO-LEAD', px, py + s + 4);
      }
    }
  }
  // readouts inside the eyepiece
  c.fillStyle = nv ? 'rgba(190,255,180,.9)' : 'rgba(255,255,255,.88)';
  c.font = '600 15px Barlow Condensed, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillText(mag.toFixed(1) + '×', cx, cy + R * 0.88);
  if (rangeTxt) c.fillText(rangeTxt, cx, cy - R * 0.72);
}

// ---------- readouts ----------
export function show(on) { $('hud').hidden = !on; }
export function setMissionTitle(t) { $('mtitle').textContent = t; }
export function setObjectives(list) {
  const ul = $('objlist');
  ul.textContent = '';
  for (const o of list) {
    if (o.hidden) continue;
    const li = document.createElement('li');
    li.textContent = o.text + (o.count ? ` (${o.n || 0}/${o.count})` : '');
    if (o.done) li.className = 'done'; else if (o.failed) li.className = 'failed'; else if (o.optional) li.className = 'opt';
    ul.appendChild(li);
  }
}
export function setTimer(sec) {
  const el = $('timer');
  if (sec === null || sec === undefined) { el.textContent = ''; return; }
  const s = Math.max(0, Math.ceil(sec));
  el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  el.className = s <= 30 ? 'warn' : '';
}
export function setWind(relDeg, speed, exact, label) {
  $('windarrow').style.transform = `rotate(${relDeg}deg)`;
  $('windtxt').textContent = exact ? `${speed.toFixed(1)} m/s` : (label || 'Read flags');
}
export function setCompass(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const d = ((deg % 360) + 360) % 360;
  $('compass').textContent = `Heading ${Math.round(d)}° ${dirs[Math.round(d / 45) % 8]}`;
}
export function setRifle({ name, ammo, mag, reserve, zero, zoom, range, state }) {
  $('rname').textContent = name;
  const am = $('ammo');
  let html = '';
  for (let i = 0; i < mag; i++) html += `<i class="${i < ammo ? '' : 'empty'}"></i>`;
  am.innerHTML = html + `<span style="margin-left:8px">+${reserve} mags</span>`;
  $('zero').textContent = zero + ' m';
  $('zoom').textContent = zoom;
  $('rng').textContent = range;
  $('rstate').textContent = state;
}
export function setVitals(hr, breath, health) {
  $('hr').textContent = Math.round(hr);
  $('breathbar').style.width = (breath * 100).toFixed(0) + '%';
  $('breathbar').style.background = breath < 0.25 ? '#e0512f' : '#cfd8c0';
  $('hpbar').style.width = Math.max(0, health) + '%';
  $('hpbar').style.background = health < 40 ? '#e0512f' : '#9fce7a';
}

let toastT = 0, shotT = 0, hintT = 0;
const restart = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
export function setScore(n, bump) {
  $('scoreval').textContent = Math.round(n).toLocaleString('en');
  if (bump) restart($('score'), 'bump');
}
export function hitMark(kill) { const el = $('hitmark'); el.classList.toggle('kill', !!kill); restart(el, 'on'); }
export function popup(head, pts, tags, bad) {
  const el = $('popup');
  $('popHead').textContent = head;
  $('popPts').textContent = pts ? (pts > 0 ? '+' : '−') + Math.abs(pts).toLocaleString('en') : '';
  $('popTags').textContent = tags || '';
  el.classList.toggle('bad', !!bad);
  restart(el, 'on');
}
export function toast(msg, dur = 2.2) { const el = $('toast'); el.textContent = msg; el.classList.add('show'); toastT = dur; }
export function shotInfo(msg, kill) { const el = $('shotinfo'); el.textContent = msg; el.classList.add('show'); el.classList.toggle('kill', !!kill); shotT = 3; }
export function hint(msg, dur = 6) { const el = $('hint'); el.textContent = msg; el.classList.add('show'); hintT = dur; }
export function damage() { const el = $('dmg'); el.style.transition = 'none'; el.style.opacity = '1'; requestAnimationFrame(() => { el.style.transition = 'opacity 1.2s'; el.style.opacity = '0'; }); }
export function flash(v = 0.35) { const el = $('flash'); el.style.transition = 'none'; el.style.opacity = String(v); requestAnimationFrame(() => { el.style.transition = 'opacity .25s'; el.style.opacity = '0'; }); }
export function letterbox(on) { $('letterbox').classList.toggle('on', on); }
export function fade(on) { $('fade').style.opacity = on ? '1' : '0'; }

// ---------- radio ----------
// Lines play strictly in order; `gap` is the pause before a line once the
// previous one has finished (or from now, if the radio is quiet).
let queue = [], cur = null, curT = 0, typed = 0;
let onBeep = () => {}, speak = false;
export function radioConfig(beep, voice) { onBeep = beep; speak = voice; }
export const radioLog = [];
export function say(who, text, gap = 0) { queue.push({ who, text, gap }); radioLog.push(who + ': ' + text); if (radioLog.length > 60) radioLog.shift(); }
export function clearRadio() {
  queue = []; cur = null;
  $('radio').classList.remove('show');
  try { window.speechSynthesis?.cancel(); } catch (e) { /* unsupported */ }
}
export function skipRadio() { if (cur) curT = Math.min(curT, 0.05); }
export function radioBusy() { return !!cur || queue.length > 0; }

export function update(dt) {
  if (!cur && queue.length && queue[0].gap > 0) queue[0].gap -= dt;
  if (!cur && queue.length && queue[0].gap <= 0) {
    cur = queue.shift(); typed = 0; curT = Math.max(2.6, cur.text.length * 0.052 + 1.4);
    $('rwho').textContent = cur.who; $('rtext').textContent = '';
    $('radio').classList.add('show');
    onBeep();
    if (speak) {
      try {
        const u = new SpeechSynthesisUtterance(cur.text);
        u.rate = 1.08; u.pitch = cur.who === 'FINCH' ? 1.1 : cur.who.startsWith('KESTREL') ? 0.75 : 0.95;
        window.speechSynthesis.speak(u);
      } catch (e) { /* speech unavailable */ }
    }
  }
  if (cur) {
    typed = Math.min(cur.text.length, typed + dt * 70);
    $('rtext').textContent = cur.text.slice(0, Math.floor(typed));
    curT -= dt;
    if (curT <= 0) { cur = null; if (!queue.length || queue[0].gap > 0) $('radio').classList.remove('show'); }
  }
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('show');
  if (shotT > 0 && (shotT -= dt) <= 0) $('shotinfo').classList.remove('show');
  if (hintT > 0 && (hintT -= dt) <= 0) $('hint').classList.remove('show');
}
