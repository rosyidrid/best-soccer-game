// The painter. It draws the stadium, mown pitch and its markings, the goals and their nets, both
// teams as readable top-down figures, the ball with its trail and shadow, the aim and charge
// indicator, and screen shake, flash and confetti. Everything is canvas drawing: no images.
import { BALL, COLORS, FIELD, GOAL, PITCH, PLAYER, VIEW } from './config.js';
import { kitOf, TEAMS } from './teams.js';
import { createRandom } from './random.js';
import { clamp, damp, TAU } from './math.js';

export const SCALE = FIELD.scale;
const CX = FIELD.x;
const CY = FIELD.y;
const CW = FIELD.width;
const CH = FIELD.height;

export const worldToScreen = (x, y) => ({ x: CX + x * SCALE, y: CY + y * SCALE });
export const screenToWorld = (x, y) => ({ x: (x - CX) / SCALE, y: (y - CY) / SCALE });

const sx = (metres) => CX + metres * SCALE;
const sy = (metres) => CY + metres * SCALE;
const px = (metres) => metres * SCALE;

const SKIN = ['#eab68d', '#d09a6f', '#a96d49', '#f1c9a2', '#7d5034'];
const HAIR = ['#241a12', '#120f0c', '#4a2f1a', '#6b4a2a', '#1a1a1a'];

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const crowd = buildCrowd();
  const grain = buildGrain();
  let lastExcitement = 0.2;

  function draw(match, ui) {
    const time = match.t;
    const excitement = lastExcitement = damp(lastExcitement, match.excitement ?? 0.2, 5, 1 / 60);
    const shake = match.shake ?? 0;
    const shakeX = shake > 0.2 ? Math.sin(time * 83) * shake * 0.55 : 0;
    const shakeY = shake > 0.2 ? Math.cos(time * 71) * shake * 0.4 : 0;
    const zoom = 1 + (match.flash ?? 0) * 0.008;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    drawNightSky(ctx, time);

    ctx.save();
    ctx.translate(VIEW.width / 2 + shakeX, VIEW.height / 2 + shakeY);
    ctx.scale(zoom, zoom);
    ctx.translate(-VIEW.width / 2, -VIEW.height / 2);

    drawStands(ctx, crowd, time, excitement);
    drawAdBoards(ctx);
    drawPitch(ctx, grain, time);
    drawGoals(ctx);
    drawCornerFlags(ctx);

    const sorted = [...match.players].sort((a, b) => a.y - b.y || a.index - b.index);
    for (const player of sorted) drawPlayer(ctx, player, match, time);

    if (ui !== undefined && ui.aim && ui.aim.active) drawAim(ctx, match, ui, time);
    drawBall(ctx, match.ball, time);
    drawParticles(ctx, match.particles);
    drawFlash(ctx, match);
    ctx.restore();

    drawBroadcast(ctx, match, time);
  }

  return { draw, screenToWorld, worldToScreen, canvas };
}

// ---------------------------------------------------------------- stadium and crowd

