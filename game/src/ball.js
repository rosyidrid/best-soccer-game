// The ball: a small 2D body with rolling friction, lift, curve, wall and post bounces, and the
// goal-line test. It reports what happened (bounce, post, crossbar, goal, net) as events so the
// match can play a sound and the renderer can throw sparks, without either reading ball internals.
import { BALL, GOAL, PITCH } from './config.js';

const MOUTH_TOP = PITCH.centreY - GOAL.halfWidth;
const MOUTH_BOTTOM = PITCH.centreY + GOAL.halfWidth;
const MIN = BALL.radius + GOAL.postRadius;

export function createBall() {
  return {
    x: PITCH.halfway,
    y: PITCH.centreY,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    curve: 0,
    ownerId: null,
    lastTouchTeam: null,
    lastKickerId: null,
    shot: null,
    scored: null,
    trail: [],
  };
}

export function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy);
}

/** Stop the ball dead at a point, with no owner (a kickoff spot, a restart). */
export function placeBall(ball, x, y) {
  ball.x = x;
  ball.y = y;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spin = 0;
  ball.curve = 0;
  ball.ownerId = null;
  ball.shot = null;
  ball.scored = null;
  ball.trail.length = 0;
}

/** Put the ball on a player's boot, ready to be released by a pass or shot. */
export function holdBall(ball, player) {
  ball.ownerId = player.id;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.z = 0;
  ball.scored = null;
  ball.shot = null;
}

/**
 * Release the ball from a player's boot. `kind` is 'pass', 'through', 'shot' or 'clear'; speed is
 * in metres per second, lift in metres per second upward, and curve -1..1 bends the flight.
 */
export function kickBall(ball, player, direction, speed, lift, curve, kind) {
  const length = Math.hypot(direction.x, direction.y) || 1;
  const dx = direction.x / length;
  const dy = direction.y / length;
  ball.ownerId = null;
  ball.x = player.x + dx * (BALL.radius + 0.55);
  ball.y = player.y + dy * (BALL.radius + 0.55);
  ball.vx = dx * speed;
  ball.vy = dy * speed;
  ball.vz = lift;
  ball.z = 0.05;
  ball.curve = curve;
  ball.scored = null;
  ball.shot = kind === 'shot' ? true : null;
  ball.lastTouchTeam = player.team;
  ball.lastKickerId = player.id;
  ball.trail.length = 0;
}

export function nudgeBall(ball, player, direction, speed) {
  const length = Math.hypot(direction.x, direction.y) || 1;
  ball.ownerId = null;
  ball.x = player.x + (direction.x / length) * (BALL.radius + 0.7);
  ball.y = player.y + (direction.y / length) * (BALL.radius + 0.7);
  ball.vx = (direction.x / length) * speed;
  ball.vy = (direction.y / length) * speed;
  ball.vz = 0.4;
  ball.z = 0.1;
  ball.lastTouchTeam = player.team;
  ball.lastKickerId = player.id;
  ball.scored = null;
  ball.shot = null;
}

function bounceWall(ball, events, axis, wall, speed) {
  if (axis === 'y') {
    ball.vy = Math.abs(ball.vy) * BALL.bounce * Math.sign(wall - ball.y);
    ball.y = wall;
  } else {
    ball.vx = Math.abs(ball.vx) * BALL.bounce * Math.sign(wall - ball.x);
    ball.x = wall;
  }
  if (speed > 3) events.push({ type: 'bounce', x: ball.x, y: ball.y, speed });
}

/** A circular post at (postX, postY); returns true when the ball struck it this step. */
function hitPost(ball, postX, postY, events) {
  if (ball.z > GOAL.height + BALL.radius) return false;
  const dx = ball.x - postX;
  const dy = ball.y - postY;
  const distanceSq = dx * dx + dy * dy;
  if (distanceSq >= MIN * MIN) return false;
  const distance = Math.sqrt(distanceSq) || 0.0001;
  const nx = dx / distance;
  const ny = dy / distance;
  ball.x = postX + nx * (MIN + 0.01);
  ball.y = postY + ny * (MIN + 0.01);
  const normalSpeed = ball.vx * nx + ball.vy * ny;
  if (normalSpeed < 0) {
    ball.vx -= 1.8 * normalSpeed * nx;
    ball.vy -= 1.8 * normalSpeed * ny;
  }
  const speed = ballSpeed(ball);
  if (speed > 3.5) events.push({ type: 'post', x: postX, y: postY, speed });
  return true;
}

function hitCrossbar(ball, side, events) {
  const lineX = side === 'left' ? 0 : PITCH.length;
  const movingIn = side === 'left' ? ball.vx < 0 : ball.vx > 0;
  if (!movingIn) return false;
  if (Math.abs(ball.y - PITCH.centreY) > GOAL.halfWidth) return false;
  if (ball.z < GOAL.height - 0.08 || ball.z > GOAL.height + 0.4) return false;
  ball.vx *= -0.42;
  ball.vy *= 0.75;
  ball.vz = Math.max(ball.vz, 1.4);
  ball.x = side === 'left' ? BALL.radius : PITCH.length - BALL.radius;
  events.push({ type: 'crossbar', x: lineX, y: ball.y, speed: ballSpeed(ball) });
  return true;
}

