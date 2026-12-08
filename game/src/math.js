// Small scalar and 2D helpers. Everything else in the game uses plain x/y numbers and these
// functions, so movement, aiming and physics read as arithmetic rather than vector classes.

export const TAU = Math.PI * 2;

export const clamp = (value, min, max) => (value < min ? min : value > max ? max : value);

export const lerp = (a, b, t) => a + (b - a) * t;

/** Frame-rate independent smoothing: the fraction of the way to `target` in `dt` seconds. */
export const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));

/** Move a value toward a target by at most `step` (never overshoots). */
export function approach(value, target, step) {
  if (value < target) return Math.min(value + step, target);
  return Math.max(value - step, target);
}

export const distance = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

export function normalize(x, y) {
  const length = Math.hypot(x, y);
  return length > 1e-6 ? { x: x / length, y: y / length, length } : { x: 0, y: 0, length: 0 };
}

export const angleOf = (x, y) => Math.atan2(y, x);

/** Signed shortest turn from angle `from` to angle `to`, in (-PI, PI]. */
export function angleDelta(from, to) {
  let delta = (to - from) % TAU;
  if (delta > Math.PI) delta -= TAU;
  if (delta < -Math.PI) delta += TAU;
  return delta;
}

/** Smoothly rotate an angle toward another, at most `rate` radians per second. */
export function turnToward(from, to, rate, dt) {
  const delta = angleDelta(from, to);
  const step = rate * dt;
  if (Math.abs(delta) <= step) return to;
  return from + Math.sign(delta) * step;
}

/** The point on the segment nearest to (px, py), used for lane and interception checks. */
export function nearestOnSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lengthSq = abx * abx + aby * aby;
  const t = lengthSq === 0 ? 0 : clamp(((px - ax) * abx + (py - ay) * aby) / lengthSq, 0, 1);
  return { x: ax + abx * t, y: ay + aby * t, t };
}

/** Signed shortest distance from a point to a line through (ax, ay) along direction (dx, dy). */
export function sideDistance(px, py, ax, ay, dx, dy) {
  return (px - ax) * -dy + (py - ay) * dx;
}

/** Whether a shot from a to b would pass through the goal mouth at goalX. */
export function crossesGoalMouth(ax, ay, bx, by, goalX, mouthY, halfWidth) {
  if (Math.abs(bx - ax) < 1e-6) return false;
  const t = (goalX - ax) / (bx - ax);
  if (t < 0 || t > 1) return false;
  const y = ay + (by - ay) * t;
  return Math.abs(y - mouthY) < halfWidth;
}

export const formatClock = (seconds) => {
  const whole = Math.max(0, Math.min(5999, Math.floor(seconds)));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};