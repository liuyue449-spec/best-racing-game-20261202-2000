// Car physics and the AI driver. One arcade model drives the player and the
// three rivals: forward speed plus a lateral slide that the steering grip
// bleeds away, so hard steering at speed drifts and grass drags.

import {
  TRACK_LENGTH, TRACK_WIDTH, nearestSample, lateralOffset,
  sampleAt, curvatureAhead,
} from './track.js';

const MAX_SPEED = 560;          // px/s on asphalt
const MAX_REVERSE = 150;
const ACCEL = 300;
const BRAKE = 520;
const GRASS_MAX = 240;          // grass caps speed hard
const STEER_RATE = 2.6;         // rad/s at full lock, scaled by speed
const CAR_HALF = 17;            // collision radius

export const CARS = [
  { name: 'You',     color: '#f5a623', dark: '#b97a12', number: 7,  skill: 1.0,  human: true },
  { name: 'Mara',    color: '#e5484d', dark: '#a92e32', number: 12, skill: 0.985 },
  { name: 'Juno',    color: '#3e9bff', dark: '#2363b8', number: 23, skill: 0.965 },
  { name: 'Kip',     color: '#46c98a', dark: '#2a8a5c', number: 41, skill: 0.945 },
];

export function makeCar(def, slot, grid) {
  // Locate the car on the track at birth, so its lap progress starts at
  // the grid slot behind the line — never at the 0 default, which would
  // arm the halfway checkpoint on the first physics step.
  const near = nearestSample(grid.x, grid.y);
  const car = {
    def,
    x: grid.x,
    y: grid.y,
    angle: grid.angle,
    vx: 0,
    vy: 0,
    speed: 0,          // signed forward speed, px/s
    slide: 0,          // lateral speed, px/s
    steer: 0,
    throttle: 0,
    brake: false,
    handbrake: false,
    drifting: false,
    offTrack: false,
    sampleIndex: near.index,
    progress: near.point.dist,
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    finished: false,
    finishTime: null,
    passedMid: false,  // checkpoint: must cross halfway before a lap counts
    totalProgress: 0,  // lap * length + progress, for positions
    raceTime: 0,
    skid: 0,           // 0..1 skid intensity for sound and smoke
  };
  return car;
}

