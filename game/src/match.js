// The match: everything that makes a game a game rather than a kickabout. It owns the clock and its
// two halves, the score and stats, kickoffs after goals, half-time and full-time, the restarts, and
// the rules that pass, shoot, tackle and score. The AI and the renderer only ask it to act.
import { BALL, CLOCK_RATE, GOAL, MATCH, PITCH, PLAYER } from './config.js';
import {
  attackDir, attackingGoalX, defendingGoalX, formationWorld, TEAMS,
} from './teams.js';
import { createRandom } from './random.js';
import { clamp, damp, distance, normalize, crossesGoalMouth, formatClock } from './math.js';
import {
  createBall, placeBall, holdBall, kickBall, nudgeBall, updateBall, ballSpeed,
} from './ball.js';
import {
  createPlayer, updatePlayer, separatePlayers, beginSlide, isSliding, isStunned,
} from './player.js';
import { updateAI } from './ai.js';

const CENTRE_Y = PITCH.centreY;
const HALF_LENGTH = MATCH.halfSeconds;

export function createMatch(seed = 1) {
  const match = {
    seed,
    rng: createRandom(seed),
    phase: 'title',
    phaseBeforePause: 'play',
    t: 0,
    clock: 0,
    half: 1,
    score: [0, 0],
    stats: [emptyStats(), emptyStats()],
    userTeam: 0,
    controlledId: null,
    manualControlUntil: 0,
    players: [],
    playerById: new Map(),
    ball: createBall(),
    events: [],
    particles: [],
    shake: 0,
    flash: 0,
    excitement: 0.2,
    banner: null,
    goalInfo: null,
    kickoffTeam: 0,
    kickoffUntil: 0,
    celebrateUntil: 0,
    halftimeUntil: 0,
    charge: 0,
    lastPass: null,
    message: '',
  };

  for (const team of [0, 1]) {
    const squad = TEAMS[team].squad;
    for (let index = 0; index < squad.length; index++) {
      const slot = squad[index];
      const spot = formationWorld(team, slot.fx, slot.fy);
      const player = createPlayer(team, slot, index, spot.x, spot.y);
      match.players.push(player);
      match.playerById.set(player.id, player);
    }
  }

  match.getPlayer = (id) => (id === null ? null : match.playerById.get(id) ?? null);
  match.owner = () => match.getPlayer(match.ball.ownerId);
  match.attemptTackle = (tackler) => attemptTackle(match, tackler);
  match.aiPassTo = (passer, receiver) => aiPassTo(match, passer, receiver);
  match.aiShoot = (shooter, aim, power) => aiShoot(match, shooter, aim, power);
  match.pass = (aim, through = false) => userPass(match, aim, through);
  match.shoot = (aim, power) => userShoot(match, aim, power);
  match.slide = () => userSlide(match);
  match.switchPlayer = () => userSwitch(match);
  match.start = () => startMatch(match);
  match.rematch = () => startMatch(match);
  match.togglePause = () => togglePause(match);
  match.drainEvents = () => {
    const events = match.events;
    match.events = [];
    return events;
  };

  resetPositions(match, 0);
  setControl(match, match.players[10].id);
  return match;
}

function emptyStats() {
  return { possession: 0, shots: 0, onTarget: 0, saves: 0, goals: 0 };
}

export function possessionPercent(match) {
  const total = match.stats[0].possession + match.stats[1].possession;
  if (total <= 0.001) return [50, 50];
  const home = Math.round((match.stats[0].possession / total) * 100);
  return [home, 100 - home];
}

export function startMatch(match) {
  match.t = 0;
  match.clock = 0;
  match.half = 1;
  match.score = [0, 0];
  match.stats = [emptyStats(), emptyStats()];
  match.particles.length = 0;
  match.events.length = 0;
  match.banner = null;
  match.goalInfo = null;
  match.shake = 0;
  match.flash = 0;
  match.excitement = 0.2;
  match.charge = 0;
  match.lastPass = null;
  match.manualControlUntil = 0;
  match.phaseBeforePause = 'play';
  for (const player of match.players) player.celebrateUntil = 0;
  beginKickoff(match, 0);
}

