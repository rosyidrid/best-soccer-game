// Boot and the loop. Reads `?seed=` (repeatable matches) and `?shot=` (a staged screenshot scene);
// otherwise runs the title screen, then fixed 1/60 s steps of the match, wiring keyboard, mouse and
// touch to the match's actions and the audio engine to the events the match reports.
import { MATCH } from './config.js';
import { createMatch, stepMatch } from './match.js';
import { createRenderer, screenToWorld } from './render.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { SHOT_NAMES, stageShot } from './shots.js';
import { clamp } from './math.js';

const STEP = 1 / 60;
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const isShot = shotName !== null && SHOT_NAMES.includes(shotName);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : isShot ? 1 : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('pitch');
const stage = document.getElementById('stage');
const status = document.getElementById('status');
const match = createMatch(seed);
const renderer = createRenderer(canvas);
const hud = createHud();
const input = createInput(canvas);
const audio = createAudio();

window.__match = match;

function fitStage() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
  if (stage !== null) stage.style.setProperty('--scale', String(Math.max(0.1, scale)));
}
fitStage();
window.addEventListener('resize', fitStage);

// Audio starts only after the player's first gesture, as browsers require.
const unlockAudio = () => audio.start();
window.addEventListener('keydown', unlockAudio);
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('touchstart', unlockAudio, { passive: true });

if (isShot) {
  runShot(shotName);
} else {
  runGame();
}

function runShot(name) {
  document.body.classList.add('shot-mode');
  const ui = stageShot(name, match);
  hud.update(match, ui);
  let painted = 0;
  const paint = () => {
    renderer.draw(match, ui);
    hud.update(match, ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
}

function runGame() {
  let accumulator = 0;
  let last = performance.now();
  let charging = false;
  let charge = 0;
  let chargeStart = 0;
  let lastBounceSound = 0;
  let lastPhase = '';

  function resetCharge() {
    charging = false;
    charge = 0;
  }

  function currentAim() {
    const player = match.getPlayer(match.controlledId);
    if (player !== null && input.pointerFresh()) {
      const point = screenToWorld(input.pointer.x, input.pointer.y);
      return { x: clamp(point.x, -6, 111), y: clamp(point.y, -6, 74) };
    }
    if (player !== null) {
      return { x: player.x + Math.cos(player.facing) * 30, y: player.y + Math.sin(player.facing) * 30 };
    }
    return { x: 52.5, y: 34 };
  }

  function announce(text) {
    if (status !== null) status.textContent = text;
  }

  function handleMatchEvent(event, now) {
    switch (event.type) {
      case 'whistle':
        audio.whistle(event.long === true);
        break;
      case 'kick':
        audio.kick(event.power ?? 0.7);
        break;
      case 'pass':
      case 'through':
        audio.pass(event.power ?? 0.6);
        break;
      case 'tackle':
        audio.tackle();
        break;
      case 'post':
        audio.post();
        break;
      case 'crossbar':
        audio.crossbar();
        break;
      case 'save':
        audio.save();
        break;
      case 'goalHorn':
        audio.goal();
        announce(match.banner !== null ? `Goal! ${match.banner.sub}` : 'Goal!');
        break;
      case 'bounce':
        if (now - lastBounceSound > 90) {
          audio.bounce();
          lastBounceSound = now;
        }
        break;
      case 'switch':
        audio.ui();
        break;
      case 'fulltime':
        audio.cheer();
        break;
      default:
        break;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(MATCH.maxFrame, Math.max(0, (now - last) / 1000));
    last = now;
    const actions = input.consume();
    const player = match.getPlayer(match.controlledId);
    const owner = match.owner();

    // Global one-shot actions.
    if (actions.confirm || (actions.pass && match.phase === 'title')) {
      if (match.phase === 'title' || match.phase === 'fulltime') {
        match.start();
        resetCharge();
        audio.ui();
      } else if (match.phase === 'paused') {
        match.togglePause();
      }
    }
    if (actions.pause) {
      match.togglePause();
      audio.ui();
    }
    if (actions.swap) match.switchPlayer();
    if (actions.slide) match.slide();

    const aim = currentAim();
    if (actions.pass && match.phase === 'play') {
      match.pass(aim, input.held.sprint);
    }

    // Shooting: hold to charge, release to strike.
    const canCharge = match.phase === 'play' && player !== null && owner !== null && owner.id === player.id;
    if (actions.shootPressed && canCharge) {
      charging = true;
      chargeStart = now;
      charge = 0.18;
    }
    if (!canCharge) resetCharge();
    else if (charging) charge = clamp(0.18 + (now - chargeStart) / 900, 0.18, 1);
    if (charging && !input.held.shoot && !actions.shootReleased) resetCharge();
    if (actions.shootReleased && charging) {
      match.shoot(aim, charge);
      resetCharge();
    }

    const move = input.moveVector();
    const control = {
      move: { x: move.x, y: move.y },
      sprint: input.held.sprint,
      aim,
      shootHeld: charging,
    };

    accumulator = Math.min(accumulator + dt, STEP * 4);
    let steps = 0;
    while (accumulator >= STEP && steps < 4) {
      stepMatch(match, STEP, control);
      accumulator -= STEP;
      steps += 1;
    }

    for (const event of match.drainEvents()) handleMatchEvent(event, now);
    if (match.phase !== 'play' && charging) resetCharge();
    audio.update(dt, match.excitement);

    if (match.phase !== lastPhase) {
      lastPhase = match.phase;
      if (match.phase === 'halftime') announce(`Half time. ${match.score[0]} — ${match.score[1]}.`);
      if (match.phase === 'fulltime') announce(`Full time. ${match.score[0]} — ${match.score[1]}. Press Enter for a rematch.`);
      if (match.phase === 'title') announce('Ninety. Press Enter or click to kick off.');
      if (match.phase === 'paused') announce('Paused.');
    }

    const showAim = match.phase === 'play' && player !== null
      && ((charging) || (input.pointerFresh() && owner !== null && owner.team === match.userTeam));
    const ui = { aim: showAim ? { ...aim, active: true } : null, charge };
    renderer.draw(match, ui);
    hud.update(match, ui);
  }

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (target !== null && target.getAttribute('data-action') === 'rematch') {
      match.start();
      resetCharge();
      audio.ui();
    }
  });

  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    accumulator = 0;
  });

  requestAnimationFrame((now) => {
    last = now;
    frame(now);
  });
}