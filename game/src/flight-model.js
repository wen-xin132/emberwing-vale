// Flight model for the little Emberwing: throttle, pitch, roll, lift, stall,
// fuel, airframe damage and the judgement of a landing. Pure state updates —
// the renderer and the app read this, nothing here touches the DOM.

import { groundHeight, onRunway, RUNWAY } from './vale-world.js';

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function freshAircraft(sortie) {
  return {
    pos: { x: 0, y: RUNWAY.surfaceY + 2.2, z: -215 },
    yaw: 0,            // heading, radians, 0 = north
    pitch: 0,          // nose up positive
    roll: 0,           // right bank positive
    speed: 0,          // metres per second along the flight path
    throttle: 0,       // 0..1
    flaps: false,
    airborne: false,
    fuel: sortie.fuel,
    hull: 100,
    verticalSpeed: 0,
    stalled: false,
    groundRoll: true,
  };
}

// controls: { pitchStick, rollStick } in -1..1, throttleDelta per second,
// brake held or not. Returns events the app turns into sound and messages.
export function stepFlight(plane, controls, sortie, dt, elapsed) {
  const events = [];
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt, 0, 1);
  if (plane.fuel <= 0) plane.throttle = 0;
  plane.fuel = Math.max(0, plane.fuel - dt * (0.32 + plane.throttle * 1.05));

  const authority = clamp(plane.speed / 34, 0.25, 1.15);
  if (plane.airborne) {
    plane.roll += (controls.rollStick * 1.05 - plane.roll) * Math.min(1, dt * 3.4);
    plane.pitch += controls.pitchStick * 0.62 * authority * dt;
    plane.pitch -= plane.pitch * dt * 0.22; // gentle stability
    plane.pitch = clamp(plane.pitch, -0.72, 0.62);
    // Banked wings turn the nose; the turn tightens with speed discipline.
    plane.yaw += Math.sin(plane.roll) * 0.52 * authority * dt * (38 / Math.max(24, plane.speed));
  } else {
    plane.roll *= Math.max(0, 1 - dt * 6);
    plane.pitch = clamp(plane.pitch + controls.pitchStick * dt * 0.5, -0.05, 0.3);
    if (plane.speed > 12) plane.yaw += controls.rollStick * dt * 0.16;
  }

  const flapDrag = plane.flaps ? 2.8 : 0;
  const engine = plane.throttle * 26;
  const drag = 0.0032 * plane.speed * plane.speed + flapDrag * (plane.speed / 40);
  const gravityAlongPath = plane.airborne ? Math.sin(plane.pitch) * 9.8 : 0;
  const brakeDrag = controls.brake && !plane.airborne ? 14 : controls.brake ? 4 : 0;
  plane.speed = clamp(plane.speed + (engine - drag - gravityAlongPath - brakeDrag) * dt, 0, 92);

  const liftSpeed = plane.flaps ? 23 : 29;
  plane.stalled = plane.airborne && plane.speed < liftSpeed - 3;
  if (plane.stalled) {
    plane.pitch -= dt * 0.55;
    events.push('stall');
  }

  const windX = sortie.wind * Math.sin(elapsed / 6.5) + sortie.wind * 0.4;
  const forward = {
    x: Math.sin(plane.yaw) * Math.cos(plane.pitch),
    y: Math.sin(plane.pitch),
    z: Math.cos(plane.yaw) * Math.cos(plane.pitch),
  };
  const heightAboveGround = plane.pos.y - groundHeight(plane.pos.x, plane.pos.z);
  const settling = plane.airborne && heightAboveGround < 8 && plane.throttle < 0.4
    ? (8 - heightAboveGround) * 0.42
    : 0;
  const sink = (plane.stalled ? 7.5 : plane.airborne && plane.speed < liftSpeed ? 2.4 : 0) + settling;
  const beforeY = plane.pos.y;
  plane.pos.x += (forward.x * plane.speed + (plane.airborne ? windX : 0)) * dt;
  plane.pos.z += forward.z * plane.speed * dt;
  plane.pos.y += (forward.y * plane.speed - sink) * dt;
  plane.verticalSpeed = dt > 0 ? (plane.pos.y - beforeY) / dt : 0;

  const ground = groundHeight(plane.pos.x, plane.pos.z);
  const gearY = ground + 2.2;

  if (!plane.airborne) {
    plane.pos.y = gearY;
    plane.verticalSpeed = 0;
    if (plane.speed >= liftSpeed && plane.pitch > 0.07) {
      plane.airborne = true;
      plane.groundRoll = false;
      events.push('liftoff');
    } else if (!onRunway(plane.pos.x, plane.pos.z) && plane.speed > 16) {
      plane.hull -= dt * 26;
      events.push('rough-ground');
      if (plane.hull <= 0) events.push('wrecked');
    }
  } else if (plane.pos.y <= gearY) {
    plane.pos.y = gearY;
    const aligned = Math.abs(wrapAngle(plane.yaw)) < 0.24 || Math.abs(wrapAngle(plane.yaw - Math.PI)) < 0.24;
    const gentle = plane.verticalSpeed > -4.6 && Math.abs(plane.roll) < 0.34;
    if (onRunway(plane.pos.x, plane.pos.z) && aligned && gentle && plane.speed < 58) {
      plane.airborne = false;
      plane.groundRoll = true;
      plane.pitch = Math.min(plane.pitch, 0.04);
      events.push(plane.verticalSpeed > -1.8 ? 'greased-landing' : 'firm-landing');
    } else if (plane.verticalSpeed < -9 || Math.abs(plane.roll) > 0.75 || plane.speed > 74) {
      plane.hull = 0;
      events.push('wrecked');
    } else {
      plane.hull -= 34;
      plane.speed *= 0.55;
      plane.pitch = Math.abs(plane.pitch) * 0.4;
      plane.pos.y = gearY + 3;
      events.push(plane.hull <= 0 ? 'wrecked' : 'bounced');
    }
  }

  // Keep the courier inside the vale: soft ridges push the nose back.
  const rim = 2650;
  if (Math.abs(plane.pos.x) > rim || plane.pos.z > 3100 || plane.pos.z < -1500) {
    plane.yaw += wrapAngle(Math.atan2(-plane.pos.x, 600 - plane.pos.z) - plane.yaw) * dt * 0.8;
    events.push('turn-back');
  }
  plane.pos.y = Math.min(plane.pos.y, 980);
  return events;
}

export function headingDegrees(plane) {
  const deg = Math.round((plane.yaw * 180) / Math.PI) % 360;
  return (deg + 360) % 360;
}

// Did the flight path cross the ring's disc this step, and how centred?
// Returns null, or 0..1 where 1 is dead centre.
export function ringCrossing(prev, pos, ring, radius) {
  const planeZ = ring.z;
  const crossed = (prev.z - planeZ) * (pos.z - planeZ) <= 0 && prev.z !== pos.z;
  const nearEnough = Math.abs(pos.z - planeZ) < 26;
  if (!crossed && !nearEnough) return null;
  const t = crossed ? (planeZ - prev.z) / (pos.z - prev.z) : 1;
  const cx = prev.x + (pos.x - prev.x) * t;
  const cy = prev.y + (pos.y - prev.y) * t;
  const off = Math.hypot(cx - ring.x, cy - ring.y);
  if (off > radius) return null;
  return 1 - off / radius;
}