function buildCrowd() {
  const rng = createRandom(20261207);
  const dots = [];
  const palette = ['#a9b4bb', '#7d8a92', '#cfd8dc', '#5c6a73', '#e0273f', '#2f5bff', '#ffe9d6', '#eaf0ff'];
  const teamPalette = [...TEAMS[0].crowd, ...TEAMS[1].crowd, '#ffffff', '#8b979e'];

  function addDot(x, y, scale = 1) {
    const colour = rng.chance(0.42) ? teamPalette[Math.floor(rng.next() * teamPalette.length)] : palette[Math.floor(rng.next() * palette.length)];
    dots.push({
      x,
      y,
      w: (2 + rng.next() * 1.6) * scale,
      h: (2.4 + rng.next() * 1.8) * scale,
      colour,
      phase: rng.range(0, TAU),
      speed: rng.range(1.6, 3.1),
      sway: rng.range(0.3, 1.3),
    });
  }

  const topBottom = FIELD.y - 6;
  // Left and right stands.
  for (const side of [-1, 1]) {
    const inner = side < 0 ? 8 : FIELD.x + FIELD.width + 10;
    const outer = side < 0 ? FIELD.x - 10 : VIEW.width - 8;
    for (let x = inner; x < outer; x += 13) {
      for (let y = 8; y < VIEW.height - 6; y += 11) {
        const jitter = rng.range(-2.2, 2.2);
        addDot(x + jitter, y + rng.range(-1.5, 1.5), side < 0 ? clamp((x + 30) / FIELD.x, 0.7, 1) : clamp((VIEW.width - x + 30) / (VIEW.width - FIELD.x), 0.7, 1));
      }
    }
  }
  // Top and bottom stands.
  for (const band of ['top', 'bottom']) {
    const startY = band === 'top' ? 4 : FIELD.y + FIELD.height + 6;
    const endY = band === 'top' ? topBottom : VIEW.height - 4;
    for (let y = startY; y < endY; y += 11) {
      for (let x = 8; x < VIEW.width - 8; x += 12) {
        addDot(x + rng.range(-2, 2), y + rng.range(-1.4, 1.4), 1);
      }
    }
  }
  return dots;
}

function drawNightSky(ctx, time) {
  const gradient = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  gradient.addColorStop(0, '#07131c');
  gradient.addColorStop(0.5, '#050d14');
  gradient.addColorStop(1, '#03080c');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  // Four floodlight pools spill from the corners.
  for (const [x, y] of [[90, 30], [VIEW.width - 90, 30], [90, VIEW.height - 20], [VIEW.width - 90, VIEW.height - 20]]) {
    const glow = ctx.createRadialGradient(x, y, 10, x, y, 420);
    glow.addColorStop(0, 'rgba(190, 226, 255, 0.11)');
    glow.addColorStop(1, 'rgba(190, 226, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 420, y - 420, 840, 840);
  }
  // Camera flashes in the stands.
  for (let i = 0; i < 3; i++) {
    const pulse = Math.sin(time * (2.1 + i) + i * 2.4);
    if (pulse < 0.965) continue;
    const x = 60 + ((i * 431 + Math.floor(time * 1.5) * 97) % (VIEW.width - 120));
    const y = 10 + ((i * 173) % 50);
    ctx.fillStyle = `rgba(255, 255, 255, ${(pulse - 0.965) * 12})`;
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, TAU);
    ctx.fill();
  }
}

function drawStands(ctx, dots, time, excitement) {
  // Tier bases: darker at the back, a lit lip at the pitch edge.
  const bands = [
    { x: 0, y: 0, w: VIEW.width, h: FIELD.y - 6 },
    { x: 0, y: FIELD.y + FIELD.height + 4, w: VIEW.width, h: VIEW.height - FIELD.y - FIELD.height - 4 },
    { x: 0, y: 0, w: FIELD.x - 8, h: VIEW.height },
    { x: FIELD.x + FIELD.width + 8, y: 0, w: VIEW.width - FIELD.x - FIELD.width - 8, h: VIEW.height },
  ];
  ctx.save();
  for (const band of bands) {
    const gradient = ctx.createLinearGradient(band.x, band.y, band.x, band.y + band.h);
    gradient.addColorStop(0, '#0a1721');
    gradient.addColorStop(0.55, '#0d1d28');
    gradient.addColorStop(1, '#122633');
    ctx.fillStyle = gradient;
    ctx.fillRect(band.x, band.y, band.w, band.h);
  }
  // The little wall between crowd and pitch.
  ctx.strokeStyle = 'rgba(120, 170, 195, 0.22)';
  ctx.lineWidth = 3;
  ctx.strokeRect(FIELD.x - 5, FIELD.y - 5, FIELD.width + 10, FIELD.height + 10);
  ctx.restore();

  const bob = 0.55 + excitement * 2.1;
  for (const dot of dots) {
    const wave = Math.sin(time * dot.speed + dot.phase);
    const y = dot.y + wave * bob * 0.5;
    ctx.globalAlpha = 0.5 + Math.max(0, wave) * 0.35 * (0.4 + excitement);
    ctx.fillStyle = dot.colour;
    ctx.fillRect(dot.x + wave * dot.sway, y, dot.w, dot.h);
  }
  ctx.globalAlpha = 1;
}