function resetPositions(match, kickoffTeam) {
  for (const player of match.players) {
    const spot = formationWorld(player.team, player.baseFx, player.baseFy);
    const ownHalfX = player.team === 0
      ? Math.min(spot.x, PITCH.halfway - 1.2)
      : Math.max(spot.x, PITCH.halfway + 1.2);
    player.x = ownHalfX;
    player.y = spot.y;
    player.vx = 0;
    player.vy = 0;
    player.facing = player.team === 0 ? 0 : Math.PI;
    player.stamina = 1;
    player.exhausted = false;
    player.intent.x = 0;
    player.intent.y = 0;
    player.intent.sprint = false;
    player.aim = null;
    player.charging = false;
    player.slideUntil = 0;
    player.slideCooldown = 0;
    player.stunUntil = 0;
    player.kickCooldown = 0;
    player.tackleCooldown = 0;
    player.decisionTimer = match.rng.range(0.4, 1.2);
    player.runTimer = 0;
    player.dive = 0;
    player.celebrateUntil = 0;
  }
  placeBall(match.ball, PITCH.halfway, CENTRE_Y);
  const direction = attackDir(kickoffTeam);
  const taker = match.players[kickoffTeam * 11 + 9];
  taker.x = PITCH.halfway - direction * 1.1;
  taker.y = CENTRE_Y;
  taker.facing = Math.atan2(0, direction);
  const partner = match.players[kickoffTeam * 11 + 10];
  partner.x = PITCH.halfway - direction * 3.6;
  partner.y = CENTRE_Y + 2.7;
  // Everyone else stands outside the centre circle, in their own half.
  for (const player of match.players) {
    if (player === taker || player === partner) continue;
    const dx = player.x - PITCH.halfway;
    const dy = player.y - CENTRE_Y;
    const d = Math.hypot(dx, dy);
    if (d < 9.7) {
      const side = player.team === 0 ? -1 : 1;
      const shift = Math.sqrt(Math.max(1, 9.9 * 9.9 - dy * dy));
      player.x = clamp(PITCH.halfway + side * shift, 1.5, PITCH.length - 1.5);
    }
  }
  setControl(match, match.players[match.userTeam * 11 + 9].id);
}

function beginKickoff(match, kickoffTeam) {
  resetPositions(match, kickoffTeam);
  match.kickoffTeam = kickoffTeam;
  match.phase = 'kickoff';
  match.kickoffUntil = match.t + MATCH.kickoffDelay;
  match.banner = null;
  match.goalInfo = null;
  match.lastPass = null;
  match.events.push({ type: 'whistle', long: false });
}

function beginPlay(match) {
  match.phase = 'play';
  const direction = attackDir(match.kickoffTeam);
  const taker = match.players[match.kickoffTeam * 11 + 9];
  taker.x = PITCH.halfway - direction * 1.1;
  taker.y = CENTRE_Y;
  taker.facing = direction > 0 ? 0 : Math.PI;
  holdBall(match.ball, taker);
  match.ball.x = PITCH.halfway;
  match.ball.y = CENTRE_Y;
  if (match.kickoffTeam === match.userTeam) {
    setControl(match, taker.id);
  } else {
    setControl(match, nearestUserOutfielder(match).id);
  }
  match.manualControlUntil = 0;
}

function setControl(match, id) {
  const current = match.getPlayer(match.controlledId);
  if (current !== null) {
    current.aim = null;
    current.charging = false;
  }
  match.controlledId = id;
  const next = match.getPlayer(id);
  if (next !== null) {
    next.aim = null;
    next.charging = false;
  }
}

function nearestUserOutfielder(match) {
  const ball = match.ball;
  let best = null;
  let bestDistance = Infinity;
  for (const player of match.players) {
    if (player.team !== match.userTeam || player.isGK) continue;
    const d = distance(player.x, player.y, ball.x, ball.y);
    if (d < bestDistance) {
      bestDistance = d;
      best = player;
    }
  }
  return best ?? match.players[match.userTeam * 11 + 6];
}

function updateControl(match) {
  if (match.t < match.manualControlUntil) return;
  const owner = match.owner();
  if (owner !== null && owner.team === match.userTeam && !owner.isGK) {
    if (match.controlledId !== owner.id) setControl(match, owner.id);
    return;
  }
  const nearest = nearestUserOutfielder(match);
  const current = match.getPlayer(match.controlledId);
  if (current === null || current.team !== match.userTeam || current.isGK) {
    setControl(match, nearest.id);
    return;
  }
  if (distance(current.x, current.y, match.ball.x, match.ball.y) > distance(nearest.x, nearest.y, match.ball.x, match.ball.y) + 4) {
    setControl(match, nearest.id);
  }
}

function togglePause(match) {
  if (match.phase === 'paused') {
    match.phase = match.phaseBeforePause;
    return;
  }
  if (match.phase === 'play' || match.phase === 'kickoff' || match.phase === 'celebrate') {
    match.phaseBeforePause = match.phase;
    match.phase = 'paused';
  }
}

