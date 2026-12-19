// Chase-camera renderer: a hand-built 3D projection over a polygon valley.
// Sky, sun and clouds first, then terrain, river, runway, rings, pines and
// cottages far-to-near, and finally the Emberwing herself in the foreground.

import { groundHeight, riverCentreX, RUNWAY } from './vale-world.js';
import { clamp } from './flight-model.js';

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const norm = (a) => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function mixRgb(a, b, t) {
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
}
function shade(rgb, f) {
  return `rgb(${rgb.map((v) => Math.round(clamp(v * f, 0, 255))).join(',')})`;
}

export class ValeRenderer {
  constructor(canvas, world) {
    this.ctx = canvas.getContext('2d');
    this.W = canvas.width;
    this.H = canvas.height;
    this.world = world;
    this.heightCache = new Map();
  }

  heightAt(x, z) {
    const key = `${x},${z}`;
    let h = this.heightCache.get(key);
    if (h === undefined) {
      if (this.heightCache.size > 9000) this.heightCache.clear();
      h = groundHeight(x, z);
      this.heightCache.set(key, h);
    }
    return h;
  }

  makeCamera(plane, mode, time) {
    const back = mode === 'cockpit' ? 7 : 30;
    const lift = mode === 'cockpit' ? 3.4 : 10.5;
    const yaw = plane.yaw;
    const pitch = plane.pitch * 0.52 + 0.045;
    const bob = Math.sin(time * 2.1) * 0.22;
    const cam = {
      x: plane.pos.x - Math.sin(yaw) * back,
      y: Math.max(plane.pos.y + lift + bob, this.heightAt(plane.pos.x, plane.pos.z) + 4),
      z: plane.pos.z - Math.cos(yaw) * back,
    };
    const fwd = norm({
      x: Math.sin(yaw) * Math.cos(pitch),
      y: Math.sin(pitch),
      z: Math.cos(yaw) * Math.cos(pitch),
    });
    let right = norm(cross({ x: 0, y: 1, z: 0 }, fwd));
    let up = cross(fwd, right);
    const roll = plane.roll * 0.42;
    const r2 = {
      x: right.x * Math.cos(roll) + up.x * Math.sin(roll),
      y: right.y * Math.cos(roll) + up.y * Math.sin(roll),
      z: right.z * Math.cos(roll) + up.z * Math.sin(roll),
    };
    const u2 = {
      x: up.x * Math.cos(roll) - right.x * Math.sin(roll),
      y: up.y * Math.cos(roll) - right.y * Math.sin(roll),
      z: up.z * Math.cos(roll) - right.z * Math.sin(roll),
    };
    right = r2;
    up = u2;
    return { cam, fwd, right, up, focal: this.H * 1.02 };
  }

  toCam(camera, p) {
    const d = sub(p, camera.cam);
    return { x: dot(d, camera.right), y: dot(d, camera.up), z: dot(d, camera.fwd) };
  }

  projectCam(camera, c) {
    return {
      x: this.W / 2 + (c.x / c.z) * camera.focal,
      y: this.H / 2 - (c.y / c.z) * camera.focal,
      z: c.z,
      scale: camera.focal / c.z,
    };
  }

  project(camera, p) {
    const c = this.toCam(camera, p);
    if (c.z < 2.5) return null;
    return this.projectCam(camera, c);
  }