function drawAdBoards(ctx) {
  const boardHeight = 12;
  const y = FIELD.y + FIELD.height + 8;
  ctx.save();
  ctx.fillStyle = '#0a1b2a';
  ctx.fillRect(FIELD.x - 4, y, FIELD.width + 8, boardHeight);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1;
  ctx.strokeRect(FIELD.x - 4, y, FIELD.width + 8, boardHeight);
  const labels = ['NINETY', 'ROVERS  ·  KESTRELS', 'MAKE THE PLAY', 'NINETY FOOTBALL', 'RIDGEWAY', 'KESTREL BAY'];
  ctx.font = '700 7px "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(232, 244, 248, 0.66)';
  for (let i = 0; i < 6; i++) {
    ctx.fillText(labels[i], FIELD.x + 80 + (i * (FIELD.width - 160)) / 5, y + boardHeight / 2 + 0.5);
  }
  ctx.fillStyle = 'rgba(224, 39, 63, 0.7)';
  ctx.fillRect(FIELD.x - 4, y + boardHeight - 2, FIELD.width + 8, 2);
  ctx.restore();
}

// ---------------------------------------------------------------- pitch

function buildGrain() {
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const tctx = tile.getContext('2d');
  const rng = createRandom(77);
  for (let i = 0; i < 900; i++) {
    const x = rng.range(0, 128);
    const y = rng.range(0, 128);
    const light = rng.chance(0.5);
    tctx.fillStyle = light ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 24, 8, 0.07)';
    tctx.fillRect(x, y, rng.range(0.6, 1.6), rng.range(0.6, 1.6));
  }
  const base = document.createElement('canvas');
  base.width = 256;
  base.height = 256;
  base.getContext('2d').drawImage(tile, 0, 0);
  return base;
}

function drawPitch(ctx, grain, time) {
  ctx.save();
  // A shadow under the pitch lip, then the grass.
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = COLORS.grassA;
  ctx.fillRect(CX, CY, CW, CH);
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.rect(CX, CY, CW, CH);
  ctx.clip();

  const base = ctx.createLinearGradient(CX, CY, CX, CY + CH);
  base.addColorStop(0, COLORS.grassA);
  base.addColorStop(0.55, COLORS.grassB);
  base.addColorStop(1, '#236c39');
  ctx.fillStyle = base;
  ctx.fillRect(CX, CY, CW, CH);

  // Mown stripes: ten bands across the length, alternating tone.
  const stripes = 10;
  const bandWidth = CW / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.045)' : 'rgba(0, 38, 12, 0.06)';
    ctx.fillRect(CX + i * bandWidth, CY, bandWidth, CH);
  }

  ctx.globalAlpha = 0.5;
  const pattern = ctx.createPattern(grain, 'repeat');
  if (pattern !== null) {
    ctx.fillStyle = pattern;
    ctx.fillRect(CX, CY, CW, CH);
  }
  ctx.globalAlpha = 1;

  // Floodlight pools on the grass.
  for (const [mx, my] of [[18, 10], [87, 10], [18, 58], [87, 58]]) {
    const glow = ctx.createRadialGradient(sx(mx), sy(my), 4, sx(mx), sy(my), 240);
    glow.addColorStop(0, 'rgba(222, 255, 228, 0.10)');
    glow.addColorStop(1, 'rgba(222, 255, 228, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx(mx) - 240, sy(my) - 240, 480, 480);
  }

  // Edge darkening.
  const vignette = ctx.createRadialGradient(CX + CW / 2, CY + CH / 2, CH * 0.3, CX + CW / 2, CY + CH / 2, CW * 0.72);
  vignette.addColorStop(0, 'rgba(0, 20, 6, 0)');
  vignette.addColorStop(1, 'rgba(0, 22, 8, 0.4)');
  ctx.fillStyle = vignette;
  ctx.fillRect(CX, CY, CW, CH);
  ctx.restore();

  drawMarkings(ctx);
}

