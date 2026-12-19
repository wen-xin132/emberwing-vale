// Emberwing Vale app shell: briefing menu, input (mouse + keyboard), the
// sortie loop, ring scoring, particles, debrief, and a photo mode used to
// frame the game's own screenshots (#scene=rings|takeoff|valley|landing).

import { SORTIES, pineForest, hamlet, clouds } from './vale-world.js';
import { freshAircraft, stepFlight, ringCrossing, clamp } from './flight-model.js';
import { ValeRenderer } from './sky-renderer.js';
import { drawHud } from './hud-instruments.js';
import { CourierAudio } from './audio-synth.js';

const canvas = document.getElementById('sky');
const briefing = document.getElementById('briefing');
const debrief = document.getElementById('debrief');
const pausedBanner = document.getElementById('paused');
const renderer = new ValeRenderer(canvas, {
  trees: pineForest(),
  houses: hamlet(),
  clouds: clouds(),
});
const audio = new CourierAudio();

const game = {
  mode: 'menu', // menu | flying | paused | done | photo
  sortieIndex: 0,
  sortie: SORTIES[0],
  plane: freshAircraft(SORTIES[0]),
  rings: [],
  nextRing: 0,
  score: 0,
  elapsed: 0,
  time: 0,
  cameraMode: 'chase',
  particles: [],
  message: '',
  messageUntil: 0,
  warning: '',
  landedOnce: false,
  bestCentred: 0,
};

function loadSortie(index) {
  game.sortieIndex = index;
  game.sortie = SORTIES[index];
  game.plane = freshAircraft(game.sortie);
  game.rings = game.sortie.rings.map(([x, y, z]) => ({ x, y, z, done: false }));
  game.nextRing = 0;
  game.score = 0;
  game.elapsed = 0;
  game.particles = [];
  game.message = '';
  game.warning = '';
  game.landedOnce = false;
  game.bestCentred = 0;
}
loadSortie(0);

function say(text, seconds = 2.6) {
  game.message = text;
  game.messageUntil = game.time + seconds;
}

function burst(pos, colour, count = 26, spread = 9) {
  for (let i = 0; i < count; i++) {
    game.particles.push({
      x: pos.x + (Math.random() - 0.5) * spread,
      y: pos.y + (Math.random() - 0.5) * spread,
      z: pos.z + (Math.random() - 0.5) * spread,
      vx: (Math.random() - 0.5) * 7,
      vy: Math.random() * 5,
      vz: (Math.random() - 0.5) * 7,
      life: 0.9 + Math.random() * 0.7,
      size: 0.8 + Math.random() * 1.3,
      colour,
    });
  }
}

// ------------------------------------------------------------------- input
const keys = new Set();
const mouse = { x: 0.5, y: 0.5, active: false };

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  keys.add(key);
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  if (key === 'p' && (game.mode === 'flying' || game.mode === 'paused')) togglePause();
  if (key === 'm') say(audio.toggleMute() ? 'Sound off' : 'Sound on', 1.2);
  if (key === 'c' && game.mode === 'flying') {
    game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
    say(game.cameraMode === 'cockpit' ? 'Cockpit camera' : 'Chase camera', 1.2);
  }
  if (key === 'f' && game.mode === 'flying') {
    game.plane.flaps = !game.plane.flaps;
    say(game.plane.flaps ? 'Flaps down' : 'Flaps up', 1.2);
    audio.click();
  }
  if (key === 'r' && (game.mode === 'flying' || game.mode === 'done')) startSortie(game.sortieIndex);
  if (key === 'enter' && game.mode === 'menu') startSortie(game.sortieIndex);
  if (key === 'enter' && game.mode === 'done') startSortie(game.sortieIndex);
});
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
canvas.addEventListener('mousemove', (event) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = (event.clientX - rect.left) / rect.width;
  mouse.y = (event.clientY - rect.top) / rect.height;
  mouse.active = true;
});
canvas.addEventListener('mouseleave', () => { mouse.active = false; });

