// main.js — Lumen Vale: Ring Courier. Wires the world, flight model,
// renderer, instruments, input and audio into one loop, and owns the game
// states: title, flying, paused and the debrief card.

import { MISSIONS, buildTown, buildClouds, clamp } from './world.js';
import { newFlight, stepFlight } from './flight.js';
import {
  makeCamera, drawSky, drawTerrain, drawRunway, drawTown, drawTrees,
  drawLandmarks, drawClouds, drawRings, drawAircraft,
} from './render.js';
import {
  drawCompass, drawFlightTapes, drawEnginePanel, drawMissionPanel,
  drawGuideArrow, drawWarnings, drawMinimap, drawCockpit, drawTitle,
  drawDebrief, drawPause,
} from './hud.js';
import { PilotInput } from './input.js';
import { FlightAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
if (!ctx) document.body.classList.add('no-canvas');
const W = canvas.width, H = canvas.height;

const town = buildTown();
const clouds = buildClouds();
const input = new PilotInput(canvas);
const audio = new FlightAudio();

const game = {
  state: 'title',            // title | flying | paused | debrief
  missionIndex: 0,
  view: 'chase',             // chase | cockpit
  flight: null,
  time: 0,
  titleOrbit: 0,
};

function mission() {
  return MISSIONS[game.missionIndex];
}

function startSortie(index = game.missionIndex) {
  game.missionIndex = clamp(index, 0, MISSIONS.length - 1);
  game.flight = newFlight(mission());
  game.state = 'flying';
  game.view = 'chase';
  say(`${mission().name} — thread the gold ring!`, 4);
  audio.unlock();
  audio.click();
}

function say(text, seconds = 3.2) {
  game.flight.message = text;
  game.flight.messageUntil = game.time + seconds;
}

function handleEvents(events) {
  for (const event of events) {
    if (event.type === 'ring') {
      say(event.text, 3.4);
      audio.ringChime(event.centred ?? 0.5);
    } else if (event.type === 'message') {
      say(event.text, 3.6);
    } else if (event.type === 'touchdown') {
      say(event.text, 4);
      audio.touchdown();
    } else if (event.type === 'crash') {
      audio.crash();
      game.state = 'debrief';
    } else if (event.type === 'landed') {
      audio.fanfare();
      game.state = 'debrief';
    }
  }
}

function handleKeys() {
  const f = game.flight;
  if (input.wasPressed('1')) chooseMission(0);
  if (input.wasPressed('2')) chooseMission(1);
  if (input.wasPressed('3')) chooseMission(2);
  if (input.wasPressed('m')) {
    const muted = audio.toggleMute();
    if (f && game.state === 'flying') say(muted ? 'Sound off' : 'Sound on', 1.6);
  }
  if (game.state === 'title') {
    if (input.wasPressed('enter') || input.wasPressed('mouse') || input.wasPressed(' ')) startSortie();
    return;
  }
  if (game.state === 'debrief') {
    if (input.wasPressed('enter') || input.wasPressed('r')) startSortie();
    return;
  }
  if (input.wasPressed('p') || (game.state === 'paused' && input.wasPressed('enter'))) {
    game.state = game.state === 'paused' ? 'flying' : 'paused';
    audio.click();
    return;
  }
  if (game.state !== 'flying' || !f) return;
  if (input.wasPressed('r')) startSortie();
  if (input.wasPressed('c')) {
    game.view = game.view === 'chase' ? 'cockpit' : 'chase';
    say(game.view === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.6);
    audio.click();
  }
  if (input.wasPressed('g') && !f.onGround) {
    f.gearDown = !f.gearDown;
    say(f.gearDown ? 'Gear down — three greens' : 'Gear up', 2);
    audio.click();
  }
  if (input.wasPressed('f')) {
    f.flaps = (f.flaps + 1) % 3;
    say(f.flaps ? `Flaps ${f.flaps}` : 'Flaps up', 1.8);
    audio.click();
  }
  f.brake = input.down(' ');
}

function chooseMission(index) {
  if (game.state === 'flying') {
    startSortie(index);
  } else {
    game.missionIndex = index;
    game.flight = newFlight(mission());
    if (game.state === 'debrief') game.state = 'title';
    audio.unlock();
    audio.click();
  }
}

/** The title screen flies itself: a slow scenic circuit over the coast. */
function titleFlight(dt) {
  game.titleOrbit += dt * 0.045;
  const a = game.titleOrbit;
  const f = game.flight;
  f.x = -420 + Math.sin(a) * 1150;
  f.z = 250 + Math.cos(a) * 1150;
  f.y = 330 + Math.sin(a * 2.3) * 55;
  f.heading = a + Math.PI / 2 + 0.35;
  f.pitch = Math.sin(a * 2.3 + 0.6) * 0.05;
  f.roll = -0.34;
  f.speed = 62;
  f.throttle = 0.66;
  f.gearDown = false;
}

function update(dt) {
  game.time += dt;
  handleKeys();
  if (game.state === 'title') {
    titleFlight(dt);
  } else if (game.state === 'flying') {
    const controls = input.controls(game.flight);
    // Two physics substeps keep fast flight and ground contact stable.
    for (let i = 0; i < 2; i++) {
      handleEvents(stepFlight(game.flight, controls, mission(), dt / 2));
      if (game.state !== 'flying') break;
    }
  }
  if (game.state === 'flying' && game.flight.stall && game.time - (game.lastStallBeep || 0) > 0.85) {
    game.lastStallBeep = game.time;
    audio.stallWarble();
  }
  audio.update(game.flight, game.state === 'flying');
  input.endFrame();
}

function draw() {
  const f = game.flight;
  const cam = makeCamera(f, game.state === 'title' ? 'chase' : game.view, game.time, game.state === 'title' ? -46 : 0);
  drawSky(ctx, W, H, cam, f);
  drawTerrain(ctx, W, H, cam);
  drawRunway(ctx, W, H, cam, game.time);
  drawTown(ctx, W, H, cam, town);
  drawTrees(ctx, W, H, cam);
  drawLandmarks(ctx, W, H, cam, game.time);
  drawRings(ctx, W, H, cam, mission(), f, game.time);
  drawClouds(ctx, W, H, cam, clouds, game.time);
  if (game.view === 'cockpit' && game.state !== 'title') {
    drawCockpit(ctx, W, H, f, game.time);
  } else {
    drawAircraft(ctx, W, H, cam, f, game.time);
  }

  if (game.state === 'title') {
    drawTitle(ctx, W, H, MISSIONS, game.missionIndex, game.time);
    return;
  }
  drawMissionPanel(ctx, mission(), f);
  drawCompass(ctx, W, f);
  drawFlightTapes(ctx, W, H, f);
  drawEnginePanel(ctx, H, f);
  drawMinimap(ctx, W, H, mission(), f);
  if (game.state === 'flying') {
    drawGuideArrow(ctx, W, H, mission(), f, game.time);
    drawWarnings(ctx, W, H, f, game.time, game.view === 'cockpit');
  }
  if (game.state === 'paused') drawPause(ctx, W, H);
  if (game.state === 'debrief') drawDebrief(ctx, W, H, mission(), f);
}

// ---------------------------------------------------------------------------
// Screenshot poses (?shot=cover|title|cockpit|coast): deterministic states of
// the real game, frozen for the maker's screenshots. Normal play ignores them.
// ---------------------------------------------------------------------------
function applyShot(name) {
  game.time = 12.4;
  if (name === 'title') {
    game.state = 'title';
    game.titleOrbit = 0.82;
    titleFlight(0);
    return true;
  }
  const poses = {
    cover: {
      mission: 0, view: 'chase',
      set(f) {
        Object.assign(f, {
          x: 1290, y: 292, z: 1400, heading: 2.94, pitch: 0.02, roll: -0.22,
          speed: 61, throttle: 0.68, fuel: 88, elapsed: 74, score: 1640, ringIndex: 3, ringScore: 1640,
        });
        say('Ring 4 of 8 — thread the gold hoop!', 99);
      },
    },
    cockpit: {
      mission: 0, view: 'cockpit',
      set(f) {
        Object.assign(f, {
          x: 14, y: 128, z: -1080, heading: -0.015, pitch: -0.055, roll: 0.03,
          speed: 43, throttle: 0.34, fuel: 61, elapsed: 176, score: 5240,
          ringIndex: 8, ringScore: 5240, gearDown: true, flaps: 2, verticalSpeed: -3.4,
        });
        say('Final approach — runway 36, gear down', 99);
      },
    },
    coast: {
      mission: 1, view: 'chase',
      set(f) {
        Object.assign(f, {
          x: -980, y: 196, z: -520, heading: -0.37, pitch: 0.01, roll: -0.34,
          speed: 66, throttle: 0.74, fuel: 74, elapsed: 96, score: 2180,
          ringIndex: 3, ringScore: 2180,
        });
        say('Ring 4 of 7 — along the harbour shore', 99);
      },
    },
  };
  const pose = poses[name];
  if (!pose) return false;
  game.missionIndex = pose.mission;
  game.flight = newFlight(mission());
  game.state = 'flying';
  game.view = pose.view;
  pose.set(game.flight);
  return true;
}

game.flight = newFlight(mission());
const shotName = new URLSearchParams(window.location.search).get('shot');
const frozen = shotName ? applyShot(shotName) : false;

let lastTimestamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  if (!frozen) update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
