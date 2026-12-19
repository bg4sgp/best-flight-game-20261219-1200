// hud.js — instruments and screens: compass tape, speed and altitude tapes,
// engine gauges, the Vale minimap, cockpit panel, title and debrief cards.
// Everything is drawn in a deep-teal / cream / coral instrument style.

import { WORLD, terrainHeight, riverCentreX, clamp, lerp } from './world.js';
import { headingDegrees, knots, feet, formatTime, gradeFor, PLANE_NAME } from './flight.js';

export const INK = '#eaf6f4';
export const DIM = 'rgba(190,222,220,0.72)';
export const GOLD = '#ffc440';
export const CORAL = '#ff7a52';
export const PANEL = 'rgba(8,34,42,0.62)';

export function panel(ctx, x, y, w, h, radius = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,210,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour = INK, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function drawCompass(ctx, w, f) {
  const cx = w / 2, y = 34, width = 430;
  panel(ctx, cx - width / 2, 12, width, 44, 10);
  const heading = headingDegrees(f);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - width / 2 + 6, 14, width - 12, 40);
  ctx.clip();
  for (let deg = -70; deg <= 70; deg += 5) {
    let d = Math.round((heading + deg) / 5) * 5;
    const offset = ((d - heading + 540) % 360) - 180;
    const x = cx + offset * 3.1;
    d = ((d % 360) + 360) % 360;
    if (d % 45 === 0) {
      text(ctx, COMPASS_POINTS[d / 45], x, y - 4, 17, d === 0 ? GOLD : INK, 'center', 800);
      ctx.fillRect(x - 1, y + 9, 2, 7);
      ctx.fillStyle = DIM;
    } else if (d % 30 === 0) {
      text(ctx, String(d / 10).padStart(2, '0'), x, y - 3, 12, DIM, 'center', 600);
    } else {
      ctx.fillStyle = 'rgba(190,222,220,0.5)';
      ctx.fillRect(x - 0.5, y + 6, 1, 6);
    }
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(cx - 8, 58); ctx.lineTo(cx + 8, 58); ctx.lineTo(cx, 48);
  ctx.closePath();
  ctx.fillStyle = GOLD;
  ctx.fill();
  panel(ctx, cx - 34, 58, 68, 26, 7);
  text(ctx, `${String(Math.round(heading)).padStart(3, '0')}°`, cx, 72, 15, GOLD, 'center', 800);
}

function drawTape(ctx, x, y, height, value, step, format, label, warnBelow) {
  panel(ctx, x, y, 74, height, 10);
  text(ctx, label, x + 37, y + 16, 11, DIM, 'center', 700);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 4, y + 26, 66, height - 34);
  ctx.clip();
  const pxPerUnit = (height - 60) / (step * 6);
  const base = Math.floor(value / step) * step;
  for (let i = -4; i <= 4; i++) {
    const v = base + i * step;
    if (v < 0) continue;
    const ty = y + height / 2 - (v - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(190,222,220,0.55)';
    ctx.fillRect(x + 8, ty - 0.5, 12, 1.4);
    text(ctx, format(v), x + 62, ty, 13, warnBelow !== undefined && v < warnBelow ? CORAL : INK, 'right', 600);
  }
  ctx.restore();
  // Current-value window in the middle.
  ctx.beginPath();
  ctx.roundRect(x + 8, y + height / 2 - 15, 58, 30, 6);
  ctx.fillStyle = 'rgba(255,196,64,0.92)';
  ctx.fill();
  text(ctx, format(Math.round(value)), x + 37, y + height / 2 + 1, 18, '#20303a', 'center', 800);
}

export function drawFlightTapes(ctx, w, h, f) {
  const midY = h / 2 - 130;
  drawTape(ctx, 18, midY, 260, knots(f), 20, (v) => String(v), 'KNOTS', 58);
  const altFeet = feet(Math.max(0, f.y - terrainHeight(f.x, f.z)));
  drawTape(ctx, w - 92, midY, 260, altFeet, 200, (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v), 'ALT FT AGL');
  // Vertical-speed needle beside the altitude tape.
  const vs = f.verticalSpeed * 196.85;   // ft/min
  text(ctx, `${vs >= 0 ? '+' : ''}${Math.round(vs / 50) * 50} fpm`, w - 55, midY + 282, 13, Math.abs(vs) > 900 ? CORAL : DIM, 'center', 700);
}

function gaugeBar(ctx, x, y, width, label, ratio, colour, valueText) {
  text(ctx, label, x, y, 11, DIM, 'left', 700);
  ctx.beginPath();
  ctx.roundRect(x + 52, y - 6, width, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x + 52, y - 6, Math.max(4, width * clamp(ratio, 0, 1)), 12, 6);
  ctx.fillStyle = colour;
  ctx.fill();
  text(ctx, valueText, x + 60 + width, y, 12, INK, 'left', 700);
}

export function drawEnginePanel(ctx, h, f) {
  const y = h - 118;
  panel(ctx, 18, y, 300, 100, 12);
  text(ctx, PLANE_NAME.toUpperCase(), 34, y + 20, 13, GOLD, 'left', 800);
  gaugeBar(ctx, 34, y + 44, 150, 'THR', f.throttle, '#35a29a', `${Math.round(f.throttle * 100)}%`);
  gaugeBar(ctx, 34, y + 66, 150, 'FUEL', f.fuel / 100, f.fuel < 22 ? CORAL : GOLD, `${Math.round(f.fuel)}`);
  gaugeBar(ctx, 34, y + 88, 150, 'HULL', 1 - f.damage / 100, f.damage > 55 ? CORAL : '#7fd08a', `${Math.round(100 - f.damage)}%`);
  const flags = [
    f.gearDown ? 'GEAR ▼' : 'GEAR ▲',
    f.flaps ? `FLAP ${f.flaps}` : 'FLAP 0',
    f.brake ? 'BRAKE' : '',
  ].filter(Boolean).join('   ');
  text(ctx, flags, 196, y + 20, 12, f.gearDown ? '#7fd08a' : DIM, 'left', 700);
}

export function drawMissionPanel(ctx, mission, f) {
  panel(ctx, 18, 12, 318, 104, 12);
  text(ctx, mission.name.toUpperCase(), 34, 34, 17, INK, 'left', 800);
  text(ctx, `SCORE ${f.score.toLocaleString('en-US')}`, 320, 34, 16, GOLD, 'right', 800);
  // Ring progress as a row of hoops.
  mission.rings.forEach((_, i) => {
    const x = 46 + i * 30, y = 66;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.strokeStyle = i < f.ringIndex ? '#7fd08a' : i === f.ringIndex ? GOLD : 'rgba(190,222,220,0.45)';
    ctx.lineWidth = i === f.ringIndex ? 3.4 : 2.2;
    ctx.stroke();
    if (i < f.ringIndex) {
      ctx.beginPath();
      ctx.moveTo(x - 4, y); ctx.lineTo(x - 1, y + 4); ctx.lineTo(x + 5, y - 4);
      ctx.strokeStyle = '#7fd08a';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
  });
  const target = mission.rings[f.ringIndex];
  const objective = target
    ? `Ring ${f.ringIndex + 1}/${mission.rings.length} — ${Math.round(Math.hypot(f.x - target.x, f.z - target.z))} m`
    : 'All rings — land runway 36';
  text(ctx, objective, 34, 96, 13.5, DIM, 'left', 600);
  text(ctx, `${formatTime(f.elapsed)} / par ${formatTime(mission.par)}`, 320, 96, 13, f.elapsed > mission.par ? CORAL : DIM, 'right', 700);
}

/** Bearing arrow to the next ring (or the strip) around the reticle. */
export function drawGuideArrow(ctx, w, h, mission, f, time) {
  const target = mission.rings[f.ringIndex] || { x: WORLD.runway.x, y: WORLD.runway.elevation + 60, z: WORLD.runway.z };
  const bearing = Math.atan2(target.x - f.x, target.z - f.z);
  let diff = bearing - f.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const cx = w / 2, cy = h / 2;
  // Flight-path reticle.
  ctx.strokeStyle = 'rgba(234,246,244,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 20, cy);
  ctx.moveTo(cx + 20, cy); ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy - 20);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = GOLD; ctx.fill();
  if (Math.abs(diff) > 0.06) {
    const r = 64 + Math.sin(time * 4) * 3;
    const ax = cx + Math.sin(diff) * r, ay = cy - Math.cos(diff) * r * 0.62;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(diff);
    ctx.beginPath();
    ctx.moveTo(0, -13); ctx.lineTo(9, 8); ctx.lineTo(0, 3); ctx.lineTo(-9, 8);
    ctx.closePath();
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.restore();
  }
}

export function drawWarnings(ctx, w, h, f, time, cockpit = false) {
  const warnings = [];
  if (f.stall) warnings.push('STALL — nose down, add power');
  if (f.fuel > 0 && f.fuel < 18) warnings.push('LOW FUEL');
  const agl = f.y - Math.max(terrainHeight(f.x, f.z), 0);
  if (!f.onGround && agl < 55 && f.verticalSpeed < -6) warnings.push('SINK RATE');
  if (!f.onGround && agl < 90 && !f.gearDown && Math.hypot(f.x, f.z) < 900) warnings.push('GEAR UP');
  warnings.forEach((warning, i) => {
    if (Math.sin(time * 7 + i) < -0.55) return;   // blink, but never all at once
    const y = h * 0.30 + i * 34;
    panel(ctx, w / 2 - 170, y - 15, 340, 30, 8);
    text(ctx, warning, w / 2, y + 1, 16, CORAL, 'center', 800);
  });
  if (f.message && time < f.messageUntil) {
    const messageY = cockpit ? h - 238 : h - 84;
    panel(ctx, w / 2 - 260, messageY, 520, 38, 10);
    text(ctx, f.message, w / 2, messageY + 20, 17, INK, 'center', 700);
  }
}

/** The Vale from above: coast, river, town, strip, rings and the Skylark. */
export function drawMinimap(ctx, w, h, mission, f) {
  const size = 196, x0 = w - size - 18, y0 = h - size - 18;
  panel(ctx, x0, y0, size, size, 14);
  const scale = size / 6800;
  const mapX = (x) => x0 + size / 2 + x * scale;
  const mapY = (z) => y0 + size / 2 - z * scale;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x0 + 4, y0 + 4, size - 8, size - 8, 11);
  ctx.clip();
  ctx.fillStyle = '#7fae5e';
  ctx.fillRect(x0, y0, size, size);
  ctx.fillStyle = '#2b7ba8';                       // the sea, west
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  for (let z = 3400; z >= -3400; z -= 200) {
    ctx.lineTo(mapX(-950 + 180 * Math.sin(z / 700)), mapY(z));
  }
  ctx.lineTo(x0, y0 + size);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#3d8fb8';                     // the river
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let z = -3400; z <= 3400; z += 160) {
    const px = mapX(riverCentreX(z)), py = mapY(z);
    if (z === -3400) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(240,244,246,0.85)';        // snow ridges
  ctx.fillRect(x0, y0, size, 20);
  ctx.fillRect(x0 + size - 18, y0, 18, size);
  ctx.fillStyle = '#d9c6a5';                       // town
  ctx.beginPath();
  ctx.arc(mapX(WORLD.town.x), mapY(WORLD.town.z), 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3c4147';                       // runway
  ctx.fillRect(mapX(0) - 2.5, mapY(WORLD.runway.length / 2), 5, WORLD.runway.length * scale);
  mission.rings.forEach((ring, i) => {
    if (i < f.ringIndex) return;
    ctx.beginPath();
    ctx.arc(mapX(ring.x), mapY(ring.z), i === f.ringIndex ? 6 : 4, 0, Math.PI * 2);
    ctx.strokeStyle = i === f.ringIndex ? GOLD : 'rgba(32,120,114,0.8)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  });
  // The Skylark as a little dart, rotated to heading.
  ctx.save();
  ctx.translate(mapX(f.x), mapY(f.z));
  ctx.rotate(f.heading);
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fillStyle = '#fff3d6';
  ctx.fill();
  ctx.strokeStyle = '#20303a';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N', x0 + size - 16, y0 + 16, 13, INK, 'center', 800);
  text(ctx, 'THE VALE', x0 + 14, y0 + 16, 11, DIM, 'left', 700);
}

/** Cockpit furniture: coaming, nose, yoke and four round dials. */
export function drawCockpit(ctx, w, h, f, time) {
  const dashY = h - 168;
  // Nose cowling ahead, prop arc sweeping over it.
  ctx.beginPath();
  ctx.moveTo(w / 2 - 150, dashY + 30);
  ctx.quadraticCurveTo(w / 2, dashY - 168, w / 2 + 150, dashY + 30);
  ctx.lineTo(w / 2 + 190, h);
  ctx.lineTo(w / 2 - 190, h);
  ctx.closePath();
  const cowl = ctx.createLinearGradient(w / 2 - 160, 0, w / 2 + 160, 0);
  cowl.addColorStop(0, '#1d5c57');
  cowl.addColorStop(0.5, '#35a29a');
  cowl.addColorStop(1, '#174a46');
  ctx.fillStyle = cowl;
  ctx.fill();
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 104, dashY - 34);
  ctx.quadraticCurveTo(w / 2, dashY - 66, w / 2 + 104, dashY - 34);
  ctx.lineTo(w / 2 + 112, dashY - 22);
  ctx.quadraticCurveTo(w / 2, dashY - 52, w / 2 - 112, dashY - 22);
  ctx.closePath();
  ctx.fill();
  if (f.throttle > 0.03 && f.fuel > 0) {
    ctx.beginPath();
    ctx.ellipse(w / 2, dashY - 92, 235, 58, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,34,38,0.13)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,34,38,0.30)';
    ctx.lineWidth = 7;
    for (let i = 0; i < 3; i++) {
      const a = time * 29 + i * Math.PI * 2 / 3;
      ctx.beginPath();
      ctx.moveTo(w / 2, dashY - 92);
      ctx.lineTo(w / 2 + Math.cos(a) * 235, dashY - 92 + Math.sin(a) * 58);
      ctx.stroke();
    }
  }
  // Windscreen pillars.
  ctx.fillStyle = 'rgba(16,42,50,0.92)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const x = side < 0 ? 0 : w;
    ctx.moveTo(x, 0);
    ctx.lineTo(x + side * -34, 0);
    ctx.lineTo(w / 2 + side * 400, dashY + 26);
    ctx.lineTo(w / 2 + side * 486, dashY + 26);
    ctx.closePath();
    ctx.fill();
  }
  // Dashboard slab.
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, dashY + 44);
  ctx.quadraticCurveTo(w / 2, dashY - 26, w, dashY + 44);
  ctx.lineTo(w, h);
  ctx.closePath();
  const dash = ctx.createLinearGradient(0, dashY, 0, h);
  dash.addColorStop(0, '#17323c');
  dash.addColorStop(1, '#0a1c24');
  ctx.fillStyle = dash;
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,210,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
  const dials = [
    { label: 'KNOTS', value: knots(f) / 220, readout: Math.round(knots(f)) },
    { label: 'ALT FT', value: (feet(f.y) % 1000) / 1000, readout: Math.round(feet(f.y)) },
    { label: 'HEADING', value: headingDegrees(f) / 360, readout: `${String(Math.round(headingDegrees(f))).padStart(3, '0')}°` },
    { label: 'CLIMB', value: 0.5 + clamp(f.verticalSpeed / 16, -0.5, 0.5), readout: Math.round(f.verticalSpeed * 197) },
  ];
  dials.forEach((dial, i) => {
    const cx = w / 2 + (i - 1.5) * 168, cy = dashY + 86, r = 58;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0e2831'; ctx.fill();
    ctx.strokeStyle = 'rgba(190,222,220,0.55)'; ctx.lineWidth = 3; ctx.stroke();
    for (let tick = 0; tick < 12; tick++) {
      const a = tick / 12 * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * (r - 9), cy - Math.cos(a) * (r - 9));
      ctx.lineTo(cx + Math.sin(a) * (r - 3), cy - Math.cos(a) * (r - 3));
      ctx.strokeStyle = DIM; ctx.lineWidth = 2; ctx.stroke();
    }
    const needle = dial.value * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(needle) * (r - 14), cy - Math.cos(needle) * (r - 14));
    ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#eaf6f4'; ctx.fill();
    text(ctx, dial.label, cx, cy + 30, 11, DIM, 'center', 700);
    text(ctx, String(dial.readout), cx, cy - 28, 15, INK, 'center', 800);
  });
  // Yoke, turning with the bank.
  ctx.save();
  ctx.translate(w / 2, h - 26);
  ctx.rotate(f.roll * 0.8);
  ctx.strokeStyle = '#0a1c24';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(0, 34, 74, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  ctx.restore();
  void lerp;
}