function readControls() {
  let pitchStick = 0;
  let rollStick = 0;
  if (mouse.active && game.mode === 'flying') {
    rollStick = clamp((mouse.x - 0.5) * 2.6, -1, 1);
    pitchStick = clamp((0.52 - mouse.y) * 2.4, -1, 1);
  }
  if (keys.has('arrowup')) pitchStick += 0.9;
  if (keys.has('arrowdown')) pitchStick -= 0.9;
  if (keys.has('arrowleft') || keys.has('a')) rollStick -= 0.95;
  if (keys.has('arrowright') || keys.has('d')) rollStick += 0.95;
  let throttleDelta = 0;
  if (keys.has('shift') || keys.has('w')) throttleDelta += 0.55;
  if (keys.has('control') || keys.has('s')) throttleDelta -= 0.65;
  return {
    pitchStick: clamp(pitchStick, -1, 1),
    rollStick: clamp(rollStick, -1, 1),
    throttleDelta,
    brake: keys.has('b') || keys.has(' '),
  };
}

// ------------------------------------------------------------------- flow
function startSortie(index) {
  loadSortie(index);
  game.mode = 'flying';
  briefing.classList.add('hidden');
  debrief.classList.add('hidden');
  pausedBanner.classList.add('hidden');
  audio.wake();
  audio.click();
  say(`${game.sortie.name} — throttle up with Shift, rotate at 60 knots`, 3.6);
}

function togglePause() {
  if (game.mode === 'flying') {
    game.mode = 'paused';
    pausedBanner.classList.remove('hidden');
  } else if (game.mode === 'paused') {
    game.mode = 'flying';
    pausedBanner.classList.add('hidden');
  }
}

function finishSortie(delivered, title, body) {
  game.mode = 'done';
  const timeBonus = delivered ? Math.max(0, 600 - Math.floor(game.elapsed) * 2) : 0;
  const careBonus = delivered ? Math.round(game.plane.hull * 3 + game.plane.fuel * 2) : 0;
  game.score += timeBonus + careBonus;
  document.getElementById('debrief-eyebrow').textContent = delivered ? 'SORTIE COMPLETE' : 'SORTIE LOST';
  document.getElementById('debrief-title').textContent = title;
  document.getElementById('debrief-body').textContent = body;
  const mins = Math.floor(game.elapsed / 60);
  const secs = String(Math.floor(game.elapsed % 60)).padStart(2, '0');
  document.getElementById('debrief-stats').innerHTML = [
    ['SCORE', game.score],
    ['TIME', `${mins}:${secs}`],
    ['RINGS', `${game.rings.filter((r) => r.done).length} / ${game.rings.length}`],
    ['HULL', `${Math.max(0, Math.round(game.plane.hull))}%`],
    ['FUEL LEFT', `${Math.round(game.plane.fuel)}%`],
    ['BEST RING', game.bestCentred ? `${Math.round(game.bestCentred * 100)}% centred` : '—'],
  ].map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join('');
  debrief.classList.remove('hidden');
  if (delivered) audio.fanfare();
  audio.setFlight(0, 0, false);
}

document.querySelectorAll('.sortie').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('.sortie').forEach((b) => b.classList.remove('chosen'));
    button.classList.add('chosen');
    loadSortie(Number(button.dataset.sortie));
    audio.wake();
    audio.click();
  });
});
document.getElementById('launch').addEventListener('click', () => startSortie(game.sortieIndex));
document.getElementById('again').addEventListener('click', () => startSortie(game.sortieIndex));
document.getElementById('tomenu').addEventListener('click', () => {
  loadSortie(game.sortieIndex);
  game.mode = 'menu';
  debrief.classList.add('hidden');
  briefing.classList.remove('hidden');
});

