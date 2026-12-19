// render.js — hand-written 3D on a 2D canvas: projected heightfield terrain,
// town blocks, pines, sky-rings, the runway, clouds and the Skylark herself,
// in chase view or from the cockpit. No libraries, no images, all polygons.

import { WORLD, terrainHeight, groundColour, treesNear, clamp, lerp, smoothstep } from './world.js';
import { forwardVector } from './flight.js';

const FOV_FOCAL = 1.02;   // focal length as a multiple of canvas height

export function makeCamera(f, view, time, aimLift = 0) {
  const fwd = forwardVector(f);
  let pos, target, rollShare;
  if (view === 'cockpit') {
    pos = { x: f.x + fwd.x * 2.2, y: f.y + 1.5, z: f.z + fwd.z * 2.2 };
    target = { x: f.x + fwd.x * 300, y: f.y + fwd.y * 300 - 4, z: f.z + fwd.z * 300 };
    rollShare = 1;
  } else {
    // Chase: behind and above, easing so the camera never fights the pilot.
    const back = 40, up = 13.5;
    pos = { x: f.x - fwd.x * back, y: f.y - fwd.y * back * 0.55 + up, z: f.z - fwd.z * back };
    target = { x: f.x + fwd.x * 150, y: f.y + fwd.y * 90 - 3 + aimLift, z: f.z + fwd.z * 150 };
    rollShare = 0.55;
  }
  const groundHere = terrainHeight(pos.x, pos.z);
  if (pos.y < groundHere + 4) pos.y = groundHere + 4;
  let fx = target.x - pos.x, fy = target.y - pos.y, fz = target.z - pos.z;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  // World-up tilted by a share of the bank, so turns feel like turns.
  const bank = f.roll * rollShare;
  const upX = Math.sin(f.heading) * Math.sin(bank) * -1;
  const upY = Math.cos(bank);
  const upZ = Math.cos(f.heading) * Math.sin(bank) * -1;
  let rx = fy * upZ - fz * upY, ry = fz * upX - fx * upZ, rz = fx * upY - fy * upX;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl; ry /= rl; rz /= rl;
  const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
  return { pos, f: { x: fx, y: fy, z: fz }, r: { x: rx, y: ry, z: rz }, u: { x: ux, y: uy, z: uz }, time };
}

export function project(cam, x, y, z, w, h) {
  const dx = x - cam.pos.x, dy = y - cam.pos.y, dz = z - cam.pos.z;
  const depth = dx * cam.f.x + dy * cam.f.y + dz * cam.f.z;
  if (depth < 2) return null;
  const focal = h * FOV_FOCAL;
  return {
    x: w / 2 + (dx * cam.r.x + dy * cam.r.y + dz * cam.r.z) / depth * focal,
    y: h / 2 - (dx * cam.u.x + dy * cam.u.y + dz * cam.u.z) / depth * focal,
    depth, scale: focal / depth,
  };
}

function poly(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  // Stroking in the fill colour seals the hairline gaps between terrain cells.
  ctx.strokeStyle = fill;
  ctx.lineWidth = 1.1;
  ctx.stroke();
}

export function drawSky(ctx, w, h, cam, f) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#2e6fb4');
  grad.addColorStop(0.42, '#6fa8d4');
  grad.addColorStop(0.68, '#bcd9ea');
  grad.addColorStop(1, '#e8ecd9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Sun high in the south-east, with a warm halo.
  const sun = project(cam, cam.pos.x + 2600, 2400, cam.pos.z - 3200, w, h);
  if (sun) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 190);
    glow.addColorStop(0, 'rgba(255,246,205,0.95)');
    glow.addColorStop(0.18, 'rgba(255,236,170,0.55)');
    glow.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sun.x - 200, sun.y - 200, 400, 400);
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, 30, 0, Math.PI * 2);
    ctx.fillStyle = '#fff6d8';
    ctx.fill();
  }
  void f;
}

const colourCache = new Map();
function cachedColour(cx, cz, h, slope) {
  const key = cx * 100000 + cz;
  let colour = colourCache.get(key);
  if (colour === undefined) {
    if (colourCache.size > 60000) colourCache.clear();
    colour = groundColour(cx, cz, h, slope);
    colourCache.set(key, colour);
  }
  return colour;
}

/**
 * The heightfield: a snapped grid around the camera, far cells first.
 * Cell size grows with distance in three rings so the horizon stays cheap.
 */
