// The heads-up display: the scoreboard and running clock, the controlled player's stamina, the goal
// banner, and the full-screen panels for the title, half-time, pause and full-time (with stats and a
// rematch). It reads the match state and writes DOM text, so the canvas stays purely the game.
import { TEAMS } from './teams.js';
import { formatClock } from './math.js';
import { possessionPercent } from './match.js';

const CONTROL_LINES = [
  ['WASD / Arrows', 'Move'],
  ['Shift', 'Sprint — drains stamina'],
  ['Space', 'Pass · Shift+Space through ball'],
  ['J / Left click', 'Shoot — hold to charge'],
  ['L', 'Slide tackle'],
  ['Q / Tab', 'Switch player'],
  ['Mouse', 'Aim · right-click to pass'],
  ['Esc / P', 'Pause'],
];

export function createHud() {
  const el = {
    homeName: document.getElementById('name-home'),
    awayName: document.getElementById('name-away'),
    homeScore: document.getElementById('score-home'),
    awayScore: document.getElementById('score-away'),
    clock: document.getElementById('clock'),
    half: document.getElementById('half'),
    scoreboard: document.getElementById('scoreboard'),
    banner: document.getElementById('banner'),
    bannerTitle: document.querySelector('#banner strong'),
    bannerSub: document.querySelector('#banner span'),
    controlledName: document.getElementById('controlled-name'),
    controlledRole: document.getElementById('controlled-role'),
    stamina: document.getElementById('stamina'),
    staminaFill: document.querySelector('#stamina i'),
    overlay: document.getElementById('overlay'),
    status: document.getElementById('status'),
    stage: document.getElementById('stage'),
  };

  if (el.homeName) el.homeName.textContent = TEAMS[0].name;
  if (el.awayName) el.awayName.textContent = TEAMS[1].name;
  if (el.scoreboard) {
    el.scoreboard.style.setProperty('--home', TEAMS[0].colours.shirt);
    el.scoreboard.style.setProperty('--away', TEAMS[1].colours.shirt);
  }

  let lastOverlayKey = '';
  let lastBannerKey = '';
  let lastClock = '';
  let lastScore = '';
  let lastHalf = '';
  let lastControlled = '';
  let lastStamina = -1;

  function update(match, ui) {
    // Scoreboard.
    const scoreText = `${match.score[0]}-${match.score[1]}`;
    if (el.homeScore !== null) el.homeScore.textContent = String(match.score[0]);
    if (el.awayScore !== null) el.awayScore.textContent = String(match.score[1]);
    if (scoreText !== lastScore) {
      lastScore = scoreText;
      if (el.scoreboard !== null) {
        el.scoreboard.classList.remove('score-pop');
        void el.scoreboard.offsetWidth;
        el.scoreboard.classList.add('score-pop');
      }
    }

    const clockText = formatClock(match.clock);
    if (clockText !== lastClock) {
      lastClock = clockText;
      if (el.clock !== null) el.clock.textContent = clockText;
    }
    const halfText = match.phase === 'fulltime'
      ? 'Full time'
      : match.phase === 'halftime'
        ? 'Half time'
        : match.phase === 'paused'
          ? 'Paused'
          : match.half === 1 ? '1st half' : '2nd half';
    if (halfText !== lastHalf) {
      lastHalf = halfText;
      if (el.half !== null) el.half.textContent = halfText;
    }

    // Goal banner.
    const showBanner = match.phase === 'celebrate' && match.banner !== null;
    const bannerKey = showBanner ? `${match.banner.sub}-${match.banner.color}` : '';
    if (el.banner !== null) {
      if (bannerKey !== lastBannerKey) {
        lastBannerKey = bannerKey;
        if (showBanner) {
          el.banner.style.setProperty('--banner-glow', match.banner.color);
          if (el.bannerTitle !== null) el.bannerTitle.textContent = match.banner.text;
          if (el.bannerSub !== null) el.bannerSub.textContent = match.banner.sub;
        }
      }
      el.banner.classList.toggle('show', showBanner);
    }

    // Controlled player and stamina.
    const player = match.getPlayer(match.controlledId);
    if (player !== null && el.controlledName !== null) {
      const name = `${TEAMS[player.team].nickname} · ${player.name}`;
      const key = `${name}-${player.role}-${player.number}`;
      if (key !== lastControlled) {
        lastControlled = key;
        el.controlledName.textContent = name;
        if (el.controlledRole !== null) el.controlledRole.textContent = player.role;
      }
      const stamina = Math.max(0, Math.min(1, player.stamina));
      if (Math.abs(stamina - lastStamina) > 0.005) {
        lastStamina = stamina;
        if (el.staminaFill !== null) el.staminaFill.style.width = `${(stamina * 100).toFixed(1)}%`;
        if (el.stamina !== null) {
          el.stamina.classList.toggle('low', stamina < 0.35 && stamina >= 0.12);
          el.stamina.classList.toggle('empty', stamina < 0.12);
        }
      }
    }

    // Overlay screens.
    const key = overlayKey(match);
    if (key !== lastOverlayKey) {
      lastOverlayKey = key;
      if (key === '') {
        el.overlay.classList.remove('open');
        el.overlay.innerHTML = '';
      } else {
        el.overlay.innerHTML = overlayMarkup(key, match);
        el.overlay.classList.add('open');
      }
      if (el.status !== null) el.status.textContent = statusLine(key, match);
    }
    if (key === 'paused') {
      // Keep the pause panel's countdown-free copy fresh (nothing changes, but it keeps build simple).
    }
    el.stage?.classList.toggle('overlay-open', key !== '');
    if (ui && ui.hideHints) el.stage?.classList.add('hide-hud');
  }

  return { update };
}

