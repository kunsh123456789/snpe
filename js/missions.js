// The campaign: story text, five mission layouts and their scripts.
import * as THREE from 'three';
import { clamp, smoothstep, makeNoise, rng } from './util.js';

// ---------------------------------------------------------------- lighting
const ENV = {
  dawn: {
    fog: 0xc6b4a0, fogNear: 400, fogFar: 5200, zenith: 0x4f6f9e, groundHaze: 0x8c8274,
    sunEl: 7, sunAz: -55, sunColor: 0xffc496, sunI: 2.4, sunGlow: 0xffa060, sunDisc: 1,
    skyLight: 0xbcd0f0, groundLight: 0x5c4c3a, hemi: 1.1
  },
  morning: {
    fog: 0xb9c7d4, fogNear: 300, fogFar: 5600, zenith: 0x4a76b4, groundHaze: 0x8d939a,
    sunEl: 30, sunAz: 35, sunColor: 0xfff0dc, sunI: 2.7, sunGlow: 0xfff0c8, sunDisc: 1,
    skyLight: 0xcfe0ff, groundLight: 0x5d5a48, hemi: 1.15
  },
  noon: {
    fog: 0xd6cfbe, fogNear: 300, fogFar: 4600, zenith: 0x6a98d0, groundHaze: 0xb0a690,
    sunEl: 58, sunAz: 160, sunColor: 0xfff3df, sunI: 2.9, sunGlow: 0xfff2d0, sunDisc: 0.5,
    skyLight: 0xd6e4ff, groundLight: 0x8a7a5a, hemi: 1.1
  },
  night: {
    fog: 0x0c1117, fogNear: 25, fogFar: 760, zenith: 0x05080c, groundHaze: 0x0c1117,
    sunEl: 40, sunAz: -35, sunColor: 0x8ea4d6, sunI: 0.35, sunGlow: 0x000000, sunDisc: 0,
    skyLight: 0x3a4c70, groundLight: 0x101010, hemi: 0.42, rain: true, exposure: 1.3
  },
  dusk: {
    fog: 0xb98c80, fogNear: 500, fogFar: 7000, zenith: 0x2c3a62, groundHaze: 0x6b4c4c,
    sunEl: 6, sunAz: -128, sunColor: 0xffa066, sunI: 2.4, sunGlow: 0xff7a3c, sunDisc: 1,
    skyLight: 0x9aa0c8, groundLight: 0x4a3a32, hemi: 1.1
  }
};

// ---------------------------------------------------------------- people
const SKIN = [0xd9a882, 0xc48d68, 0xa8754f, 0x8a5a3c, 0xe3b896, 0xb98a68];
const HAIR = [0x1a1410, 0x3a2a1a, 0x6a5040, 0x9c9c9c, 0x2a2a2a];
const SHIRT = [0xb04a3a, 0x3a5a8a, 0xd8cfb0, 0x6a8a4a, 0x8a6a9a, 0xd9a441, 0x2f3b4c, 0xe8e4da, 0x7a4a2a, 0x4a7a7a, 0x9a3a5a];
const PANTS = [0x2a2d36, 0x4a4038, 0x6b6450, 0x1f1f22, 0x5a4a3a, 0x34405a];
const pick = (r, a) => a[(r() * a.length) | 0];
const militia = (r, o = {}) => ({
  shirt: pick(r, [0x4d4a36, 0x55553c, 0x3f4433]), pants: pick(r, [0x3d3b2c, 0x2f3026, 0x4a4634]), vest: pick(r, [0x2f3324, 0x3a3a2a]),
  hat: r() < 0.5 ? 'helmet' : 'cap', hatColor: pick(r, [0x2b2b22, 0x3d4130, 0x4b5236]), rifle: true, skin: pick(r, SKIN), ...o
});
const civ = (r, o = {}) => ({
  shirt: pick(r, SHIRT), pants: pick(r, PANTS), skin: pick(r, SKIN), hair: pick(r, HAIR), shoes: pick(r, [0x2a2420, 0x5a4030, 0x1a1a1a]),
  coat: r() < 0.2 ? pick(r, [0x5a4a3a, 0x2f3b4c, 0x6a5a48]) : undefined, ...o
});

// ---------------------------------------------------------------- story
export const PROLOGUE = {
  kicker: 'Prologue', title: 'The ceasefire is over',
  body: [
    'Velmora, winter 2031. Eleven years after the ceasefire, the highland provinces are burning again. General Dorin Marek and his Black Ridge militia hold the mountain passes, and the capital negotiates with anyone who will pick up the phone.',
    'You are Sergeant Mara Kovač, callsign WREN, a marksman with the 3rd Reconnaissance Detachment. Your spotter is Corporal Teo Lind, callsign FINCH: twenty-four, talks too much, never misreads the wind.',
    'Your orders come from Colonel Adrian Vance, KESTREL ACTUAL, the man who recruited you. He says this war will be won by the few shots that matter.',
    'He is right. He just never told you which side he expected them to land on.'
  ]
};

export const ENDINGS = {
  both: {
    title: 'Clean slate',
    body: [
      'Marek falls on the crest of the Kazar Dam, and two seconds later so does the man who sold him the south.',
      'Without its general, Black Ridge breaks apart within a week. The defector\'s files, carried out by Team Saber, end the careers of four more officers in the capital.',
      'You and Finch are never officially credited. In the spring the passes reopen, and a convoy of school buses drives through Dravik without stopping at a checkpoint.',
      'Somewhere in a drawer at Kestrel, an empty personnel file still carries your callsign.'
    ]
  },
  marek: {
    title: 'The loyal soldier',
    body: [
      'General Marek dies on the dam. The war in the highlands ends with him.',
      'Colonel Vance returns to the capital a hero. The defector\'s files are lost in transit, and Team Saber is reassigned to a posting on the far side of the country.',
      'A year later Vance is promoted to brigadier. Your new orders arrive in his handwriting, with a note: "Knew I could count on you."',
      'You keep the note. You are not yet sure what you will do with it.'
    ]
  },
  vance: {
    title: 'The long account',
    body: [
      'The traitor is dead, and the leak dies with him.',
      'Marek escapes into the mountains, and the war goes on for another bitter winter. But for the first time in a year, Velmoran soldiers move without the enemy knowing they are coming.',
      'Finch says it was the right shot. Some nights you believe him.',
      'By the next autumn, Black Ridge is finished, without the help of anyone in the capital.'
    ]
  },
  none: {
    title: 'Long shadow',
    body: [
      'Both men leave the dam alive.',
      'The southern provinces change hands at the stroke of a pen. Vance is decorated for "securing a negotiated peace". Marek is given a seat in the new provincial government.',
      'You and Finch walk down the mountain in the dark, carrying a rifle that never found its mark and a story no one will believe.',
      'Some shadows are longer than the men who cast them.'
    ]
  }
};

