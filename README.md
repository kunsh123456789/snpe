# Long Shadow

A story-driven, realistic sniper game that runs in the browser (Three.js, no build step).

You play Sergeant Mara Kovač, callsign WREN, a marksman in the fictional republic of Velmora, with
your spotter Corporal Teo "Finch" Lind. Over five missions you uncover a traitor in your own chain of
command, and the final shot decides which of four endings you get.

| # | Mission | Setting | What it asks of you |
|---|---------|---------|---------------------|
| 01 | Cold Bore | Dawn qualification range | Steel plates at 200, 400, 600 and 900 m, plus a bonus sled running across the lane |
| 02 | Dravik Pass | Mountain checkpoint, ~480 m | Five militia with a suppressed rifle; stop the radio operator; then a truck of reinforcements arrives and shoots back |
| 03 | Market Day | Crowded town square, ~570 m | Identify the courier among civilians and red-scarf decoys; no civilian casualties |
| 04 | Blackwater | Night, rain, gusting wind | Overwatch for Team Saber with night vision; attackers set up on firing positions |
| 05 | Long Shadow | Dam crest at 1,400 m, dusk | Two targets, one choice; your shots decide the ending |

## Difficulty and scoring

- **Recruit** (default): an orange diamond in the scope marks exactly where the bullet will land,
  traced along its real flight path with drop and wind. Finch marks enemies, targets and friendlies,
  your aim is steadier, and wounds heal if you go a few seconds without being hit. Moving targets are
  led for you: keep the diamond on a walking man and the shot goes where he will be ("AUTO-LEAD").
- **Marksman**: the diamond shows drop only, so you hold for the wind yourself. A blue ring ahead of
  each moving target shows where he will be when the round arrives: put the diamond in the ring. The
  diamond turns red only when the shot will connect. Markers stay on.
- **Realistic**: no aids. Laser the range, dial your zero and read the wind from the flags. After a
  miss on a moving target, Finch calls how many mils to lead him.

Every hit scores points under the crosshair: headshots, long shots, moving targets, unaware targets
and quick chains of kills all add bonuses, and each mission keeps your best score. Headshots, key
targets, the last enemy standing and some long shots play out in a slow-motion bullet camera (click
to skip).

## Realism

- **Ballistics**: point-mass model with gravity and quadratic drag computed against the moving air, so
  bullet drop, time of flight and wind drift all come from the physics (`js/ballistics.js`). The
  .308 goes transonic near 900 m; the .338 stays supersonic past 1,400 m.
- **Scope**: first-focal-plane mil-dot reticle, 4–30× zoom, adjustable zero in 50 m steps, laser
  rangefinder. One mil is one metre at 1,000 m.
- **Shooter**: breathing cycle and heart-rate-driven sway, limited breath hold, recoil that throws you off
  the target, bolt cycling, magazine reloads.
- **Sound**: muzzle reports and impacts reach you (and the enemy) at the speed of sound, so on a
  1,400 m shot the bullet lands before its report arrives.
- **AI**: enemies react to the supersonic crack of near misses, impacts and bodies; a suppressor hides
  the muzzle, not the crack. Alerted guards take cover, locate you and return fire.
- **Spotter**: Finch calls your misses in mils from where the bullet crossed the target's range, and
  calls the wind on request (V).

## Controls

| Action | Input |
|---|---|
| Look | Mouse (click the view to capture it) or drag |
| Scope in / out | Right mouse button or E |
| Fire | Left mouse button |
| Zoom | Mouse wheel or + / − |
| Hold breath | Shift or Space |
| Zero up / down | Arrow Up / Down (or Page Up / Down) |
| Laser rangefinder | F |
| Ask Finch for a wind call | V |
| Reload | R |
| Night vision | N (mission 04) |
| Skip a radio line | Enter or Tab |
| Pause | Esc or P |

Touch screens get on-screen buttons and drag-to-look.

## Running it

ES modules need to be served over HTTP, so open it through any static server:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000. Three.js loads from jsDelivr through the import map in `index.html`.

## Layout

- `index.html`, `css/style.css`: screens and HUD
- `js/main.js`: game state, input, loop, shooting, bullet camera, menus, saving
- `js/missions.js`: story text, the five mission layouts and their scripts
- `js/world.js`: terrain, sky, lighting, procedural props, collision, effects
- `js/actors.js`: people (models, animation, hit boxes, AI) and steel plates
- `js/ballistics.js`: rifles and the external ballistics model
- `js/hud.js`: scope reticle, readouts and radio subtitles
- `js/audio.js`: synthesised sound (no audio files)

Progress, endings found and settings are kept in the browser's local storage.
