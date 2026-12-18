// All sound is synthesised with WebAudio: no files to load.
let ctx = null, master = null, noiseBuf = null;
const amb = { wind: null, rain: null, windGain: null, rainGain: null, nextChirp: 0, night: false, birds: false };
let volume = 0.8;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; return; }
  master = ctx.createGain();
  master.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function setVolume(v) { volume = v; if (master) master.gain.value = v; }
const now = () => ctx.currentTime;

function noise() { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s; }
function filt(type, f, q = 0.7) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
function gainEnv(t0, attack, peak, decay) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  return g;
}
function burst(t0, type, freq, q, peak, decay, attack = 0.002) {
  const n = noise(), f = filt(type, freq, q), g = gainEnv(t0, attack, peak, decay);
  n.connect(f); f.connect(g); g.connect(master);
  n.start(t0, Math.random() * 1.5); n.stop(t0 + attack + decay + 0.05);
}
function tone(t0, type, f0, f1, peak, decay, attack = 0.003) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + attack + decay);
  const g = gainEnv(t0, attack, peak, decay);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + attack + decay + 0.05);
}

export function shot(suppressed) {
  if (!ctx) return;
  const t = now();
  if (suppressed) {
    burst(t, 'bandpass', 1400, 0.8, 0.5, 0.12);
    burst(t, 'highpass', 3500, 0.7, 0.35, 0.05); // supersonic crack leaving
    tone(t, 'sine', 120, 50, 0.4, 0.18);
  } else {
    burst(t, 'lowpass', 5200, 0.6, 1.4, 0.35);
    tone(t, 'sine', 90, 32, 1.2, 0.45);
    burst(t + 0.02, 'lowpass', 700, 0.5, 0.35, 2.2, 0.05); // valley echo tail
    burst(t + 0.6, 'lowpass', 450, 0.5, 0.12, 1.6, 0.1);
  }
}
export function dry() { if (!ctx) return; burst(now(), 'bandpass', 3000, 4, 0.25, 0.03); }
function click(t, f, v = 0.35) { burst(t, 'bandpass', f, 6, v, 0.035); }
export function bolt(delay = 0.3) {
  if (!ctx) return;
  const t = now() + delay;
  click(t, 2200); click(t + 0.18, 1600, 0.3); click(t + 0.42, 1800, 0.3); click(t + 0.58, 2600);
}
export function reload() {
  if (!ctx) return;
  const t = now();
  click(t + 0.2, 1300); click(t + 0.35, 900, 0.25);
  click(t + 1.7, 1100, 0.4); click(t + 1.78, 2000, 0.3);
  click(t + 2.3, 2200); click(t + 2.5, 1600); click(t + 2.7, 2600);
}
export function zoomTick() { if (!ctx) return; click(now(), 4200, 0.08); }
export function turret() { if (!ctx) return; click(now(), 3400, 0.15); click(now() + 0.04, 3000, 0.1); }
export function laser() { if (!ctx) return; tone(now(), 'square', 2400, 2400, 0.05, 0.06); tone(now() + 0.09, 'square', 3200, 3200, 0.05, 0.06); }
export function nvOn() { if (!ctx) return; tone(now(), 'sine', 6000, 9000, 0.04, 0.4); }

