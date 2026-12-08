// Off-ball and on-ball football brains. Three jobs share this file: outfielders keep a shape and
// make runs, the two or three nearest defenders press and mark, and goalkeepers track the ball,
// narrow the angle and dive across the line. Every AI decision ends as a player intent or one of
// the match's kick/tackle calls, so the match stays the only thing that changes the score.
import { GOAL, PITCH, PLAYER } from './config.js';
import { attackDir, attackingGoalX, defendingGoalX, formationWorld } from './teams.js';
import { clamp, distance, nearestOnSegment } from './math.js';
import { beginSlide, isSliding } from './player.js';
import { ballSpeed } from './ball.js';

const CENTRE_Y = PITCH.centreY;

export function updateAI(match, dt) {
  const ball = match.ball;
  const owner = match.owner();
  const time = match.t;

  const chasers = [[], []];
  for (const team of [0, 1]) {
    chasers[team] = match.players
      .filter((player) => player.team === team && !player.isGK && player.id !== match.controlledId)
      .sort((a, b) => distance(a.x, a.y, ball.x, ball.y) - distance(b.x, b.y, ball.x, ball.y) || a.index - b.index);
  }

  for (const player of match.players) {
    if (player.id === match.controlledId) continue;
    if (isSliding(player, time) || time < player.stunUntil) {
      player.intent.x = 0;
      player.intent.y = 0;
      player.intent.sprint = false;
      continue;
    }
    if (player.isGK) {
      goalkeeperIntent(match, player, dt);
      continue;
    }
    if (owner === player) {
      onBallIntent(match, player, dt);
    } else {
      offBallIntent(match, player, owner, chasers[player.team], dt);
    }
  }
}

function setIntent(player, targetX, targetY, sprint) {
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.35) {
    player.intent.x = 0;
    player.intent.y = 0;
    player.intent.sprint = false;
    return;
  }
  player.intent.x = dx / length;
  player.intent.y = dy / length;
  player.intent.sprint = sprint;
}

function nearestOpponent(match, player, maxDistance = Infinity) {
  let best = null;
  let bestDistance = maxDistance;
  for (const other of match.players) {
    if (other.team === player.team) continue;
    const d = distance(player.x, player.y, other.x, other.y);
    if (d < bestDistance) {
      bestDistance = d;
      best = other;
    }
  }
  return best === null ? null : { player: best, distance: bestDistance };
}

function laneClear(match, from, to, player) {
  for (const other of match.players) {
    if (other.team === player.team) continue;
    const point = nearestOnSegment(other.x, other.y, from.x, from.y, to.x, to.y);
    if (point.t > 0.05 && point.t < 0.95 && distance(other.x, other.y, point.x, point.y) < 2.1) return false;
  }
  return true;
}

function offBallIntent(match, player, owner, chasers, dt) {
  const ball = match.ball;
  const team = player.team;
  const dir = attackDir(team);
  const hasBall = owner !== null && owner.team === team;
  const base = formationWorld(team, player.baseFx, player.baseFy);
  const chaserIndex = chasers.indexOf(player);

  let targetX = base.x + (ball.x - PITCH.halfway) * 0.17;
  let targetY = base.y + (ball.y - CENTRE_Y) * 0.2;
  let sprint = false;

  if (hasBall) {
    targetX += dir * 6;
    player.runTimer -= dt;
    if (player.runTimer <= 0) {
      player.runTimer = match.rng.range(1.4, 3.7);
      player.runOffsetX = dir * match.rng.range(-2.5, 6.5);
      player.runOffsetY = match.rng.range(-5, 5);
    }
    if (player.role === 'ST') targetX += dir * 5;
    if (player.role === 'RM' || player.role === 'LM') targetY += (player.baseFy < 0.5 ? -1 : 1) * 2.5;
    targetX += player.runOffsetX;
    targetY += player.runOffsetY;
    sprint = distance(player.x, player.y, targetX, targetY) > 9 && player.stamina > 0.3;
  } else {
    if (chaserIndex === 0) {
      // First presser: stay goal-side of the ball and close it down.
      targetX = ball.x - dir * 0.8;
      targetY = ball.y;
      sprint = distance(player.x, player.y, ball.x, ball.y) > 4.5;
    } else if (chaserIndex === 1) {
      // Second presser: cover the goal-side passing lane.
      targetX = ball.x - dir * 4.5;
      targetY = clamp(ball.y + (player.y < ball.y ? -3.2 : 3.2), 4, PITCH.width - 4);
      sprint = distance(player.x, player.y, targetX, targetY) > 10 && player.stamina > 0.3;
    } else {
      // Mark the nearest opponent in your zone, standing between them and your own goal.
      const mark = nearestOpponent(match, player, 20);
      if (mark !== null && chaserIndex > 1) {
        targetX = mark.player.x - dir * 2.4;
        targetY = mark.player.y + (mark.player.y > CENTRE_Y ? 0.8 : -0.8);
      }
      targetX -= dir * 2;
    }
    targetX = clamp(targetX, 4, PITCH.length - 4);
    targetY = clamp(targetY, 3.5, PITCH.width - 3.5);
  }

  setIntent(player, targetX, targetY, sprint);

  // A defender close to the ball can poke it away from the carrier or slide in.
  if (owner !== null && owner.team !== team) {
    const d = distance(player.x, player.y, ball.x, ball.y);
    if (d < PLAYER.tackleRange && match.t >= player.tackleCooldown) {
      player.tackleCooldown = match.t + PLAYER.tackleCooldown;
      if (d < 2.4 && match.rng.chance(0.16) && player.stamina > 0.3) {
        beginSlide(player, match.t, { x: ball.x - player.x, y: ball.y - player.y });
      } else if (match.rng.chance(0.36)) {
        match.attemptTackle(player);
      }
    }
  }
}