// ---------------------------------------------------------------- missions
const m1Noise = makeNoise(11);
const M1 = {
  id: 'm1', code: '01', title: 'Cold Bore', place: 'Ashgrove Range, central Velmora', time: '05:52, dawn, 4 °C',
  rifle: 'r7', zero: 100, env: ENV.dawn, wind: { dir: 82, speed: 2.2, gust: 0.6 },
  player: { x: 0, z: 0, yaw: 0, pitch: -0.012 }, ambience: { birds: true },
  briefing: [
    'Before the detachment moves north, Colonel Vance wants every marksman re-qualified on the new R7 rifles. Four steel plates stand downrange at 200, 400, 600 and 900 metres.',
    'Finch will spot. He will call your misses in milliradians: one mil is one metre at a thousand metres. Use the laser rangefinder (F), dial your zero to the range (arrow keys), and hold into the wind.',
    '<p class="intel">The first round from a cold barrel is the one that counts. In the field, it is usually the only one you get.</p>'
  ],
  objectives: [
    { id: 'p200', text: 'Hit the 200 m plate' }, { id: 'p400', text: 'Hit the 400 m plate' },
    { id: 'p600', text: 'Hit the 600 m plate' }, { id: 'p900', text: 'Hit the 900 m plate' },
    { id: 'mover', text: 'Bonus: hit the moving sled at 350 m', optional: true }
  ],
  conditions: 'Light wind from the left, about 2 m/s. Cold, dry air. Steel plates 50 to 60 cm across.',
  map: { range: 1000, marks: [[0, -350, 't', 'sled'], [-12, -200, 't', '200'], [14, -400, 't', '400'], [-20, -600, 't', '600'], [18, -900, 't', '900'], [-14, 8, 'b']], flags: [[-40, -100], [45, -300], [-50, -500], [50, -750]] },
  terrain: {
    seed: 11, palette: { grass: 0x7b7a4a, grass2: 0x928b58, dirt: 0x7d6c52, rock: 0x7f7a70, snowLine: 420 },
    height(x, z) {
      const n = m1Noise;
      let h = n.fbm(x * 0.004, z * 0.004, 5) * 22 + n.fbm(x * 0.02, z * 0.02, 3) * 2.5;
      const lane = (1 - smoothstep(110, 280, Math.abs(x))) * (1 - smoothstep(-1050, -1250, z)) * smoothstep(60, -40, z);
      h = h + (n.fbm(x * 0.01, z * 0.01, 2) * 1.5 - h) * lane;
      h += Math.exp(-Math.pow((z + 965) / 18, 2)) * 9 * (1 - smoothstep(120, 220, Math.abs(x)));
      const d = Math.hypot(x, z);
      h += (6 - h) * (1 - smoothstep(12, 45, d));
      const r = Math.hypot(x * 0.8, z + 500);
      h += smoothstep(1250, 2300, r) * n.ridge(x * 0.0012, z * 0.0012, 5) * 560;
      return h;
    }
  },
  build(W) {
    W.setFocus(0, 0, -450);
    W.house(-16, 9, { w: 8, d: 5, h: 3, type: 'flat', wall: 0xb9b2a2 });
    W.vehicle(11, 10, 0.4, { type: 'jeep', color: 0x4b5536 });
    W.sandbags(-3.2, -0.6, 2, 0, 0.5); W.sandbags(3.2, -0.6, 2, 0, 0.5);
    for (const [x, z, t] of [[-9.5, -200, '200'], [16.5, -400, '400'], [-17, -600, '600'], [21, -900, '900']]) W.sign(x, z, t);
    for (const [x, z] of [[-40, -100], [45, -300], [-50, -500], [50, -750]]) W.flag(x, z, 7, 0xd0392b);
    W.windsock(-25, -30, 6);
    W.forest(900, 101, { area: [-1500, 1500, -1700, 400], avoid: (x, z) => (Math.abs(x) < 190 && z < 30 && z > -1150) || Math.hypot(x, z) < 50, kind: 'pine', hMin: 9, hMax: 18, crown: 0x3a4f33 });
    W.forest(250, 102, { area: [-900, 900, -1300, 200], avoid: (x, z) => (Math.abs(x) < 200 && z < 30 && z > -1150) || Math.hypot(x, z) < 50, kind: 'broad', hMin: 6, hMax: 11, crown: 0x6a6a38 });
    W.rocks(160, 103, { area: [-800, 800, -1200, 200], avoid: (x, z) => Math.abs(x) < 120 && z < 20 && z > -1000 });
    W.powerLine([[-170, 200], [-170, -100], [-175, -400], [-180, -700], [-180, -1000]]);
    W.road([[-16, 30], [-12, 14], [10, 14], [60, 30], [200, 80], [600, 120]], 4.5, 0x6d6656);
    W.grass(0, 0, 900, 22, 0x7a7a46);
  },
  spawn(G) {
    G.plate({ id: 'p200', x: -12, z: -200, r: 0.25 });
    G.plate({ id: 'p400', x: 14, z: -400, r: 0.28 });
    G.plate({ id: 'p600', x: -20, z: -600, r: 0.3 });
    G.plate({ id: 'p900', x: 18, z: -900, r: 0.32 });
    G.plate({ id: 'mover', x: 0, z: -350, r: 0.32, move: { amp: 12, speed: 3, pause: 1.5 } });
  },
  start(G) {
    G.flags.next = 0;
    G.say('FINCH', 'Morning, Wren. Four plates: two, four, six and nine hundred. Ring them all.', 1);
    if (G.assist) {
      G.say('FINCH', G.recruit
        ? 'Right-click to scope. See the orange diamond? That\'s where your round lands, drop and wind included. Put the diamond on the steel, hold Shift, squeeze.'
        : 'Right-click to scope. The orange diamond shows your drop. Wind\'s on you: hold the diamond into it. Shift steadies your breathing.', 1);
      G.say('FINCH', G.recruit
        ? 'And there\'s a sled running across the lane at three-fifty. Keep the diamond on it and the rifle works out the lead for you. Worth a lot of points.'
        : 'And there\'s a sled running across the lane at three-fifty. See the blue ring in front of it? That\'s your lead. Put the diamond in the ring and squeeze.', 1.5);
    } else {
      G.say('FINCH', 'Get on glass with right-click. Mouse wheel zooms. Hold Shift to settle your breathing before you squeeze.', 1.5);
      G.say('FINCH', 'First plate: two hundred metres, just left of the lane. Rifle\'s zeroed at one hundred, so hold a hair high or dial up with the arrow keys.', 1.5);
    }
    G.hint('Click the view to take control · Right-click or E to scope in', 8);
  },
  onPlate(p, G) {
    if (p.hit) { G.say('FINCH', 'Already rang that one.'); return; }
    G.setObj(p.id, { done: true });
    if (p.id === 'mover') { G.say('FINCH', 'You hit the sled! Show-off.'); return; }
    const order = ['p200', 'p400', 'p600', 'p900'];
    const left = order.filter(id => !G.obj(id).done);
    const lines = G.assist ? {
      p200: 'Ding. Four hundred next, right of the lane.',
      p400: 'Good hit. Six hundred, left side. Wind\'s pushing right, so watch it.',
      p600: 'Nice. Last one: nine hundred. Over a second and a half in the air. Steady.'
    } : {
      p200: 'Ding. Next: four hundred, right of the lane. Press F to laser it, then dial with the arrows.',
      p400: 'Good hit. Six hundred next, left side. Wind\'s left to right, call it two metres a second. It pushes you right, so hold a little left.',
      p600: 'Nice. Last one: nine hundred. Over a second and a half of flight. Laser it, dial it, hold for the wind, break it clean.'
    };
    if (!left.length) {
      G.say('FINCH', 'Nine hundred, steel. Remind me never to annoy you.');
      G.say('KESTREL ACTUAL', 'Kestrel Actual. Good shooting, Wren. Pack up. Dravik Pass fell to Black Ridge an hour ago. You move north at noon.', 0.5);
      G.complete(9);
    } else if (left[0] === order[order.indexOf(p.id) + 1]) {
      G.say('FINCH', lines[p.id]);
    } else {
      G.say('FINCH', `That works too. Still need the ${left.map(id => id.slice(1)).join(', ')} metre ${left.length > 1 ? 'plates' : 'plate'}.`);
    }
  },
  debrief: [
    'Qualification passed. Finch logs your dope card (the elevation for every range and the wind holds you used) and tapes it inside the rifle case.',
    'By noon the detachment is on the road north. Dravik Pass, the only route into the Karsk valley towns, now has a Black Ridge checkpoint across it.'
  ]
};

