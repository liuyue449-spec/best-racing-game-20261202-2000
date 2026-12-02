// All canvas drawing: the track is painted once to an offscreen layer (grass,
// asphalt, kerbs, trees, grandstand, start line) and blitted each frame;
// cars, skid marks, particles and the HUD are drawn live on top.

import { TRACK_POINTS, TRACK_WIDTH, TRACK_LENGTH, WORLD, sampleAt } from './track.js';
import { LAP_COUNT } from './track.js';

const VIEW_W = 1280;
const VIEW_H = 720;

// Deterministic pseudo-random, so the scenery never reshuffles between loads.
function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildTrackLayer() {
  const pad = 120;
  const layer = document.createElement('canvas');
  layer.width = WORLD.w + pad * 2;
  layer.height = WORLD.h + pad * 2;
  const g = layer.getContext('2d');
  const ox = -WORLD.x + pad;
  const oy = -WORLD.y + pad;
  g.translate(ox, oy);

  // Grass with mown patches.
  g.fillStyle = '#4d8a3f';
  g.fillRect(WORLD.x - pad, WORLD.y - pad, WORLD.w + pad * 2, WORLD.h + pad * 2);
  const rnd = mulberry(20261202);
  for (let i = 0; i < 90; i++) {
    const x = WORLD.x + rnd() * WORLD.w;
    const y = WORLD.y + rnd() * WORLD.h;
    const r = 40 + rnd() * 130;
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,60,0,0.06)';
    g.beginPath();
    g.ellipse(x, y, r, r * 0.6, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }

  // Infield lake and hill, for a track you can recognise at a glance.
  g.fillStyle = '#3f7fae';
  g.beginPath();
  g.ellipse(1180, 980, 210, 130, 0.3, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#c9b98a';
  g.lineWidth = 10;
  g.stroke();
  g.fillStyle = '#5c9a4a';
  g.beginPath();
  g.ellipse(880, 1150, 150, 90, -0.4, 0, Math.PI * 2);
  g.fill();

  // Asphalt: one wide stroke along the centre line, then edge lines.
  const path = new Path2D();
  TRACK_POINTS.forEach((p, i) => {
    if (i === 0) path.moveTo(p.x, p.y);
    else path.lineTo(p.x, p.y);
  });
  path.closePath();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = '#33373f';
  g.lineWidth = TRACK_WIDTH;
  g.stroke(path);
  g.strokeStyle = '#f2f2e8';
  g.lineWidth = 4;
  g.setLineDash([]);
  // Edge lines: two offset strokes, drawn by stroking the same path with a
  // clip trick — simpler: stroke the centre path twice at reduced width.
  g.strokeStyle = '#454a55';
  g.lineWidth = TRACK_WIDTH - 14;
  g.stroke(path);
  g.strokeStyle = '#e8e8dc';
  g.lineWidth = 3;
  g.stroke(path);
  // Centre dashes.
  g.strokeStyle = 'rgba(232,232,220,0.75)';
  g.lineWidth = 3;
  g.setLineDash([26, 34]);
  g.stroke(path);
  g.setLineDash([]);

  // Kerbs on the corners: red/white blocks where the road bends hardest.
  for (let i = 0; i < TRACK_POINTS.length; i += 6) {
    const a = TRACK_POINTS[i];
    const b = TRACK_POINTS[(i + 6) % TRACK_POINTS.length];
    let turn = b.angle - a.angle;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    if (Math.abs(turn) < 0.055) continue;
    const side = turn > 0 ? 1 : -1; // inside of the corner
    const nx = -Math.sin(a.angle) * side;
    const ny = Math.cos(a.angle) * side;
    const seg = Math.floor(i / 6) % 2 === 0;
    g.fillStyle = seg ? '#d23c2e' : '#f5f2e8';
    g.save();
    g.translate(a.x + nx * (TRACK_WIDTH / 2 - 4), a.y + ny * (TRACK_WIDTH / 2 - 4));
    g.rotate(a.angle);
    g.fillRect(-14, -8, 28, 16);
    g.restore();
  }

  // Start / finish line: checkered band across the road at distance 0.
  const s0 = TRACK_POINTS[0];
  g.save();
  g.translate(s0.x, s0.y);
  g.rotate(s0.angle);
  const rows = 2;
  const cols = 10;
  const cw = TRACK_WIDTH / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f5f5';
      g.fillRect(-TRACK_WIDTH / 2 + c * cw, -9 + r * 9, cw, 9);
    }
  }
  g.restore();

  // Trees ringing the outside, tyre stacks at the hairpin, grandstand.
  const treeRnd = mulberry(77);
  for (let i = 0; i < 130; i++) {
    const d = treeRnd() * TRACK_LENGTH;
    const side = treeRnd() > 0.5 ? 1 : -1;
    const off = TRACK_WIDTH / 2 + 60 + treeRnd() * 260;
    const p = sampleAt(d).point;
    const nx = -Math.sin(p.angle) * side;
    const ny = Math.cos(p.angle) * side;
    const x = p.x + nx * off;
    const y = p.y + ny * off;
    if (x < WORLD.x || x > WORLD.x + WORLD.w || y < WORLD.y || y > WORLD.y + WORLD.h) continue;
    const r = 14 + treeRnd() * 16;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.ellipse(x + 6, y + 8, r, r * 0.7, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = treeRnd() > 0.5 ? '#2e6b2a' : '#3a7d33';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.15)';
    g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.45, 0, Math.PI * 2); g.fill();
  }
  // Grandstand beside the start straight.
  const gs = sampleAt(320).point;
  g.save();
  g.translate(gs.x, gs.y);
  g.rotate(gs.angle);
  g.fillStyle = '#5a5148';
  g.fillRect(120, -190, 150, 60);
  g.fillStyle = '#c94f43';
  g.fillRect(120, -190, 150, 12);
  g.fillStyle = '#e8d9a0';
  for (let i = 0; i < 9; i++) g.fillRect(128 + i * 16, -182, 9, 9);
  g.restore();

  return { layer, ox, oy };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const track = buildTrackLayer();
  const skidLayer = document.createElement('canvas');
  skidLayer.width = WORLD.w + 240;
  skidLayer.height = WORLD.h + 240;
  const skidCtx = skidLayer.getContext('2d');
  const skidOx = -WORLD.x + 120;
  const skidOy = -WORLD.y + 120;

  function drawCar(car) {
    const g = ctx;
    g.save();
    g.translate(car.x, car.y);
    g.rotate(car.angle);
    // Shadow.
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath();
    g.roundRect(-19, -11 + 3, 40, 24, 7);
    g.fill();
    // Body: a silhouette that reads at speed — nose, cockpit, rear wing.
    g.fillStyle = car.def.dark;
    g.beginPath();
    g.roundRect(-20, -12, 40, 24, 7);
    g.fill();
    g.fillStyle = car.def.color;
    g.beginPath();
    g.roundRect(-19, -11, 38, 22, 6);
    g.fill();
    // Nose stripe and number roundel.
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(8, -2.5, 10, 5);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(-2, 0, 7.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1c1c22';
    g.font = 'bold 9px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(car.def.number), -2, 0.5);
    // Cockpit glass.
    g.fillStyle = '#18222e';
    g.beginPath();
    g.roundRect(-8, -8, 12, 16, 4);
    g.fill();
    g.fillStyle = 'rgba(140,200,255,0.5)';
    g.beginPath();
    g.roundRect(-7, -7, 5, 14, 3);
    g.fill();
    // Rear wing and wheels.
    g.fillStyle = car.def.dark;
    g.fillRect(-22, -13, 5, 26);
    g.fillStyle = '#141414';
    g.fillRect(-14, -13, 7, 4);
    g.fillRect(-14, 9, 7, 4);
    g.fillRect(10, -13, 7, 4);
    g.fillRect(10, 9, 7, 4);
    g.restore();
  }

  function drawSkid(car, prev) {
    if (!car.drifting && car.skid < 0.25) return;
    const g = skidCtx;
    g.save();
    g.translate(skidOx, skidOy);
    g.strokeStyle = 'rgba(20,20,20,0.5)';
    g.lineWidth = 4;
    g.lineCap = 'round';
    const rearX = Math.cos(car.angle) * -12;
    const rearY = Math.sin(car.angle) * -12;
    const px = -Math.sin(car.angle);
    const py = Math.cos(car.angle);
    for (const side of [-9, 9]) {
      g.beginPath();
      g.moveTo(prev.x + rearX + px * side, prev.y + rearY + py * side);
      g.lineTo(car.x + rearX + px * side, car.y + rearY + py * side);
      g.stroke();
    }
    g.restore();
  }

  // Particles live in world coordinates: draw them inside the world
  // transform, right after the cars.
  function drawParticles(particles) {
    const g = ctx;
    for (const p of particles) {
      g.fillStyle = p.color;
      g.globalAlpha = Math.max(0, p.life / p.max);
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  function drawMinimap(cars, player) {
    const g = ctx;
    const mw = 190;
    const mh = 132;
    const mx = VIEW_W - mw - 16;
    const my = VIEW_H - mh - 16;
    const sx = mw / WORLD.w;
    const sy = mh / WORLD.h;
    g.fillStyle = 'rgba(10,14,10,0.72)';
    g.beginPath();
    g.roundRect(mx - 8, my - 8, mw + 16, mh + 16, 10);
    g.fill();
    g.save();
    g.translate(mx - WORLD.x * sx, my - WORLD.y * sy);
    g.scale(sx, sy);
    g.strokeStyle = '#8a8f96';
    g.lineWidth = 9 / sx;
    g.lineJoin = 'round';
    g.beginPath();
    TRACK_POINTS.forEach((p, i) => {
      if (i === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    });
    g.closePath();
    g.stroke();
    for (const car of cars) {
      g.fillStyle = car.def.color;
      g.beginPath();
      // Radius in world units: the scale turns ~80 units into ~6 screen px.
      g.arc(car.x, car.y, car === player ? 80 : 60, 0, Math.PI * 2);
      g.fill();
      if (car === player) {
        g.strokeStyle = '#ffffff';
        g.lineWidth = 3 / sx;
        g.stroke();
      }
    }
    g.restore();
  }

  function drawHud(state) {
    const g = ctx;
    const player = state.cars[0];
    g.textBaseline = 'alphabetic';
    // Top-left: lap and position.
    g.fillStyle = 'rgba(10,14,10,0.72)';
    g.beginPath();
    g.roundRect(14, 14, 250, 84, 12);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'bold 30px sans-serif';
    g.textAlign = 'left';
    g.fillText(`LAP ${Math.min(player.lap, LAP_COUNT)}/${LAP_COUNT}`, 28, 50);
    g.font = 'bold 22px sans-serif';
    g.fillStyle = player.position === 1 ? '#ffd94d' : '#ffffff';
    g.fillText(`${ordinal(player.position)}  ·  ${player.def.name}`, 28, 80);
    // Top-right: speed and time.
    g.fillStyle = 'rgba(10,14,10,0.72)';
    g.beginPath();
    g.roundRect(VIEW_W - 264, 14, 250, 84, 12);
    g.fill();
    const kmh = Math.round(Math.abs(player.speed) * 0.55);
    g.fillStyle = '#ffffff';
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'right';
    g.fillText(`${kmh}`, VIEW_W - 92, 52);
    g.font = 'bold 16px sans-serif';
    g.fillStyle = '#c8c8c8';
    g.fillText('km/h', VIEW_W - 30, 52);
    g.font = '20px sans-serif';
    g.fillStyle = '#ffffff';
    g.fillText(formatTime(state.raceTime), VIEW_W - 28, 80);
    // Best lap under the speed.
    if (player.bestLap !== null) {
      g.font = '15px sans-serif';
      g.fillStyle = '#ffd94d';
      g.fillText(`BEST ${formatTime(player.bestLap)}`, VIEW_W - 28, 112);
    }
    // Centre flash message.
    if (state.flash && state.flashUntil > state.now) {
      g.font = 'bold 44px sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#ffffff';
      g.shadowColor = 'rgba(0,0,0,0.6)';
      g.shadowBlur = 12;
      g.fillText(state.flash, VIEW_W / 2, 150);
      g.shadowBlur = 0;
    }
    // Off-track warning.
    if (player.offTrack && state.phase === 'racing') {
      g.font = 'bold 20px sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#ffb02e';
      g.fillText('OFF TRACK — SLOWING', VIEW_W / 2, VIEW_H - 170);
    }
    drawMinimap(state.cars, player);
    // Mute hint.
    g.font = '13px sans-serif';
    g.textAlign = 'left';
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.fillText(state.audioMuted ? 'M — sound off' : 'M — mute', 16, VIEW_H - 14);
  }

  function drawLights(countdown) {
    const g = ctx;
    const cx = VIEW_W / 2;
    const cy = 120;
    g.fillStyle = 'rgba(10,14,10,0.8)';
    g.beginPath();
    g.roundRect(cx - 150, cy - 42, 300, 84, 14);
    g.fill();
    for (let i = 0; i < 3; i++) {
      const lit = countdown.lights > i;
      g.fillStyle = lit ? '#ff2e2e' : '#4a2020';
      g.beginPath();
      g.arc(cx - 90 + i * 90, cy, 30, 0, Math.PI * 2);
      g.fill();
      if (lit) {
        g.fillStyle = 'rgba(255,60,60,0.35)';
        g.beginPath();
        g.arc(cx - 90 + i * 90, cy, 38, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (countdown.go) {
      g.font = 'bold 64px sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#37e05a';
      g.shadowColor = 'rgba(0,0,0,0.7)';
      g.shadowBlur = 14;
      g.fillText('GO!', cx, cy + 130);
      g.shadowBlur = 0;
    }
  }

  function drawTitle(state) {
    const g = ctx;
    // Wide shot of the whole track behind the title.
    const scale = Math.min(VIEW_W / (WORLD.w + 200), VIEW_H / (WORLD.h + 200));
    g.save();
    g.translate(VIEW_W / 2 - (WORLD.x + WORLD.w / 2) * scale, VIEW_H / 2 - (WORLD.y + WORLD.h / 2) * scale);
    g.scale(scale, scale);
    g.drawImage(track.layer, -track.ox, -track.oy);
    g.restore();
    g.fillStyle = 'rgba(8,10,16,0.55)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    g.textAlign = 'center';
    g.fillStyle = '#ffd94d';
    g.font = 'bold 15px sans-serif';
    g.fillText('S U N S E T   R I D G E', VIEW_W / 2, 150);
    g.fillStyle = '#ffffff';
    g.font = 'bold 74px sans-serif';
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 18;
    g.fillText('GRAND PRIX', VIEW_W / 2, 232);
    g.shadowBlur = 0;
    g.font = '22px sans-serif';
    g.fillStyle = '#e8e8e8';
    g.fillText('3 laps · 4 cars · one ridge road at golden hour', VIEW_W / 2, 276);
    g.font = 'bold 24px sans-serif';
    g.fillStyle = '#37e05a';
    const pulse = 0.6 + 0.4 * Math.sin(state.now * 4);
    g.globalAlpha = pulse;
    g.fillText('Press ENTER or click to race', VIEW_W / 2, 360);
    g.globalAlpha = 1;
    g.font = '18px sans-serif';
    g.fillStyle = '#d8d8d8';
    g.fillText('↑ / W accelerate · ↓ / S brake & reverse · ← → steer · SPACE handbrake drift', VIEW_W / 2, 420);
    g.fillText('R restart · P pause · M mute', VIEW_W / 2, 450);
    g.font = '16px sans-serif';
    g.fillStyle = '#bdbdbd';
    g.fillText('Beat Mara, Juno and Kip over 3 laps — brake early for the hairpin,', VIEW_W / 2, 510);
    g.fillText('carry speed through the sweeper, and mind the grass: it eats speed.', VIEW_W / 2, 534);
  }

  function drawResults(state) {
    const g = ctx;
    g.fillStyle = 'rgba(8,10,16,0.72)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    const order = [...state.cars].sort((a, b) => (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity));
    const player = state.cars[0];
    g.textAlign = 'center';
    g.fillStyle = player.position === 1 ? '#ffd94d' : '#ffffff';
    g.font = 'bold 58px sans-serif';
    g.fillText(player.position === 1 ? 'YOU WIN!' : `P${player.position} — RACE OVER`, VIEW_W / 2, 120);
    g.font = '20px sans-serif';
    g.fillStyle = '#e8e8e8';
    g.fillText(`Your time ${formatTime(player.finishTime ?? state.raceTime)}   ·   Best lap ${player.bestLap ? formatTime(player.bestLap) : '—'}`, VIEW_W / 2, 160);
    const bx = VIEW_W / 2 - 260;
    const by = 210;
    g.textAlign = 'left';
    order.forEach((car, i) => {
      const y = by + i * 62;
      g.fillStyle = i === 0 ? 'rgba(255,217,77,0.16)' : 'rgba(255,255,255,0.07)';
      g.beginPath();
      g.roundRect(bx, y - 34, 520, 50, 10);
      g.fill();
      g.fillStyle = car.def.color;
      g.beginPath();
      g.arc(bx + 30, y - 9, 13, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.font = 'bold 22px sans-serif';
      g.fillText(`${i + 1}`, bx + 60, y - 1);
      g.fillText(`${car.def.name}  #${car.def.number}`, bx + 105, y - 1);
      g.textAlign = 'right';
      g.fillText(car.finishTime ? formatTime(car.finishTime) : '—', bx + 500, y - 1);
      g.textAlign = 'left';
    });
    g.textAlign = 'center';
    g.font = 'bold 22px sans-serif';
    g.fillStyle = '#37e05a';
    const pulse = 0.6 + 0.4 * Math.sin(state.now * 4);
    g.globalAlpha = pulse;
    g.fillText('Press R or click to race again', VIEW_W / 2, by + 4 * 62 + 40);
    g.globalAlpha = 1;
  }

  return {
    // `cam` is the camera centre in world units; `zoom` scales world→screen.
    render(state, cam, zoom) {
      const g = ctx;
      // Grass everywhere first, so the camera never shows a black void
      // past the edge of the painted track layer.
      g.fillStyle = '#4d8a3f';
      g.fillRect(0, 0, VIEW_W, VIEW_H);
      if (state.phase === 'title') {
        drawTitle(state);
        return;
      }
      // World view.
      g.save();
      g.translate(VIEW_W / 2 - cam.x * zoom, VIEW_H / 2 - cam.y * zoom);
      g.scale(zoom, zoom);
      g.drawImage(track.layer, -track.ox, -track.oy);
      g.drawImage(skidLayer, -skidOx, -skidOy);
      // Finish-line flag posts.
      const s0 = TRACK_POINTS[0];
      g.fillStyle = '#111';
      g.fillRect(s0.x - 4, s0.y - TRACK_WIDTH / 2 - 26, 8, 26);
      g.fillStyle = '#f5f2e8';
      g.fillRect(s0.x - 4, s0.y + TRACK_WIDTH / 2, 8, 26);
      // Cars, furthest first so the player draws on top on overlap.
      const sorted = [...state.cars].sort((a, b) => (a === state.cars[0] ? 1 : 0) - (b === state.cars[0] ? 1 : 0));
      for (const car of sorted) drawCar(car);
      drawParticles(state.particles);
      g.restore();
      // Screen-space overlays.
      if (state.phase === 'countdown') drawLights(state.countdown);
      if (state.phase === 'racing' || state.phase === 'finished') drawHud(state);
      if (state.phase === 'finished') drawResults(state);
      if (state.paused && state.phase === 'racing') {
        g.fillStyle = 'rgba(8,10,16,0.6)';
        g.fillRect(0, 0, VIEW_W, VIEW_H);
        g.font = 'bold 56px sans-serif';
        g.textAlign = 'center';
        g.fillStyle = '#ffffff';
        g.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2);
        g.font = '20px sans-serif';
        g.fillText('Press P to resume', VIEW_W / 2, VIEW_H / 2 + 44);
      }
    },
    noteSkid(car, prev) { drawSkid(car, prev); },
    clearSkids() {
      skidCtx.clearRect(0, 0, skidLayer.width, skidLayer.height);
    },
    drawParticles,
  };
}

export function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

export function formatTime(t) {
  if (t === null || t === undefined || !Number.isFinite(t)) return '—';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
