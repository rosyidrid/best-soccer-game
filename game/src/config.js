// One place for every tuning number, colour and world measurement. The pitch is modelled in
// metres (105 x 68, like a real full-size ground) and painted at FIELD.scale pixels per metre;
// nothing else in the game hard-codes a size, speed or colour.

/** The fixed internal canvas. The page scales it to fit the window; shots are taken at this size. */
export const VIEW = Object.freeze({ width: 1280, height: 720 });

/** Where the pitch rectangle sits on the canvas. 105 m across, 68 m down. */
const PITCH_SCALE = 8.914;
export const FIELD = Object.freeze({
  x: 172,
  y: 82,
  width: 105 * PITCH_SCALE,
  height: 68 * PITCH_SCALE,
  scale: PITCH_SCALE,
});

/** The real markings, in metres. The renderer converts each one through FIELD.scale. */
export const PITCH = Object.freeze({
  length: 105,
  width: 68,
  halfway: 52.5,
  centreY: 34,
  centreCircle: 9.15,
  penaltyDepth: 16.5,
  penaltyWidth: 40.32,
  goalAreaDepth: 5.5,
  goalAreaWidth: 18.32,
  penaltySpot: 11,
  cornerArc: 1,
});

/** A goal is a mouth across the goal line, a net behind it, and a crossbar above it. */
export const GOAL = Object.freeze({
  width: 7.32,
  halfWidth: 3.66,
  height: 2.44,
  depth: 2.4,
  postRadius: 0.14,
});

/** Ball physics: a rolling ball on grass, with lift and curve for driven shots. */
export const BALL = Object.freeze({
  radius: 0.55,
  rollFriction: 1.05,
  airDrag: 0.22,
  bounce: 0.66,
  groundBounce: 0.52,
  gravity: 22,
  curveForce: 7.5,
  controlRadius: 2.1,
  controlHeight: 1.6,
  dribbleGap: 0.5,
  trailLength: 26,
  maxSpeed: 38,
});

/** Player movement, stamina, tackling and kicking. */
export const PLAYER = Object.freeze({
  radius: 1.82,
  walkSpeed: 7.0,
  sprintSpeed: 11.7,
  acceleration: 38,
  turnRate: 13,
  staminaDrain: 0.235,
  staminaRecover: 0.185,
  slideSpeed: 15.5,
  slideTime: 0.42,
  slideCooldown: 1.15,
  slideCost: 0.22,
  slideRecover: 0.36,
  kickCooldown: 0.34,
  tackleRange: 2.85,
  tackleCooldown: 1.3,
  tackleChance: 2.1,
  keeperReach: 2.35,
});

/** Match flow. A half is 90 in-game seconds played out over 48 real seconds. */
export const MATCH = Object.freeze({
  halfSeconds: 90,
  halfRealSeconds: 48,
  kickoffDelay: 1.7,
  celebrateSeconds: 4.0,
  halftimeSeconds: 3.6,
  slowmoSeconds: 0.75,
  slowmoScale: 0.32,
  maxFrame: 0.05,
});
export const CLOCK_RATE = MATCH.halfSeconds / MATCH.halfRealSeconds;

/** Every colour the renderer and page share. */
export const COLORS = Object.freeze({
  night: '#050b10',
  standDeep: '#08131b',
  standTier: '#0d1c26',
  standLip: '#152b38',
  grassA: '#2f8a47',
  grassB: '#2a7e41',
  grassEdge: '#1d5b30',
  grassLight: '#59b36a',
  line: 'rgba(244, 249, 240, 0.9)',
  lineShadow: 'rgba(4, 22, 10, 0.35)',
  net: 'rgba(240, 248, 245, 0.42)',
  post: '#f7fbf7',
  ball: '#f6f5ec',
  ballMark: '#20262c',
  gold: '#ffd45e',
  white: '#ffffff',
  ink: '#0a141a',
  home: '#e0273f',
  away: '#2f5bff',
});

/** Kit and crowd colours per team, indexed by team number (see teams.js for names). */
export const TEAM_COLORS = Object.freeze([
  {
    shirt: '#e0273f',
    shirtDark: '#9a1024',
    shirtLight: '#ff5a70',
    trim: '#ffe9d6',
    shorts: '#151b26',
    socks: '#c81f36',
    number: '#ffe9d6',
    gk: '#d8f24a',
    gkDark: '#93ab20',
    gkTrim: '#f4ffd2',
    ui: '#ff6b7d',
  },
  {
    shirt: '#2f5bff',
    shirtDark: '#13268f',
    shirtLight: '#7e99ff',
    trim: '#eaf0ff',
    shorts: '#eff3ff',
    socks: '#2f5bff',
    number: '#eaf0ff',
    gk: '#ff9d3d',
    gkDark: '#b25f0d',
    gkTrim: '#ffe8cf',
    ui: '#8ea4ff',
  },
]);
