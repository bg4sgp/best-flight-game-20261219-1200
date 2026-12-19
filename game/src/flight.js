// flight.js — the aeroplane: a forgiving but honest flight model with stall,
// gusts, fuel burn, gear and flaps, ring threading, and landing judgement.

import { WORLD, terrainHeight, clamp, lerp } from './world.js';

export const PLANE_NAME = 'LV-2 Skylark';

export function newFlight(mission) {
  return {
    // Airborne start south of the strip, already trimmed for the first ring.
    x: -140, y: 265, z: -1750,
    heading: 0.06, pitch: 0.02, roll: 0,
    speed: 58, throttle: 0.62, verticalSpeed: 0,
    fuel: mission.fuel, damage: 0,
    gearDown: false, flaps: 0, brake: false,
    onGround: false, crashed: false, landed: false,
    ringIndex: 0, score: 0, ringScore: 0,
    elapsed: 0, message: '', messageUntil: 0,
    stall: false, gustPhase: Math.random() * 20,
    touchdown: null, bestCombo: 0, combo: 0,
  };
}

export function forwardVector(f) {
  const cp = Math.cos(f.pitch);
  return { x: Math.sin(f.heading) * cp, y: Math.sin(f.pitch), z: Math.cos(f.heading) * cp };
}

export function headingDegrees(f) {
  return ((f.heading * 180 / Math.PI) % 360 + 360) % 360;
}

/** Airspeed in knots for the instruments (model speed is metres/second). */
export const knots = (f) => f.speed * 1.944;
export const feet = (metres) => metres * 3.281;

/**
 * Advance the flight one step. `controls` carries pilot intent in -1..1:
 * pitchInput (pull +), rollInput (right +), rudder, throttleDelta, plus the
 * mouse-steer offsets. Returns events the caller turns into sound and text.
 */