// ------------------------------------------------------------------- photo
// Deterministic poses for framing screenshots of the real game. Physics is
// held, but prop, particles, water and instruments all stay live.
function posePhoto(scene) {
  const poses = {
    rings: { sortie: 0, pos: [-388, 156, 1015], yaw: -0.52, pitch: 0.07, roll: -0.3, speed: 47, throttle: 0.72, done: 2, score: 640, elapsed: 96, message: 'Ring 2 clear — thread the gold gate' },
    takeoff: { sortie: 0, pos: [0, 17, -40], yaw: 0.02, pitch: 0.16, roll: 0.04, speed: 39, throttle: 1, done: 0, score: 0, elapsed: 14, message: 'Liftoff — climb to Ring 1' },
    valley: { sortie: 1, pos: [498, 116, 905], yaw: 0.42, pitch: 0.03, roll: 0.34, speed: 52, throttle: 0.8, done: 2, score: 720, elapsed: 128, message: 'Canyon Post — low over the river' },
    landing: { sortie: 2, pos: [9, 74, -462], yaw: -0.03, pitch: -0.08, roll: 0.05, speed: 34, throttle: 0.34, done: 11, score: 2480, elapsed: 302, message: 'Final approach — Larkspur Field', flaps: true },
  };
  const pose = poses[scene];
  if (!pose) return false;
  loadSortie(pose.sortie);
  const plane = game.plane;
  plane.pos = { x: pose.pos[0], y: pose.pos[1], z: pose.pos[2] };
  plane.yaw = pose.yaw;
  plane.pitch = pose.pitch;
  plane.roll = pose.roll;
  plane.speed = pose.speed;
  plane.throttle = pose.throttle;
  plane.airborne = true;
  plane.groundRoll = false;
  plane.flaps = Boolean(pose.flaps);
  plane.fuel = game.sortie.fuel * 0.68;
  plane.verticalSpeed = pose.pitch * pose.speed;
  game.rings.forEach((ring, i) => { ring.done = i < pose.done; });
  game.nextRing = Math.min(pose.done, game.rings.length);
  game.score = pose.score;
  game.elapsed = pose.elapsed;
  game.mode = 'photo';
  briefing.classList.add('hidden');
  say(pose.message, 9999);
  for (let i = 0; i < 22; i++) {
    game.particles.push({
      x: plane.pos.x - Math.sin(plane.yaw) * (6 + i * 2.4) + (Math.random() - 0.5) * 3,
      y: plane.pos.y - 1 - i * 0.16,
      z: plane.pos.z - Math.cos(plane.yaw) * (6 + i * 2.4) + (Math.random() - 0.5) * 3,
      vx: 0, vy: 0.4, vz: 0,
      life: 0.35 + Math.random() * 0.4,
      size: 0.7 + i * 0.05,
      colour: '#ffffff',
    });
  }
  return true;
}
const sceneMatch = window.location.hash.match(/scene=([a-z]+)/);
if (sceneMatch) posePhoto(sceneMatch[1]);

// ------------------------------------------------------------------- loop
let lastStamp = performance.now();
let stallBuzzAt = 0;