export function drawTerrain(ctx, w, h, cam) {
  const rings = [
    { step: 46, span: 26 },     // near detail
    { step: 130, span: 24 },    // mid valley
    { step: 380, span: 22 },    // far ridges and sea
  ];
  const cells = [];
  for (const { step, span } of rings) {
    const cx = Math.round(cam.pos.x / step) * step;
    const cz = Math.round(cam.pos.z / step) * step;
    for (let ix = -span; ix < span; ix++) {
      for (let iz = -span; iz < span; iz++) {
        const x = cx + ix * step, z = cz + iz * step;
        const dist = Math.hypot(x - cam.pos.x, z - cam.pos.z);
        if (step === 46 && dist > 1250) continue;
        if (step === 130 && (dist > 3300 || dist < 1050)) continue;
        if (step === 380 && dist < 2900) continue;
        cells.push({ x, z, step, dist });
      }
    }
  }
  cells.sort((a, b) => b.dist - a.dist);
  for (const cell of cells) {
    const { x, z, step } = cell;
    const h00 = terrainHeight(x, z), h10 = terrainHeight(x + step, z);
    const h11 = terrainHeight(x + step, z + step), h01 = terrainHeight(x, z + step);
    const p00 = project(cam, x, h00, z, w, h), p10 = project(cam, x + step, h10, z, w, h);
    const p11 = project(cam, x + step, h11, z + step, w, h), p01 = project(cam, x, h01, z + step, w, h);
    if (!p00 || !p10 || !p11 || !p01) continue;
    if (Math.max(p00.x, p10.x, p11.x, p01.x) < -80 || Math.min(p00.x, p10.x, p11.x, p01.x) > w + 80) continue;
    if (Math.max(p00.y, p10.y, p11.y, p01.y) < -80 || Math.min(p00.y, p10.y, p11.y, p01.y) > h + 80) continue;
    const meanH = (h00 + h10 + h11 + h01) / 4;
    const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00), Math.abs(h11 - h10)) / step;
    let colour = cachedColour(Math.round(x + step / 2), Math.round(z + step / 2), meanH, slope);
    // Aerial perspective: far ground melts toward the horizon haze.
    const haze = smoothstep(1400, 7800, cell.dist) * 0.62;
    if (haze > 0.02) colour = mixHex(colour, '#b9d2e2', haze);
    poly(ctx, [p00, p10, p11, p01], colour);
  }
}

function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(lerp(pa >> 16, pb >> 16, t));
  const g = Math.round(lerp((pa >> 8) & 255, (pb >> 8) & 255, t));
  const bl = Math.round(lerp(pa & 255, pb & 255, t));
  return `rgb(${r},${g},${bl})`;
}

