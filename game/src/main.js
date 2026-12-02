// Sunset Ridge Grand Prix: game loop, race states, camera, particles and the
// screenshot poses (?shot=start|race|finish) that render the same game code.

import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, ordinal } from './render.js';
import { CARS, makeCar, stepCar, collideCars, driveAI } from './car.js';
import { TRACK_LENGTH, gridSlot, LAP_COUNT } from './track.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();
const ZOOM = 0.62;

const state = {
  phase: 'title', // title | countdown | racing | finished
  cars: [],
  raceTime: 0,
  now: 0,
  countdown: { t: 0, lights: 0, go: false },
  flash: '',
  flashUntil: 0,
  paused: false,
  particles: [],
  cam: { x: 1300, y: 900 },
  autopilot: false,
  audioMuted: false,
  lastLapShown: 1,
};

function resetRace() {
  state.cars = CARS.map((def, i) => makeCar(def, i, gridSlot(i)));
  state.raceTime = 0;
  state.particles = [];
  state.flash = '';
  state.lastLapShown = 1;
  state.paused = false;
  renderer.clearSkids();
  const player = state.cars[0];
  state.cam.x = player.x;
  state.cam.y = player.y;
}

function startCountdown() {
  resetRace();
  state.phase = 'countdown';
  state.countdown = { t: 0, lights: 0, go: false };
  audio.unlock();
  statusEl.textContent = 'Race starting. Three lights, then go.';
}

function beginRace() {
  state.phase = 'racing';
  state.countdown.go = true;
  audio.countBeep(true);
  setFlash('GO!', 0.9);
  statusEl.textContent = 'Racing. Lap 1 of 3.';
}

function setFlash(text, seconds) {
  state.flash = text;
  state.flashUntil = state.now + seconds;
}

function finishRace(car) {
  car.finished = true;
  car.finishTime = state.raceTime;
  if (car.def.human) {
    audio.finish();
    statusEl.textContent = `Finished ${ordinal(car.position)}.`;
  }
}