function stepGame(dt) {
  const plane = game.plane;
  const prev = { ...plane.pos };
  const events = stepFlight(plane, readControls(), game.sortie, dt, game.elapsed);
  game.elapsed += dt;

  if (game.nextRing < game.rings.length) {
    const ring = game.rings[game.nextRing];
    const centred = ringCrossing(prev, plane.pos, ring, game.sortie.ringRadius);
    if (centred !== null) {
      ring.done = true;
      game.nextRing += 1;
      game.bestCentred = Math.max(game.bestCentred, centred);
      const points = 150 + Math.round(centred * 170);
      game.score += points;
      burst(ring, '#ffd34d', 34, game.sortie.ringRadius * 0.9);
      audio.ringChime(centred);
      say(game.nextRing >= game.rings.length
        ? `Last ring +${points} — bring her home to Larkspur Field`
        : `Ring ${game.nextRing} clear +${points}${centred > 0.72 ? ' — dead centre!' : ''}`);
    }
  }

  for (const event of events) {
    if (event === 'liftoff') { say('Airborne — climb to the gold ring'); audio.thump(false); }
    if (event === 'greased-landing' || event === 'firm-landing') {
      audio.thump(event === 'firm-landing');
      burst(plane.pos, '#e8e0cc', 18, 8);
      if (game.nextRing >= game.rings.length) {
        say(event === 'greased-landing' ? 'Greased it on — brake to a stop' : 'Firm arrival — brake to a stop');
      } else {
        say('Touchdown — rings still waiting, throttle up to go again');
      }
      game.landedOnce = true;
    }
    if (event === 'bounced') { say('Bounced! Hull damaged — go around'); audio.thump(true); }
    if (event === 'rough-ground') game.warning = 'ROUGH GROUND — GET BACK ON THE RUNWAY';
    if (event === 'turn-back') game.warning = 'VALE RIM — TURN BACK TOWARD THE RINGS';
    if (event === 'wrecked') {
      burst(plane.pos, '#ff8a4d', 60, 16);
      audio.crash();
      finishSortie(false, 'The Emberwing is wrecked', 'The parcel is safe in its padded crate, but the airframe is done for today. The vale keeps its secrets — fly the route again, slower at the bottom of each dive.');
      return;
    }
  }

  game.warning = '';
  if (plane.stalled) {
    game.warning = 'STALL — NOSE DOWN, ADD POWER';
    if (game.time - stallBuzzAt > 0.55) { audio.warning(); stallBuzzAt = game.time; }
  } else if (plane.fuel < 14 && plane.fuel > 0) {
    game.warning = 'LOW FUEL — LAND SOON';
  } else if (plane.fuel <= 0 && plane.airborne) {
    game.warning = 'ENGINE STARVED — GLIDE TO THE FIELD';
  } else if (plane.hull < 35) {
    game.warning = 'HULL CRITICAL — ONE MORE BUMP ENDS IT';
  }

  if (plane.throttle > 0.25 && Math.random() < dt * 26) {
    game.particles.push({
      x: plane.pos.x - Math.sin(plane.yaw) * 7,
      y: plane.pos.y - 1.4,
      z: plane.pos.z - Math.cos(plane.yaw) * 7,
      vx: (Math.random() - 0.5) * 2, vy: 0.6, vz: (Math.random() - 0.5) * 2,
      life: 0.55, size: 0.8, colour: '#ffffff',
    });
  }

  if (!plane.airborne && game.nextRing >= game.rings.length && plane.speed < 7 && game.elapsed > 20) {
    finishSortie(true, 'Parcel delivered', `Every ring threaded and the Emberwing parked back at Larkspur Field with ${Math.round(plane.fuel)}% fuel to spare. The vale post is on time again.`);
    return;
  }
  if (!plane.airborne && plane.fuel <= 0 && plane.speed < 2 && game.nextRing < game.rings.length) {
    finishSortie(false, 'Out of fuel', 'The tank ran dry short of the route. Throttle discipline is the courier trade: climb at full chat, cruise lean, and let the descents pay you back.');
  }
}

function frame(stamp) {
  const dt = clamp((stamp - lastStamp) / 1000, 0, 0.05);
  lastStamp = stamp;
  game.time += dt;

  if (game.mode === 'flying') {
    const steps = 2;
    for (let i = 0; i < steps && game.mode === 'flying'; i++) stepGame(dt / steps);
    audio.setFlight(game.plane.throttle, game.plane.speed, true);
  } else if (game.mode === 'menu') {
    game.plane.throttle = 0.12 + 0.05 * Math.sin(game.time * 1.4);
  }

  for (const p of game.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.life -= dt * 0.75;
  }
  game.particles = game.particles.filter((p) => p.life > 0);

  renderer.render({
    plane: game.plane,
    sortie: game.sortie,
    rings: game.rings,
    nextRing: game.nextRing,
    time: game.time,
    cameraMode: game.cameraMode,
    particles: game.particles,
  });
  if (game.mode !== 'menu') {
    drawHud(renderer.ctx, canvas.width, canvas.height, {
      plane: game.plane,
      sortie: game.sortie,
      rings: game.rings,
      nextRing: game.nextRing,
      score: game.score,
      elapsed: game.elapsed,
      message: game.time < game.messageUntil ? game.message : '',
      warning: game.warning,
    });
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