function shade(hex, factor) {
  const p = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round((p >> 16) * factor), 0, 255);
  const g = clamp(Math.round(((p >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((p & 255) * factor), 0, 255);
  return `rgb(${r},${g},${b})`;
}

/** Runway 36/18 with threshold bars, centreline dashes and edge lights. */
export function drawRunway(ctx, w, h, cam, time) {
  const r = WORLD.runway;
  const y = r.elevation + 0.4;
  const half = r.width / 2, len = r.length / 2;
  const corners = [
    project(cam, r.x - half, y, r.z - len, w, h), project(cam, r.x + half, y, r.z - len, w, h),
    project(cam, r.x + half, y, r.z + len, w, h), project(cam, r.x - half, y, r.z + len, w, h),
  ];
  if (corners.some((p) => !p)) return;
  poly(ctx, corners, '#3c4147');
  const quad = (x0, z0, x1, z1, fill) => {
    const pts = [
      project(cam, x0, y + 0.15, z0, w, h), project(cam, x1, y + 0.15, z0, w, h),
      project(cam, x1, y + 0.15, z1, w, h), project(cam, x0, y + 0.15, z1, w, h),
    ];
    if (pts.every(Boolean)) poly(ctx, pts, fill);
  };
  quad(r.x - half, r.z - len, r.x - half + 2.2, r.z + len, '#e8e6da');
  quad(r.x + half - 2.2, r.z - len, r.x + half, r.z + len, '#e8e6da');
  for (let z = -len + 70; z < len - 60; z += 90) quad(r.x - 1.4, r.z + z, r.x + 1.4, r.z + z + 42, '#f4f2e6');
  for (const end of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const z0 = r.z + end * (len - 46), z1 = r.z + end * (len - 8);
      quad(r.x + i * 8 - 2.4, Math.min(z0, z1), r.x + i * 8 + 2.4, Math.max(z0, z1), '#f4f2e6');
    }
  }
  // Apron and the little terminal east of the strip.
  quad(r.x + half, r.z - 130, r.x + half + 130, r.z + 130, '#565d63');
  // Edge lights twinkle in sequence toward the threshold (PAPI-style guide).
  for (let z = -len; z <= len; z += 82) {
    for (const side of [-1, 1]) {
      const p = project(cam, r.x + side * (half + 5), y + 1.2, r.z + z, w, h);
      if (!p) continue;
      const pulse = 0.55 + 0.45 * Math.sin(time * 3 - z * 0.02);
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(2.6 * p.scale * 0.12, 1.1, 4), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,214,120,${pulse})`;
      ctx.fill();
    }
  }
}

export function drawTown(ctx, w, h, cam, blocks) {
  const sorted = blocks
    .map((b) => ({ b, dist: Math.hypot(b.x - cam.pos.x, b.z - cam.pos.z) }))
    .filter((e) => e.dist < 5200)
    .sort((a, b2) => b2.dist - a.dist);
  for (const { b } of sorted) {
    const base = terrainHeight(b.x, b.z);
    const hw = b.w / 2, hd = b.d / 2, top = base + b.height;
    const c = [
      [b.x - hw, b.z - hd], [b.x + hw, b.z - hd], [b.x + hw, b.z + hd], [b.x - hw, b.z + hd],
    ];
    const ground = c.map(([x, z]) => project(cam, x, base, z, w, h));
    const roofPts = c.map(([x, z]) => project(cam, x, top, z, w, h));
    if (ground.some((p) => !p) || roofPts.some((p) => !p)) continue;
    // Two visible walls, chosen by which side the camera is on.
    const faces = [
      { edge: [0, 1], f: 0.82 }, { edge: [1, 2], f: 0.68 },
      { edge: [2, 3], f: 0.95 }, { edge: [3, 0], f: 0.76 },
    ];
    for (const { edge, f } of faces) {
      const [i, j] = edge;
      const midX = (c[i][0] + c[j][0]) / 2 - b.x, midZ = (c[i][1] + c[j][1]) / 2 - b.z;
      if ((cam.pos.x - b.x) * midX + (cam.pos.z - b.z) * midZ < 0) continue;
      poly(ctx, [ground[i], ground[j], roofPts[j], roofPts[i]], shade(b.wall, f));
      // Lit windows on the sunward walls.
      if (b.lit > 0.45 && ground[i].depth < 2400) {
        ctx.fillStyle = 'rgba(255,226,150,0.75)';
        const cols = 3, rows = Math.max(1, Math.floor(b.height / 16));
        for (let col = 0; col < cols; col++) {
          for (let row = 0; row < rows; row++) {
            const t = (col + 0.5) / cols, s = (row + 0.55) / (rows + 0.4);
            const wx = lerp(lerp(ground[i].x, ground[j].x, t), lerp(roofPts[i].x, roofPts[j].x, t), s);
            const wy = lerp(lerp(ground[i].y, ground[j].y, t), lerp(roofPts[i].y, roofPts[j].y, t), s);
            const size = clamp(ground[i].scale * 1.5, 0.7, 4.5);
            ctx.fillRect(wx - size / 2, wy - size / 2, size, size * 1.25);
          }
        }
      }
    }
    poly(ctx, roofPts, shade(b.roof, 1.05));
    if (b.tower) {
      const apex = project(cam, b.x, top + 34, b.z, w, h);
      if (apex) {
        for (let i = 0; i < 4; i++) poly(ctx, [roofPts[i], roofPts[(i + 1) % 4], apex], shade(b.roof, 0.8 + i * 0.09));
        const face = project(cam, b.x, top - 14, b.z - hd - 0.5, w, h);
        if (face && face.depth < 3000) {
          ctx.beginPath();
          ctx.arc(face.x, face.y, clamp(face.scale * 6, 2, 15), 0, Math.PI * 2);
          ctx.fillStyle = '#fdf6dd';
          ctx.fill();
          ctx.strokeStyle = '#3f6d6a';
          ctx.stroke();
        }
      }
    }
  }
}

export function drawTrees(ctx, w, h, cam) {
  const trees = treesNear(cam.pos.x, cam.pos.z, 2100)
    .map((t) => ({ t, dist: Math.hypot(t.x - cam.pos.x, t.z - cam.pos.z) }))
    .sort((a, b) => b.dist - a.dist);
  for (const { t } of trees) {
    const base = project(cam, t.x, t.h, t.z, w, h);
    const tip = project(cam, t.x, t.h + t.size, t.z, w, h);
    if (!base || !tip) continue;
    const width = clamp(t.size * 0.34 * base.scale, 1, 26);
    const height = base.y - tip.y;
    if (height < 2) continue;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(base.x - width, base.y);
    ctx.lineTo(base.x + width, base.y);
    ctx.closePath();
    ctx.fillStyle = t.tint > 0.72 ? '#2c6338' : '#35784a';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y + height * 0.32);
    ctx.lineTo(base.x - width * 0.72, base.y - height * 0.18);
    ctx.lineTo(base.x + width * 0.72, base.y - height * 0.18);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();
  }
}

/** The harbour lighthouse and two wind turbines on the coastal hill. */
export function drawLandmarks(ctx, w, h, cam, time) {
  const lx = -1180, lz = 420;
  const base = terrainHeight(lx, lz);
  const bands = ['#f2ede0', '#c94f42', '#f2ede0', '#c94f42'];
  let y = base;
  for (const colour of bands) {
    const r0 = 13 - (y - base) * 0.05, r1 = 13 - (y - base + 17) * 0.05;
    const pts = [
      project(cam, lx - r0, y, lz, w, h), project(cam, lx + r0, y, lz, w, h),
      project(cam, lx + r1, y + 17, lz, w, h), project(cam, lx - r1, y + 17, lz, w, h),
    ];
    if (pts.every(Boolean)) poly(ctx, pts, colour);
    y += 17;
  }
  const lamp = project(cam, lx, y + 7, lz, w, h);
  if (lamp) {
    const beam = 0.5 + 0.5 * Math.sin(time * 0.9);
    ctx.beginPath();
    ctx.arc(lamp.x, lamp.y, clamp(lamp.scale * 7, 2, 12), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,240,170,${0.45 + beam * 0.5})`;
    ctx.fill();
  }
  for (const [tx, tz] of [[-760, 1350], [-620, 1620], [1750, -1150]]) {
    const ground = terrainHeight(tx, tz);
    const hub = project(cam, tx, ground + 74, tz, w, h);
    const foot = project(cam, tx, ground, tz, w, h);
    if (!hub || !foot) continue;
    ctx.strokeStyle = '#e9edee';
    ctx.lineWidth = clamp(hub.scale * 2.2, 1, 6);
    ctx.beginPath(); ctx.moveTo(foot.x, foot.y); ctx.lineTo(hub.x, hub.y); ctx.stroke();
    const blade = clamp(hub.scale * 34, 3, 90);
    ctx.lineWidth = clamp(hub.scale * 1.4, 1, 4);
    for (let i = 0; i < 3; i++) {
      const a = time * 1.6 + i * Math.PI * 2 / 3 + tx;
      ctx.beginPath();
      ctx.moveTo(hub.x, hub.y);
      ctx.lineTo(hub.x + Math.cos(a) * blade, hub.y + Math.sin(a) * blade);
      ctx.stroke();
    }
  }
}

export function drawClouds(ctx, w, h, cam, clouds, time) {
  const sorted = clouds
    .map((c) => {
      // Wrap clouds around the camera so the sky never empties.
      let x = c.x + time * 7, z = c.z;
      x = cam.pos.x + ((x - cam.pos.x + 4500) % 9000 + 9000) % 9000 - 4500;
      z = cam.pos.z + ((z - cam.pos.z + 4500) % 9000 + 9000) % 9000 - 4500;
      return { ...c, x, z, dist: Math.hypot(x - cam.pos.x, z - cam.pos.z) };
    })
    .sort((a, b) => b.dist - a.dist);
  for (const cloud of sorted) {
    const p = project(cam, cloud.x, cloud.y, cloud.z, w, h);
    if (!p) continue;
    const size = cloud.size * p.scale;
    if (size < 8 || p.x < -size || p.x > w + size) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.58)';
    for (let i = 0; i < 5; i++) {
      const off = (i - 2) * size * 0.34;
      const lift = Math.sin(i * 1.7 + cloud.puff * 5) * size * 0.07;
      ctx.beginPath();
      ctx.ellipse(p.x + off, p.y + lift, size * (0.34 - Math.abs(i - 2) * 0.045), size * 0.13 * cloud.puff, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(190,205,220,0.35)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + size * 0.1, size * 0.72, size * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Sky-rings: the next one burns gold, the rest wait in teal. */
export function drawRings(ctx, w, h, cam, mission, flight, time) {
  const order = mission.rings
    .map((ring, index) => ({ ring, index, dist: Math.hypot(ring.x - cam.pos.x, ring.z - cam.pos.z) }))
    .sort((a, b) => b.dist - a.dist);
  for (const { ring, index } of order) {
    if (index < flight.ringIndex) continue;
    const isNext = index === flight.ringIndex;
    const right = { x: Math.cos(ring.heading), z: -Math.sin(ring.heading) };
    const points = [];
    for (let i = 0; i <= 40; i++) {
      const a = i / 40 * Math.PI * 2;
      const px = ring.x + right.x * Math.cos(a) * ring.radius;
      const pz = ring.z + right.z * Math.cos(a) * ring.radius;
      const py = ring.y + Math.sin(a) * ring.radius;
      points.push(project(cam, px, py, pz, w, h));
    }
    if (points.some((p) => !p)) continue;
    const centre = project(cam, ring.x, ring.y, ring.z, w, h);
    const pulse = isNext ? 0.75 + 0.25 * Math.sin(time * 4) : 0.4;
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = isNext ? `rgba(255,176,32,${0.28 * pulse})` : 'rgba(32,178,170,0.16)';
    ctx.lineWidth = clamp(centre.scale * 7, 3, 30);
    ctx.stroke();
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = isNext ? `rgba(255,196,64,${pulse})` : 'rgba(64,205,196,0.55)';
    ctx.lineWidth = clamp(centre.scale * 2.6, 1.6, 11);
    ctx.stroke();
    // Chevron bobbing over the next ring so the eye finds it at a glance.
    if (isNext && centre.depth < 4200) {
      const bob = Math.sin(time * 3.2) * 6;
      const cy = centre.y - ring.radius * centre.scale - 26 + bob;
      ctx.beginPath();
      ctx.moveTo(centre.x - 13, cy);
      ctx.lineTo(centre.x, cy + 15);
      ctx.lineTo(centre.x + 13, cy);
      ctx.lineTo(centre.x, cy + 6);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,196,64,0.95)';
      ctx.fill();
    }
  }
}

/**
 * The Skylark from behind: cream fuselage, teal wings, coral stripes,
 * spinning prop blur, blinking nav lights, gear that comes and goes.
 */
export function drawAircraft(ctx, w, h, cam, f, time) {
  const p = project(cam, f.x, f.y, f.z, w, h);
  if (!p) return;
  // Ground shadow first, so height reads instantly.
  const ground = Math.max(terrainHeight(f.x, f.z), 0);
  const shadow = project(cam, f.x, ground + 0.5, f.z, w, h);
  if (shadow && f.y - ground < 420) {
    const fade = clamp(1 - (f.y - ground) / 420, 0, 1) * 0.34;
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, clamp(shadow.scale * 15, 3, 60), clamp(shadow.scale * 5, 1.5, 20), 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(10,30,20,${fade})`;
    ctx.fill();
  }
  const s = clamp(p.scale, 2.2, 30);          // pixels per metre at the plane
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(f.roll * 0.42);
  const wingSpan = 11.4 * s, chord = 1.9 * s;
  const dihedral = (0.35 + Math.abs(f.roll) * 0.5) * s;
  // Tailplane and fin behind the wing line.
  ctx.fillStyle = '#2a7f7a';
  ctx.beginPath();
  ctx.moveTo(-3.4 * s, 2.6 * s); ctx.lineTo(3.4 * s, 2.6 * s);
  ctx.lineTo(2.9 * s, 3.7 * s); ctx.lineTo(-2.9 * s, 3.7 * s);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-0.55 * s, 3.4 * s); ctx.lineTo(0, -1.6 * s); ctx.lineTo(0.55 * s, 3.4 * s);
  ctx.closePath(); ctx.fillStyle = '#e4572e'; ctx.fill();
  // Main wing with coral tips and aileron shading.
  const wingGrad = ctx.createLinearGradient(-wingSpan / 2, 0, wingSpan / 2, 0);
  wingGrad.addColorStop(0, '#1f6d68');
  wingGrad.addColorStop(0.5, '#35a29a');
  wingGrad.addColorStop(1, '#1f6d68');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-wingSpan / 2, -dihedral);
  ctx.lineTo(-1.1 * s, -0.4 * s); ctx.lineTo(1.1 * s, -0.4 * s);
  ctx.lineTo(wingSpan / 2, -dihedral);
  ctx.lineTo(wingSpan / 2 - 0.7 * s, -dihedral + chord * 0.72);
  ctx.lineTo(1.1 * s, chord * 0.8); ctx.lineTo(-1.1 * s, chord * 0.8);
  ctx.lineTo(-wingSpan / 2 + 0.7 * s, -dihedral + chord * 0.72);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e4572e';
  ctx.fillRect(-wingSpan / 2, -dihedral - 0.12 * s, 1.15 * s, chord * 0.78);
  ctx.fillRect(wingSpan / 2 - 1.15 * s, -dihedral - 0.12 * s, 1.15 * s, chord * 0.78);
  // Fuselage: a tapered cream body running away from the camera.
  const bodyGrad = ctx.createLinearGradient(-1.3 * s, 0, 1.3 * s, 0);
  bodyGrad.addColorStop(0, '#cfc4a8');
  bodyGrad.addColorStop(0.5, '#f7efdb');
  bodyGrad.addColorStop(1, '#b8ab8c');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-1.05 * s, 3.6 * s);
  ctx.quadraticCurveTo(-1.35 * s, 0.4 * s, -0.85 * s, -2.5 * s);
  ctx.quadraticCurveTo(0, -3.6 * s, 0.85 * s, -2.5 * s);
  ctx.quadraticCurveTo(1.35 * s, 0.4 * s, 1.05 * s, 3.6 * s);
  ctx.quadraticCurveTo(0, 4.15 * s, -1.05 * s, 3.6 * s);
  ctx.closePath(); ctx.fill();
  // Coral cheatline and canopy glass.
  ctx.fillStyle = '#e4572e';
  ctx.fillRect(-1.18 * s, 0.9 * s, 2.36 * s, 0.42 * s);
  const glass = ctx.createLinearGradient(0, -2.4 * s, 0, -0.2 * s);
  glass.addColorStop(0, '#bfe6f2');
  glass.addColorStop(1, '#2c5d78');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -1.25 * s, 0.78 * s, 1.25 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-0.3 * s, -1.7 * s, 0.22 * s, 0.55 * s, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // Propeller blur disc at the nose, blades ghosting through it.
  if (f.throttle > 0.03 && f.fuel > 0) {
    ctx.beginPath();
    ctx.ellipse(0, -3.15 * s, 2.5 * s, 0.5 * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(40,44,48,0.20)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,44,48,0.35)';
    ctx.lineWidth = Math.max(1, 0.16 * s);
    for (let i = 0; i < 3; i++) {
      const a = time * 31 + i * Math.PI * 2 / 3;
      ctx.beginPath();
      ctx.moveTo(0, -3.15 * s);
      ctx.lineTo(Math.cos(a) * 2.5 * s, -3.15 * s + Math.sin(a) * 0.5 * s);
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.arc(0, -3.2 * s, 0.34 * s, 0, Math.PI * 2);
  ctx.fillStyle = '#e4572e';
  ctx.fill();
  // Gear legs and wheels when down.
  if (f.gearDown) {
    ctx.strokeStyle = '#3a3f44';
    ctx.lineWidth = Math.max(1.4, 0.22 * s);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 1.5 * s, 1.2 * s);
      ctx.lineTo(side * 1.9 * s, 3.1 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(side * 1.95 * s, 3.45 * s, 0.42 * s, 0.62 * s, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#22262a';
      ctx.fill();
    }
  }
  // Nav lights: port red, starboard green, tail strobe.
  const blink = Math.sin(time * 5.2) > 0.55;
  ctx.beginPath(); ctx.arc(-wingSpan / 2 + 0.4 * s, -dihedral + 0.3 * s, Math.max(1.6, 0.22 * s), 0, Math.PI * 2);
  ctx.fillStyle = '#ff4b3e'; ctx.fill();
  ctx.beginPath(); ctx.arc(wingSpan / 2 - 0.4 * s, -dihedral + 0.3 * s, Math.max(1.6, 0.22 * s), 0, Math.PI * 2);
  ctx.fillStyle = '#3eff7a'; ctx.fill();
  if (blink) {
    ctx.beginPath(); ctx.arc(0, 3.9 * s, Math.max(1.8, 0.26 * s), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
  }
  ctx.restore();
}