/** One fixed step of the whole match. `control` carries the user's movement and aim for this frame. */
export function stepMatch(match, dt, control) {
  if (match.phase === 'paused') return;
  const step = Math.min(dt, MATCH.maxFrame);
  match.t += step;

  match.shake = Math.max(0, match.shake - step * 24);
  match.flash = Math.max(0, match.flash - step * 1.9);
  updateParticles(match, step);
  updateExcitement(match, step);

  if (match.phase === 'title' || match.phase === 'fulltime') {
    idlePlayers(match, step);
    return;
  }

  if (match.phase === 'kickoff') {
    idlePlayers(match, step);
    if (match.t >= match.kickoffUntil) beginPlay(match);
    return;
  }

  if (match.phase === 'halftime') {
    idlePlayers(match, step);
    if (match.t >= match.halftimeUntil) {
      match.half = 2;
      beginKickoff(match, 1);
    }
    return;
  }

  if (match.phase === 'celebrate') {
    celebratePlayers(match, step);
    updateBallPhysics(match, step);
    if (match.t >= match.celebrateUntil) {
      const concededBy = 1 - match.goalInfo.team;
      if (match.half === 1 && match.clock >= HALF_LENGTH) finishHalf(match);
      else beginKickoff(match, concededBy);
    }
    return;
  }

  // ---- live play ----
  const worldStep = match.phase === 'celebrate' ? step * MATCH.slowmoScale : step;
  match.clock = Math.min(match.half * HALF_LENGTH, match.clock + step * CLOCK_RATE);

  applyUserControl(match, control);
  updateAI(match, step);

  for (const player of match.players) updatePlayer(player, worldStep, match.t);
  separatePlayers(match.players);

  resolveBallControl(match, worldStep);
  checkGoalkeeperClear(match, worldStep);
  const ballEvents = [];
  updateBall(match.ball, worldStep, ballEvents);
  handleBallEvents(match, ballEvents);
  handleSlideContacts(match);
  updateControl(match);
  updatePossession(match, step);

  if (match.phase === 'play' && match.clock >= match.half * HALF_LENGTH) finishHalf(match);
}

function applyUserControl(match, control) {
  const player = match.getPlayer(match.controlledId);
  if (player === null || player.team !== match.userTeam) return;
  const move = control !== null && control.move ? control.move : { x: 0, y: 0 };
  const charging = control !== null && control.shootHeld === true && match.ball.ownerId === player.id;
  player.intent.x = move.x;
  player.intent.y = move.y;
  player.intent.sprint = control !== null && control.sprint === true && !charging;
  player.charging = charging;
  if (control !== null && control.aim) {
    player.aim = control.aim;
  } else if (!charging) {
    player.aim = null;
  }
  if (charging && control.aim) {
    player.facing = Math.atan2(control.aim.y - player.y, control.aim.x - player.x);
  }
}

function idlePlayers(match, dt) {
  for (const player of match.players) {
    player.intent.x = 0;
    player.intent.y = 0;
    player.intent.sprint = false;
    player.charging = false;
    updatePlayer(player, dt, match.t);
  }
  separatePlayers(match.players);
  updateBallPhysics(match, dt);
}

function celebratePlayers(match, dt) {
  const scorerId = match.goalInfo !== null ? match.goalInfo.scorerId : null;
  for (const player of match.players) {
    const scoring = match.goalInfo !== null && player.team === match.goalInfo.team;
    if (scoring) {
      const hero = scorerId !== null ? match.getPlayer(scorerId) : null;
      const targetX = hero !== null ? hero.x + Math.cos(player.index * 1.7) * 3.4 : PITCH.halfway;
      const targetY = hero !== null ? hero.y + Math.sin(player.index * 1.7) * 3.4 : CENTRE_Y;
      player.intent.x = targetX > player.x ? 0.4 : -0.4;
      player.intent.y = targetY > player.y ? 0.3 : -0.3;
      player.intent.sprint = false;
    } else {
      player.intent.x = 0;
      player.intent.y = 0;
      player.intent.sprint = false;
    }
    player.charging = false;
    updatePlayer(player, dt, match.t);
  }
  separatePlayers(match.players);
}

function updateBallPhysics(match, dt) {
  const ball = match.ball;
  const ballEvents = [];
  updateBall(ball, dt, ballEvents);
  handleBallEvents(match, ballEvents);
}

function updatePossession(match, dt) {
  const owner = match.owner();
  if (owner !== null) {
    match.stats[owner.team].possession += dt;
  } else if (match.ball.lastTouchTeam !== null) {
    match.stats[match.ball.lastTouchTeam].possession += dt * 0.6;
  }
}