export const CONTROLS = [
  ['Mouse', 'steer (move to bank & climb)'],
  ['W / S or ↑ ↓', 'pitch'],
  ['A / D or ← →', 'bank'],
  ['Shift / Ctrl', 'throttle up / down'],
  ['Q / E', 'rudder'],
  ['F', 'flaps'],
  ['G', 'landing gear'],
  ['Space', 'wheel brake'],
  ['C', 'chase / cockpit view'],
  ['P', 'pause'],
  ['R', 'restart sortie'],
  ['M', 'mute'],
  ['1 · 2 · 3', 'choose sortie'],
];

export function drawTitle(ctx, w, h, missions, selected, time) {
  const shadeGrad = ctx.createLinearGradient(0, 0, 0, h);
  shadeGrad.addColorStop(0, 'rgba(6,26,38,0.42)');
  shadeGrad.addColorStop(0.55, 'rgba(6,26,38,0.10)');
  shadeGrad.addColorStop(1, 'rgba(6,26,38,0.55)');
  ctx.fillStyle = shadeGrad;
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'LUMEN VALE', w / 2, 96, 84, '#fff6dd', 'center', 900);
  text(ctx, 'R I N G   C O U R I E R', w / 2, 152, 30, GOLD, 'center', 800);
  text(ctx, 'Thread the sky-rings over river, town and coast — then bring the Skylark home.', w / 2, 192, 18, INK, 'center', 600);
  // Mission cards.
  missions.forEach((mission, i) => {
    const cardW = 348, cardH = 148;
    const x = w / 2 + (i - 1) * (cardW + 22) - cardW / 2;
    const y = h - 322;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.fillStyle = i === selected ? 'rgba(10,52,60,0.88)' : 'rgba(8,34,42,0.68)';
    ctx.fill();
    ctx.strokeStyle = i === selected ? GOLD : 'rgba(140,220,210,0.35)';
    ctx.lineWidth = i === selected ? 3 : 1.4;
    ctx.stroke();
    text(ctx, `${mission.key} · ${mission.name.toUpperCase()}`, x + 22, y + 32, 20, i === selected ? GOLD : INK, 'left', 800);
    wrapText(ctx, mission.brief, x + 22, y + 64, cardW - 44, 19, 15, DIM);
    text(ctx, `${mission.rings.length} rings · par ${formatTime(mission.par)} · fuel ${mission.fuel}`, x + 22, y + cardH - 24, 13.5, DIM, 'left', 700);
  });
  const pulse = 0.72 + 0.28 * Math.sin(time * 3.4);
  ctx.globalAlpha = pulse;
  text(ctx, 'Press ENTER or click to take off', w / 2, h - 128, 24, '#fff6dd', 'center', 800);
  ctx.globalAlpha = 1;
  text(ctx, 'Mouse steers · Shift/Ctrl throttle · G gear · F flaps · C cockpit · P pause', w / 2, h - 92, 15, DIM, 'center', 600);
}