export function stepFlight(f, controls, mission, dt) {
  const events = [];
  if (f.crashed || f.landed) return events;
  f.elapsed += dt;
  f.gustPhase += dt;

  // --- throttle, fuel, engine -------------------------------------------------
  f.throttle = clamp(f.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  if (controls.throttleSet !== null && controls.throttleSet !== undefined) {
    f.throttle = clamp(controls.throttleSet, 0, 1);
  }
  const burn = (0.16 + f.throttle * f.throttle * 0.85) * dt;
  f.fuel = Math.max(0, f.fuel - burn);
  const enginePower = f.fuel > 0 ? f.throttle : 0;
  if (f.fuel === 0 && !f.fuelWarned) { f.fuelWarned = true; events.push({ type: 'message', text: 'Fuel exhausted — glide for the strip!' }); }

  // --- attitude: controls bite harder with airspeed, stall mushes them ------
  const authority = clamp(f.speed / 46, 0.25, 1.25);
  const stallSpeed = 30 - f.flaps * 5;
  f.stall = !f.onGround && f.speed < stallSpeed;
  const pitchTarget = controls.pitchInput * 0.52;
  const rollTarget = controls.rollInput * 1.15;
  const responsiveness = f.stall ? 0.7 : 2.6;
  f.pitch += (pitchTarget - f.pitch) * Math.min(1, responsiveness * dt * authority);
  f.roll += (rollTarget - f.roll) * Math.min(1, 3.4 * dt * authority);
  if (f.stall) f.pitch -= dt * 0.55;                       // nose drops in the stall

  // Coordinated turn from bank, plus a whisper of rudder.
  const turnRate = Math.tan(clamp(f.roll, -1.2, 1.2)) * 9.81 / Math.max(24, f.speed);
  f.heading += (turnRate + controls.rudder * 0.14 * authority) * dt;

  // --- energy: thrust, drag, gravity along the flight path -------------------
  const flapDrag = f.flaps * 1.15;
  const gearDrag = f.gearDown ? 0.8 : 0;
  const brakeDrag = f.brake ? 5 : 0;
  const induced = Math.abs(f.roll) * 1.3;
  const thrust = enginePower * 15.5;
  const drag = 0.0026 * f.speed * f.speed + flapDrag + gearDrag + brakeDrag + induced;
  f.speed += (thrust - drag - Math.sin(f.pitch) * 9.81) * dt;
  f.speed = clamp(f.speed, 0, 118);

  // --- move, with valley wind and gusts --------------------------------------
  const wind = mission.wind;
  const gust = Math.sin(f.gustPhase * 0.9) * wind * 0.35 + Math.sin(f.gustPhase * 2.7) * wind * 0.12;
  const fwd = forwardVector(f);
  const prevY = f.y;
  f.x += (fwd.x * f.speed + wind * 0.38 + gust * 0.3) * dt;
  f.z += (fwd.z * f.speed + gust * 0.18) * dt;
  f.y += fwd.y * f.speed * dt;
  if (f.stall) f.y -= dt * 7;                              // sink in the stall
  f.y = Math.min(f.y, WORLD.ceiling);
  f.verticalSpeed = lerp(f.verticalSpeed, (f.y - prevY) / Math.max(dt, 1e-4), 0.35);

  // Soft world edge: a gentle headwind of common sense turns you home.
  const range = Math.hypot(f.x, f.z);
  if (range > 4600) {
    const home = Math.atan2(-f.x, -f.z);
    let diff = home - f.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    f.heading += diff * dt * 0.25;
    if (f.elapsed - (f.edgeWarnedAt || -99) > 12) {
      f.edgeWarnedAt = f.elapsed;
      events.push({ type: 'message', text: 'Edge of the Vale — turning you home.' });
    }
  }

  checkRings(f, mission, events);
  checkGround(f, mission, events, dt);
  return events;
}

function checkRings(f, mission, events) {
  const target = mission.rings[f.ringIndex];
  if (!target || f.onGround) return;
  const dist = Math.hypot(f.x - target.x, f.y - target.y, f.z - target.z);
  // Threading counts inside the hoop; the centre earns the style bonus.
  if (dist < target.radius * 0.92) {
    const centred = 1 - dist / (target.radius * 0.92);
    f.combo += 1;
    f.bestCombo = Math.max(f.bestCombo, f.combo);
    const gained = Math.round(300 + centred * 450 + f.combo * 40);
    f.score += gained;
    f.ringScore += gained;
    f.ringIndex += 1;
    const left = mission.rings.length - f.ringIndex;
    events.push({
      type: 'ring', gained, centred,
      text: left > 0 ? `Ring ${f.ringIndex}/${mission.rings.length}  +${gained}` : `All rings! Land on runway 36  +${gained}`,
    });
  } else if (dist < target.radius * 1.7 && !f.nearRing) {
    f.nearRing = true;
    events.push({ type: 'message', text: 'So close — through the middle!' });
  }
  if (dist > target.radius * 2.4) f.nearRing = false;
}

/** Is the plane over the runway strip, aligned enough to roll out? */
export function overRunway(f) {
  const r = WORLD.runway;
  const along = f.z - r.z;
  const across = f.x - r.x;
  const headingDeg = headingDegrees(f);
  const aligned = headingDeg < 28 || headingDeg > 332 || Math.abs(headingDeg - 180) < 28;
  return {
    onStrip: Math.abs(across) < r.width / 2 && Math.abs(along) < r.length / 2,
    across, along, aligned,
    reciprocal: Math.abs(headingDeg - 180) < 28,
  };
}

function checkGround(f, mission, events, dt) {
  const ground = terrainHeight(f.x, f.z);
  const strip = overRunway(f);
  const floor = strip.onStrip ? WORLD.runway.elevation + 1.6 : Math.max(ground, 0) + 1.6;
  if (f.y > floor) { f.onGround = false; return; }

  const sinkRate = -f.verticalSpeed;
  const bank = Math.abs(f.roll);
  f.y = floor;

  if (!f.onGround) {
    // First contact decides: a landing, a ditching, or a crash.
    const gentle = sinkRate < 6.5 && bank < 0.38 && f.pitch > -0.28;
    if (strip.onStrip && strip.aligned && gentle && f.gearDown) {
      f.onGround = true;
      if (sinkRate > 4.4) f.damage = Math.min(90, f.damage + (sinkRate - 4.4) * 9);  // a firm arrival costs hull
      f.touchdown = { sinkRate, speed: f.speed, across: strip.across, reciprocal: strip.reciprocal };
      events.push({ type: 'touchdown', text: 'Touchdown! Roll out and brake (Space).' });
    } else if (ground < 0.6 && gentle && f.speed < 52) {
      f.crashed = true;
      f.crashReason = 'You ditched in the water. The Skylark floats, briefly.';
      events.push({ type: 'crash' });
    } else {
      f.crashed = true;
      f.crashReason = !f.gearDown && strip.onStrip
        ? 'Belly landing — the gear was still up (G).'
        : sinkRate >= 6.5 ? 'You arrived too fast vertically. Flare earlier.'
        : bank >= 0.38 ? 'A wingtip caught the ground.'
        : 'The Vale is unforgiving at that angle.';
      events.push({ type: 'crash' });
    }
    return;
  }

  // Rolling out: steering by rudder, braking to a stop ends the sortie.
  f.pitch = lerp(f.pitch, 0.015, Math.min(1, dt * 4));
  f.roll = lerp(f.roll, 0, Math.min(1, dt * 4));
  const rollingDrag = 2.2 + (f.brake ? 13 : 0) + f.throttle * -6;
  f.speed = Math.max(0, f.speed - Math.max(0, rollingDrag) * dt + (f.throttle > 0.72 ? (f.throttle - 0.72) * 22 * dt : 0));
  if (f.speed > 34 && f.throttle > 0.8) { f.onGround = false; f.y += 2; }  // go-around / take off again
  if (!strip.onStrip && f.speed > 16) {
    f.damage = Math.min(100, f.damage + dt * 14);
    if (f.damage >= 100) { f.crashed = true; f.crashReason = 'You left the strip at speed and folded the gear.'; events.push({ type: 'crash' }); }
  }
  if (f.speed < 2.2 && f.throttle < 0.25) finishLanding(f, mission, events);
}

function finishLanding(f, mission, events) {
  f.landed = true;
  const t = f.touchdown || { sinkRate: 3, speed: 40, across: 0, reciprocal: false };
  const smoothness = clamp(1 - t.sinkRate / 6.5, 0, 1);
  const centreline = clamp(1 - Math.abs(t.across) / (WORLD.runway.width / 2), 0, 1);
  const landingPoints = Math.round(400 + smoothness * 500 + centreline * 300 - (t.reciprocal ? 150 : 0));
  const ringsDone = f.ringIndex >= mission.rings.length;
  const timeBonus = ringsDone ? Math.max(0, Math.round((mission.par - f.elapsed) * 6)) : 0;
  const fuelBonus = Math.round(f.fuel * 4);
  const damagePenalty = Math.round(f.damage * 6);
  f.landingBreakdown = { landingPoints, timeBonus, fuelBonus, damagePenalty, ringsDone, smoothness, centreline };
  f.score += landingPoints + timeBonus + fuelBonus - damagePenalty;
  events.push({ type: 'landed' });
}

/** Grade letter for the debrief card. */
export function gradeFor(f, mission) {
  const maxish = mission.rings.length * 800 + 1900;
  const ratio = f.score / maxish;
  if (!f.landed) return '—';
  if (ratio > 0.82) return 'S';
  if (ratio > 0.68) return 'A';
  if (ratio > 0.52) return 'B';
  if (ratio > 0.36) return 'C';
  return 'D';
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