function overlayKey(match) {
  if (match.phase === 'title') return 'title';
  if (match.phase === 'halftime') return 'halftime';
  if (match.phase === 'fulltime') return 'fulltime';
  if (match.phase === 'paused') return 'paused';
  return '';
}

function statusLine(key, match) {
  if (key === 'title') return 'Title screen. Press Enter or click to kick off.';
  if (key === 'halftime') return `Half time. ${TEAMS[0].name} ${match.score[0]}, ${TEAMS[1].name} ${match.score[1]}.`;
  if (key === 'fulltime') return `Full time. ${TEAMS[0].name} ${match.score[0]}, ${TEAMS[1].name} ${match.score[1]}. Press Enter for a rematch.`;
  if (key === 'paused') return 'Paused. Press Escape or P to resume.';
  if (match.phase === 'celebrate' && match.banner !== null) return `Goal! ${match.banner.sub}`;
  return `Playing. ${TEAMS[match.controlledId?.startsWith('0') ? 0 : 1]?.name ?? ''}`;
}

function teamBadge(team) {
  const colours = TEAMS[team].colours;
  return `<span class="badge" style="background: linear-gradient(160deg, ${colours.shirt}, ${colours.shirtDark});">${TEAMS[team].short}</span>`;
}

function teamCard(team) {
  return `<div class="teamcard">${teamBadge(team)}<span class="who"><b>${TEAMS[team].name}</b><span>${TEAMS[team].city} · 4-4-2</span></span></div>`;
}

function titleMarkup() {
  const lines = CONTROL_LINES.map(([key, label]) => `<div class="line"><kbd>${key}</kbd><span>${label}</span></div>`).join('');
  return `<div class="panel title-panel">
    <div class="kicker">Original arcade football · two halves · one pitch</div>
    <h1>NINETY</h1>
    <p class="tagline">A small soccer epic</p>
    <div class="teams">
      ${teamCard(0)}
      <span class="vs">VS</span>
      ${teamCard(1)}
    </div>
    <div class="controls-grid">${lines}</div>
    <div class="cta">Press Enter or click to kick off</div>
    <div class="foot">Keyboard + mouse · touch supported · 2 × 90 in-game seconds</div>
  </div>`;
}

function halftimeMarkup(match) {
  return `<div class="panel">
    <div class="kicker">The referee's whistle</div>
    <h1 class="small">HALF TIME</h1>
    <div class="finalscore">
      <span class="ftteam" style="color:${TEAMS[0].colours.ui}">${TEAMS[0].short}</span>
      <span class="ftnum">${match.score[0]}</span>
      <span class="dash">—</span>
      <span class="ftnum">${match.score[1]}</span>
      <span class="ftteam" style="color:${TEAMS[1].colours.ui}">${TEAMS[1].short}</span>
    </div>
    <p class="winner">Second half kicks off in a moment</p>
    <div class="hintline">Build the move: pass, overlap, then shoot</div>
  </div>`;
}

function fulltimeMarkup(match) {
  const [homePossession, awayPossession] = possessionPercent(match);
  const stats = [
    [`${homePossession}%`, 'Possession', `${awayPossession}%`],
    [match.stats[0].shots, 'Shots', match.stats[1].shots],
    [match.stats[0].onTarget, 'On target', match.stats[1].onTarget],
    [match.stats[0].saves, 'Saves', match.stats[1].saves],
  ];
  const rows = stats.map(([left, label, right]) => `<tr><td>${left}</td><td class="label">${label}</td><td>${right}</td></tr>`).join('');
  const homeWin = match.score[0] > match.score[1];
  const awayWin = match.score[1] > match.score[0];
  const verdict = homeWin
    ? `${TEAMS[0].name} take the points`
    : awayWin
      ? `${TEAMS[1].name} take the points`
      : 'Honours even — a point apiece';
  const verdictColour = homeWin ? TEAMS[0].colours.ui : awayWin ? TEAMS[1].colours.ui : '#ffd45e';
  return `<div class="panel">
    <div class="kicker">Full time · ${TEAMS[0].city} vs ${TEAMS[1].city}</div>
    <h1 class="small">FULL TIME</h1>
    <div class="finalscore">
      <span class="ftteam" style="color:${TEAMS[0].colours.ui}">${TEAMS[0].short}</span>
      <span class="ftnum">${match.score[0]}</span>
      <span class="dash">—</span>
      <span class="ftnum">${match.score[1]}</span>
      <span class="ftteam" style="color:${TEAMS[1].colours.ui}">${TEAMS[1].short}</span>
    </div>
    <p class="winner" style="color:${verdictColour}">${verdict}</p>
    <table class="stats">${rows}</table>
    <button class="rematch" data-action="rematch">Rematch</button>
    <div class="hintline">or press Enter for a fresh match</div>
  </div>`;
}

function pausedMarkup() {
  return `<div class="panel">
    <div class="kicker">Take a breath</div>
    <h1 class="small">PAUSED</h1>
    <div class="controls-grid">
      ${CONTROL_LINES.map(([key, label]) => `<div class="line"><kbd>${key}</kbd><span>${label}</span></div>`).join('')}
    </div>
    <div class="cta">Press Esc or P to resume</div>
  </div>`;
}

function overlayMarkup(key, match) {
  if (key === 'title') return titleMarkup();
  if (key === 'halftime') return halftimeMarkup(match);
  if (key === 'fulltime') return fulltimeMarkup(match);
  return pausedMarkup();
}