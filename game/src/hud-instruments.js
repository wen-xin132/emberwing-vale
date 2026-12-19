// Lit cockpit instruments drawn over the chase view: compass strip, speed and
// altitude tapes, artificial horizon, throttle/fuel/hull bars, a vale minimap
// and the mission banner. Everything a screenshot needs to read at a glance.

import { clamp, headingDegrees } from './flight-model.js';
import { riverCentreX } from './vale-world.js';

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(8,18,32,0.72)';
  ctx.strokeStyle = 'rgba(255,179,64,0.5)';
  ctx.lineWidth = 1.2;
  rounded(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function label(ctx, text, x, y, size = 11, colour = '#9fc3dd', align = 'center') {
  ctx.save();
  ctx.fillStyle = colour;
  ctx.font = `700 ${size}px "Avenir Next", "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function compassStrip(ctx, W, plane) {
  const heading = headingDegrees(plane);
  panel(ctx, W / 2 - 210, 14, 420, 44);
  ctx.save();
  ctx.beginPath();
  ctx.rect(W / 2 - 204, 18, 408, 36);
  ctx.clip();
  const pxPerDeg = 3.4;
  for (let raw = Math.floor((heading - 70) / 5) * 5; raw <= heading + 70; raw += 5) {
    const d = raw - heading;
    const deg = ((raw % 360) + 360) % 360;
    const x = W / 2 + d * pxPerDeg;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? '#ffd98a' : 'rgba(200,225,245,0.55)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 44);
    ctx.lineTo(x, major ? 30 : 37);
    ctx.stroke();
    if (major) {
      const names = { 0: 'N', 30: '03', 60: '06', 90: 'E', 120: '12', 150: '15', 180: 'S', 210: '21', 240: '24', 270: 'W', 300: '30', 330: '33' };
      label(ctx, names[deg], x, 28, 12, deg % 90 === 0 ? '#ffb340' : '#d9ecfa');
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffb340';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7, 58);
  ctx.lineTo(W / 2 + 7, 58);
  ctx.lineTo(W / 2, 48);
  ctx.closePath();
  ctx.fill();
  label(ctx, `HDG ${String(heading).padStart(3, '0')}°`, W / 2, 76, 13, '#fff3da');
}

function tape(ctx, x, y, title, value, unit, step, colour) {
  panel(ctx, x, y, 92, 252);
  label(ctx, title, x + 46, y + 22, 11, '#9fc3dd');
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 6, y + 30, 80, 168);
  ctx.clip();
  const centreY = y + 114;
  const pxPerUnit = 84 / step;
  const first = Math.floor((value - step * 1.2) / (step / 2)) * (step / 2);
  for (let v = first; v < value + step * 1.3; v += step / 2) {
    if (v < 0) continue;
    const ty = centreY - (v - value) * pxPerUnit;
    const major = Math.abs(v / step - Math.round(v / step)) < 0.01;
    ctx.strokeStyle = major ? '#ffd98a' : 'rgba(200,225,245,0.5)';
    ctx.beginPath();
    ctx.moveTo(x + 12, ty);
    ctx.lineTo(x + (major ? 34 : 24), ty);
    ctx.stroke();
    if (major) label(ctx, String(Math.round(v)), x + 58, ty + 4, 12, '#d9ecfa');
  }
  ctx.restore();
  ctx.fillStyle = colour;
  rounded(ctx, x + 8, y + 198, 76, 40, 8);
  ctx.fill();
  label(ctx, `${Math.round(value)}`, x + 46, y + 219, 20, '#101c2c');
  label(ctx, unit, x + 46, y + 233, 9.5, '#33475e');
}

function artificialHorizon(ctx, cx, cy, plane) {
  const r = 52;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.7, 0.7) * 62;
  ctx.fillStyle = '#3d7ab8';
  ctx.fillRect(-r - 8, -r - 8 + pitchPx, (r + 8) * 2, r + 8);
  ctx.fillStyle = '#8a5a33';
  ctx.fillRect(-r - 8, pitchPx, (r + 8) * 2, r + 8);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, pitchPx);
  ctx.lineTo(r, pitchPx);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.4;
  for (const off of [-30, -15, 15, 30]) {
    ctx.beginPath();
    ctx.moveTo(-16, pitchPx + off);
    ctx.lineTo(16, pitchPx + off);
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(255,179,64,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ffb340';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy);
  ctx.lineTo(cx - 10, cy);
  ctx.lineTo(cx, cy + 7);
  ctx.lineTo(cx + 10, cy);
  ctx.lineTo(cx + 34, cy);
  ctx.stroke();
  ctx.fillStyle = '#ffb340';
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  label(ctx, 'ATTITUDE', cx, cy + r - 7, 9.5, 'rgba(255,255,255,0.85)');
}

function bar(ctx, x, y, w, title, fraction, colour, warnBelow = 0.22) {
  label(ctx, title, x, y + 4, 10.5, '#9fc3dd', 'left');
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  rounded(ctx, x + 62, y - 7, w, 13, 6);
  ctx.fill();
  ctx.fillStyle = fraction < warnBelow ? '#ff5544' : colour;
  if (fraction > 0.01) {
    rounded(ctx, x + 62, y - 7, Math.max(10, w * clamp(fraction, 0, 1)), 13, 6);
    ctx.fill();
  }
  ctx.restore();
}

function minimap(ctx, x, y, plane, rings, nextRing) {
  const w = 150;
  const h = 188;
  panel(ctx, x, y, w, h);
  label(ctx, 'VALE CHART', x + w / 2, y + 18, 10.5);
  const toMap = (wx, wz) => ({
    x: x + w / 2 + (wx / 1500) * (w / 2 - 8),
    y: y + h - 16 - ((wz + 500) / 2700) * (h - 44),
  });
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 5, y + 24, w - 10, h - 32);
  ctx.clip();
  ctx.fillStyle = 'rgba(70,130,74,0.5)';
  ctx.fillRect(x + 5, y + 24, w - 10, h - 32);
  ctx.strokeStyle = 'rgba(90,190,225,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let z = -600; z <= 2400; z += 120) {
    const p = toMap(riverCentreX(z), z);
    if (z === -600) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  const rw = toMap(0, 0);
  ctx.fillStyle = '#e8e4d4';
  ctx.fillRect(rw.x - 2.5, rw.y - 13, 5, 26);
  rings.forEach((ring, i) => {
    const p = toMap(ring.x, ring.z);
    ctx.strokeStyle = ring.done ? '#57d977' : i === nextRing ? '#ffb340' : '#35e0c8';
    ctx.lineWidth = i === nextRing ? 2.6 : 1.6;
    ctx.beginPath();
    ctx.arc(p.x, p.y, i === nextRing ? 6 : 4.4, 0, Math.PI * 2);
    ctx.stroke();
  });
  const me = toMap(plane.pos.x, plane.pos.z);
  ctx.translate(me.x, me.y);
  ctx.rotate(plane.yaw);
  ctx.fillStyle = '#ffb340';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.5, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5.5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawHud(ctx, W, H, state) {
  const { plane, sortie, rings, nextRing, score, elapsed, message, warning } = state;
  compassStrip(ctx, W, plane);
  const knots = plane.speed * 1.944;
  const feet = Math.max(0, (plane.pos.y - 2) * 3.281);
  tape(ctx, 18, 150, 'AIRSPEED', knots, 'KNOTS', 20, '#ffd98a');
  tape(ctx, W - 110, 150, 'ALTITUDE', feet, 'FEET', 200, '#a8e6ff');

  // Mission banner under the compass.
  panel(ctx, W / 2 - 250, 84, 500, 40);
  const done = rings.filter((r) => r.done).length;
  const goal = nextRing < rings.length
    ? `RING ${nextRing + 1} OF ${rings.length} — ${Math.round(Math.hypot(rings[nextRing].x - plane.pos.x, rings[nextRing].z - plane.pos.z))} m`
    : 'ALL RINGS CLEAR — LAND AT LARKSPUR FIELD';
  label(ctx, `${sortie.name.toUpperCase()} · ${goal}`, W / 2, 102, 13.5, '#fff3da');
  label(ctx, `SCORE ${score}   ·   TIME ${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, '0')}   ·   RINGS ${done}/${rings.length}`, W / 2, 119, 11.5, '#9fc3dd');

  // Direction arrow to the next objective.
  const target = nextRing < rings.length ? rings[nextRing] : { x: 0, y: 40, z: -120 };
  const bearing = Math.atan2(target.x - plane.pos.x, target.z - plane.pos.z);
  let rel = bearing - plane.yaw;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  ctx.save();
  ctx.translate(W / 2, 152);
  ctx.rotate(rel);
  ctx.fillStyle = '#ffb340';
  ctx.shadowColor = '#ffb340';
  ctx.shadowBlur = 9;
  ctx.beginPath();
  ctx.moveTo(0, -15);
  ctx.lineTo(8, 9);
  ctx.lineTo(0, 4);
  ctx.lineTo(-8, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Bottom instrument console.
  panel(ctx, W / 2 - 330, H - 138, 660, 124);
  artificialHorizon(ctx, W / 2 - 238, H - 82, plane);
  bar(ctx, W / 2 - 150, H - 112, 190, 'THROTTLE', plane.throttle, '#ffb340', -1);
  bar(ctx, W / 2 - 150, H - 84, 190, 'FUEL', plane.fuel / sortie.fuel, '#35e0c8');
  bar(ctx, W / 2 - 150, H - 56, 190, 'HULL', plane.hull / 100, '#7dd87d');
  const vsi = Math.round(plane.verticalSpeed * 196.85);
  label(ctx, 'VERT SPEED', W / 2 + 172, H - 108, 10.5);
  label(ctx, `${vsi >= 0 ? '+' : ''}${vsi} ft/min`, W / 2 + 172, H - 88, 15, vsi < -700 ? '#ff8877' : '#fff3da');
  label(ctx, plane.flaps ? 'FLAPS DOWN' : 'FLAPS UP', W / 2 + 172, H - 62, 12, plane.flaps ? '#ffd98a' : '#9fc3dd');
  label(ctx, plane.airborne ? 'AIRBORNE' : 'ON GROUND', W / 2 + 172, H - 40, 12, plane.airborne ? '#7dd87d' : '#ffd98a');
  label(ctx, `WIND ${sortie.wind.toFixed(1)} m/s`, W / 2 + 262, H - 88, 12, '#d9ecfa');
  label(ctx, 'EMBERWING', W / 2 + 262, H - 62, 11, '#9fc3dd');
  label(ctx, 'COURIER CO.', W / 2 + 262, H - 44, 11, '#9fc3dd');

  minimap(ctx, W - 168, H - 316, plane, rings, nextRing);

  if (message) {
    ctx.save();
    ctx.font = '800 30px "Avenir Next", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#fff3da';
    ctx.fillText(message, W / 2, 206);
    ctx.restore();
  }
  if (warning) {
    ctx.save();
    ctx.font = '800 21px "Avenir Next", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff6655';
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 10;
    ctx.fillText(warning, W / 2, 238);
    ctx.restore();
  }
}