function drawMarkings(ctx) {
  const line = COLORS.line;
  const shadow = 'rgba(2, 24, 10, 0.34)';
  const width = 2;

  const stroke = (draw) => {
    ctx.save();
    ctx.translate(1.4, 1.6);
    ctx.strokeStyle = shadow;
    ctx.lineWidth = width + 0.8;
    draw();
    ctx.restore();
    ctx.strokeStyle = line;
    ctx.lineWidth = width;
    draw();
  };

  // Boundary, halfway line.
  stroke(() => {
    ctx.strokeRect(sx(0), sy(0), px(PITCH.length), px(PITCH.width));
    ctx.beginPath();
    ctx.moveTo(sx(PITCH.halfway), sy(0));
    ctx.lineTo(sx(PITCH.halfway), sy(PITCH.width));
    ctx.stroke();
  });

  // Centre circle and spot.
  stroke(() => {
    ctx.beginPath();
    ctx.arc(sx(PITCH.halfway), sy(PITCH.centreY), px(PITCH.centreCircle), 0, TAU);
    ctx.stroke();
  });
  spot(ctx, sx(PITCH.halfway), sy(PITCH.centreY), 3.2);
  spot(ctx, sx(PITCH.halfway), sy(PITCH.centreY), 1.4, false);

  // Penalty areas, goal areas and penalty spots at both ends.
  for (const side of [0, 1]) {
    const goalX = side === 0 ? 0 : PITCH.length;
    const direction = side === 0 ? 1 : -1;
    const boxX = side === 0 ? 0 : PITCH.length - PITCH.penaltyDepth;
    const goalAreaX = side === 0 ? 0 : PITCH.length - PITCH.goalAreaDepth;
    stroke(() => {
      ctx.strokeRect(sx(boxX), sy(PITCH.centreY - PITCH.penaltyWidth / 2), px(PITCH.penaltyDepth), px(PITCH.penaltyWidth));
      ctx.strokeRect(sx(goalAreaX), sy(PITCH.centreY - PITCH.goalAreaWidth / 2), px(PITCH.goalAreaDepth), px(PITCH.goalAreaWidth));
    });
    const spotX = sx(goalX + direction * PITCH.penaltySpot);
    spot(ctx, spotX, sy(PITCH.centreY), 3);
    // The D outside the box.
    stroke(() => {
      ctx.beginPath();
      const start = side === 0 ? -0.93 : Math.PI - 0.93;
      const end = side === 0 ? 0.93 : Math.PI + 0.93;
      ctx.arc(spotX, sy(PITCH.centreY), px(PITCH.centreCircle), start, end);
      ctx.stroke();
    });
  }

  // Corner arcs.
  const corners = [[0, 0, 0], [PITCH.length, 0, Math.PI / 2], [PITCH.length, PITCH.width, Math.PI], [0, PITCH.width, -Math.PI / 2]];
  for (const [cxMetres, cyMetres, angle] of corners) {
    stroke(() => {
      ctx.beginPath();
      ctx.arc(sx(cxMetres), sy(cyMetres), px(PITCH.cornerArc), angle, angle + Math.PI / 2);
      ctx.stroke();
    });
  }
}