function wrapText(ctx, str, x, y, maxWidth, lineHeight, size, colour) {
  ctx.font = `600 ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  const words = str.split(' ');
  let line = '', cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, cy, size, colour, 'left', 600);
      line = word;
      cy += lineHeight;
    } else line = trial;
  }
  if (line) text(ctx, line, x, cy, size, colour, 'left', 600);
}

export function drawDebrief(ctx, w, h, mission, f) {
  ctx.fillStyle = 'rgba(5,20,30,0.52)';
  ctx.fillRect(0, 0, w, h);
  const cardW = 560, cardH = 430;
  const x = w / 2 - cardW / 2, y = h / 2 - cardH / 2;
  panel(ctx, x, y, cardW, cardH, 20);
  if (f.crashed) {
    text(ctx, 'THE VALE CLAIMS ANOTHER', w / 2, y + 58, 30, CORAL, 'center', 900);
    wrapText(ctx, f.crashReason || 'The Skylark is down.', x + 60, y + 104, cardW - 120, 24, 17, INK);
  } else {
    text(ctx, f.landingBreakdown?.ringsDone ? 'SORTIE COMPLETE' : 'HOME SAFE', w / 2, y + 58, 34, '#fff6dd', 'center', 900);
    text(ctx, mission.name, w / 2, y + 96, 17, DIM, 'center', 700);
  }
  const rows = [
    ['Rings threaded', `${f.ringIndex} / ${mission.rings.length}`, f.ringScore],
  ];
  if (f.landingBreakdown) {
    rows.push(['Landing', `${Math.round(f.landingBreakdown.smoothness * 100)}% smooth · ${Math.round(f.landingBreakdown.centreline * 100)}% centreline`, f.landingBreakdown.landingPoints]);
    rows.push(['Time bonus', formatTime(f.elapsed), f.landingBreakdown.timeBonus]);
    rows.push(['Fuel remaining', `${Math.round(f.fuel)} units`, f.landingBreakdown.fuelBonus]);
    if (f.landingBreakdown.damagePenalty) rows.push(['Damage', `${Math.round(f.damage)}%`, -f.landingBreakdown.damagePenalty]);
  }
  rows.forEach(([label, detail, points], i) => {
    const ry = y + 150 + i * 40;
    text(ctx, label, x + 48, ry, 16, INK, 'left', 700);
    text(ctx, detail, x + 250, ry, 14, DIM, 'left', 600);
    text(ctx, points >= 0 ? `+${points.toLocaleString('en-US')}` : points.toLocaleString('en-US'), x + cardW - 48, ry, 16, GOLD, 'right', 800);
  });
  const totalY = y + 150 + rows.length * 40 + 16;
  ctx.strokeStyle = 'rgba(140,220,210,0.4)';
  ctx.beginPath(); ctx.moveTo(x + 48, totalY - 24); ctx.lineTo(x + cardW - 48, totalY - 24); ctx.stroke();
  text(ctx, 'TOTAL', x + 48, totalY, 19, INK, 'left', 800);
  text(ctx, f.score.toLocaleString('en-US'), x + cardW - 130, totalY, 26, GOLD, 'right', 900);
  if (f.landed) {
    ctx.beginPath();
    ctx.arc(x + cardW - 76, totalY - 4, 30, 0, Math.PI * 2);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
    text(ctx, gradeFor(f, mission), x + cardW - 76, totalY - 2, 34, GOLD, 'center', 900);
  }
  text(ctx, 'ENTER — fly again      1 · 2 · 3 — change sortie', w / 2, y + cardH - 34, 15, DIM, 'center', 700);
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(5,20,30,0.55)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 300, 84, 600, 552, 20);
  text(ctx, 'PAUSED', w / 2, 130, 36, '#fff6dd', 'center', 900);
  CONTROLS.forEach(([key, action], i) => {
    const y = 182 + i * 34;
    text(ctx, key, w / 2 - 40, y, 16, GOLD, 'right', 800);
    text(ctx, action, w / 2 - 16, y, 16, INK, 'left', 600);
  });
  text(ctx, 'P or ENTER — back to the sky', w / 2, 612, 15, DIM, 'center', 700);
}
