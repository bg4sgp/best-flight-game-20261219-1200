# Lumen Vale — Ring Courier

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/bg4sgp/best-flight-game-20261219-1200/rank.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/bg4sgp/best-flight-game-20261219-1200/reward.svg)](https://make.fun/c/best-flight-game-20261219-1200)

A complete flight game in the browser: pilot the LV-2 Skylark over the Vale —
a river valley with a coastal shore, harbour lighthouse, a clock-tower town,
patchwork fields and snow ridges — threading golden sky-rings in order, then
bringing her home to runway 36.

## The sorties

1. **Ring Courier** — 8 rings over the river and town, a gentle introduction.
2. **Coastal Survey** — 7 low rings along the shore in gusty sea air.
3. **Ridge Runner** — 9 high rings along the snow line on tight fuel.

Score comes from ring centres and combos, a smooth centreline landing, time
against par and fuel remaining. Stall, gusts, gear, flaps and a finite tank
turn every sortie into decisions; the debrief grades you S to D.

Fly from the chase view or drop into the cockpit (C) for round dials, a yoke
and the prop arc over the cowling. The HUD carries a compass tape, knot and
altitude tapes, vertical speed, throttle/fuel/hull gauges, a guide arrow to
the next ring and a live minimap of the Vale. Engine and wind sound is
synthesised with WebAudio and starts on your first interaction (M mutes).

## Controls

- **Mouse** steers (bank and climb); **W/S** or **↑/↓** pitch, **A/D** or **←/→** bank
- **Shift / Ctrl** throttle (or mouse wheel), **Q/E** rudder
- **F** flaps, **G** landing gear, **Space** wheel brake
- **C** chase/cockpit view, **P** pause and help, **R** restart, **M** mute
- **1 · 2 · 3** choose sortie, **Enter** take off

## Running it

The game is plain static files under `game/` with no build step and no network
requests — hand-written canvas 3D, instruments, terrain and WebAudio sound.
Serve it with `node serve.ts` and open http://localhost:8080, or point any
static file server at `game/`.

`main.ts` is the make.fun hand-in program: it copies `game/` and
`screenshots/` to the output directory and writes `dossier.json` with the
kit's `buildDossier` (`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`).

Source layout: `game/src/world.js` (terrain and missions), `flight.js`
(flight model and landing judgement), `render.js` (3D renderer and aircraft),
`hud.js` (instruments and screens), `input.js`, `audio.js`, `main.js` (loop).

---

Built for make.fun — join in: https://make.fun/r/gxfzhvwe