function updateExcitement(match, dt) {
  const ball = match.ball;
  const near = 1 - Math.min(1, Math.min(
    distance(ball.x, ball.y, 0, CENTRE_Y),
    distance(ball.x, ball.y, PITCH.length, CENTRE_Y),
  ) / 44);
  const target = clamp(0.16 + near * 0.62 + (match.phase === 'celebrate' ? 0.2 : 0), 0, 1);
  match.excitement = damp(match.excitement, target, 2.4, dt);
}

function resolveBallControl(match, dt) {
  const ball = match.ball;
  const owner = match.owner();

  if (owner !== null) {
    if (isSliding(owner, match.t) || isStunned(owner, match.t)) {
      releaseBall(match, owner);
      return;
    }
    const ahead = owner.charging && owner.aim
      ? Math.atan2(owner.aim.y - owner.y, owner.aim.x - owner.x)
      : owner.facing;
    const gap = PLAYER.radius + BALL.radius + BALL.dribbleGap;
    const targetX = owner.x + Math.cos(ahead) * gap;
    const targetY = owner.y + Math.sin(ahead) * gap;
    const previousX = ball.x;
    const previousY = ball.y;
    ball.x = damp(ball.x, targetX, 15, dt);
    ball.y = damp(ball.y, targetY, 15, dt);
    ball.z = Math.max(0, ball.z - 6 * dt);
    ball.vz = 0;
    ball.vx = dt > 0 ? (ball.x - previousX) / dt : 0;
    ball.vy = dt > 0 ? (ball.y - previousY) / dt : 0;
    ball.spin += (Math.hypot(ball.vx, ball.vy) * 0.5 + 0.4) * dt;
    return;
  }

  if (ball.scored !== null || match.phase !== 'play') return;
  if (keeperDeflects(match)) return;

  let best = null;
  let bestDistance = Infinity;
  for (const player of match.players) {
    if (match.t < player.kickCooldown || isStunned(player, match.t)) continue;
    const reach = player.isGK ? BALL.controlRadius * 1.2 : BALL.controlRadius + (isSliding(player, match.t) ? 0.7 : 0);
    const d = distance(player.x, player.y, ball.x, ball.y);
    if (d < reach && d < bestDistance && ball.z < BALL.controlHeight && ballSpeed(ball) < 26) {
      bestDistance = d;
      best = player;
    }
  }
  if (best !== null) {
    holdBall(ball, best);
    ball.x = best.x + Math.cos(best.facing) * (PLAYER.radius + BALL.radius + BALL.dribbleGap);
    ball.y = best.y + Math.sin(best.facing) * (PLAYER.radius + BALL.radius + BALL.dribbleGap);
    if (match.lastPass !== null && best.id !== match.lastPass.to) match.lastPass = null;
    match.events.push({ type: 'touch', team: best.team });
    if (best.team === match.userTeam && !best.isGK && match.t >= match.manualControlUntil) {
      setControl(match, best.id);
    }
  }
}

/** A goalkeeper who gets a hand to a fast ball punches it clear instead of catching it. */
function keeperDeflects(match) {
  const ball = match.ball;
  if (ball.ownerId !== null || ball.scored !== null) return false;
  if (ballSpeed(ball) < 8) return false;
  for (const keeper of match.players) {
    if (!keeper.isGK || match.t < keeper.kickCooldown) continue;
    const goalX = defendingGoalX(keeper.team);
    const headingIn = (goalX - ball.x) * ball.vx > 0;
    const d = distance(keeper.x, keeper.y, ball.x, ball.y);
    if (d > PLAYER.keeperReach || !headingIn || ball.z > GOAL.height + 0.4) continue;
    const direction = attackDir(keeper.team);
    ball.ownerId = null;
    ball.scored = null;
    ball.x = keeper.x + direction * 1.1;
    ball.y = keeper.y + match.rng.range(-0.6, 0.6);
    ball.vx = direction * Math.max(7, Math.abs(ball.vx) * 0.35) + match.rng.range(-1.5, 1.5);
    ball.vy = (ball.y < CENTRE_Y ? 1 : -1) * match.rng.range(4, 8);
    ball.vz = 2.2;
    ball.z = 0.5;
    ball.curve = 0;
    ball.lastTouchTeam = keeper.team;
    ball.lastKickerId = keeper.id;
    match.stats[keeper.team].saves++;
    match.lastPass = null;
    match.events.push({ type: 'save', team: keeper.team });
    match.shake = Math.max(match.shake, 3.5);
    keeper.kickCooldown = match.t + 0.5;
    return true;
  }
  return false;
}