const m2Noise = makeNoise(22);
const M2 = {
  id: 'm2', code: '02', title: 'Dravik Pass', place: 'Dravik Pass, Karsk Highlands', time: '09:15, clear, −2 °C',
  rifle: 'r7s', zero: 100, assistZero: 450, env: ENV.morning, wind: { dir: 105, speed: 3.2, gust: 1.0 },
  player: { x: 0, z: 0, yaw: 0, pitch: -0.18 }, ambience: { birds: true }, shootBack: true, timer: 300,
  briefing: [
    'Black Ridge militia hold the checkpoint at the mouth of Dravik Pass. In five minutes a relief convoy with medical supplies for the valley towns comes around the bend.',
    'Five militia: two at the barrier, one walking the road, one in the watchtower, and a radio operator sitting near the gate. You are on the slope above them, about 480 metres out.',
    '<p class="intel">If the radio operator reaches the radio tent under the antenna, Black Ridge artillery will know the convoy is coming. He is the priority the moment anyone raises the alarm.</p>',
    'Your rifle is suppressed. That hides the muzzle blast, not the supersonic crack of the bullet. Drop a man next to his friends and they will know something is wrong.',
    'Black Ridge keeps a quick-reaction squad further down the valley. Expect company once the shooting starts.'
  ],
  objectives: [
    { id: 'kill', text: 'Eliminate the checkpoint militia', count: 5, n: 0 },
    { id: 'radio', text: 'Stop the radio operator raising the alarm' },
    { id: 'time', text: 'Clear the pass before the convoy arrives' },
    { id: 'reinf', text: 'Stop the reinforcements', count: 4, n: 0, hidden: true }
  ],
  conditions: 'Crosswind from the left, 3 to 4 m/s, gusting. The militia will return fire if they locate you.',
  map: { range: 600, marks: [[28, -500, 'e', 'tower'], [-3, -475, 'e'], [3.5, -484, 'e'], [-40, -472, 'e', 'patrol'], [10, -490, 'e', 'radio op'], [-38, -510, 'x', 'radio'], [-34, -503, 'b'], [-8, -488, 'b']], roads: [[[-600, -480], [600, -480]]] },
  terrain: {
    seed: 22, palette: { grass: 0x6f7448, grass2: 0x8a8556, dirt: 0x75664e, rock: 0x77746c, snowLine: 300 },
    height(x, z) {
      const n = m2Noise, ax = Math.abs(x);
      let h = 40;
      const t = clamp((z + 440) / 440, 0, 1); h += 100 * t * t;
      if (z > 0) h += z * 0.3;
      h += smoothstep(-560, -1200, z) * 420 * (0.55 + 0.45 * n.ridge(x * 0.002, z * 0.002, 4));
      h += smoothstep(300, 900, ax) * 300 * (0.5 + 0.5 * n.ridge(x * 0.0017 + 3, z * 0.0017, 4));
      const road = 1 - smoothstep(25, 60, Math.abs(z + 480));
      const corridor = (1 - smoothstep(140, 260, ax)) * smoothstep(-470, -400, z) * smoothstep(40, -20, z);
      h += n.fbm(x * 0.008, z * 0.008, 4) * 12 * (1 - road) * (1 - corridor * 0.85);
      return h;
    }
  },
  build(W) {
    W.setFocus(0, 40, -485);
    W.road([[-1200, -470], [-600, -478], [0, -480], [600, -482], [1200, -470]], 7, 0x5a5850);
    W.barrier(0, -480, 6.5, Math.PI / 2);
    W.house(-9, -489, { w: 3.4, d: 3.2, h: 2.6, type: 'flat', wall: 0x9a9384 });
    W.sandbags(-6, -470, 3.5, 0); W.sandbags(6, -470, 3.5, 0); W.sandbags(12, -494.5, 4, 0);
    W.watchtower(28, -500, 5);
    W.tent(-34, -504, 0, 0x55593f, 6, 4.4, 2.8);
    W.tent(-41, -513, Math.PI / 2, 0x4f5239, 4, 3.4, 2.4);
    W.cyl(0.03, 0.05, 9, 0x333333, -43, W.heightAt(-43, -515) + 4.5, -515, null, 5);
    W.vehicle(19, -467, Math.PI / 2, { type: 'truck', color: 0x4b5320 });
    W.vehicle(-58, -470, -Math.PI / 2, { type: 'jeep', color: 0x55593a });
    W.crate(10, -490.7, 0.55, 0.3);
    for (const [x, z] of [[-26, -500], [-27, -501.2], [-48, -508]]) W.crate(x, z, 1);
    for (const [x, z] of [[-30, -511], [-29.3, -511.8], [33, -490]]) W.barrel(x, z);
    W.flag(-20, -498, 7, 0x1d1d1d);
    W.windsock(42, -468, 6);
    W.flag(-160, -300, 7, 0x2d5aa0);
    W.powerLine([[-700, -462], [-450, -462], [-200, -462], [60, -462], [320, -462], [580, -462]]);
    const avoid = (x, z) => (Math.abs(z + 480) < 40) || (Math.abs(x) < 160 && z > -470 && z < 30) || Math.hypot(x, z) < 40;
    W.forest(1400, 201, { area: [-1600, 1600, -1500, 500], avoid, kind: 'pine', hMin: 10, hMax: 20, crown: 0x2c4430, maxSlope: 1.4 });
    W.rocks(260, 202, { area: [-700, 700, -700, 100], avoid, sMin: 0.6, sMax: 4 });
    W.grass(0, 0, 700, 20, 0x77784a);
    // convoy waiting round the bend
    G2.convoy = [0, 1, 2].map(i => W.vehicle(-900 - i * 22, -472, Math.PI / 2, { type: 'truck', color: i === 1 ? 0xe6e2d6 : 0x4b5320 }));
    // Black Ridge reinforcements, parked out of sight down the east road
    G2.reinf = W.vehicle(640, -476, -Math.PI / 2, { type: 'truck', color: 0x3d4128 });
    W.removeSolid(G2.reinf.userData.solid); G2.reinf.visible = false; G2.rv = 16;
  },
  spawn(G) {
    const r = rng(7);
    G.actor({ id: 'tower', x: 28, z: -500, heading: 0.4, look: militia(r, { hat: 'helmet' }), shootBack: true });
    G.actor({ id: 'gate1', x: -3, z: -475, heading: 0.2, look: militia(r), cover: [-6, -471.4], shootBack: true });
    G.actor({ id: 'gate2', x: 3.5, z: -484, heading: Math.PI / 2, look: militia(r), cover: [6, -471.4], shootBack: true });
    G.actor({ id: 'patrol', x: -40, z: -473, look: militia(r), loop: true, cover: [12, -495.8], shootBack: true,
      path: [{ x: 40, z: -473, w: 3 }, { x: 40, z: -491, w: 2 }, { x: -40, z: -491, w: 4 }, { x: -40, z: -473, w: 2 }] });
    const covers = [[6, -471.4], [-6, -471.4], [12, -495.8], [33, -491.6]];
    for (let i = 0; i < 4; i++) G.actor({ id: 'rf' + i, role: 'reinf', x: 44 + i * 1.6, z: -473.4, hidden: true, look: militia(r, { hat: 'helmet', shirt: 0x3a3c2c }), cover: covers[i], shootBack: true, run: 4 });
    G.actor({ id: 'radio', role: 'radio', x: 10, z: -490.6, heading: -2.2, pose: 'sit', look: militia(r, { hat: 'cap', vest: undefined }), target: [-38.5, -509], run: 3.4 });
  },
  start(G) {
    G.say('FINCH', 'Checkpoint\'s below us, four-eighty to the gate. Two at the barrier, one walking the road, one in the tower, radio man sitting on a crate by the gate.', 1);
    G.say('FINCH', 'Suppressor hides the muzzle, not the crack. Drop one next to his friends and they\'ll know.', 1);
    G.say('FINCH', 'If anyone raises the alarm, the radio man runs for the tent under the antenna. He gets there, the convoy eats artillery.', 1);
  },
  update(dt, G) {
    if (G.timer !== null && G.timer < 60 && !G.flags.min) { G.flags.min = 1; G.say('FINCH', 'One minute. I can hear the convoy\'s engines in the valley.'); }
    if (G.flags.reinf === 1) {
      // the truck brakes to a stop at the checkpoint and its squad bails out
      const v = G2.reinf, stop = 46;
      v.visible = true;
      const dx = v.position.x - stop;
      if (dx > 0.15) {
        G2.rv = Math.min(16, Math.max(2, dx * 0.45));
        v.position.x -= Math.min(dx, G2.rv * dt); v.position.y = G.world.heightAt(v.position.x, v.position.z);
      } else {
        G.flags.reinf = 2;
        G.world.addSolid(stop, -476, 1.2, 3.2, -Math.PI / 2, v.position.y, v.position.y + 3.8, 'hard');
        G.actors.filter(a => a.role === 'reinf').forEach((a, i) => { a.show(); a.alertDelay = 0.3 + i * 0.35; });
        G.say('FINCH', 'Four of them, bailing out of the back! Drop them before they find us!');
        G.hr(12);
      }
    }
    if (G.flags.convoy) {
      for (const v of G2.convoy) {
        v.position.x += 9 * dt;
        v.position.y = G.world.heightAt(v.position.x, v.position.z);
      }
    }
  },
  onTimeout(G) { G.fail('The convoy reached a live checkpoint and was turned back under fire.'); },
  onEvent(ev, a, G) {
    if (ev === 'suspicious' && !G.flags.sus) { G.flags.sus = 1; G.say('FINCH', 'They heard that. Let them settle, or finish it fast.'); }
    if (ev === 'alert' && a.role === 'radio') G.say('FINCH', 'Radio man\'s running for the tent! Take him, now!');
    else if (ev === 'alert' && !G.flags.alert) { G.flags.alert = 1; G.say('FINCH', 'They\'re alert. Once they find us they\'ll put rounds on this ridge.'); G.hr(10); }
    if (ev === 'alarm') G.fail('The radio operator reached the radio. Black Ridge artillery is now ranging the convoy route.');
  },
  onKill(a, info, G) {
    const F = G.flags;
    const o = G.obj(a.role === 'reinf' ? 'reinf' : 'kill'); o.n++;
    if (a.role === 'radio') G.setObj('radio', { done: true });
    G.refreshObj();
    const alive = G.actors.filter(x => x.kind === 'enemy' && x.alive);
    const left = alive.filter(x => x.role !== 'reinf').length;
    if (!F.reinf && left === 0) {
      F.reinf = 1;
      G.setObj('kill', { done: true }); G.setObj('radio', { done: true }); G.setObj('time', { done: true });
      G.timerStop();
      G.say('FINCH', 'Checkpoint\'s clear.' + (G.stats.hitsTaken ? '' : ' Not a shot fired back.'));
      G.say('FINCH', 'Wait. Dust on the east road. Truck, coming in fast. Somebody called this in.', 0.3);
      G.setObj('reinf', { hidden: false });
    } else if (F.reinf && alive.length === 0) {
      G.setObj('reinf', { done: true });
      G.flags.convoy = 1;
      G.say('FINCH', 'That\'s all of them. Pass is ours.');
      G.say('KESTREL ACTUAL', 'Kestrel Actual. Convoy is rolling through Dravik. Good work, Wren. Stand by for new tasking from intelligence.', 0.5);
      G.complete(10);
    } else {
      const n = F.reinf ? alive.length : left;
      G.say('FINCH', pick(Math.random, ['Target down.', 'He\'s down.', 'Good hit.', 'Down. ' + n + ' left.']));
    }
  },
  debrief: [
    'Three trucks of medicine roll through Dravik Pass by ten o\'clock. The valley towns will make it through the month.',
    'That afternoon Kestrel passes down an intelligence package: Marek pays his fighters in cash, and the cash moves through the market town of Sel Varo in a courier\'s briefcase.'
  ]
};
const G2 = { convoy: [], reinf: null, rv: 16 };