function onBallIntent(match, player, dt) {
  const dir = attackDir(player.team);
  const goalX = attackingGoalX(player.team);
  const ball = match.ball;
  const distanceToGoal = distance(player.x, player.y, goalX, CENTRE_Y);
  const pressure = nearestOpponent(match, player, 12);
  player.decisionTimer -= dt;

  // Shoot when in range with a sight of goal.
  if (player.decisionTimer <= 0 && distanceToGoal < 27 && Math.abs(player.y - CENTRE_Y) < 22) {
    const keeper = match.players.find((other) => other.team !== player.team && other.isGK);
    const aimY = CENTRE_Y + (keeper !== undefined && keeper.y < CENTRE_Y ? 2.9 : -2.9);
    const clear = laneClear(match, player, { x: goalX, y: aimY }, player);
    if (clear || match.rng.chance(0.62)) {
      match.aiShoot(player, { x: goalX, y: aimY }, match.rng.range(0.55, 0.95));
      player.decisionTimer = 1.1;
      return;
    }
  }

  // Pass when pressed, or now and then to switch the point of attack.
  if (player.decisionTimer <= 0 && ((pressure !== null && pressure.distance < 3.7) || match.rng.chance(dt * 0.32))) {
    const target = choosePassTarget(match, player);
    if (target !== null) {
      match.aiPassTo(player, target);
      player.decisionTimer = 1.0;
      return;
    }
  }

  // Otherwise drive at goal, steering around the nearest defender.
  let targetX = goalX - dir * 3;
  let targetY = CENTRE_Y;
  if (pressure !== null && pressure.distance < 4.5) {
    targetY += (player.y < pressure.player.y ? -1 : 1) * 7;
    targetY = clamp(targetY, 6, PITCH.width - 6);
    targetX += dir * 1.5;
  }
  setIntent(player, targetX, targetY, player.stamina > 0.3 && distanceToGoal > 16);
}

function choosePassTarget(match, passer) {
  const dir = attackDir(passer.team);
  let best = null;
  let bestScore = -Infinity;
  for (const mate of match.players) {
    if (mate.team !== passer.team || mate === passer || mate.isGK) continue;
    const d = distance(passer.x, passer.y, mate.x, mate.y);
    if (d < 5 || d > 38) continue;
    const forward = (mate.x - passer.x) * dir;
    const space = nearestOpponent(match, mate, 14);
    const openness = space === null ? 8 : space.distance;
    const clear = laneClear(match, passer, mate, passer) ? 4 : 0;
    const score = forward * 0.32 + openness * 0.55 + clear - d * 0.035 + match.rng.range(0, 1.4);
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

function goalkeeperIntent(match, keeper, dt) {
  const ball = match.ball;
  const team = keeper.team;
  const goalX = defendingGoalX(team);
  const dir = attackDir(team);
  const ballToGoal = distance(ball.x, ball.y, goalX, CENTRE_Y);

  let lineX = goalX + dir * 1.5;
  let targetY = CENTRE_Y + clamp((ball.y - CENTRE_Y) * 0.55, -2.8, 2.8);

  if (ballToGoal < 27) targetY = clamp(ball.y, CENTRE_Y - 3.3, CENTRE_Y + 3.3);

  const headingGoal = (goalX - ball.x) * ball.vx > 0;
  if (headingGoal && ballSpeed(ball) > 8) {
    const travel = (lineX - ball.x) / ball.vx;
    if (travel > 0 && travel < 1.7) {
      targetY = clamp(ball.y + ball.vy * travel, CENTRE_Y - GOAL.halfWidth - 0.8, CENTRE_Y + GOAL.halfWidth + 0.8);
      lineX = goalX + dir * 0.85;
      keeper.dive = 1;
    }
  }

  // Come off the line for a loose ball inside the area, but never too far.
  const owner = match.owner();
  if (owner === null && ballToGoal < 15 && ballToGoal > 3.5) {
    lineX = goalX + dir * 5.2;
    targetY = clamp(ball.y, CENTRE_Y - 5, CENTRE_Y + 5);
    keeper.dive = 0;
  }

  setIntent(keeper, lineX, targetY, Math.abs(targetY - keeper.y) > 3 || Math.abs(lineX - keeper.x) > 4);
}