function checkGoalkeeperClear(match, dt) {
  const owner = match.owner();
  if (owner === null || !owner.isGK || match.phase !== 'play') return;
  if (owner.decisionTimer > 0) {
    owner.decisionTimer -= dt;
    return;
  }
  const mate = chooseKeeperOutlet(match, owner);
  const aim = mate !== null
    ? { x: mate.x + mate.vx * 0.4, y: mate.y + mate.vy * 0.4 }
    : { x: match.userTeam === owner.team ? 70 : 35, y: match.rng.range(14, PITCH.width - 14) };
  const direction = normalize(aim.x - owner.x, aim.y - owner.y);
  kickBall(match.ball, owner, direction, mate !== null ? 21 : 26, mate !== null ? 2.6 : 5.2, 0, mate !== null ? 'pass' : 'clear');
  owner.kickCooldown = match.t + 0.7;
  owner.decisionTimer = 1.2;
  match.events.push({ type: 'kick', power: 0.7, team: owner.team });
}

function chooseKeeperOutlet(match, keeper) {
  const direction = attackDir(keeper.team);
  let best = null;
  let bestScore = -Infinity;
  for (const mate of match.players) {
    if (mate.team !== keeper.team || mate.isGK) continue;
    const d = distance(keeper.x, keeper.y, mate.x, mate.y);
    if (d < 10 || d > 45) continue;
    const forward = (mate.x - keeper.x) * direction;
    const score = forward * 0.4 - d * 0.05 + match.rng.range(0, 2);
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

function releaseBall(match, owner) {
  const ball = match.ball;
  if (ball.ownerId !== owner.id) return;
  ball.ownerId = null;
  ball.vx = owner.vx * 0.6;
  ball.vy = owner.vy * 0.6;
  ball.z = 0;
  ball.vz = 0;
  owner.kickCooldown = match.t + 0.3;
}

// ---------------------------------------------------------------- user actions

function controlledOwner(match) {
  const player = match.getPlayer(match.controlledId);
  if (player === null || player.team !== match.userTeam) return null;
  if (match.ball.ownerId !== player.id) return null;
  return player;
}

function userPass(match, aim, through = false) {
  if (match.phase !== 'play') return false;
  const player = controlledOwner(match);
  if (player === null) return false;
  const aimPoint = aim ?? { x: player.x + Math.cos(player.facing) * 22, y: player.y + Math.sin(player.facing) * 22 };

  // A quick return pass is a one-two: press pass again while the receiver has it.
  const chain = match.lastPass;
  if (chain !== null && chain.by !== player.id && chain.to === player.id && match.t - chain.at < 1.8) {
    const runner = match.getPlayer(chain.by);
    if (runner !== null && runner.team === player.team) {
      const target = { x: runner.x + runner.vx * 0.45, y: runner.y + runner.vy * 0.45 };
      const direction = normalize(target.x - player.x, target.y - player.y);
      const travel = distance(player.x, player.y, target.x, target.y);
      kickBall(match.ball, player, direction, clamp(15 + travel * 0.5, 16, 26), 0.5, 0, 'pass');
      player.kickCooldown = match.t + PLAYER.kickCooldown;
      match.lastPass = { by: player.id, to: runner.id, at: match.t };
      match.events.push({ type: 'pass', power: 0.6, team: player.team });
      match.message = 'One-two!';
      return true;
    }
  }

  const target = chooseUserPassTarget(match, player, aimPoint, through);
  if (target !== null) {
    const lead = through ? 0.7 : 0.45;
    const aimTarget = through
      ? { x: target.x + attackDir(player.team) * 9 + target.vx * lead, y: target.y + target.vy * lead }
      : { x: target.x + target.vx * lead, y: target.y + target.vy * lead };
    const direction = normalize(aimTarget.x - player.x, aimTarget.y - player.y);
    const travel = distance(player.x, player.y, aimTarget.x, aimTarget.y);
    const speed = clamp(13 + travel * 0.62, 16, through ? 28 : 25);
    kickBall(match.ball, player, direction, speed, through ? 2.8 : 0.35, 0, through ? 'through' : 'pass');
    player.kickCooldown = match.t + PLAYER.kickCooldown;
    match.lastPass = { by: player.id, to: target.id, at: match.t };
    match.events.push({ type: through ? 'through' : 'pass', power: speed / 28, team: player.team });
    return true;
  }

  const direction = normalize(aimPoint.x - player.x, aimPoint.y - player.y);
  kickBall(match.ball, player, direction, 19, 1.2, 0, 'pass');
  player.kickCooldown = match.t + PLAYER.kickCooldown;
  match.lastPass = null;
  match.events.push({ type: 'pass', power: 0.6, team: player.team });
  return true;
}

function chooseUserPassTarget(match, player, aimPoint, through) {
  const aim = normalize(aimPoint.x - player.x, aimPoint.y - player.y);
  const direction = attackDir(player.team);
  let best = null;
  let bestScore = -Infinity;
  for (const mate of match.players) {
    if (mate.team !== player.team || mate === player || mate.isGK) continue;
    const dx = mate.x - player.x;
    const dy = mate.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 6 || d > (through ? 46 : 40)) continue;
    let alignment = 1;
    if (aim.length > 0.1) {
      const dot = (dx * aim.x + dy * aim.y) / d;
      if (dot < (through ? 0.15 : 0.2)) continue;
      alignment = dot;
    }
    let openness = 14;
    for (const opponent of match.players) {
      if (opponent.team === player.team) continue;
      openness = Math.min(openness, distance(opponent.x, opponent.y, mate.x, mate.y));
    }
    const forward = dx * direction;
    const score = alignment * 2.6 + forward * 0.2 + openness * 0.5 - d * 0.02;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

function userShoot(match, aim, power) {
  if (match.phase !== 'play') return false;
  const player = controlledOwner(match);
  if (player === null) return false;
  const aimPoint = aim ?? { x: player.x + Math.cos(player.facing) * 30, y: player.y + Math.sin(player.facing) * 30 };
  const direction = normalize(aimPoint.x - player.x, aimPoint.y - player.y);
  const charge = clamp(power ?? 0.5, 0.12, 1);
  const speed = 19 + charge * 17;
  const lift = 0.45 + charge * charge * 6.2;
  const perpendicular = { x: -direction.y, y: direction.x };
  const curve = clamp((player.vx * perpendicular.x + player.vy * perpendicular.y) * 0.09, -0.7, 0.7);
  kickBall(match.ball, player, direction, speed, lift, curve, 'shot');
  player.kickCooldown = match.t + 0.42;
  match.stats[player.team].shots++;
  const goalX = attackingGoalX(player.team);
  const onTarget = crossesGoalMouth(player.x, player.y, player.x + direction.x * 80, player.y + direction.y * 80, goalX, CENTRE_Y, GOAL.halfWidth);
  if (onTarget) match.stats[player.team].onTarget++;
  match.events.push({ type: 'kick', power: charge, team: player.team });
  match.shake = Math.max(match.shake, 2 + charge * 6);
  match.charge = 0;
  match.lastPass = null;
  return true;
}

function userSlide(match) {
  if (match.phase !== 'play') return false;
  const player = match.getPlayer(match.controlledId);
  if (player === null || player.team !== match.userTeam) return false;
  const direction = Math.hypot(player.intent.x, player.intent.y) > 0.1
    ? { x: player.intent.x, y: player.intent.y }
    : { x: Math.cos(player.facing), y: Math.sin(player.facing) };
  const started = beginSlide(player, match.t, direction);
  if (started) match.events.push({ type: 'slide', team: player.team });
  return started;
}

function userSwitch(match) {
  if (match.phase !== 'play' || match.phase === 'paused') return false;
  const candidates = match.players
    .filter((player) => player.team === match.userTeam && !player.isGK)
    .sort((a, b) => distance(a.x, a.y, match.ball.x, match.ball.y) - distance(b.x, b.y, match.ball.x, match.ball.y));
  if (candidates.length === 0) return false;
  const index = candidates.findIndex((player) => player.id === match.controlledId);
  const next = candidates[(index + 1) % candidates.length];
  setControl(match, next.id);
  match.manualControlUntil = match.t + 2.2;
  match.events.push({ type: 'switch', team: match.userTeam });
  return true;
}

// ---------------------------------------------------------------- AI kicks and tackles

function aiPassTo(match, passer, receiver) {
  const ball = match.ball;
  if (ball.ownerId !== passer.id) return false;
  const direction = attackDir(passer.team);
  const lead = 0.4;
  const aim = {
    x: receiver.x + receiver.vx * lead + direction * (receiver.role === 'ST' ? 2.5 : 0),
    y: receiver.y + receiver.vy * lead,
  };
  const travel = distance(passer.x, passer.y, aim.x, aim.y);
  const speed = clamp(13 + travel * 0.6, 16, 26);
  const normalized = normalize(aim.x - passer.x, aim.y - passer.y);
  kickBall(ball, passer, normalized, speed, 0.5, 0, 'pass');
  passer.kickCooldown = match.t + PLAYER.kickCooldown;
  match.events.push({ type: 'pass', power: speed / 26, team: passer.team });
  match.lastPass = null;
  return true;
}

function aiShoot(match, shooter, aim, power) {
  const ball = match.ball;
  if (ball.ownerId !== shooter.id) return false;
  const charge = clamp(power, 0.4, 1);
  const direction = normalize(aim.x - shooter.x, aim.y - shooter.y);
  const speed = 20 + charge * 15;
  const lift = 0.4 + charge * charge * 5.6;
  kickBall(ball, shooter, direction, speed, lift, 0, 'shot');
  shooter.kickCooldown = match.t + 0.42;
  match.stats[shooter.team].shots++;
  const goalX = attackingGoalX(shooter.team);
  const onTarget = crossesGoalMouth(shooter.x, shooter.y, shooter.x + direction.x * 80, shooter.y + direction.y * 80, goalX, CENTRE_Y, GOAL.halfWidth);
  if (onTarget) match.stats[shooter.team].onTarget++;
  match.events.push({ type: 'kick', power: charge, team: shooter.team });
  match.shake = Math.max(match.shake, 1.5 + charge * 4);
  return true;
}

function attemptTackle(match, tackler) {
  const owner = match.owner();
  const ball = match.ball;
  const ballDistance = distance(tackler.x, tackler.y, ball.x, ball.y);
  if (owner !== null && owner.team !== tackler.team && ballDistance < PLAYER.tackleRange + 0.6) {
    if (match.rng.chance(0.58)) {
      const direction = normalize(ball.x - tackler.x, ball.y - tackler.y);
      ball.ownerId = null;
      ball.x = owner.x + direction.x * 0.9;
      ball.y = owner.y + direction.y * 0.9;
      ball.vx = direction.x * 9 + tackler.vx * 0.5 + match.rng.range(-1.5, 1.5);
      ball.vy = direction.y * 9 + tackler.vy * 0.5 + match.rng.range(-1.5, 1.5);
      ball.vz = 1.4;
      ball.lastTouchTeam = tackler.team;
      ball.lastKickerId = tackler.id;
      ball.scored = null;
      owner.stunUntil = match.t + 0.2;
      owner.kickCooldown = match.t + 0.5;
      tackler.kickCooldown = match.t + 0.35;
      match.lastPass = null;
      match.events.push({ type: 'tackle', team: tackler.team });
      match.shake = Math.max(match.shake, 3);
      return true;
    }
    tackler.stunUntil = match.t + 0.22;
    match.events.push({ type: 'miss', team: tackler.team });
    return false;
  }
  if (owner === null && distance(tackler.x, tackler.y, ball.x, ball.y) < 2.4) {
    const direction = normalize(tackler.x - ball.x, tackler.y - ball.y);
    nudgeBall(ball, tackler, direction, 6);
    return true;
  }
  return false;
}

function handleSlideContacts(match) {
  const ball = match.ball;
  for (const player of match.players) {
    if (!isSliding(player, match.t)) continue;
    if (player.lastSlideHit !== undefined && match.t - player.lastSlideHit < 0.4) continue;
    const d = distance(player.x, player.y, ball.x, ball.y);
    if (d > 2.6) continue;
    const owner = match.owner();
    if (owner !== null && owner.team === player.team) continue;
    const direction = normalize(player.slideDirX, player.slideDirY);
    ball.ownerId = null;
    ball.scored = null;
    ball.x = player.x + direction.x * 1.1;
    ball.y = player.y + direction.y * 1.1;
    ball.vx = direction.x * 13 + match.rng.range(-2, 2);
    ball.vy = direction.y * 13 + match.rng.range(-2, 2);
    ball.vz = 1.2;
    ball.lastTouchTeam = player.team;
    ball.lastKickerId = player.id;
    player.lastSlideHit = match.t;
    if (owner !== null) {
      owner.stunUntil = match.t + 0.3;
      owner.kickCooldown = match.t + 0.5;
    }
    match.lastPass = null;
    match.events.push({ type: 'tackle', team: player.team });
    match.shake = Math.max(match.shake, 4);
    spawnDust(match, player.x, player.y, match.rng);
  }
}

// ---------------------------------------------------------------- ball events and scoring

function handleBallEvents(match, ballEvents) {
  for (const event of ballEvents) {
    if (event.type === 'goal' && match.phase === 'play') {
      const scoringTeam = event.side === 'left' ? 1 : 0;
      scoreGoal(match, scoringTeam, event.side);
    } else if (event.type === 'post') {
      match.events.push({ type: 'post' });
    } else if (event.type === 'crossbar') {
      match.events.push({ type: 'crossbar' });
    } else if (event.type === 'bounce' && event.speed > 5) {
      match.events.push({ type: 'bounce', speed: event.speed });
    }
  }
  if (match.phase === 'play' && match.ball.ownerId !== null) {
    // A dribbler can carry the ball over the line; that is a goal too.
    const ball = match.ball;
    if (ball.x <= 0 && Math.abs(ball.y - CENTRE_Y) < GOAL.halfWidth) scoreGoal(match, 1, 'left');
    else if (ball.x >= PITCH.length && Math.abs(ball.y - CENTRE_Y) < GOAL.halfWidth) scoreGoal(match, 0, 'right');
  }
}

function scoreGoal(match, scoringTeam, side) {
  const ball = match.ball;
  const scorer = match.getPlayer(ball.lastKickerId);
  const ownScorer = scorer !== null && scorer.team === scoringTeam ? scorer : null;
  match.score[scoringTeam]++;
  match.stats[scoringTeam].goals++;
  match.goalInfo = {
    team: scoringTeam,
    scorer: ownScorer !== null ? ownScorer.name : 'the captain',
    scorerId: ownScorer !== null ? ownScorer.id : null,
    number: ownScorer !== null ? ownScorer.number : 9,
    clock: match.clock,
  };
  match.phase = 'celebrate';
  match.celebrateUntil = match.t + MATCH.celebrateSeconds;
  match.shake = 15;
  match.flash = 1;
  match.excitement = 1;
  match.charge = 0;
  match.lastPass = null;
  ball.ownerId = null;
  ball.scored = side;
  ball.z = Math.max(ball.z, 0.2);
  match.banner = {
    text: 'GOAL!',
    sub: `${TEAMS[scoringTeam].nickname} — ${match.goalInfo.scorer} · ${formatClock(match.clock)}`,
    color: TEAMS[scoringTeam].colours.ui,
  };
  match.events.push({ type: 'goalHorn', team: scoringTeam });
  for (const player of match.players) {
    if (player.team === scoringTeam) player.celebrateUntil = match.t + MATCH.celebrateSeconds - 0.2;
  }
  spawnConfetti(match, scoringTeam);
}

function finishHalf(match) {
  match.clock = match.half * HALF_LENGTH;
  match.banner = null;
  match.ball.ownerId = null;
  match.events.push({ type: 'whistle', long: true });
  if (match.half === 1) {
    match.phase = 'halftime';
    match.halftimeUntil = match.t + MATCH.halftimeSeconds;
  } else {
    match.phase = 'fulltime';
    match.events.push({ type: 'fulltime' });
  }
}

export function rematch(match) {
  startMatch(match);
}

// ---------------------------------------------------------------- particles

export function spawnConfetti(match, team) {
  const palette = [...TEAMS[team].crowd, '#ffd45e', '#ffffff'];
  const originX = team === 0 ? PITCH.length - 6 : 6;
  for (let i = 0; i < 90; i++) {
    match.particles.push({
      x: originX + match.rng.range(-4, 4),
      y: CENTRE_Y + match.rng.range(-8, 8),
      vx: (team === 0 ? -1 : 1) * match.rng.range(2, 16),
      vy: match.rng.range(-14, 14),
      life: match.rng.range(1.2, 2.6),
      maxLife: match.rng.range(1.2, 2.6),
      size: match.rng.range(1.5, 3.6),
      color: palette[Math.floor(match.rng.next() * palette.length)],
      spin: match.rng.range(0, Math.PI * 2),
      kind: 'confetti',
    });
  }
}

export function spawnDust(match, x, y, rng, count = 7) {
  for (let i = 0; i < count; i++) {
    match.particles.push({
      x,
      y,
      vx: rng.range(-4, 4),
      vy: rng.range(-4, 4),
      life: rng.range(0.3, 0.7),
      maxLife: 0.7,
      size: rng.range(1.5, 3.4),
      color: 'rgba(196, 214, 178, 0.5)',
      spin: 0,
      kind: 'dust',
    });
  }
}

function updateParticles(match, dt) {
  const alive = [];
  for (const particle of match.particles) {
    particle.life -= dt;
    if (particle.life <= 0) continue;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vx *= 1 - dt * 0.9;
    particle.vy = particle.vy * (1 - dt * 0.6) + (particle.kind === 'confetti' ? 7 : 2) * dt;
    particle.spin += dt * 7;
    alive.push(particle);
  }
  match.particles = alive;
}