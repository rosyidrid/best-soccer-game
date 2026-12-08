// Deterministic staged scenes for the screenshots (and for anyone who wants a good-looking freeze
// frame): `?shot=title|kickoff|play|goal|fulltime&seed=1`. Each one starts from a fresh match, places
// the players by hand to a chosen moment, and returns the little bit of UI state the renderer needs.
import { PITCH } from './config.js';
import { attackDir, formationWorld } from './teams.js';
import { holdBall, placeBall } from './ball.js';
import { spawnConfetti } from './match.js';

export const SHOT_NAMES = ['title', 'kickoff', 'play', 'goal', 'fulltime'];

const CENTRE = PITCH.centreY;

function find(match, team, role, which = 0) {
  const list = match.players.filter((player) => player.team === team && player.role === role);
  return list[Math.min(which, list.length - 1)];
}

function stand(player, x, y, facing) {
  player.x = x;
  player.y = y;
  player.vx = 0;
  player.vy = 0;
  player.facing = facing;
  player.intent.x = 0;
  player.intent.y = 0;
  player.intent.sprint = false;
  player.aim = null;
  player.charging = false;
  player.slideUntil = 0;
  player.stunUntil = 0;
  player.celebrateUntil = 0;
  player.dive = 0;
}

function formationStanding(match) {
  for (const player of match.players) {
    const spot = formationWorld(player.team, player.baseFx, player.baseFy);
    stand(player, spot.x, spot.y, player.team === 0 ? 0 : Math.PI);
    player.stamina = 1;
  }
}

function makeTrail(ball, points) {
  ball.trail = points.map(([x, y, z = 0]) => ({ x, y, z }));
}