  // Polygon with near-plane clipping so ground never tears at the bottom.
  poly(camera, points, fill, alpha = 1) {
    let pts = points.map((p) => this.toCam(camera, p));
    const clipped = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const aIn = a.z >= 3;
      const bIn = b.z >= 3;
      if (aIn) clipped.push(a);
      if (aIn !== bIn) {
        const t = (3 - a.z) / (b.z - a.z);
        clipped.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: 3 });
      }
    }
    pts = clipped;
    if (pts.length < 3) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.beginPath();
    pts.forEach((c, i) => {
      const s = this.projectCam(camera, c);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawSky(sortie, time) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, sortie.sky[0]);
    grad.addColorStop(0.55, sortie.sky[1]);
    grad.addColorStop(0.82, sortie.sky[2]);
    grad.addColorStop(1, sortie.sky[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.W, this.H);

    const sunX = this.W * (0.5 + sortie.sun.x * 0.42);
    const sunY = this.H * (0.46 - sortie.sun.y * 0.42);
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 340);
    glow.addColorStop(0, 'rgba(255,246,214,0.95)');
    glow.addColorStop(0.12, 'rgba(255,214,140,0.55)');
    glow.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 350, sunY - 350, 700, 700);
    ctx.beginPath();
    ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3cf';
    ctx.fill();

    // High cirrus bands drifting slowly.
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 7; i++) {
      const y = 40 + i * 34 + Math.sin(time / 9 + i) * 4;
      const x = ((i * 263 + time * 4) % (this.W + 420)) - 210;
      ctx.beginPath();
      ctx.ellipse(x, y, 190, 9 + (i % 3) * 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  terrainColour(avgH, slope, cellHash, light, fogRgb, dist) {
    let base;
    if (avgH > 385) base = [242, 246, 249];
    else if (avgH > 285) base = [126, 119, 109];
    else if (avgH > 165) base = [70, 112, 70];
    else if (avgH > 70) base = [66, 132, 70];
    else base = cellHash > 0.5 ? [96, 158, 76] : [82, 146, 70];
    if (avgH < 42 && cellHash > 0.82) base = [156, 150, 94];
    const lit = shade(base, light * (1 - clamp(slope, 0, 0.55)) * (0.92 + cellHash * 0.16));
    const fogT = clamp((dist - 1250) / 2300, 0, 0.52);
    return mixRgb(hexRgb('#000000').map((_, i) => parseInt(lit.match(/\d+/g)[i], 10)), fogRgb, fogT);
  }

  drawTerrain(camera, plane, sortie) {
    const step = 120;
    const radius = 2520;
    const cx = Math.round(plane.pos.x / step) * step;
    const cz = Math.round(plane.pos.z / step) * step;
    const fogRgb = hexRgb(sortie.sky[2]);
    const light = 0.62 + sortie.sun.y * 0.55;
    const cells = [];
    for (let gx = cx - radius; gx < cx + radius; gx += step) {
      for (let gz = cz - radius; gz < cz + radius; gz += step) {
        const mx = gx + step / 2;
        const mz = gz + step / 2;
        const dist = Math.hypot(mx - camera.cam.x, mz - camera.cam.z);
        if (dist > radius) continue;
        const corners = [
          { x: gx, y: this.heightAt(gx, gz), z: gz },
          { x: gx + step, y: this.heightAt(gx + step, gz), z: gz },
          { x: gx + step, y: this.heightAt(gx + step, gz + step), z: gz + step },
          { x: gx, y: this.heightAt(gx, gz + step), z: gz + step },
        ];
        const centreCam = this.toCam(camera, { x: mx, y: corners[0].y, z: mz });
        if (centreCam.z < -step) continue;
        cells.push({ corners, dist, gx, gz });
      }
    }
    cells.sort((a, b) => b.dist - a.dist);
    for (const cell of cells) {
      const hs = cell.corners.map((c) => c.y);
      const avgH = hs.reduce((s, v) => s + v, 0) / 4;
      const slope = (Math.max(...hs) - Math.min(...hs)) / step;
      const hash = Math.abs(Math.sin(cell.gx * 12.9898 + cell.gz * 78.233) * 43758.5453) % 1;
      this.poly(camera, cell.corners, this.terrainColour(avgH, slope, hash, light, fogRgb, cell.dist));
    }
  }

  drawRiver(camera, sortie, time) {
    const dusk = sortie.name.includes('Dusk');
    for (let z = -1300; z < 3000; z += 110) {
      const x0 = riverCentreX(z);
      const x1 = riverCentreX(z + 110);
      const y0 = Math.max(this.heightAt(x0, z), 1.2) + 1.1;
      const y1 = Math.max(this.heightAt(x1, z + 110), 1.2) + 1.1;
      const w = 30;
      const sparkle = 0.5 + 0.5 * Math.sin(z / 90 + time * 2.2);
      const colour = dusk
        ? mixRgb([38, 62, 110], [255, 150, 90], sparkle * 0.35)
        : mixRgb([38, 128, 168], [150, 220, 235], sparkle * 0.55);
      this.poly(camera, [
        { x: x0 - w, y: y0, z }, { x: x0 + w, y: y0, z },
        { x: x1 + w, y: y1, z: z + 110 }, { x: x1 - w, y: y1, z: z + 110 },
      ], colour, 0.94);
    }
  }

  flatQuad(camera, x0, z0, x1, z1, y, fill, alpha = 1) {
    this.poly(camera, [
      { x: x0, y, z: z0 }, { x: x1, y, z: z0 },
      { x: x1, y, z: z1 }, { x: x0, y, z: z1 },
    ], fill, alpha);
  }

  drawRunway(camera, sortie, time) {
    const y = RUNWAY.surfaceY + 0.35;
    const L = RUNWAY.halfLength;
    const W = RUNWAY.halfWidth;
    this.flatQuad(camera, -W - 26, -L - 30, W + 26, L + 30, y - 0.12, '#8a8f6a');
    this.flatQuad(camera, -W, -L, W, L, y, '#3c4148');
    this.flatQuad(camera, -W, -L, -W + 1.6, L, y + 0.05, '#f5f2e6');
    this.flatQuad(camera, W - 1.6, -L, W, L, y + 0.05, '#f5f2e6');
    for (let z = -L + 34; z < L - 20; z += 46) {
      this.flatQuad(camera, -1.1, z, 1.1, z + 24, y + 0.06, '#ffffff');
    }
    for (const end of [-L + 8, L - 26]) {
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        this.flatQuad(camera, i * 4.6 - 1.4, end, i * 4.6 + 1.4, end + 18, y + 0.06, '#ffffff');
      }
    }
    // Touchdown markers and a chequered apron by the hangar.
    this.flatQuad(camera, -9, -150, -4, -118, y + 0.06, '#ffd34d');
    this.flatQuad(camera, 4, -150, 9, -118, y + 0.06, '#ffd34d');
    this.flatQuad(camera, -128, 268, -62, 332, y - 0.05, '#5a6068');

    const ctx = this.ctx;
    const pulse = 0.65 + 0.35 * Math.sin(time * 4);
    for (let z = -L; z <= L; z += 40) {
      for (const side of [-W - 3, W + 3]) {
        const s = this.project(camera, { x: side, y: y + 1.2, z });
        if (!s) continue;
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.fillStyle = '#ffe9a8';
        ctx.shadowColor = '#ffb340';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(s.x, s.y, clamp(s.scale * 0.55, 1.4, 5), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    // Approach light bars south of the threshold.
    for (let i = 1; i <= 5; i++) {
      const z = -L - i * 34;
      const s = this.project(camera, { x: 0, y: y + 1, z });
      if (!s) continue;
      ctx.save();
      ctx.fillStyle = '#fff6d8';
      ctx.shadowColor = '#ffd34d';
      ctx.shadowBlur = 14;
      const w = clamp(s.scale * 7, 3, 46);
      ctx.fillRect(s.x - w / 2, s.y - 1.6, w, 3.2);
      ctx.restore();
    }
    void sortie;
  }

  drawHouses(camera, sortie) {
    const dusk = sortie.name.includes('Dusk');
    const sorted = [...this.world.houses].sort(
      (a, b) => Math.hypot(b.x - camera.cam.x, b.z - camera.cam.z) - Math.hypot(a.x - camera.cam.x, a.z - camera.cam.z),
    );
    for (const house of sorted) {
      const { x, z, y, w, d, h } = house;
      const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
      const sideX = camera.cam.x < x ? x0 : x1;
      this.poly(camera, [
        { x: sideX, y, z: z0 }, { x: sideX, y, z: z1 },
        { x: sideX, y: y + h, z: z1 }, { x: sideX, y: y + h, z: z0 },
      ], shade(hexRgb(house.wall), 0.82));
      this.poly(camera, [
        { x: x0, y, z: z0 }, { x: x1, y, z: z0 },
        { x: x1, y: y + h, z: z0 }, { x: x0, y: y + h, z: z0 },
      ], house.wall);
      const ridgeY = y + h + (house.hangar ? 4 : 7);
      this.poly(camera, [
        { x: x0 - 2, y: y + h, z: z0 - 2 }, { x: x1 + 2, y: y + h, z: z0 - 2 },
        { x: x, y: ridgeY, z: z0 - 2 },
      ], house.roof);
      this.poly(camera, [
        { x: x0 - 2, y: y + h, z: z0 - 2 }, { x: x, y: ridgeY, z: z0 - 2 },
        { x: x, y: ridgeY, z: z1 + 2 }, { x: x0 - 2, y: y + h, z: z1 + 2 },
      ], shade(hexRgb(house.roof), 0.9));
      this.poly(camera, [
        { x: x1 + 2, y: y + h, z: z0 - 2 }, { x: x1 + 2, y: y + h, z: z1 + 2 },
        { x: x, y: ridgeY, z: z1 + 2 }, { x: x, y: ridgeY, z: z0 - 2 },
      ], shade(hexRgb(house.roof), 1.08));
      if (dusk) {
        const s = this.project(camera, { x, y: y + h * 0.45, z: z0 - 0.4 });
        if (s) {
          this.ctx.save();
          this.ctx.fillStyle = '#ffd98a';
          this.ctx.shadowColor = '#ffb340';
          this.ctx.shadowBlur = 10;
          this.ctx.fillRect(s.x - 3, s.y - 3, 6, 6);
          this.ctx.restore();
        }
      }
    }
  }

  drawTrees(camera, plane, sortie) {
    const ctx = this.ctx;
    const near = [];
    for (const tree of this.world.trees) {
      const dist = Math.hypot(tree.x - plane.pos.x, tree.z - plane.pos.z);
      if (dist < 1750) near.push({ tree, dist });
    }
    near.sort((a, b) => b.dist - a.dist);
    const light = 0.6 + sortie.sun.y * 0.6;
    for (const { tree, dist } of near) {
      const base = this.project(camera, { x: tree.x, y: tree.y, z: tree.z });
      const top = this.project(camera, { x: tree.x, y: tree.y + tree.tall, z: tree.z });
      if (!base || !top) continue;
      const hPx = base.y - top.y;
      if (hPx < 3 || base.x < -60 || base.x > this.W + 60) continue;
      const wPx = hPx * 0.34;
      const fogT = clamp((dist - 800) / 1600, 0, 0.65);
      const green = mixRgb(
        [Math.round(34 * light), Math.round(96 * light), Math.round(52 * light)],
        hexRgb(sortie.sky[2]), fogT,
      );
      ctx.fillStyle = '#5a4230';
      ctx.fillRect(base.x - Math.max(1, wPx * 0.06), base.y - hPx * 0.18, Math.max(2, wPx * 0.12), hPx * 0.18);
      ctx.fillStyle = green;
      for (let tier = 0; tier < 3; tier++) {
        const ty = base.y - hPx * (0.14 + tier * 0.27);
        const tw = wPx * (1 - tier * 0.26);
        ctx.beginPath();
        ctx.moveTo(base.x - tw / 2, ty);
        ctx.lineTo(base.x + tw / 2, ty);
        ctx.lineTo(base.x, ty - hPx * 0.42);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  drawClouds(camera, sortie) {
    const ctx = this.ctx;
    const sorted = [...this.world.clouds].sort(
      (a, b) => Math.hypot(b.x - camera.cam.x, b.z - camera.cam.z) - Math.hypot(a.x - camera.cam.x, a.z - camera.cam.z),
    );
    for (const cloud of sorted) {
      const s = this.project(camera, cloud);
      if (!s || s.x < -320 || s.x > this.W + 320 || s.y < -160 || s.y > this.H * 0.7) continue;
      const r = cloud.r * s.scale;
      if (r < 8) continue;
      ctx.save();
      ctx.globalAlpha = clamp(0.34 - s.z / 12000, 0.08, 0.3);
      ctx.fillStyle = sortie.name.includes('Dusk') ? '#ffd9c4' : '#ffffff';
      for (const [ox, oy, rr] of [[0, 0, 1], [-0.62, 0.14, 0.66], [0.6, 0.16, 0.72], [0.1, -0.28, 0.62]]) {
        ctx.beginPath();
        ctx.ellipse(s.x + ox * r, s.y + oy * r * 0.42, r * rr, r * rr * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawRings(camera, rings, nextIndex, radius, time) {
    const ctx = this.ctx;
    const order = rings.map((ring, i) => ({ ring, i }))
      .sort((a, b) => Math.hypot(b.ring.x - camera.cam.x, b.ring.z - camera.cam.z)
        - Math.hypot(a.ring.x - camera.cam.x, a.ring.z - camera.cam.z));
    for (const { ring, i } of order) {
      const isNext = i === nextIndex;
      const colour = ring.done ? '#57d977' : isNext ? '#ffb340' : '#35e0c8';
      const centre = this.project(camera, ring);
      if (!centre) continue;
      // Beacon pillar so the next gate reads from anywhere in the vale.
      if (isNext) {
        const foot = this.project(camera, { x: ring.x, y: this.heightAt(ring.x, ring.z), z: ring.z });
        if (foot) {
          const grad = ctx.createLinearGradient(0, centre.y, 0, foot.y);
          grad.addColorStop(0, 'rgba(255,179,64,0.34)');
          grad.addColorStop(1, 'rgba(255,179,64,0)');
          ctx.fillStyle = grad;
          const bw = clamp(centre.scale * 5, 3, 30);
          ctx.fillRect(centre.x - bw / 2, centre.y, bw, foot.y - centre.y);
        }
      }
      const points = [];
      const segments = 36;
      for (let sIdx = 0; sIdx <= segments; sIdx++) {
        const a = (sIdx / segments) * Math.PI * 2;
        const p = this.project(camera, {
          x: ring.x + Math.cos(a) * radius,
          y: ring.y + Math.sin(a) * radius,
          z: ring.z,
        });
        if (p) points.push(p);
      }
      if (points.length < 8) continue;
      ctx.save();
      ctx.globalAlpha = ring.done ? 0.16 : 0.95;
      ctx.strokeStyle = colour;
      ctx.lineWidth = clamp(centre.scale * (isNext ? 2.8 : 2.1), 3, 15);
      ctx.shadowColor = colour;
      ctx.shadowBlur = isNext ? 22 + Math.sin(time * 5) * 7 : 10;
      ctx.beginPath();
      points.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      // Lantern beads around the hoop.
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#fff6d8';
      for (let b = 0; b < 8; b++) {
        const p = points[Math.floor((b / 8) * segments)];
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, clamp(centre.scale * 0.65, 1.2, 4.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawParticles(camera, particles) {
    const ctx = this.ctx;
    for (const p of particles) {
      const s = this.project(camera, p);
      if (!s) continue;
      ctx.save();
      ctx.globalAlpha = clamp(p.life, 0, 0.55);
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(s.x, s.y, clamp(s.scale * p.size, 1, 16), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawAircraftShadow(camera, plane) {
    const groundY = this.heightAt(plane.pos.x, plane.pos.z);
    const s = this.project(camera, { x: plane.pos.x, y: groundY + 0.6, z: plane.pos.z });
    if (!s) return;
    const heightAbove = plane.pos.y - groundY;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = clamp(0.42 - heightAbove / 420, 0.05, 0.42);
    ctx.fillStyle = '#10240f';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, clamp(s.scale * 13, 4, 90), clamp(s.scale * 3.4, 1.5, 22), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // The Emberwing from behind and slightly above: cream fuselage, ember-orange
  // wing tips, teal cheatline, glass canopy and a blurred propeller disc.
  drawAircraft(plane, mode, time) {
    const ctx = this.ctx;
    const cockpit = mode === 'cockpit';
    const cx = this.W / 2 + plane.roll * 26;
    const cy = this.H * (cockpit ? 0.86 : 0.655) - plane.pitch * 58;
    const s = cockpit ? 2.5 : 1;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(plane.roll * 0.82);
    ctx.scale(s, s);

    const wing = (side) => {
      const grad = ctx.createLinearGradient(0, 0, side * 235, 0);
      grad.addColorStop(0, '#f6ead2');
      grad.addColorStop(0.72, '#f2d9ae');
      grad.addColorStop(1, '#e86a1e');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(side * 16, -6);
      ctx.lineTo(side * 228, 26);
      ctx.lineTo(side * 240, 40);
      ctx.lineTo(side * 222, 52);
      ctx.lineTo(side * 20, 30);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,50,20,0.45)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Teal cheatline and aileron hinge.
      ctx.strokeStyle = '#128a7d';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(side * 30, 20);
      ctx.lineTo(side * 214, 44);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(90,50,20,0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(side * 120, 12);
      ctx.lineTo(side * 128, 38);
      ctx.stroke();
      // Navigation light.
      ctx.save();
      ctx.fillStyle = side < 0 ? '#ff4444' : '#3dff7a';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(side * 234, 40, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    wing(-1);
    wing(1);

    // Tailplane.
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#e86a1e';
      ctx.beginPath();
      ctx.moveTo(side * 8, 74);
      ctx.lineTo(side * 82, 92);
      ctx.lineTo(side * 86, 102);
      ctx.lineTo(side * 10, 94);
      ctx.closePath();
      ctx.fill();
    }

    // Fuselage, nose away from us at the top.
    const body = ctx.createLinearGradient(-34, 0, 34, 0);
    body.addColorStop(0, '#d9c39a');
    body.addColorStop(0.38, '#fff3da');
    body.addColorStop(0.62, '#f7e3bc');
    body.addColorStop(1, '#c8a878');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -118);
    ctx.bezierCurveTo(27, -104, 34, -52, 30, 6);
    ctx.bezierCurveTo(27, 52, 16, 92, 0, 104);
    ctx.bezierCurveTo(-16, 92, -27, 52, -30, 6);
    ctx.bezierCurveTo(-34, -52, -27, -104, 0, -118);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,50,20,0.4)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Ember spine stripe.
    ctx.fillStyle = '#e86a1e';
    ctx.beginPath();
    ctx.moveTo(0, -116);
    ctx.bezierCurveTo(9, -70, 10, 20, 5, 96);
    ctx.lineTo(-5, 96);
    ctx.bezierCurveTo(-10, 20, -9, -70, 0, -116);
    ctx.fill();

    // Canopy glass with a dawn highlight.
    const glass = ctx.createLinearGradient(-18, -78, 18, -20);
    glass.addColorStop(0, '#bfe9ff');
    glass.addColorStop(0.45, '#2c6d96');
    glass.addColorStop(1, '#123a56');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.ellipse(0, -48, 19, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-5, -58, 8, 20, -0.25, Math.PI * 0.9, Math.PI * 1.65);
    ctx.stroke();
    // Pilot silhouette.
    ctx.fillStyle = 'rgba(20,28,40,0.85)';
    ctx.beginPath();
    ctx.arc(0, -42, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-9, -36, 18, 14);

    // Fin with the courier ember roundel.
    ctx.fillStyle = '#e86a1e';
    ctx.beginPath();
    ctx.moveTo(-3, 34);
    ctx.lineTo(0, -2);
    ctx.lineTo(15, 30);
    ctx.lineTo(12, 88);
    ctx.lineTo(-8, 88);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3da';
    ctx.beginPath();
    ctx.arc(2, 48, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e86a1e';
    ctx.beginPath();
    ctx.arc(2, 48, 6, 0, Math.PI * 2);
    ctx.fill();

    // Propeller disc and blades at the nose.
    const spin = time * (14 + plane.throttle * 46);
    ctx.save();
    ctx.globalAlpha = 0.16 + plane.throttle * 0.14;
    ctx.fillStyle = '#e8f2f8';
    ctx.beginPath();
    ctx.ellipse(0, -118, 58, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(0, -118);
    ctx.scale(1, 0.26);
    ctx.rotate(spin);
    ctx.fillStyle = 'rgba(40,32,26,0.8)';
    for (let i = 0; i < 3; i++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.ellipse(0, -34, 6, 34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#8c2f12';
    ctx.beginPath();
    ctx.arc(0, -118, 7, 0, Math.PI * 2);
    ctx.fill();

    // Fixed gear with spats, always down on a courier hack.
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#4a4238';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(side * 24, 34);
      ctx.lineTo(side * 44, 78);
      ctx.stroke();
      ctx.fillStyle = '#e86a1e';
      ctx.beginPath();
      ctx.ellipse(side * 46, 84, 10, 17, side * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22252a';
      ctx.beginPath();
      ctx.ellipse(side * 46, 96, 8, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawSpeedStreaks(plane, time) {
    if (plane.speed < 52) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.17)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.sin(time * 3 + i) * 0.1;
      const r0 = 330 + ((time * 700 + i * 97) % 220);
      const x0 = this.W / 2 + Math.cos(a) * r0;
      const y0 = this.H / 2 + Math.sin(a) * r0 * 0.62;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + Math.cos(a) * 46, y0 + Math.sin(a) * 28);
      ctx.stroke();
    }
    ctx.restore();
  }

  render(state) {
    const { plane, sortie, rings, nextRing, time, cameraMode, particles } = state;
    const camera = this.makeCamera(plane, cameraMode, time);
    this.drawSky(sortie, time);
    this.drawClouds(camera, sortie);
    this.drawTerrain(camera, plane, sortie);
    this.drawRiver(camera, sortie, time);
    this.drawRunway(camera, sortie, time);
    this.drawHouses(camera, sortie);
    this.drawTrees(camera, plane, sortie);
    this.drawAircraftShadow(camera, plane);
    this.drawRings(camera, rings, nextRing, sortie.ringRadius, time);
    this.drawParticles(camera, particles);
    this.drawAircraft(plane, cameraMode, time);
    this.drawSpeedStreaks(plane, time);
    return camera;
  }
}