function spot(ctx, x, y, radius, filled = true) {
  ctx.save();
  if (filled) {
    ctx.fillStyle = 'rgba(2, 24, 10, 0.34)';
    ctx.beginPath();
    ctx.arc(x + 1.2, y + 1.4, radius, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = COLORS.line;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- goals

function drawGoals(ctx) {
  drawGoal(ctx, 0, -1);
  drawGoal(ctx, PITCH.length, 1);
}

function drawGoal(ctx, goalX, direction) {
  const x0 = sx(goalX);
  const backX = sx(goalX + direction * GOAL.depth);
  const top = sy(PITCH.centreY - GOAL.halfWidth);
  const bottom = sy(PITCH.centreY + GOAL.halfWidth);
  const left = Math.min(x0, backX);
  const width = Math.abs(backX - x0);

  ctx.save();
  // Ground shadow and net floor.
  ctx.fillStyle = 'rgba(0, 10, 5, 0.38)';
  ctx.beginPath();
  ctx.moveTo(x0, top + 4);
  ctx.lineTo(backX + direction * 5, top + 7);
  ctx.lineTo(backX + direction * 5, bottom + 8);
  ctx.lineTo(x0, bottom + 5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(9, 30, 20, 0.5)';
  ctx.fillRect(left, top, width, bottom - top);

  // Net mesh: vertical and horizontal cells, faint white.
  ctx.strokeStyle = 'rgba(238, 248, 244, 0.5)';
  ctx.lineWidth = 0.9;
  const step = px(0.55);
  ctx.beginPath();
  for (let x = left + step; x < left + width; x += step) {
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
  }
  for (let y = top + step; y < bottom; y += step) {
    ctx.moveTo(left, y);
    ctx.lineTo(left + width, y);
  }
  ctx.stroke();

  // Side nets.
  ctx.strokeStyle = 'rgba(240, 248, 245, 0.62)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0, top);
  ctx.lineTo(backX, top + 3);
  ctx.lineTo(backX, bottom - 3);
  ctx.lineTo(x0, bottom);
  ctx.stroke();

  // Back frame.
  ctx.strokeStyle = 'rgba(250, 253, 250, 0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(backX, top + 2);
  ctx.lineTo(backX, bottom - 2);
  ctx.stroke();

  // The crossbar, lifted a couple of pixels to read as the bar above the mouth.
  ctx.strokeStyle = 'rgba(6, 20, 12, 0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x0, top - 2.5);
  ctx.lineTo(x0, bottom - 2.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(252, 255, 250, 0.95)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x0, top - 3);
  ctx.lineTo(x0, bottom - 3);
  ctx.stroke();
  ctx.restore();

  // Posts: bright, with a shadow on the grass.
  for (const y of [top, bottom]) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 10, 5, 0.4)';
    ctx.beginPath();
    ctx.ellipse(x0 + 2.5, y + 3, 4.6, 3.6, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = COLORS.post;
    ctx.beginPath();
    ctx.arc(x0, y, px(GOAL.postRadius) + 1.6, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10, 30, 20, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
}

function drawCornerFlags(ctx) {
  const corners = [[0.4, 0.4], [PITCH.length - 0.4, 0.4], [PITCH.length - 0.4, PITCH.width - 0.4], [0.4, PITCH.width - 0.4]];
  for (const [x, y] of corners) {
    const fx = sx(x);
    const fy = sy(y);
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 250, 245, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, fy - 13);
    ctx.stroke();
    ctx.fillStyle = COLORS.gold;
    ctx.beginPath();
    ctx.moveTo(fx, fy - 13);
    ctx.lineTo(fx + 8, fy - 10);
    ctx.lineTo(fx, fy - 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

// ---------------------------------------------------------------- players

function drawPlayer(ctx, player, match, time) {
  const pos = worldToScreen(player.x, player.y);
  const kit = kitOf(player);
  const radius = px(PLAYER.radius) * (player.isGK ? 1.02 : 1);
  const facing = player.facing;
  const dx = Math.cos(facing);
  const dy = Math.sin(facing);
  const sliding = time < player.slideUntil;
  const celebrating = time < player.celebrateUntil;

  // Shadow.
  ctx.save();
  ctx.fillStyle = 'rgba(0, 12, 6, 0.32)';
  ctx.beginPath();
  ctx.ellipse(pos.x + 2.4, pos.y + 4.2, radius * 1.15, radius * 0.78, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  if (sliding) {
    drawSlidingPlayer(ctx, pos, radius, player, kit);
    drawControlRing(ctx, player, pos, radius, match, time);
    return;
  }

  const skin = SKIN[player.number % SKIN.length];
  const hair = HAIR[(player.number * 3 + player.team) % HAIR.length];
  const run = Math.sin(player.bob) * (player.sprinting ? 1 : 0.55);

  // Sprint streaks behind the boots.
  if (player.sprinting) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.4;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(pos.x - dx * radius * 1.1 + -dy * side * radius * 0.45, pos.y - dy * radius * 1.1 + dx * side * radius * 0.45);
      ctx.lineTo(pos.x - dx * radius * 1.9 + -dy * side * radius * 0.45, pos.y - dy * radius * 1.9 + dx * side * radius * 0.45);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Boots, forward, swinging with the run.
  ctx.save();
  for (const side of [-1, 1]) {
    const swing = run * 2.4 * side;
    const bx = pos.x + dx * (radius * 0.55 + swing) - dy * side * radius * 0.5;
    const by = pos.y + dy * (radius * 0.55 + swing) + dx * side * radius * 0.5;
    ctx.fillStyle = '#161c24';
    ctx.beginPath();
    ctx.ellipse(bx, by, radius * 0.26, radius * 0.18, Math.atan2(dy, dx), 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Shorts peeking out at the back.
  ctx.save();
  ctx.fillStyle = kit.shorts;
  ctx.beginPath();
  ctx.ellipse(pos.x - dx * radius * 0.48, pos.y - dy * radius * 0.48, radius * 0.68, radius * 0.44, Math.atan2(dy, dx), 0, TAU);
  ctx.fill();
  ctx.restore();

  // Torso.
  const gradient = ctx.createRadialGradient(pos.x - radius * 0.35, pos.y - radius * 0.42, radius * 0.12, pos.x, pos.y, radius * 1.05);
  gradient.addColorStop(0, kit.shirtLight ?? kit.shirt);
  gradient.addColorStop(0.45, kit.shirt);
  gradient.addColorStop(1, kit.shirtDark ?? kit.shirt);
  ctx.save();
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, radius, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(4, 12, 16, 0.32)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Shoulders and sleeves.
  for (const side of [-1, 1]) {
    const ax = pos.x - dy * side * radius * 0.82 + dx * radius * 0.12;
    const ay = pos.y + dx * side * radius * 0.82 + dy * radius * 0.12;
    ctx.fillStyle = kit.shirt;
    ctx.beginPath();
    ctx.arc(ax, ay, radius * 0.34, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(4, 12, 16, 0.25)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    if (player.isGK) {
      ctx.fillStyle = '#f7fbf7';
      ctx.beginPath();
      ctx.arc(ax + dx * radius * 0.16, ay + dy * radius * 0.16, radius * 0.2, 0, TAU);
      ctx.fill();
    }
  }

  // Head: hair cap with the face pointing the way the player looks.
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(pos.x + dx * radius * 0.36, pos.y + dy * radius * 0.36, radius * 0.36, 0, TAU);
  ctx.fill();
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(pos.x + dx * radius * 0.52, pos.y + dy * radius * 0.52, radius * 0.25, 0, TAU);
  ctx.fill();

  // Shirt number on the back, always upright so it reads at a glance.
  ctx.save();
  ctx.font = `800 ${Math.max(8, Math.round(radius * 0.64))}px "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = 'rgba(4, 10, 14, 0.6)';
  ctx.strokeText(String(player.number), pos.x - dx * radius * 0.4, pos.y - dy * radius * 0.4 + 0.5);
  ctx.fillStyle = kit.number;
  ctx.fillText(String(player.number), pos.x - dx * radius * 0.4, pos.y - dy * radius * 0.4 + 0.5);
  ctx.restore();

  // Facing nib at the front edge.
  ctx.save();
  ctx.fillStyle = kit.trim ?? '#ffffff';
  ctx.strokeStyle = 'rgba(4, 10, 14, 0.45)';
  ctx.lineWidth = 1;
  const tipX = pos.x + dx * radius * 1.02;
  const tipY = pos.y + dy * radius * 1.02;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - dx * 5 - dy * 4, tipY - dy * 5 + dx * 4);
  ctx.lineTo(tipX - dx * 5 + dy * 4, tipY - dy * 5 - dx * 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Celebrating arms.
  if (celebrating) {
    ctx.save();
    ctx.fillStyle = skin;
    for (const side of [-1, 1]) {
      const ax = pos.x - dy * side * radius * 1.0;
      const ay = pos.y + dx * side * radius * 1.0 - radius * 0.9;
      ctx.beginPath();
      ctx.arc(ax + Math.sin(time * 9 + side) * 1.5, ay, radius * 0.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawControlRing(ctx, player, pos, radius, match, time);
}

function drawSlidingPlayer(ctx, pos, radius, player, kit) {
  const angle = Math.atan2(player.slideDirY, player.slideDirX);
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(angle);
  ctx.fillStyle = kit.shorts;
  ctx.beginPath();
  ctx.ellipse(-radius * 0.35, 0, radius * 1.2, radius * 0.68, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = kit.shirt;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 1.05, radius * 0.62, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = kit.number;
  ctx.font = `800 ${Math.round(radius * 0.52)}px "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(player.number), 0, 0);
  ctx.fillStyle = '#e9b48b';
  ctx.beginPath();
  ctx.arc(radius * 0.95, 0, radius * 0.32, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawControlRing(ctx, player, pos, radius, match, time) {
  if (player.id !== match.controlledId) return;
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.lineDashOffset = -time * 26;
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.92;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, radius * 1.55, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  const bob = Math.sin(time * 4) * 2;
  ctx.fillStyle = COLORS.gold;
  ctx.beginPath();
  ctx.moveTo(pos.x, pos.y - radius * 2.15 + bob);
  ctx.lineTo(pos.x - 5.5, pos.y - radius * 2.55 + bob);
  ctx.lineTo(pos.x + 5.5, pos.y - radius * 2.55 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- ball, aim, effects

function drawBall(ctx, ball, time) {
  const pos = worldToScreen(ball.x, ball.y);
  const radius = px(BALL.radius) * 1.7;
  const lift = ball.z * SCALE * 0.55;
  const shadowScale = clamp(1 - ball.z * 0.08, 0.45, 1);

  // Trail.
  for (let i = 0; i < ball.trail.length; i++) {
    const point = ball.trail[i];
    const age = (i + 1) / ball.trail.length;
    const p = worldToScreen(point.x, point.y);
    ctx.globalAlpha = age * 0.22 * (i / ball.trail.length);
    ctx.fillStyle = '#f8f7ef';
    ctx.beginPath();
    ctx.arc(p.x, p.y - point.z * SCALE * 0.5, radius * (0.35 + age * 0.55), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Shadow.
  ctx.save();
  ctx.fillStyle = `rgba(0, 12, 6, ${0.32 * shadowScale})`;
  ctx.beginPath();
  ctx.ellipse(pos.x + 2, pos.y + 4, radius * 1.15 * shadowScale, radius * 0.8 * shadowScale, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  const bx = pos.x;
  const by = pos.y - lift + 2;
  const scale = 1 + ball.z * 0.02;

  // A soft halo keeps the ball readable over grass, boots and net mesh.
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.beginPath();
  ctx.arc(bx, by, radius * 1.7, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(bx, by);
  ctx.scale(scale, scale);
  // Body.
  const gradient = ctx.createRadialGradient(-radius * 0.35, -radius * 0.4, radius * 0.1, 0, 0, radius * 1.1);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.65, '#f4f2e8');
  gradient.addColorStop(1, '#c9c8bd');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();

  // Classic dark panels, rotated by the roll.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.94, 0, TAU);
  ctx.clip();
  ctx.rotate(ball.spin);
  ctx.fillStyle = COLORS.ballMark;
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * TAU;
    const distanceFromCentre = radius * 0.58;
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * distanceFromCentre, Math.sin(angle) * distanceFromCentre, radius * 0.3, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.22, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(30, 36, 40, 0.45)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // A little bounce tick when the ball is fast.
  if (Math.hypot(ball.vx, ball.vy) > 24) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(bx, by, radius * 1.7, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
}

function drawAim(ctx, match, ui, time) {
  const player = match.getPlayer(match.controlledId);
  if (player === null) return;
  const from = worldToScreen(player.x, player.y);
  const target = worldToScreen(ui.aim.x, ui.aim.y);
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const reach = Math.min(length, 250);
  const to = { x: from.x + (dx / length) * reach, y: from.y + (dy / length) * reach };

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([7, 7]);
  ctx.lineDashOffset = -time * 30;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Reticle.
  ctx.strokeStyle = 'rgba(255, 212, 94, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(to.x, to.y, 9, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(to.x - 13, to.y);
  ctx.lineTo(to.x - 5, to.y);
  ctx.moveTo(to.x + 5, to.y);
  ctx.lineTo(to.x + 13, to.y);
  ctx.moveTo(to.x, to.y - 13);
  ctx.lineTo(to.x, to.y - 5);
  ctx.moveTo(to.x, to.y + 5);
  ctx.lineTo(to.x, to.y + 13);
  ctx.stroke();

  // Charge arc around the player's boots.
  if (ui.charge > 0.01) {
    ctx.strokeStyle = 'rgba(255, 212, 94, 0.9)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(from.x, from.y, px(PLAYER.radius) * 1.35, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(ui.charge, 0, 1));
    ctx.stroke();
  }
  ctx.restore();
}

function drawParticles(ctx, particles) {
  for (const particle of particles) {
    const pos = worldToScreen(particle.x, particle.y);
    const alpha = clamp(particle.life / particle.maxLife, 0, 1);
    ctx.globalAlpha = alpha * (particle.kind === 'confetti' ? 0.95 : 0.6);
    ctx.fillStyle = particle.color;
    const size = particle.size * (particle.kind === 'confetti' ? 1 : 1.6);
    if (particle.kind === 'confetti') {
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(particle.spin);
      ctx.fillRect(-size, -size * 0.5, size * 2, size);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, size, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawFlash(ctx, match) {
  if (match.flash > 0.01) {
    const teamColor = match.goalInfo !== null ? TEAMS[match.goalInfo.team].colours.ui : '#ffffff';
    ctx.save();
    ctx.globalAlpha = clamp(match.flash * 0.34, 0, 0.4);
    ctx.fillStyle = teamColor;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.globalAlpha = clamp(match.flash * 0.5, 0, 0.55);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.restore();
  }
}

function drawBroadcast(ctx, match, time) {
  // A soft dark vignette over the whole frame, and a live tick in the corner.
  const vignette = ctx.createRadialGradient(VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.42, VIEW.width / 2, VIEW.height / 2, VIEW.width * 0.72);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  if (match.goalInfo !== null && match.phase === 'celebrate') {
    ctx.save();
    ctx.globalAlpha = 0.25 + Math.sin(time * 18) * 0.1;
    ctx.strokeStyle = TEAMS[match.goalInfo.team].colours.ui;
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, VIEW.width - 12, VIEW.height - 12);
    ctx.restore();
  }
}