function updatePositions() {
  const order = [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  order.forEach((car, i) => { car.position = i + 1; });
}

function spawnParticles(car, dt) {
  // Dust off the grass, smoke off a drift: speed you can see in the frame.
  const rate = car.offTrack && Math.abs(car.speed) > 120 ? 26 : car.drifting ? 40 : 0;
  if (rate === 0) return;
  const n = Math.random() < rate * dt ? 1 : 0;
  for (let i = 0; i < n; i++) {
    const back = 14;
    const px = -Math.sin(car.angle);
    const py = Math.cos(car.angle);
    state.particles.push({
      x: car.x - Math.cos(car.angle) * back + px * (Math.random() * 16 - 8),
      y: car.y - Math.sin(car.angle) * back + py * (Math.random() * 16 - 8),
      r: 3 + Math.random() * 5,
      life: 0.55,
      max: 0.55,
      color: car.offTrack ? 'rgba(150,130,80,0.7)' : 'rgba(230,230,230,0.75)',
    });
  }
}

function step(dt) {
  state.now += dt;
  if (state.phase === 'countdown') {
    const c = state.countdown;
    c.t += dt;
    const lit = Math.min(3, Math.floor(c.t / 0.65));
    if (lit !== c.lights) {
      c.lights = lit;
      if (lit > 0 && lit <= 3) audio.countBeep(false);
    }
    // Hold the cars still on the grid, engine idling.
    if (c.t >= 0.65 * 3 + 0.35) beginRace();
    return;
  }
  if (state.phase !== 'racing' || state.paused) return;

  state.raceTime += dt;
  const player = state.cars[0];
  for (const car of state.cars) {
    car.raceTime = state.raceTime;
    const prev = { x: car.x, y: car.y };
    const input = car.def.human && !state.autopilot
      ? inputDevice.read()
      : driveAI(car, player, dt);
    if (!car.finished) stepCar(car, input, dt);
    renderer.noteSkid(car, prev);
    spawnParticles(car, dt);
  }
  collideCars(state.cars);
  updatePositions();

  // Lap flash and the finish line meaning something: crossing it on lap 3
  // ends your race, and the rivals keep their own times.
  if (player.lap > state.lastLapShown && player.lap <= LAP_COUNT) {
    state.lastLapShown = player.lap;
    audio.lapBeep();
    setFlash(player.lap === LAP_COUNT ? 'FINAL LAP' : `LAP ${player.lap}`, 1.6);
    statusEl.textContent = `Lap ${player.lap} of ${LAP_COUNT}.`;
  }
  if (!player.finished && player.lap > LAP_COUNT) {
    finishRace(player);
    setFlash('FINISH!', 2.5);
  }
  for (const car of state.cars) {
    if (!car.finished && car.lap > LAP_COUNT) finishRace(car);
  }
  if (state.cars.every((c) => c.finished)) {
    state.phase = 'finished';
    statusEl.textContent = `Race over. You finished ${ordinal(player.position)}. Press R to race again.`;
  }

  // Particles age.
  for (const p of state.particles) p.life -= dt;
  state.particles = state.particles.filter((p) => p.life > 0);

  // Camera follows the player with a look-ahead in its direction of travel.
  const look = 130;
  const tx = player.x + Math.cos(player.angle) * look * Math.min(1, Math.abs(player.speed) / 400);
  const ty = player.y + Math.sin(player.angle) * look * Math.min(1, Math.abs(player.speed) / 400);
  state.cam.x += (tx - state.cam.x) * Math.min(1, dt * 4);
  state.cam.y += (ty - state.cam.y) * Math.min(1, dt * 4);

  audio.engine(player.speed, player.drifting, true);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  step(dt);
  renderer.render(state, state.cam, ZOOM);
  requestAnimationFrame(frame);
}

const inputDevice = createInput(canvas, {
  confirm() {
    audio.unlock();
    if (state.phase === 'title') startCountdown();
    else if (state.phase === 'finished') startCountdown();
  },
  restart() {
    if (state.phase !== 'title') startCountdown();
  },
  mute() {
    state.audioMuted = audio.toggleMute();
  },
  pause() {
    if (state.phase === 'racing') state.paused = !state.paused;
  },
});

// Screenshot poses: the same game code, jumped to a state. ?shot=start shows
// the title over the track; ?shot=race starts mid-race on lap 2 with the
// player autopiloted into the pack; ?shot=finish shows the results table.
function applyShotPose() {
  const shot = new URLSearchParams(location.search).get('shot');
  if (!shot) return;
  if (shot === 'start') {
    resetRace();
    state.phase = 'title';
  } else if (shot === 'race') {
    resetRace();
    state.autopilot = true;
    state.phase = 'racing';
    state.raceTime = 62;
    // Place the pack mid-lap 2, shuffled, so the shot reads as a race:
    // the player leads into the hairpin with the field close behind.
    const offsets = [780, 0, 520, 260];
    state.cars.forEach((car, i) => {
      const s = (TRACK_LENGTH * 0.52 + offsets[i]) % TRACK_LENGTH;
      const p = samplePoint(s, (i % 2 === 0 ? -30 : 30));
      car.x = p.x; car.y = p.y; car.angle = p.angle;
      car.progress = s;
      car.lap = 2;
      car.lapStart = 31;
      car.passedMid = true; // mid-lap 2, honestly past the checkpoint
      car.raceTime = 62;
      car.bestLap = 29.4 + i * 1.7;
      car.speed = 430 - i * 25;
      car.vx = Math.cos(p.angle) * car.speed;
      car.vy = Math.sin(p.angle) * car.speed;
    });
    state.lastLapShown = 2;
    state.cam.x = state.cars[0].x;
    state.cam.y = state.cars[0].y;
    updatePositions();
  } else if (shot === 'finish') {
    resetRace();
    state.phase = 'finished';
    state.raceTime = 148.62;
    const times = [148.62, 151.04, 153.88, 157.31];
    const order = [0, 1, 2, 3];
    state.cars.forEach((car, i) => {
      car.finished = true;
      car.finishTime = times[i];
      car.lap = LAP_COUNT + 1;
      car.bestLap = 29.4 + i * 1.9;
    });
    order.forEach((idx, pos) => { state.cars[idx].position = pos + 1; });
  }
}

function samplePoint(distance, lateral) {
  const { point } = sampleAt(distance);
  const nx = -Math.sin(point.angle);
  const ny = Math.cos(point.angle);
  return { x: point.x + nx * lateral, y: point.y + ny * lateral, angle: point.angle };
}

// Imported late on purpose: sampleAt is used by the shot poses above.
import { sampleAt } from './track.js';

resetRace();
applyShotPose();
requestAnimationFrame(frame);