// Sounds that travel back to the shooter arrive after distance / 343 s.
export function impact(dist, kind) {
  if (!ctx) return;
  const t = now() + dist / 343;
  const v = Math.min(0.7, 40 / Math.max(dist, 20));
  if (kind === 'steel') {
    tone(t, 'sine', 1180, 1170, v * 1.4, 1.4); tone(t, 'sine', 2950, 2900, v * 0.6, 0.8); tone(t, 'triangle', 640, 630, v * 0.7, 1.0);
  } else if (kind === 'flesh') {
    burst(t, 'lowpass', 380, 1, v * 1.4, 0.12);
  } else if (kind === 'water') {
    burst(t, 'bandpass', 1500, 1, v, 0.3);
  } else {
    burst(t, 'lowpass', kind === 'hard' ? 2400 : 900, 0.8, v, 0.14);
  }
}
export function crack() { if (!ctx) return; const t = now(); burst(t, 'highpass', 2600, 0.7, 0.9, 0.05); burst(t + 0.01, 'bandpass', 900, 1, 0.3, 0.1); }
export function distantShot(dist) {
  if (!ctx) return;
  const t = now() + dist / 343;
  const v = Math.min(0.6, 90 / Math.max(dist, 40));
  burst(t, 'lowpass', 600, 0.6, v, 0.6, 0.01); tone(t, 'sine', 70, 40, v * 0.8, 0.4);
}
export function heartbeat(bpm) { if (!ctx) return; const t = now(); tone(t, 'sine', 58, 40, 0.35, 0.12); tone(t + 60 / bpm * 0.32, 'sine', 52, 38, 0.25, 0.12); }
export function radioBeep() { if (!ctx) return; const t = now(); burst(t, 'bandpass', 2200, 1.5, 0.12, 0.12); tone(t + 0.02, 'square', 1450, 1450, 0.035, 0.07); }
export function ding() { if (!ctx) return; const t = now(); tone(t, 'sine', 880, 880, 0.12, 0.5); tone(t + 0.12, 'sine', 1320, 1320, 0.1, 0.7); }
// Interface cues: a dry tick when a round connects, a deeper thump on a kill.
export function hitConfirm(kill, big) {
  if (!ctx) return; const t = now();
  click(t, 5200, 0.14); burst(t, 'bandpass', 1800, 2, 0.12, 0.05);
  if (kill) { tone(t + 0.02, 'sine', 140, 60, 0.32, 0.22); burst(t + 0.02, 'lowpass', 600, 0.8, 0.2, 0.12); }
  if (big) { tone(t + 0.12, 'triangle', 660, 660, 0.08, 0.25); tone(t + 0.22, 'triangle', 990, 990, 0.08, 0.35); }
}
export function slowmo() { if (!ctx) return; const t = now(); burst(t, 'lowpass', 400, 0.7, 0.18, 1.2, 0.3); tone(t, 'sine', 90, 45, 0.18, 1.4, 0.2); }
export function fail() { if (!ctx) return; const t = now(); tone(t, 'sawtooth', 220, 110, 0.08, 1.2); }

export function setAmbience({ wind = 3, rain = false, night = false, birds = false } = {}) {
  if (!ctx) return;
  stopAmbience();
  amb.wind = noise();
  const wf = filt('bandpass', 380, 0.6);
  amb.windGain = ctx.createGain(); amb.windGain.gain.value = 0.02 + wind * 0.012;
  amb.wind.connect(wf); wf.connect(amb.windGain); amb.windGain.connect(master); amb.wind.start();
  if (rain) {
    amb.rain = noise();
    const rf = filt('highpass', 1800, 0.4);
    amb.rainGain = ctx.createGain(); amb.rainGain.gain.value = 0.11;
    amb.rain.connect(rf); rf.connect(amb.rainGain); amb.rainGain.connect(master); amb.rain.start();
  }
  amb.night = night; amb.birds = birds; amb.nextChirp = now() + 2;
}
export function updateAmbience(windSpeed) {
  if (!ctx || !amb.windGain) return;
  amb.windGain.gain.setTargetAtTime(0.015 + windSpeed * 0.011, now(), 0.5);
  if (now() > amb.nextChirp) {
    const t = now();
    if (amb.night) {
      for (let i = 0; i < 6; i++) tone(t + i * 0.05, 'sine', 4300, 4300, 0.012, 0.025);
      amb.nextChirp = t + 0.6 + Math.random() * 2.5;
    } else if (amb.birds) {
      const f = 2400 + Math.random() * 1800;
      tone(t, 'sine', f, f * 1.3, 0.02, 0.12); tone(t + 0.16, 'sine', f * 1.1, f * 0.9, 0.018, 0.1);
      amb.nextChirp = t + 3 + Math.random() * 7;
    } else amb.nextChirp = t + 5;
  }
}
export function stopAmbience() {
  try { amb.wind?.stop(); amb.rain?.stop(); } catch (e) { /* already stopped */ }
  amb.wind = amb.rain = amb.windGain = amb.rainGain = null;
}