const m3Noise = makeNoise(33);
const M3 = {
  id: 'm3', code: '03', title: 'Market Day', place: 'Sel Varo, old town square', time: '12:40, hazy sun, 19 °C',
  rifle: 'r7', zero: 100, assistZero: 550, env: ENV.noon, wind: { dir: 250, speed: 2.6, gust: 0.9 },
  player: { x: 0, z: 0, yaw: 0, pitch: -0.1 }, ambience: { birds: true }, panicOnShot: true,
  exits: [[-70, -565], [-33.5, -625], [75, -557], [0, -492], [-62, -522]],
  briefing: [
    'A courier is carrying Marek\'s payroll and contact lists through the Sel Varo market. Intelligence describes him as wearing a <b>red scarf</b> and carrying a <b>brown leather briefcase</b>.',
    'He will meet a contact in a <b>long grey coat</b> at the fountain, then leave in a <b>white sedan</b> parked on the east side of the square, guarded by two men in black.',
    '<p class="intel">The square is full of civilians, and red scarves are in fashion this winter. Positive identification before you fire. Kestrel will not cover a civilian casualty.</p>',
    'Once the first shot is fired the crowd will scatter and the courier will run for the car. Make the first one count.'
  ],
  objectives: [
    { id: 'courier', text: 'Identify and eliminate the courier' },
    { id: 'civ', text: 'No civilian casualties' },
    { id: 'contact', text: 'Optional: eliminate the contact in grey', optional: true }
  ],
  conditions: 'Light, shifting breeze from the right, about 2 to 3 m/s. Midday haze. Range to the fountain about 570 m.',
  map: { range: 700, marks: [[0, -562, 'x', 'fountain'], [40, -557, 'b', 'car'], [-33.5, -612, 'e', 'courier enters']], boxes: [[-44, -600, 10, 10], [-22, -600, 12, 10], [-8, -600, 10, 10], [5, -600, 11, 10], [18, -600, 10, 10], [31, -600, 10, 10], [44, -600, 10, 10], [-44, -575, 9, 14], [-44, -555, 9, 14], [-44, -538, 9, 14], [46, -582, 9, 16], [46, -534, 9, 16], [-40, -510, 10, 7], [-21, -510, 9, 7], [22, -510, 9, 7], [41, -510, 10, 7]] },
  terrain: {
    seed: 33, palette: { grass: 0x8f8a5a, grass2: 0xa39a66, dirt: 0x9a8562, rock: 0x9a917f },
    colorFn(x, z, y, slope, c) { if (Math.abs(x) < 60 && z < -490 && z > -630) c.setHex(0xb3a48a); },
    height(x, z) {
      const n = m3Noise, ax = Math.abs(x);
      let h = 10;
      const t = clamp((z + 480) / 480, 0, 1); h += 60 * t * t;
      if (z > 0) h += z * 0.15;
      h += n.fbm(x * 0.006, z * 0.006, 4) * 26 * smoothstep(170, 420, ax);
      h += smoothstep(-660, -1200, z) * 150 * (0.5 + 0.5 * n.ridge(x * 0.002, z * 0.002, 4));
      h += n.fbm(x * 0.02, z * 0.02, 2) * (z > -470 ? 1.4 : 0.2) * (1 - smoothstep(-490, -470, z) * 0);
      return h;
    }
  },
  build(W) {
    W.setFocus(0, 10, -560);
    const r = rng(31);
    const walls = [0xd8c39a, 0xe6dccb, 0xc98f6a, 0xe0c9b8, 0xd2b07a, 0xbfb09a, 0xe8d9b5];
    const roofs = [0xa04a30, 0x8f4430, 0xb05a3a];
    for (const [x, w] of [[-44, 10], [-22, 12], [-8, 10], [5, 11], [18, 10], [31, 10], [44, 10]]) W.house(x, -600, { w, d: 10, h: 8 + r() * 5, wall: pick(r, walls), roof: pick(r, roofs) });
    for (const z of [-575, -555, -538]) W.house(-44, z, { w: 14, d: 9, h: 7 + r() * 4, rot: Math.PI / 2, wall: pick(r, walls), roof: pick(r, roofs) });
    for (const z of [-582, -534]) W.house(46, z, { w: 16, d: 9, h: 8 + r() * 4, rot: Math.PI / 2, wall: pick(r, walls), roof: pick(r, roofs) });
    for (const [x, w] of [[-40, 10], [-21, 9], [22, 9], [41, 10]]) W.house(x, -510, { w, d: 7, h: 3.6, type: 'flat', wall: pick(r, walls) });
    // second ring and church
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, R = 95 + r() * 30; const x = Math.cos(a) * R, z = -560 + Math.sin(a) * R * 0.8; if (z > -520) continue; W.house(x, z, { w: 9 + r() * 5, d: 8 + r() * 3, h: 7 + r() * 6, rot: a, wall: pick(r, walls), roof: pick(r, roofs) }); }
    W.house(-56, -628, { w: 7, d: 7, h: 26, type: 'gable', wall: 0xd9ccb0, roof: 0x7a3a28 });
    W.house(-42, -640, { w: 18, d: 12, h: 12, wall: 0xd9ccb0, roof: 0x8a4430 });
    W.fountain(0, -562);
    for (const [x, z, c] of [[-18, -547, 0xb5462f], [-9, -546, 0x5a8a4a], [12, -545, 0x3a6ab0], [21, -575, 0xd9a441], [-20, -579, 0xb5462f], [10, -580, 0x3a8a8a], [-27, -560, 0xe0ddd2]]) W.stall(x, z, 0, c);
    const car = W.vehicle(40, -557, Math.PI / 2, { type: 'car', color: 0xe9e9e4 });
    G3.car = car;
    W.vehicle(-30, -520, 0.2, { type: 'car', color: 0x7a2a2a });
    W.vehicle(60, -548, Math.PI / 2, { type: 'car', color: 0x2a3a5a });
    for (const [x, z] of [[-30, -534], [30, -534], [-30, -590], [30, -590]]) W.lamp(x, z, 5);
    W.flag(-33, -533, 8, 0x2d5aa0); W.flag(33, -589, 8, 0x2d5aa0);
    W.flag(-56, -628 + 0, 4, 0xd0b030, W.heightAt(-56, -628) + 26 + 2);
    W.road([[0, -492], [0, -440], [-10, -300], [-40, -150], [-60, 0]], 5, 0x8a7e68);
    W.road([[44, -557], [120, -560], [300, -540]], 6, 0x8a7e68);
    const avoid = (x, z) => (Math.abs(x) < 140 && z < -470 && z > -700) || (Math.abs(x) < 70 && z > -470 && z < 20) || Math.hypot(x, z) < 30;
    W.forest(260, 301, { area: [-900, 900, -1200, 300], avoid, kind: 'cypress', hMin: 9, hMax: 15, crown: 0x2f4a30 });
    W.forest(700, 302, { area: [-600, 600, -460, 200], avoid, kind: 'olive', hMin: 4, hMax: 6, crown: 0x7d8a5a, trunk: 0x5a4a3a });
    W.grass(0, 0, 600, 18, 0x9a9060);
  },
  spawn(G) {
    const r = rng(77);
    const red = 0xb3201c;
    for (let i = 0; i < 24; i++) {
      const o = { kind: 'civ', x: -28 + r() * 56, z: -588 + r() * 52, walk: 1.0 + r() * 0.5, run: 3.6 + r(), look: civ(r) };
      if (i < 4) o.look.scarf = red;
      if (i === 4) { o.look.case = true; o.look.caseColor = 0x5a3a1e; }
      if (i === 5) { o.look.case = true; o.look.caseColor = 0x222222; o.look.scarf = red; }
      if (i === 6) { o.look.coat = 0x8b8d90; o.look.longCoat = true; }
      G.actor(o);
    }
    G.actor({ id: 'courier', kind: 'vip', key: true, name: 'Courier', x: -33.5, z: -614, hidden: true, walk: 1.35, run: 3.6,
      look: { shirt: 0x34404d, coat: 0x34404d, pants: 0x262626, skin: 0xc48d68, hair: 0x1a1410, scarf: red, case: true, caseColor: 0x6a4524 },
      path: [{ x: -33.5, z: -596 }, { x: -20, z: -580 }, { x: -4.6, z: -566.4, w: 16, h: Math.PI * 0.75, talk: true, ev: 'meet' }, { x: 8, z: -566, ev: 'leave' }, { x: 22, z: -560 }, { x: 37, z: -555.4 }],
      endEvent: 'escape', exit: [37, -555.4] });
    G.actor({ id: 'contact', kind: 'vip', name: 'Contact', x: -2.6, z: -568.6, heading: -Math.PI * 0.25, state: 'idle',
      look: { shirt: 0x8b8d90, coat: 0x8b8d90, longCoat: true, pants: 0x2a2a2a, skin: 0xe3b896, hair: 0x9c9c9c },
      exit: [-70, -565], endEvent: 'contactGone' });
    G.actor({ id: 'bg1', x: 36, z: -552, heading: -1.8, look: { shirt: 0x161616, pants: 0x1c1c1c, skin: 0xb98a68, hair: 0x1a1410 } });
    G.actor({ id: 'bg2', x: 44.5, z: -561, heading: -2.6, look: { shirt: 0x161616, pants: 0x1c1c1c, skin: 0xa8754f, hair: 0x1a1410 } });
  },
  start(G) {
    G.say('FINCH', 'Sel Varo market. Range to the fountain, five-seventy. Wind\'s light, coming off the hills on our right.', 1);
    G.say('FINCH', 'Look at all those red scarves. The briefcase is the tell.', 1);
    G.say('KESTREL ACTUAL', 'Kestrel Actual. Positive ID before you fire, Wren. A civilian casualty ends this operation.', 1);
  },
  update(dt, G) {
    const c = G.byId('courier');
    if (c.hidden && G.time > 6 && c.state !== 'gone') { c.show(); G.say('FINCH', 'Movement, north-west alley. Red scarf, briefcase in his right hand. That\'s our courier.', 1.5); }
    for (const a of G.actors) {
      if (a.kind === 'civ' && a.alive && a.state === 'patrol' && !a.path) {
        a.path = [{ x: -28 + Math.random() * 56, z: -588 + Math.random() * 52, w: 2 + Math.random() * 7 }]; a.pi = 0;
      }
      if (a.kind === 'civ' && a.alive && a.state === 'idle') { a.state = 'patrol'; a.wait = Math.random() * 6; }
    }
    if (G.flags.metT && G.time > G.flags.metT + 18 && !G.flags.contactLeft) {
      const k = G.byId('contact');
      if (k.alive && k.state === 'idle') { G.flags.contactLeft = 1; k.state = 'patrol'; k.path = [{ x: -18, z: -565 }, { x: -40, z: -565 }, { x: -70, z: -565 }]; k.pi = 0; }
    }
    if (G.flags.carGo) {
      const v = G3.car; G3.carV = Math.min(14, (G3.carV || 0) + 5 * dt);
      v.position.x += G3.carV * dt; v.position.y = G.world.heightAt(v.position.x, v.position.z);
    }
  },
  onEvent(ev, a, G) {
    if (ev === 'meet') { G.flags.metT = G.time; G.byId('contact').talking = true; G.say('FINCH', 'He\'s stopped at the fountain. Grey coat, that\'s the contact. Clock\'s running.'); }
    if (ev === 'leave') { G.byId('contact').talking = false; G.say('FINCH', 'He\'s walking for the white sedan. Don\'t let him reach it.'); }
    if (ev === 'escape' && a.id === 'courier') {
      a.despawn(); G.flags.carGo = 1; G.world.removeSolid(G3.car.userData.solid);
      G.setObj('courier', { failed: true });
      G.fail('The courier reached the white sedan and was driven out of Sel Varo.', 4);
    }
    if (ev === 'escape' && a.id === 'contact') a.despawn();
    if (ev === 'contactGone') a.despawn();
    if (ev === 'panic' && !G.flags.panic) { G.flags.panic = 1; G.say('FINCH', 'Square\'s panicking. He\'ll run for the car!'); }
  },
  onKill(a, info, G) {
    if (a.kind === 'civ') {
      G.setObj('civ', { failed: true });
      G.fail('A civilian was killed. Kestrel has aborted the operation and is pulling you out.');
      return;
    }
    if (a.id === 'courier') {
      G.setObj('courier', { done: true });
      G.say('FINCH', 'Courier down. Briefcase is lying right next to him.');
      G.say('KESTREL ACTUAL', 'Confirmed. Leave the briefcase. A local team will recover it. You are not to go near it.', 0.5);
      G.say('FINCH', '...Since when do we leave intel lying in the street?', 0.5);
      G.complete(12);
    } else if (a.id === 'contact') {
      G.setObj('contact', { done: true }); G.say('FINCH', 'Contact\'s down too.');
    } else G.say('FINCH', 'Bodyguard down.');
  },
  debrief: [
    'Kestrel\'s local team never arrives. Finch goes down into the square himself and comes back with the briefcase before the police do.',
    'Most of it is Black Ridge payroll. But one sheet is a movement schedule for Team Saber, a reconnaissance unit that is supposed to exist only on Kestrel\'s own operations board.',
    'Someone in your own chain of command is talking to Marek.'
  ]
};
const G3 = { car: null, carV: 0 };