export function stageShot(name, match) {
  match.start();
  match.charge = 0;
  match.events.length = 0;
  match.particles.length = 0;
  match.shake = 0;
  match.flash = 0;
  match.banner = null;
  match.goalInfo = null;
  match.t = 12;

  const ui = { aim: null, charge: 0, hideHints: false };

  if (name === 'title') {
    formationStanding(match);
    match.phase = 'title';
    match.half = 1;
    match.clock = 0;
    match.score = [0, 0];
    match.stats = [emptyStats(), emptyStats()];
    match.ball.ownerId = null;
    placeBall(match.ball, PITCH.halfway, CENTRE);
    match.controlledId = match.players[10].id;
    match.excitement = 0.3;
    return ui;
  }

  if (name === 'kickoff') {
    formationStanding(match);
    const dir = attackDir(0);
    const taker = find(match, 0, 'ST', 0);
    const partner = find(match, 0, 'ST', 1);
    for (const player of match.players) {
      player.x = player.team === 0
        ? Math.min(player.x, PITCH.halfway - 1.2)
        : Math.max(player.x, PITCH.halfway + 1.2);
    }
    stand(taker, PITCH.halfway - dir * 3.8, CENTRE, 0);
    stand(partner, PITCH.halfway - dir * 7.8, CENTRE + 3.6, 0.2);
    for (const player of match.players) {
      if (player === taker || player === partner) continue;
      const dy = player.y - CENTRE;
      if (Math.hypot(player.x - PITCH.halfway, dy) < 9.7) {
        const side = player.team === 0 ? -1 : 1;
        player.x = PITCH.halfway + side * Math.sqrt(Math.max(1, 9.9 * 9.9 - dy * dy));
      }
    }
    match.phase = 'kickoff';
    match.kickoffTeam = 0;
    match.half = 1;
    match.clock = 0;
    match.score = [0, 0];
    match.stats = [emptyStats(), emptyStats()];
    placeBall(match.ball, PITCH.halfway, CENTRE);
    match.controlledId = taker.id;
    match.excitement = 0.36;
    return ui;
  }

  if (name === 'play') {
    const homeGk = find(match, 0, 'GK');
    const awayGk = find(match, 1, 'GK');
    const homeBacks = match.players.filter((p) => p.team === 0 && ['RB', 'CB', 'LB'].includes(p.role));
    const homeMids = match.players.filter((p) => p.team === 0 && ['RM', 'CM', 'LM'].includes(p.role));
    const awayBacks = match.players.filter((p) => p.team === 1 && ['RB', 'CB', 'LB'].includes(p.role));
    const awayMids = match.players.filter((p) => p.team === 1 && ['RM', 'CM', 'LM'].includes(p.role));
    const homeStrikers = match.players.filter((p) => p.team === 0 && p.role === 'ST');
    const awayStrikers = match.players.filter((p) => p.team === 1 && p.role === 'ST');

    stand(homeGk, 6.5, 34, 0);
    stand(homeBacks[0], 25, 17, 0.1);
    stand(homeBacks[1], 23, 28, 0.2);
    stand(homeBacks[2], 24, 44, -0.1);
    stand(homeBacks[3], 27, 55, -0.2);
    stand(homeMids[0], 46, 13, 0.05);
    stand(homeMids[1], 47, 29, 0.15);
    stand(homeMids[2], 50, 47, -0.1);
    stand(homeMids[3], 45, 57, -0.2);

    const driver = homeStrikers[1];
    const runner = homeStrikers[0];
    stand(driver, 73.5, 37, 0.12);
    driver.stamina = 0.62;
    stand(runner, 87.5, 24.5, 0.35);
    runner.stamina = 0.74;
    runner.vx = 5.5;
    runner.vy = -1.6;

    stand(awayGk, 102.2, 33, Math.PI);
    stand(awayBacks[0], 88.5, 15.5, Math.PI);
    stand(awayBacks[1], 84.5, 30.5, Math.PI + 0.15);
    stand(awayBacks[2], 86, 43.5, Math.PI - 0.1);
    stand(awayBacks[3], 89, 54.5, Math.PI);
    stand(awayMids[0], 67, 16, Math.PI);
    stand(awayMids[1], 70.5, 32.5, Math.PI);
    stand(awayMids[2], 66.5, 46.5, Math.PI);
    stand(awayMids[3], 71, 58, Math.PI);
    stand(awayStrikers[0], 49, 26, Math.PI);
    stand(awayStrikers[1], 45, 42, Math.PI);

    holdBall(match.ball, driver);
    match.ball.x = 76;
    match.ball.y = 37.6;
    match.ball.z = 0.1;
    makeTrail(match.ball, [[68.6, 35.4, 0], [69.7, 35.8, 0], [70.8, 36.2, 0], [71.9, 36.6, 0], [73, 37, 0], [74.1, 37.3, 0], [75.2, 37.5, 0]]);

    match.phase = 'play';
    match.half = 1;
    match.clock = 72;
    match.score = [1, 1];
    match.stats = [
      { possession: 42, shots: 6, onTarget: 3, saves: 1, goals: 1 },
      { possession: 35, shots: 4, onTarget: 2, saves: 2, goals: 1 },
    ];
    match.controlledId = driver.id;
    match.excitement = 0.74;
    match.manualControlUntil = 20;
    ui.aim = { x: 104.5, y: 29.5, active: true };
    ui.charge = 0.55;
    return ui;
  }

  if (name === 'goal') {
    formationStanding(match);
    const homeGk = find(match, 0, 'GK');
    const awayGk = find(match, 1, 'GK');
    const scorer = find(match, 0, 'ST', 1);
    const runner = find(match, 0, 'ST', 0);
    const homeMids = match.players.filter((p) => p.team === 0 && ['RM', 'CM', 'LM'].includes(p.role));
    const awayBacks = match.players.filter((p) => p.team === 1 && ['RB', 'CB', 'LB'].includes(p.role));

    stand(homeGk, 10, 34, 0);
    stand(awayGk, 102.7, 38.6, Math.PI);
    awayGk.dive = 1;
    awayGk.stunUntil = match.t + 3;

    stand(scorer, 93.2, 23.6, -0.6);
    scorer.celebrateUntil = match.t + 3.2;
    stand(runner, 89.6, 29.4, -0.8);
    runner.celebrateUntil = match.t + 3.2;
    homeMids.forEach((player, index) => {
      const spots = [[87.4, 37.4], [91.2, 44.2], [85.5, 51.4], [94.4, 17.5]];
      stand(player, spots[index][0], spots[index][1], -0.8);
      player.celebrateUntil = match.t + 3.2;
    });
    awayBacks.forEach((player, index) => {
      const spots = [[86.2, 25.4], [84.4, 35.4], [85.6, 46.4], [82.2, 54.5]];
      stand(player, spots[index][0], spots[index][1], Math.PI);
    });

    placeBall(match.ball, 106.4, 34.2);
    match.ball.z = 0.35;
    match.ball.scored = 'right';
    match.ball.lastTouchTeam = 0;
    match.ball.lastKickerId = scorer.id;
    makeTrail(match.ball, [[102.6, 34.4, 1.4], [103.3, 34.7, 1.1], [104, 34.9, 0.8], [104.7, 35.1, 0.55], [105.4, 35.2, 0.4]]);

    match.phase = 'celebrate';
    match.half = 2;
    match.clock = 109;
    match.score = [2, 1];
    match.stats = [
      { possession: 58, shots: 11, onTarget: 6, saves: 3, goals: 2 },
      { possession: 44, shots: 7, onTarget: 4, saves: 4, goals: 1 },
    ];
    match.goalInfo = { team: 0, scorer: scorer.name, scorerId: scorer.id, number: scorer.number, clock: 109 };
    match.banner = { text: 'GOAL!', sub: `Rovers — ${scorer.name} · 1:49`, color: '#ff6b7d' };
    match.celebrateUntil = match.t + 4;
    match.controlledId = scorer.id;
    match.excitement = 1;
    match.flash = 0.3;
    match.shake = 3;
    spawnConfetti(match, 0);
    return ui;
  }

  // fulltime
  formationStanding(match);
  const homeGk = find(match, 0, 'GK');
  const awayGk = find(match, 1, 'GK');
  stand(homeGk, 12, 36, 0);
  stand(awayGk, 95, 30, Math.PI);
  const scorers = match.players.filter((p) => (p.team === 0 && p.role === 'ST') || (p.team === 1 && p.role === 'ST'));
  scorers.forEach((player, index) => {
    stand(player, 40 + index * 9, 20 + index * 9, index % 2 === 0 ? 0.4 : Math.PI - 0.4);
  });
  for (const player of match.players) player.stamina = Math.max(0.15, player.stamina - 0.2);

  match.phase = 'fulltime';
  match.half = 2;
  match.clock = 180;
  match.score = [2, 1];
  match.stats = [
    { possession: 58, shots: 13, onTarget: 6, saves: 3, goals: 2 },
    { possession: 44, shots: 8, onTarget: 4, saves: 5, goals: 1 },
  ];
  match.controlledId = find(match, 0, 'CM', 1).id;
  match.excitement = 0.32;
  placeBall(match.ball, PITCH.halfway, CENTRE);
  match.ball.trail.length = 0;
  return ui;
}

function emptyStats() {
  return { possession: 0, shots: 0, onTarget: 0, saves: 0, goals: 0 };
}