function containInNet(ball, side) {
  const minX = side === 'left' ? -(GOAL.depth - BALL.radius) : PITCH.length - BALL.radius;
  const maxX = side === 'left' ? -BALL.radius : PITCH.length + GOAL.depth - BALL.radius;
  const top = MOUTH_TOP + BALL.radius;
  const bottom = MOUTH_BOTTOM - BALL.radius;
  if (ball.x < minX) {
    ball.x = minX;
    ball.vx = Math.abs(ball.vx) * 0.26;
  } else if (ball.x > maxX) {
    ball.x = maxX;
    ball.vx = -Math.abs(ball.vx) * 0.26;
  }
  if (ball.y < top) {
    ball.y = top;
    ball.vy = Math.abs(ball.vy) * 0.3;
  } else if (ball.y > bottom) {
    ball.y = bottom;
    ball.vy = -Math.abs(ball.vy) * 0.3;
  }
  if (ball.z > GOAL.height) {
    ball.z = GOAL.height;
    ball.vz = -Math.abs(ball.vz) * 0.2;
  }
}

/**
 * Advance the ball one step and push what happened onto `events`. When a player owns the ball the
 * match positions it at their feet, so this only records the trail.
 */
export function updateBall(ball, dt, events) {
  if (ball.ownerId !== null) {
    pushTrail(ball);
    return;
  }

  const previousX = ball.x;
  const previousY = ball.y;
  const speed = ballSpeed(ball);

  if (speed > 2.5 && Math.abs(ball.curve) > 0.01) {
    const nx = -ball.vy / speed;
    const ny = ball.vx / speed;
    ball.vx += nx * ball.curve * BALL.curveForce * dt;
    ball.vy += ny * ball.curve * BALL.curveForce * dt;
    ball.curve *= Math.exp(-1.1 * dt);
  }

  const drag = ball.z > 0.08 ? BALL.airDrag : BALL.rollFriction;
  const decay = Math.exp(-drag * dt);
  ball.vx *= decay;
  ball.vy *= decay;

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  ball.vz -= BALL.gravity * dt;
  ball.spin += (speed * 0.55 + ball.vx * 0.1) * dt * Math.sign(ball.vx || 1);

  if (ball.z <= 0) {
    ball.z = 0;
    if (ball.vz < -1.6) events.push({ type: 'bounce', x: ball.x, y: ball.y, speed: Math.abs(ball.vz) });
    ball.vz = Math.abs(ball.vz) > 1.6 ? -ball.vz * BALL.groundBounce : 0;
  }

  const scoredSide = ball.scored;
  if (scoredSide !== null) {
    containInNet(ball, scoredSide);
    pushTrail(ball);
    return;
  }

  // The goal frame, then the goal-line test: bar and posts can keep a shot out.
  const leftBar = hitCrossbar(ball, 'left', events);
  const rightBar = leftBar || hitCrossbar(ball, 'right', events);
  if (!rightBar) {
    const leftPost = hitPost(ball, 0, MOUTH_TOP, events) || hitPost(ball, 0, MOUTH_BOTTOM, events);
    if (!leftPost) hitPost(ball, PITCH.length, MOUTH_TOP, events) || hitPost(ball, PITCH.length, MOUTH_BOTTOM, events);
  }

  const inLeftMouth = Math.abs(ball.y - PITCH.centreY) < GOAL.halfWidth;
  const crossedLeft = previousX > -BALL.radius * 0.2 && ball.x <= -BALL.radius * 0.2;
  const crossedRight = previousX < PITCH.length + BALL.radius * 0.2 && ball.x >= PITCH.length + BALL.radius * 0.2;

  if (crossedLeft && inLeftMouth && ball.z < GOAL.height - 0.05) {
    ball.scored = 'left';
    ball.vx *= 0.42;
    ball.vy *= 0.35;
    events.push({ type: 'goal', side: 'left', x: ball.x, y: ball.y });
  } else if (crossedRight && inLeftMouth && ball.z < GOAL.height - 0.05) {
    ball.scored = 'right';
    ball.vx *= 0.42;
    ball.vy *= 0.35;
    events.push({ type: 'goal', side: 'right', x: ball.x, y: ball.y });
  }

  // Touchlines and the goal lines outside the mouth bounce the ball back into play.
  if (ball.y < BALL.radius) bounceWall(ball, events, 'y', BALL.radius, speed);
  else if (ball.y > PITCH.width - BALL.radius) bounceWall(ball, events, 'y', PITCH.width - BALL.radius, speed);

  if (!inLeftMouth) {
    if (ball.x < BALL.radius) bounceWall(ball, events, 'x', BALL.radius, speed);
    else if (ball.x > PITCH.length - BALL.radius) bounceWall(ball, events, 'x', PITCH.length - BALL.radius, speed);
  }

  if (ball.z > GOAL.height + 0.35 && (ball.x < BALL.radius || ball.x > PITCH.length - BALL.radius)) {
    // Flown over the bar: the rebound comes back into play rather than leaving the arena.
    ball.x = ball.x < BALL.radius ? BALL.radius : PITCH.length - BALL.radius;
    ball.vx *= -0.35;
    ball.vz = 0;
    events.push({ type: 'over', x: ball.x, y: ball.y });
  }

  pushTrail(ball);
}

function pushTrail(ball) {
  const trail = ball.trail;
  trail.push({ x: ball.x, y: ball.y, z: ball.z });
  if (trail.length > BALL.trailLength) trail.shift();
}