const m4Noise = makeNoise(44);
const SABER_PATH = [
  { x: 250, z: -392 }, { x: 170, z: -391, w: 3 }, { x: 90, z: -389, w: 3 }, { x: 10, z: -392, w: 4 }, { x: -80, z: -390, w: 3 }, { x: -170, z: -394, w: 3 }, { x: -270, z: -396 }
];
const WAVES = [
  { at: 0, call: 'Two moving out of the north treeline, east end. They\'re heading for the gaps between the houses.', units: [[150, -570, 145, -432], [205, -575, 210, -431]] },
  { at: 1, call: 'Three more. Two coming through the north gaps, one in the field on our side of the street.', units: [[90, -600, 80, -429], [125, -290, 115, -338], [30, -585, 25, -430]] },
  { at: 2, call: 'Contacts again, centre of the village, three of them. One\'s on the near side.', units: [[-30, -590, -30, -432], [55, -290, 20, -340], [-100, -590, -95, -430]] },
  { at: 3, call: 'They\'re throwing everything at them. Three, west of centre.', units: [[-160, -600, -155, -432], [-120, -285, -130, -340], [-60, -295, -50, -338]] },
  { at: 4, call: 'Last group, near the crossing! Three shooters!', units: [[-215, -600, -210, -432], [-255, -300, -240, -340], [-150, -575, -150, -446]] }
];
const M4 = {
  id: 'm4', code: '04', title: 'Blackwater', place: 'Blackwater village, Karsk lowlands', time: '01:20, heavy rain, 3 °C',
  rifle: 'r7', zero: 400, env: ENV.night, wind: { dir: 95, speed: 5.5, gust: 1.8 }, nightVision: true,
  player: { x: 0, z: 0, yaw: 0, pitch: -0.15 }, ambience: { night: true, rain: true },
  briefing: [
    'Team Saber is extracting a defector from Marek\'s staff: a logistics officer who claims to have proof that someone inside Velmoran command has been feeding Black Ridge every movement order for a year.',
    'Saber will move west down the main street of Blackwater village to the river crossing. Black Ridge patrols are converging on the village. You and Finch are on the ridge 400 metres south. You are overwatch.',
    '<p class="intel">Press N for night vision. Saber wear infrared strobes that blink only under NV. Anyone without a strobe moving toward them is hostile.</p>',
    'When shooters set up within range of the team, Saber halts and takes fire. The longer they shoot, the more of Saber you lose.'
  ],
  objectives: [
    { id: 'team', text: 'Keep Team Saber alive', pct: 100 },
    { id: 'extract', text: 'Saber reaches the river crossing' }
  ],
  conditions: 'Night, heavy rain, gusting crosswind from the left at 5 to 7 m/s. Rifle zeroed at 400 m.',
  map: { range: 600, marks: [[250, -392, 'f', 'Saber start'], [-270, -396, 'x', 'crossing'], [150, -570, 'e'], [0, -580, 'e'], [-150, -580, 'e']], roads: [[[300, -390], [-300, -396]]], boxes: [[-200, -362, 9, 8], [-90, -362, 9, 8], [60, -362, 9, 8], [170, -362, 9, 8], [-240, -418, 10, 8], [-180, -418, 10, 8], [-130, -418, 10, 8], [-60, -418, 10, 8], [0, -418, 10, 8], [50, -418, 10, 8], [110, -418, 10, 8], [180, -418, 10, 8], [240, -418, 10, 8]] },
  terrain: {
    seed: 44, palette: { grass: 0x4d5536, grass2: 0x5a5a3c, dirt: 0x4a4032, rock: 0x5a5852 },
    height(x, z) {
      const n = m4Noise, ax = Math.abs(x);
      let h = 15;
      const t = clamp((z + 270) / 270, 0, 1); h += 55 * t * t;
      if (z > 0) h += z * 0.2;
      h += smoothstep(-580, -1000, z) * 110 * (0.5 + 0.5 * n.ridge(x * 0.002, z * 0.002, 4));
      h += smoothstep(380, 900, ax) * 140 * (0.5 + 0.5 * n.ridge(x * 0.002 + 5, z * 0.002, 4));
      h += n.fbm(x * 0.015, z * 0.015, 3) * (z > -270 ? 1.5 : 0.6);
      h -= (1 - smoothstep(6, 14, Math.abs(x + 285))) * 4 * smoothstep(-200, -260, z);
      return h;
    }
  },
  build(W) {
    W.setFocus(0, 15, -400);
    const r = rng(41);
    const walls = [0xb8ad98, 0xa89d88, 0xc4b8a2, 0x9a907e];
    for (const x of [-200, -90, 60, 170]) W.house(x, -362, { w: 9, d: 8, h: 5 + r() * 2, wall: pick(r, walls), roof: 0x5a3a2a, lit: r() < 0.6 ? 2 : 0 });
    for (const x of [-240, -180, -130, -60, 0, 50, 110, 180, 240]) W.house(x, -418, { w: 10, d: 8, h: 5 + r() * 3, wall: pick(r, walls), roof: 0x5a3a2a, lit: r() < 0.5 ? 2 : 0 });
    for (let i = 0; i < 14; i++) W.house(-260 + r() * 520, -470 - r() * 60, { w: 8 + r() * 4, d: 7 + r() * 3, h: 4 + r() * 3, rot: r() * 0.4 - 0.2, wall: pick(r, walls), roof: 0x4a3426, lit: r() < 0.3 ? 1 : 0 });
    W.road([[330, -390], [0, -391], [-330, -396]], 6, 0x3a3a36);
    for (const x of [-120, 30, 150]) {
      W.lamp(x, -382, 5, true);
      const L = new THREE.PointLight(0xffc07a, 60, 55, 1.4);
      L.position.set(x + 0.8, W.heightAt(x, -382) + 4.8, -382); W.scene.add(L);
    }
    W.flag(-60, -440, 7, 0x8a8a8a); W.flag(140, -340, 7, 0x8a8a8a); W.flag(-230, -350, 7, 0x8a8a8a);
    W.water(-292, -278, -900, -200, 11.6, 0x1a2a30);
    const avoid = (x, z) => (z > -560 && z < -300) || (Math.abs(x) < 120 && z > -300 && z < 20) || Math.hypot(x, z) < 30;
    W.forest(1500, 401, { area: [-1200, 1200, -1200, 300], avoid, kind: 'pine', hMin: 10, hMax: 18, crown: 0x1f2e22 });
    W.forest(300, 402, { area: [-400, 400, -300, 0], avoid: (x, z) => Math.abs(x) < 110 || Math.hypot(x, z) < 30, kind: 'broad', hMin: 6, hMax: 10, crown: 0x2c3a26 });
    W.grass(0, 0, 600, 18, 0x4a5233);
  },
  spawn(G) {
    const r = rng(9);
    const gear = (o = {}) => ({ shirt: 0x2b3028, pants: 0x262a24, vest: 0x1d201b, hat: 'helmet', hatColor: 0x2a2e26, rifle: true, strobe: true, pack: 0x2a2e26, skin: pick(r, SKIN), ...o });
    const team = [];
    team.push(G.actor({ id: 's1', kind: 'friendly', x: 250, z: -392, heading: -Math.PI / 2, walk: 2.4, look: gear(), path: SABER_PATH.slice(1).map(p => ({ ...p })), endEvent: 'extract', state: 'scripted' }));
    for (let i = 1; i < 5; i++) {
      const def = i === 2;
      team.push(G.actor({ id: def ? 'defector' : 's' + (i + 1), kind: 'friendly', x: 250 + i * 3.5, z: -392, heading: -Math.PI / 2, walk: 2.4, state: 'follow', look: def ? { shirt: 0x4a4038, coat: 0x4a4038, pants: 0x2a2a2a, skin: 0xd9a882, hair: 0x2a2a2a } : gear() }));
    }
    for (let i = 1; i < team.length; i++) team[i].lead = team[i - 1];
    G.flags.team = team; G.flags.hp = 100; G.flags.wave = 0;
    for (const [wi, w] of WAVES.entries()) for (const u of w.units) {
      G.actor({ kind: 'enemy', role: 'attacker', wave: wi, x: u[0], z: u[1], fp: [u[2], u[3]], hidden: true, engageR: 115, run: 3.2, look: militia(r, { shirt: 0x3a3a2e }) });
    }
  },
  start(G) {
    G.say('SABER ONE', 'Overwatch, Saber One. Five pax including the package. Moving west through Blackwater in thirty.', 1);
    G.say('FINCH', 'Hit N for night vision. Their strobes blink under NV. Anything without a strobe walking toward them is fair game.', 1);
    G.say('FINCH', 'Wind\'s gusting five to seven from the left, and it\'s hosing rain. Hold well into it.', 1);
    G.hint('Press N for night vision', 7);
  },
  update(dt, G) {
    const F = G.flags, team = F.team, lead = team[0];
    if (G.time > 5 && lead.state === 'scripted' && !F.done) lead.state = 'patrol';
    // waves trigger by leader progress
    const reached = lead.pi; // index of next waypoint
    while (F.wave < WAVES.length && (F.wave === 0 ? G.time > 7 : reached >= WAVES[F.wave].at)) {
      const w = WAVES[F.wave];
      for (const a of G.actors) if (a.o.wave === F.wave && a.hidden) { a.show(); a.state = 'assault'; a.fp = a.o.fp; }
      G.say('FINCH', w.call);
      F.wave++;
    }
    let engaging = 0;
    for (const a of G.actors) if (a.kind === 'enemy' && a.alive && a.engaging) {
      engaging++;
      a.engT = (a.engT || 0) + dt;
      if (a.engT > 5 && Math.random() < 0.02 * dt * 1) { G.killBy(a, 'Saber'); G.say('SABER ONE', 'Got one of them ourselves!'); }
      if (Math.random() < dt * 0.8) G.muzzle(a);
    }
    const alive = team.filter(t => t.alive);
    if (engaging > 0 && alive.length) {
      F.hp -= engaging * 2.3 * dt;
      if (lead.alive) lead.wait = Math.max(lead.wait, 0.4);
      if (!F.pinned) { F.pinned = 1; G.say('SABER ONE', 'Contact! We\'re pinned, Wren. Need those shooters gone!'); }
      if (Math.random() < dt * 1.2) G.teamFire(alive);
    } else if (F.pinned && engaging === 0) { F.pinned = 0; G.say('SABER ONE', pick(Math.random, ['Clear. Moving.', 'Thanks, Overwatch. Pushing on.', 'That\'s the last of them here. Moving.'])); }
    const losses = [[70, 4], [45, 3], [22, 1]];
    for (const [thr, idx] of losses) if (F.hp < thr && team[idx].alive) { G.killBy(team[idx], 'enemy'); G.say('SABER ONE', idx === 1 ? 'Saber Two is down! Keep them off us!' : 'Man down! Man down!'); }
    G.setObj('team', { text: `Keep Team Saber alive (${Math.max(0, Math.round(F.hp))}%)` }, true);
    if (F.hp <= 0 && !F.done) { F.done = 1; G.fail('Team Saber was overrun in the main street. The defector did not survive the night.'); }
    let cx = 0, cz = 0;
    for (const t of alive) { cx += t.pos.x; cz += t.pos.z; }
    G.teamPos = alive.length ? { x: cx / alive.length, z: cz / alive.length } : null;
  },
  onEvent(ev, a, G) {
    if (ev === 'extract' && !G.flags.done) {
      G.flags.done = 1;
      for (const x of G.actors) if (x.kind === 'enemy' && x.alive) x.engaging = false;
      G.setObj('extract', { done: true }); G.setObj('team', { done: true });
      G.say('SABER ONE', 'Saber at the crossing. Package is safe.');
      G.say('SABER ONE', 'Wren... he talked the whole walk. He says the leak is Kestrel. Colonel Vance gave Marek our route.', 0.5);
      G.say('FINCH', 'The courier\'s schedule. That\'s how they knew Saber existed.', 0.5);
      G.say('KESTREL ACTUAL', 'Wren, Kestrel Actual. Return to base immediately. Do not, repeat, do not make contact with Saber.', 0.5);
      G.say('FINCH', 'Wren? I\'m not going back. Are you?', 0.8);
      G.complete(20);
    }
  },
  onKill(a, info, G) {
    if (a.kind === 'friendly') { G.flags.hp = Math.min(G.flags.hp, 60); G.say('FINCH', 'Wren! That was Saber! Check your target!'); G.stats.friendly = (G.stats.friendly || 0) + 1; if (a.id === 'defector') G.fail('You shot the defector. There is no one left to say who betrayed Saber.'); return; }
    if (a.kind === 'enemy') G.say('FINCH', pick(Math.random, ['Down.', 'Hit. He\'s down.', 'Good kill.', 'Shooter down.']));
  },
  debrief: [
    'Saber brings the defector out across the river at dawn. His name is Anton Rell. He was Marek\'s quartermaster, and he kept copies of everything.',
    'Bank transfers. Radio logs. A year of Velmoran movement orders, each one passed to Black Ridge within hours of being issued. Every message carries the same authentication code: KESTREL.',
    'Rell has one more piece of news. Tomorrow at dusk, Colonel Vance meets General Marek in person on the crest of the Kazar Dam, to sign over the southern provinces.'
  ]
};


