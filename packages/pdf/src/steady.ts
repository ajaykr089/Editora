/**
 * Sines, powers and the like that are the same everywhere. The language leaves the last digit of its own to whoever runs
 * it, and a browser may even change it on the way, once it has seen a function often enough to speed it up. Sums,
 * products, quotients and square roots are exact by rule, so everything here is made of those.
 */

const { round, sqrt, abs } = Math;
/** ln 2 and π/2 in two parts each: the first with few digits, so that a multiple of it is exact. */
const [LN2, LN2_REST] = [0.6931471803691238, 1.9082149292705877e-10];
const [QUARTER, QUARTER_REST] = [1.5707963267341256, 6.077100506506192e-11];

/** Two to a whole power. */
function two(power: number): number {
  let out = 1;
  let part = power < 0 ? 0.5 : 2;
  for (let left = Math.min(1100, abs(power)); left; left >>= 1, part *= part) if (left & 1) out *= part;
  return out;
}

export function exp(value: number): number {
  if (!(abs(value) < 745)) return value > 0 ? Infinity : value < 0 ? 0 : NaN;
  const power = round(value / LN2);
  const rest = value - power * LN2 - power * LN2_REST;
  let out = 1;
  for (let part = 14; part; part -= 1) out = 1 + (out * rest) / part;
  return out * two(power);
}

/** The logarithm of something above zero. */
function log(value: number): number {
  let power = 0;
  for (; value > 2 ** 32; value /= 2 ** 32) power += 32;
  for (; value < 1 / 2 ** 32; value *= 2 ** 32) power -= 32;
  for (; value > 1.5; value /= 2) power += 1;
  for (; value < 0.75; value *= 2) power -= 1;
  const part = (value - 1) / (value + 1);
  const square = part * part;
  let sum = 0;
  for (let odd = 25; odd > 0; odd -= 2) sum = sum * square + 1 / odd;
  return 2 * part * sum + power * LN2_REST + power * LN2;
}

/** A power of something that is not below zero. */
export function pow(base: number, power: number): number {
  if (power === 0 || base === 1) return 1;
  if (!(base > 0)) return power > 0 ? 0 : Infinity;
  if (power === 1) return base;
  return base < Infinity ? exp(power * log(base)) : power > 0 ? Infinity : 0;
}

/** Sine and cosine of an angle at once. */
function circle(angle: number): [number, number] {
  if (!(abs(angle) < 1e15)) return [0, 1];
  const turns = round(angle / (QUARTER + QUARTER_REST));
  const rest = angle - turns * QUARTER - turns * QUARTER_REST;
  const square = rest * rest;
  let [sine, cosine] = [1, 1];
  for (let part = 18; part; part -= 2) {
    sine = 1 - (sine * square) / (part * (part + 1));
    cosine = 1 - (cosine * square) / (part * (part - 1));
  }
  sine *= rest;
  const quarter = ((turns % 4) + 4) % 4;
  return quarter === 0 ? [sine, cosine] : quarter === 1 ? [cosine, -sine] : quarter === 2 ? [-sine, -cosine] : [-cosine, sine];
}
export const sin = (angle: number): number => circle(angle)[0];
export const cos = (angle: number): number => circle(angle)[1];
export const tan = (angle: number): number => {
  const [sine, cosine] = circle(angle);
  return sine / cosine;
};

/** The angle of a direction. */
export function atan2(y: number, x: number): number {
  const [up, along] = [abs(y), abs(x)];
  if (!(up || along)) return x < 0 || Object.is(x, -0) ? Math.PI : 0;
  // Halved twice, so that few terms are enough.
  let part = up > along ? along / up : up / along;
  part /= 1 + sqrt(1 + part * part);
  part /= 1 + sqrt(1 + part * part);
  const square = part * part;
  let sum = 0;
  for (let odd = 23; odd > 0; odd -= 2) sum = 1 / odd - sum * square;
  let angle = 4 * part * sum;
  if (up > along) angle = Math.PI / 2 - angle;
  if (x < 0) angle = Math.PI - angle;
  return y < 0 ? -angle : angle;
}

export const hypot = (x: number, y: number): number => sqrt(x * x + y * y);
