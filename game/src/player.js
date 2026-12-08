// A player: movement with acceleration and turn rate, stamina that drains on sprints and slides,
// a slide tackle with a recovery risk, and a facing direction. Decisions live in ai.js; this file
// only turns an intent (a direction and a sprint flag) into motion.
import { PITCH, PLAYER } from './config.js';
import { approach, clamp, normalize, TAU, turnToward } from './math.js';

export function createPlayer(team, slot, index, x, y) {
  return {
    id: `${team}-${index}`,
    team,
    index,
    role: slot.role,
    number: slot.number,
    name: slot.name,
    isGK: slot.role === 'GK',
    baseFx: slot.fx,
    baseFy: slot.fy,
    x,
    y,
    vx: 0,
    vy: 0,
    facing: team === 0 ? 0 : Math.PI,
    stamina: 1,
    exhausted: false,
    intent: { x: 0, y: 0, sprint: false },
    aim: null,
    charging: false,
    slideUntil: 0,
    slideCooldown: 0,
    slideDirX: 1,
    slideDirY: 0,
    stunUntil: 0,
    kickCooldown: 0,
    tackleCooldown: 0,
    decisionTimer: 0,
    runTimer: 0,
    runOffsetX: 0,
    runOffsetY: 0,
    celebrateUntil: 0,
    dive: 0,
    sprinting: false,
    bob: (index * 0.9 + team * 0.4) % TAU,
  };
}

export const isSliding = (player, time) => time < player.slideUntil;
export const isStunned = (player, time) => time < player.stunUntil;

export function playerSpeed(player) {
  return Math.hypot(player.vx, player.vy);
}

/** Start a slide tackle in `direction`; false when tired, on cooldown or already sliding. */
export function beginSlide(player, time, direction) {
  if (time < player.slideCooldown || time < player.slideUntil) return false;
  if (player.stamina < PLAYER.slideCost + 0.02) return false;
  const dir = normalize(direction.x, direction.y);
  const dx = dir.length > 0 ? dir.x : Math.cos(player.facing);
  const dy = dir.length > 0 ? dir.y : Math.sin(player.facing);
  player.slideDirX = dx;
  player.slideDirY = dy;
  player.slideUntil = time + PLAYER.slideTime;
  player.stunUntil = time + PLAYER.slideTime + PLAYER.slideRecover;
  player.slideCooldown = time + PLAYER.slideCooldown;
  player.stamina = Math.max(0, player.stamina - PLAYER.slideCost);
  player.vx = dx * PLAYER.slideSpeed;
  player.vy = dy * PLAYER.slideSpeed;
  player.facing = Math.atan2(dy, dx);
  player.intent.x = 0;
  player.intent.y = 0;
  return true;
}

/** Advance a player's body. `time` is the match's real-time clock, used for timers. */
export function updatePlayer(player, dt, time) {
  if (player.stamina <= 0.001) player.exhausted = true;
  else if (player.stamina > 0.3) player.exhausted = false;

  if (isSliding(player, time)) {
    player.vx = player.slideDirX * PLAYER.slideSpeed;
    player.vy = player.slideDirY * PLAYER.slideSpeed;
    player.facing = Math.atan2(player.slideDirY, player.slideDirX);
    player.sprinting = false;
  } else if (isStunned(player, time)) {
    player.vx = approach(player.vx, 0, PLAYER.acceleration * 1.4 * dt);
    player.vy = approach(player.vy, 0, PLAYER.acceleration * 1.4 * dt);
    player.sprinting = false;
  } else {
    const move = normalize(player.intent.x, player.intent.y);
    const wantsSprint = player.intent.sprint && !player.exhausted && player.stamina > 0.01;
    let topSpeed = wantsSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    if (player.isGK) topSpeed *= 1.05;
    if (player.charging) topSpeed *= 0.55;
    if (player.stamina < 0.12) topSpeed *= 0.88;

    const acceleration = PLAYER.acceleration * (player.charging ? 0.7 : 1);
    const desiredX = move.x * topSpeed;
    const desiredY = move.y * topSpeed;
    if (move.length > 0) {
      player.vx = approach(player.vx, desiredX, acceleration * dt);
      player.vy = approach(player.vy, desiredY, acceleration * dt);
    } else {
      player.vx = approach(player.vx, 0, acceleration * 0.85 * dt);
      player.vy = approach(player.vy, 0, acceleration * 0.85 * dt);
    }

    player.sprinting = wantsSprint && move.length > 0;
    if (player.sprinting) {
      player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
    } else {
      player.stamina = Math.min(1, player.stamina + PLAYER.staminaRecover * dt * (move.length > 0 ? 0.75 : 1));
    }

    const speed = playerSpeed(player);
    if (player.aim) {
      player.facing = turnToward(player.facing, Math.atan2(player.aim.y - player.y, player.aim.x - player.x), PLAYER.turnRate * 1.4, dt);
    } else if (speed > 0.8) {
      player.facing = turnToward(player.facing, Math.atan2(player.vy, player.vx), PLAYER.turnRate, dt);
    }
  }

  player.x = clamp(player.x + player.vx * dt, PLAYER.radius + 0.1, PITCH.length - PLAYER.radius - 0.1);
  player.y = clamp(player.y + player.vy * dt, PLAYER.radius + 0.1, PITCH.width - PLAYER.radius - 0.1);

  player.bob += (player.sprinting ? 11 : 7) * dt * (playerSpeed(player) > 0.5 ? 1 : 0.2);
  player.dive = Math.max(0, player.dive - dt * 2.2);
}

/** Keep bodies apart: a cheap circle separation, run once a frame. */
export function separatePlayers(players) {
  const minDistance = PLAYER.radius * 1.85;
  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq >= minDistance * minDistance || distanceSq < 0.0001) continue;
      const distance = Math.sqrt(distanceSq);
      const push = (minDistance - distance) * 0.5;
      const nx = dx / distance;
      const ny = dy / distance;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }
}

/** Put a player back on a formation spot, facing the opposition goal, with their stamina reset. */
export function placePlayer(player, x, y, facing) {
  player.x = x;
  player.y = y;
  player.vx = 0;
  player.vy = 0;
  player.facing = facing;
  player.stamina = 1;
  player.exhausted = false;
  player.intent.x = 0;
  player.intent.y = 0;
  player.aim = null;
  player.charging = false;
  player.slideUntil = 0;
  player.stunUntil = 0;
  player.slideCooldown = 0;
  player.kickCooldown = 0;
  player.tackleCooldown = 0;
  player.decisionTimer = 0;
  player.celebrateUntil = 0;
  player.dive = 0;
}