// One physics step. `input` is { steer: -1..1, throttle: 0..1, brake, handbrake }.
export function stepCar(car, input, dt) {
  const fwdX = Math.cos(car.angle);
  const fwdY = Math.sin(car.angle);
  let fSpeed = car.vx * fwdX + car.vy * fwdY;
  let lSpeed = -car.vx * fwdY + car.vy * fwdX;

  const speedFactor = Math.max(-1, Math.min(1, fSpeed / 320));
  const steerAuthority = 1 - Math.min(0.55, Math.abs(fSpeed) / 1400);
  car.steer = input.steer;
  car.angle += input.steer * STEER_RATE * steerAuthority * speedFactor * dt *
    (input.handbrake ? 1.45 : 1);

  // Engine and brakes.
  if (input.throttle > 0) {
    const grip = car.offTrack ? 0.45 : 1;
    fSpeed += ACCEL * grip * input.throttle * dt;
  }
  if (input.brake) {
    if (fSpeed > 30) fSpeed -= BRAKE * dt;
    else fSpeed -= ACCEL * 0.55 * dt; // reverse
  }
  // Drag, rolling resistance and the grass cap.
  fSpeed -= fSpeed * 0.28 * dt;
  fSpeed -= Math.sign(fSpeed) * 14 * dt;
  const cap = car.offTrack ? GRASS_MAX : MAX_SPEED;
  if (fSpeed > cap) fSpeed = Math.max(cap, fSpeed - 700 * dt);
  if (fSpeed < -MAX_REVERSE) fSpeed = -MAX_REVERSE;
  if (Math.abs(fSpeed) < 6 && input.throttle === 0 && !input.brake) fSpeed = 0;

  // Lateral grip: asphalt holds, a handbrake turn lets the tail slide.
  const grip = input.handbrake ? 2.2 : (car.offTrack ? 5.5 : 9.5);
  lSpeed *= Math.exp(-grip * dt);
  car.drifting = Math.abs(lSpeed) > 70 && Math.abs(fSpeed) > 220;
  car.skid = Math.max(0, Math.min(1, (Math.abs(lSpeed) - 40) / 160));

  const nFwdX = Math.cos(car.angle);
  const nFwdY = Math.sin(car.angle);
  car.vx = nFwdX * fSpeed - nFwdY * lSpeed;
  car.vy = nFwdY * fSpeed + nFwdX * lSpeed;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = fSpeed;
  car.slide = lSpeed;

  // Where am I on the track? Off-track when the centre line is further
  // than half the road width away.
  const near = nearestSample(car.x, car.y, car.sampleIndex);
  car.sampleIndex = near.index;
  const off = lateralOffset(car.x, car.y, near);
  car.offTrack = Math.abs(off) > TRACK_WIDTH / 2 - 6;

  // Soft wall: beyond the grass verge the car is pushed back and scrubbed,
  // so nobody can cut the whole map.
  if (Math.abs(off) > TRACK_WIDTH / 2 + 90) {
    const push = Math.sign(off) * (Math.abs(off) - (TRACK_WIDTH / 2 + 90));
    const nx = -Math.sin(near.point.angle);
    const ny = Math.cos(near.point.angle);
    car.x -= nx * push * 0.9;
    car.y -= ny * push * 0.9;
    car.vx *= 0.94;
    car.vy *= 0.94;
  }

  // Lap bookkeeping. Progress wraps at the start line; a lap only counts
  // after the halfway checkpoint, so reversing over the line scores nothing.
  // The checkpoint arms only when the car actually crosses mid-lap — a car
  // gridded just behind the line starts at ~99% progress, which must not
  // arm it before the race has even begun.
  const prev = car.progress;
  car.progress = near.point.dist;
  if (prev < TRACK_LENGTH * 0.5 && car.progress >= TRACK_LENGTH * 0.5) car.passedMid = true;
  if (prev > TRACK_LENGTH * 0.85 && car.progress < TRACK_LENGTH * 0.15 && car.passedMid) {
    car.passedMid = false;
    const lapTime = car.raceTime - car.lapStart;
    car.lapTimes.push(lapTime);
    if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lapStart = car.raceTime;
    car.lap += 1;
  }
  car.totalProgress = (car.lap - 1) * TRACK_LENGTH + car.progress;
}

// Simple circle collisions between cars: push apart, share the bump.
export function collideCars(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = CAR_HALF * 2;
      if (d > 0.01 && d < min) {
        const nx = dx / d;
        const ny = dy / d;
        const push = (min - d) / 2;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const imp = -rel * 0.45;
          a.vx -= nx * imp; a.vy -= ny * imp;
          b.vx += nx * imp; b.vy += ny * imp;
        }
      }
    }
  }
}

// AI driver: chase a point ahead on the centre line, brake for the corner
// after it, and rubber-band gently so the field stays close all race.
export function driveAI(car, player, dt) {
  const look = 90 + Math.abs(car.speed) * 0.45;
  const target = sampleAt(car.progress + look);
  const dx = target.point.x - car.x;
  const dy = target.point.y - car.y;
  const want = Math.atan2(dy, dx);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.2));

  // Corner speed: the sharper the bend ahead, the slower the target.
  const bend = curvatureAhead(car.progress, 260);
  let targetSpeed = MAX_SPEED * (1 - Math.min(0.62, bend * 900));
  targetSpeed *= car.def.skill;
  // Rubber band: a rival far behind the player hurries, one far ahead eases.
  if (player && car !== player) {
    const gap = player.totalProgress - car.totalProgress;
    targetSpeed *= Math.max(0.9, Math.min(1.1, 1 + gap / 9000));
  }
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 60;
  return { steer, throttle, brake, handbrake: false };
}