const m5Noise = makeNoise(55);
const M5 = {
  id: 'm5', code: '05', title: 'Long Shadow', place: 'Kazar Dam, southern provinces', time: '18:05, dusk, 6 °C',
  rifle: 'lr', zero: 100, assistZero: 1400, env: ENV.dusk, wind: { dir: 70, speed: 4.0, gust: 1.2 }, final: true,
  player: { x: 0, z: 0, yaw: 0, pitch: -0.045 }, ambience: {},
  briefing: [
    'Rell\'s files leave no doubt. Colonel Adrian Vance has been selling Velmoran movements to Dorin Marek for a year. Tonight the two of them meet on the crest of the Kazar Dam to finalise the handover of the southern provinces.',
    'Your last orders from Kestrel, which means from Vance, were to stand down and return to base. Instead you and Finch are 1,400 metres up the mountainside with the LR-338 and enough light for a dozen rounds.',
    '<p class="intel">Marek: olive uniform, black beret. Vance: long tan coat, grey hair, no hat. When the meeting ends Marek walks west to his SUV, Vance east to his car. The first shot will send them both running.</p>',
    'Officially, no one sent you. Who you stop on that dam is your decision, and the story ends the way you shoot it.'
  ],
  objectives: [
    { id: 'marek', text: 'General Marek (black beret)', optional: true },
    { id: 'vance', text: 'Colonel Vance (tan coat)', optional: true }
  ],
  conditions: 'Quartering wind from the left, 3 to 5 m/s, stronger over the reservoir. Range to the crest about 1,410 m. Flight time over two seconds.',
  map: { range: 1500, marks: [[-2, -1400, 'e', 'Marek'], [2, -1400, 'e', 'Vance'], [-145, -1400, 'b', 'SUV'], [145, -1400, 'b', 'car']], roads: [[[-175, -1400], [175, -1400]]] },
  terrain: {
    seed: 55, palette: { grass: 0x6d6a48, grass2: 0x7f7650, dirt: 0x6a5a48, rock: 0x7a7066, snowLine: 520 },
    height(x, z) {
      const n = m5Noise, ax = Math.abs(x);
      let h = 40 + n.fbm(x * 0.01, z * 0.01, 3) * 3;
      const t = clamp((z + 1150) / 1150, 0, 1); h += 150 * t * t;
      if (z > 0) h += z * 0.25;
      h += smoothstep(115, 240, ax) * 280 * (0.75 + 0.25 * n.ridge(x * 0.003, z * 0.003, 4));
      h += smoothstep(-1450, -2600, z) * 120 * n.ridge(x * 0.002, z * 0.002, 4);
      h -= (1 - smoothstep(6, 16, ax)) * 3 * smoothstep(-900, -1000, z);
      const r = Math.hypot(x, z + 1200);
      h += smoothstep(1700, 3000, r) * 380 * n.ridge(x * 0.0013, z * 0.0013, 5);
      return h;
    }
  },
  build(W) {
    const Y = 110, Z = -1400;
    W.setFocus(0, Y, Z);
    // dam body: vertical upstream face, sloped downstream face toward the shooter
    const shape = new THREE.Shape();
    shape.moveTo(-5, Y); shape.lineTo(5, Y); shape.lineTo(5, Y - 5); shape.lineTo(52, 32); shape.lineTo(-5, 32); shape.closePath();
    const geo = W.track(new THREE.ExtrudeGeometry(shape, { depth: 350, bevelEnabled: false }));
    geo.translate(0, 0, -175); geo.rotateY(-Math.PI / 2);
    const dam = new THREE.Mesh(geo, W.mat(0xa8a296));
    dam.position.z = Z; dam.castShadow = true; dam.receiveShadow = true; W.scene.add(dam);
    W.platforms.push({ x0: -175, x1: 175, z0: Z - 5, z1: Z + 5, y: Y });
    W.addSolid(0, Z, 175, 5, 0, 30, Y, 'hard');
    for (let k = 0; k < 6; k++) { const zEnd = Z + 5 + (k + 1) * 8; W.addSolid(0, (Z + 5 + zEnd) / 2, 175, (zEnd - Z - 5) / 2, 0, 30, Y - 5 - k * 12); }
    W.box(350, 1.05, 0.35, 0xb8b2a6, 0, Y + 0.52, Z + 4.8); W.addSolid(0, Z + 4.8, 175, 0.18, 0, Y, Y + 1.05);
    W.box(350, 1.05, 0.35, 0xb8b2a6, 0, Y + 0.52, Z - 4.8); W.addSolid(0, Z - 4.8, 175, 0.18, 0, Y, Y + 1.05);
    W.box(7, 4.2, 3.6, 0x8f8a80, -62, Y + 2.1, Z - 2.6); W.addSolid(-62, Z - 2.6, 3.5, 1.8, 0, Y, Y + 4.2);
    W.box(7.4, 0.3, 4, 0x6b6660, -62, Y + 4.3, Z - 2.6);
    for (let x = -157; x <= 157; x += 35) W.lamp(x, Z + 4.4, 6, true, Y);
    for (const x of [-110, 0, 110]) W.flag(x, Z + 4.4, 6, 0xd9d4c4, Y);
    W.windsock(28, -700, 6); W.windsock(-30, -320, 6);
    G5.suv = W.vehicle(-148, Z - 0.5, Math.PI / 2, { type: 'suv', color: 0x1c1f1c, y: Y });
    G5.car = W.vehicle(148, Z + 0.5, -Math.PI / 2, { type: 'car', color: 0x111214, y: Y });
    W.water(-600, 600, -3200, Z - 5, Y - 4, 0x3a4a56);
    W.water(-10, 10, Z + 52, -880, 40.4, 0x4a5a60);
    W.road([[-8, -880], [-14, -500], [-40, -200], [-60, 0]], 4, 0x6a6052);
    W.powerLine([[60, -1300], [70, -1000], [70, -700], [60, -400], [40, -100]], 11);
    const avoid = (x, z) => (Math.abs(x) < 40 && z < -850) || Math.hypot(x, z) < 40 || (z < -1350 && z > -1420);
    W.forest(1800, 501, { area: [-1400, 1400, -2600, 500], avoid, kind: 'pine', hMin: 10, hMax: 19, crown: 0x2c3d2c, maxSlope: 1.2 });
    W.rocks(300, 502, { area: [-500, 500, -1300, 100], avoid, sMin: 1, sMax: 6, color: 0x7a7066 });
    W.grass(0, 0, 700, 20, 0x6d6a48);
  },
  spawn(G) {
    const r = rng(5);
    const Z = -1400;
    G.actor({ id: 'marek', kind: 'vip', key: true, name: 'Marek', x: -26, z: Z - 0.4, heading: Math.PI / 2, walk: 1.25, run: 3.0,
      look: { shirt: 0x3e4a33, pants: 0x3e4a33, hat: 'beret', hatColor: 0x111111, skin: 0xb98a68, shoes: 0x111111 },
      path: [{ x: -1.5, z: Z - 0.3, h: Math.PI / 2, w: 9999, talk: true }], exit: [-141, Z - 0.5], endEvent: 'escape' });
    G.actor({ id: 'vance', kind: 'vip', key: true, name: 'Vance', x: 24, z: Z + 0.2, heading: -Math.PI / 2, walk: 1.25, run: 3.0,
      look: { shirt: 0xb39a6c, coat: 0xb39a6c, longCoat: true, pants: 0x4a4038, hair: 0xa8a8a8, skin: 0xd6a888 },
      path: [{ x: 1.5, z: Z + 0.1, h: -Math.PI / 2, w: 9999, talk: true }], exit: [141, Z + 0.5], endEvent: 'escape' });
    G.actor({ id: 'g1', x: -9, z: Z - 3, heading: Math.PI * 0.8, look: militia(r, { hat: 'beret', hatColor: 0x111111 }) });
    G.actor({ id: 'g2', x: -10, z: Z + 3, heading: 0.3, look: militia(r, { hat: 'beret', hatColor: 0x111111 }) });
    G.actor({ id: 'g3', x: -142, z: Z + 2.5, heading: 0.5, look: militia(r) });
    G.actor({ id: 'd1', x: 141, z: Z + 2.6, heading: -0.4, look: { shirt: 0x1c1c1c, pants: 0x1c1c1c, skin: 0xc48d68, hair: 0x2a2a2a } });
  },
  start(G) {
    G.say('FINCH', 'Range to the crest, fourteen hundred and ten. Over two seconds of flight with the three-three-eight.', 1);
    G.say('FINCH', 'Wind\'s quartering left to right, three to five. Read the flags on the dam, not the windsocks up here.', 1);
    G.say('FINCH', 'Beret, walking in from the west. That\'s Marek. And from the east, the tan coat...', 1.5);
    G.say('FINCH', 'That\'s Vance. I really didn\'t want it to be true.', 0.5);
    G.say('FINCH', 'Your call, Wren. Whatever you decide, I\'m with you.', 2);
  },
  update(dt, G) {
    const F = G.flags;
    if (!F.split && G.time > 55) {
      F.split = 1;
      G.say('FINCH', 'They\'re shaking hands. It\'s done. They\'re splitting up.');
      for (const id of ['marek', 'vance']) {
        const a = G.byId(id);
        if (a.alive && a.state === 'patrol') { a.path = [{ x: a.o.exit[0], z: a.o.exit[1] }]; a.pi = 0; a.wait = 0; a.talking = false; }
      }
    }
    for (const [key, veh] of [['marekGone', G5.suv], ['vanceGone', G5.car]]) {
      if (F[key]) { F[key + 'V'] = Math.min(16, (F[key + 'V'] || 0) + 6 * dt); const dir = veh === G5.suv ? -1 : 1; veh.position.x += dir * F[key + 'V'] * dt; if (Math.abs(veh.position.x) > 230) veh.visible = false; }
    }
    const res = id => { const a = G.byId(id); return !a.alive ? 'dead' : F[id + 'Gone'] ? 'gone' : null; };
    if (!F.over && res('marek') && res('vance')) {
      F.over = 1;
      const m = res('marek') === 'dead', v = res('vance') === 'dead';
      G.result.ending = m && v ? 'both' : m ? 'marek' : v ? 'vance' : 'none';
      G.complete(m || v ? 7 : 5);
    }
  },
  onEvent(ev, a, G) {
    if (ev === 'escape' && (a.id === 'marek' || a.id === 'vance')) {
      a.despawn(); G.flags[a.id + 'Gone'] = 1;
      G.world.removeSolid((a.id === 'marek' ? G5.suv : G5.car).userData.solid);
      G.setObj(a.id, { failed: true });
      G.say('FINCH', a.id === 'marek' ? 'Marek\'s in the SUV. He\'s gone.' : 'Vance made his car. He\'s gone.');
    }
    if (ev === 'alert' && a.kind === 'vip' && !G.flags.run) { G.flags.run = 1; G.say('FINCH', 'They heard it! They\'re running for the vehicles!'); }
  },
  onKill(a, info, G) {
    if (a.id === 'marek') { G.setObj('marek', { done: true }); G.say('FINCH', 'Marek\'s down. Black Ridge just lost its head.'); }
    else if (a.id === 'vance') { G.setObj('vance', { done: true }); G.say('FINCH', 'Vance is down. That\'s for Saber.'); }
    else G.say('FINCH', 'That was a guard, Wren.');
  },
  debrief: []
};
const G5 = { suv: null, car: null };

export const MISSIONS = [M1, M2, M3, M4, M5];
