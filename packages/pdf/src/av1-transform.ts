/**
 * The inverse transforms of AV1: cosine, sine, identity and Walsh-Hadamard, 4 to 64 long.
 *
 * Each step of a transform is done for all rows (or columns) before the next step, so that the steps themselves can be
 * written down once, as a list, and still run fast.
 */

/** 4096 × cos(angle × pi / 128). */
const COSINES = [
  4096, 4095, 4091, 4085, 4076, 4065, 4052, 4036, 4017, 3996, 3973, 3948, 3920, 3889, 3857, 3822, 3784, 3745, 3703, 3659, 3612, 3564,
  3513, 3461, 3406, 3349, 3290, 3229, 3166, 3102, 3035, 2967, 2896, 2824, 2751, 2675, 2598, 2520, 2440, 2359, 2276, 2191, 2106, 2019,
  1931, 1842, 1751, 1660, 1567, 1474, 1380, 1285, 1189, 1092, 995, 897, 799, 700, 601, 501, 401, 301, 201, 101, 0,
];

function cosine(angle: number): number {
  const turn = angle & 255;
  if (turn <= 64) return COSINES[turn];
  if (turn <= 128) return -COSINES[128 - turn];
  return turn <= 192 ? -COSINES[turn - 128] : COSINES[256 - turn];
}

const reversed = (bits: number, value: number): number => {
  let out = 0;
  for (let bit = 0; bit < bits; bit += 1) out |= ((value >> bit) & 1) << (bits - 1 - bit);
  return out;
};

/** Steps of five numbers: the kind, two places, and for a rotation its cosine and sine. */
interface Steps {
  order: number[];
  list: Int16Array;
  /** Where each result comes from, negative (less one) when its sign changes; without it, results are in order. */
  result?: number[];
}

const ROTATE = 0;
const SWAP = 1;
const SUM = 2;

class Writer {
  readonly out: number[] = [];
  /** Rotate two places by an angle; `swap` puts each result in the other's place. */
  turn(a: number, b: number, angle: number, swap = true): void {
    this.out.push(swap ? SWAP : ROTATE, a, b, cosine(angle), cosine(angle - 64));
  }
  /** The sum and the difference of two places; `flip` the other way round. */
  sum(a: number, b: number, flip: number | boolean = false): void {
    if (flip) this.out.push(SUM, b, a, 0, 0);
    else this.out.push(SUM, a, b, 0, 0);
  }
}

const each = (count: number, run: (index: number) => void) => {
  for (let index = 0; index < count; index += 1) run(index);
};

function cosineSteps(n: number): Steps {
  const w = new Writer();
  const at = (size: number) => n >= size;
  if (at(6)) each(16, (i) => w.turn(32 + i, 63 - i, 63 - 4 * reversed(4, i), false));
  if (at(5)) each(8, (i) => w.turn(16 + i, 31 - i, 6 + (reversed(3, 7 - i) << 3), false));
  if (at(6)) each(16, (i) => w.sum(32 + i * 2, 33 + i * 2, i & 1));
  if (at(4)) each(4, (i) => w.turn(8 + i, 15 - i, 12 + (reversed(2, 3 - i) << 4), false));
  if (at(5)) each(8, (i) => w.sum(16 + 2 * i, 17 + 2 * i, i & 1));
  if (at(6)) each(4, (i) => each(2, (j) => w.turn(62 - i * 4 - j, 33 + i * 4 + j, 60 - 16 * reversed(2, i) + 64 * j)));
  if (at(3)) each(2, (i) => w.turn(4 + i, 7 - i, 56 - 32 * i, false));
  if (at(4)) each(4, (i) => w.sum(8 + 2 * i, 9 + 2 * i, i & 1));
  if (at(5)) each(2, (i) => each(2, (j) => w.turn(30 - 4 * i - j, 17 + 4 * i + j, 24 + (j << 6) + ((1 - i) << 5))));
  if (at(6)) each(8, (i) => each(2, (j) => w.sum(32 + i * 4 + j, 35 + i * 4 - j, i & 1)));
  each(2, (i) => w.turn(2 * i, 2 * i + 1, 32 + 16 * i, !i));
  if (at(3)) each(2, (i) => w.sum(4 + 2 * i, 5 + 2 * i, i));
  if (at(4)) each(2, (i) => w.turn(14 - i, 9 + i, 48 + 64 * i));
  if (at(5)) each(4, (i) => each(2, (j) => w.sum(16 + 4 * i + j, 19 + 4 * i - j, i & 1)));
  if (at(6)) each(2, (i) => each(4, (j) => w.turn(61 - i * 8 - j, 34 + i * 8 + j, 56 - i * 32 + (j >> 1) * 64)));
  each(2, (i) => w.sum(i, 3 - i));
  if (at(3)) w.turn(6, 5, 32);
  if (at(4)) each(2, (i) => each(2, (j) => w.sum(8 + 4 * i + j, 11 + 4 * i - j, i)));
  if (at(5)) each(4, (i) => w.turn(29 - i, 18 + i, 48 + (i >> 1) * 64));
  if (at(6)) each(4, (i) => each(4, (j) => w.sum(32 + 8 * i + j, 39 + 8 * i - j, i & 1)));
  if (at(3)) each(4, (i) => w.sum(i, 7 - i));
  if (at(4)) each(2, (i) => w.turn(13 - i, 10 + i, 32));
  if (at(5)) each(2, (i) => each(4, (j) => w.sum(16 + i * 8 + j, 23 + i * 8 - j, i)));
  if (at(6)) each(8, (i) => w.turn(59 - i, 36 + i, i < 4 ? 48 : 112));
  if (at(4)) each(8, (i) => w.sum(i, 15 - i));
  if (at(5)) each(4, (i) => w.turn(27 - i, 20 + i, 32));
  if (at(6))
    each(8, (i) => {
      w.sum(32 + i, 47 - i);
      w.sum(48 + i, 63 - i, true);
    });
  if (at(5)) each(16, (i) => w.sum(i, 31 - i));
  if (at(6)) each(8, (i) => w.turn(55 - i, 40 + i, 32));
  if (at(6)) each(32, (i) => w.sum(i, 63 - i));
  return { order: Array.from({ length: 1 << n }, (_, i) => reversed(n, i)), list: Int16Array.from(w.out) };
}

function sineSteps(n: number): Steps {
  const w = new Writer();
  const size = 1 << n;
  if (n === 3) {
    each(4, (i) => w.turn(2 * i, 2 * i + 1, 60 - 16 * i));
    each(4, (i) => w.sum(i, 4 + i));
    each(2, (i) => w.turn(4 + 3 * i, 5 + i, 48 - 32 * i));
    each(2, (i) => each(2, (j) => w.sum(4 * j + i, 2 + 4 * j + i)));
    each(2, (i) => w.turn(2 + 4 * i, 3 + 4 * i, 32));
  } else {
    each(8, (i) => w.turn(2 * i, 2 * i + 1, 62 - 8 * i));
    each(8, (i) => w.sum(i, 8 + i));
    each(2, (i) => {
      w.turn(8 + 2 * i, 9 + 2 * i, 56 - 32 * i);
      w.turn(13 + 2 * i, 12 + 2 * i, 8 + 32 * i);
    });
    each(4, (i) => each(2, (j) => w.sum(8 * j + i, 4 + 8 * j + i)));
    each(2, (i) => each(2, (j) => w.turn(4 + 8 * j + 3 * i, 5 + 8 * j + i, 48 - 32 * i)));
    each(2, (i) => each(4, (j) => w.sum(4 * j + i, 2 + 4 * j + i)));
    each(4, (i) => w.turn(2 + 4 * i, 3 + 4 * i, 32));
  }
  return {
    order: Array.from({ length: size }, (_, i) => (i & 1 ? i - 1 : size - i - 1)),
    list: Int16Array.from(w.out),
    result: Array.from({ length: size }, (_, i) => {
      const bit = (at: number) => (i >> at) & 1;
      const from = (((bit(0) ^ bit(1)) << 3) | ((bit(1) ^ bit(2)) << 2) | ((bit(2) ^ bit(3)) << 1) | bit(3)) >> (4 - n);
      return i & 1 ? -from - 1 : from;
    }),
  };
}

const made: (Steps | undefined)[] = [];

export const COSINE = 0;
export const SINE = 1;
export const IDENTITY = 2;
export const HADAMARD = 3;

const spare = new Int32Array(64 * 64);

/** Run a list of steps over `lanes` rows at once; `line` is how far apart the places are. */
function run(steps: Int16Array, data: Int32Array, line: number, lanes: number, least: number, most: number, deep: boolean): void {
  for (let step = 0; step < steps.length; step += 5) {
    const kind = steps[step];
    let a = steps[step + 1] * line;
    let b = steps[step + 2] * line;
    const end = a + lanes;
    if (kind === SUM) {
      for (; a < end; a += 1, b += 1) {
        const x = data[a];
        const y = data[b];
        const sum = x + y;
        const difference = x - y;
        data[a] = sum < least ? least : sum > most ? most : sum;
        data[b] = difference < least ? least : difference > most ? most : difference;
      }
      continue;
    }
    const cos = steps[step + 3];
    const sin = steps[step + 4];
    if (deep) {
      // With 12 bits the products no longer fit in 32.
      const [first, second] = kind === SWAP ? [b, a] : [a, b];
      for (let lane = 0; lane < lanes; lane += 1) {
        const x = data[a + lane];
        const y = data[b + lane];
        data[first + lane] = Math.floor((x * cos - y * sin + 2048) / 4096);
        data[second + lane] = Math.floor((x * sin + y * cos + 2048) / 4096);
      }
    } else if (kind === SWAP)
      for (; a < end; a += 1, b += 1) {
        const x = data[a];
        const y = data[b];
        data[b] = (x * cos - y * sin + 2048) >> 12;
        data[a] = (x * sin + y * cos + 2048) >> 12;
      }
    else
      for (; a < end; a += 1, b += 1) {
        const x = data[a];
        const y = data[b];
        data[a] = (x * cos - y * sin + 2048) >> 12;
        data[b] = (x * sin + y * cos + 2048) >> 12;
      }
  }
}

/**
 * Transform `lanes` rows at once. Place `p` of row `r` is `data[p * line + r]`; places from `filled` on are zero. `bits`
 * is the room that values in between have.
 */
export function transform(kind: number, n: number, data: Int32Array, line: number, lanes: number, filled: number, bits: number, deep: boolean, shift = 0): void {
  const size = 1 << n;
  if (kind === IDENTITY) {
    const end = Math.min(size, filled);
    for (let place = 0; place < end; place += 1)
      for (let at = place * line, stop = at + lanes; at < stop; at += 1) {
        const value = data[at];
        data[at] = n === 3 ? value * 2 : n === 5 ? value * 4 : Math.floor((value * (n === 2 ? 5793 : 11586) + 2048) / 4096);
      }
    return;
  }
  if (kind === HADAMARD) {
    for (let lane = 0; lane < lanes; lane += 1) {
      let a = data[lane] >> shift;
      let c = data[lane + line] >> shift;
      let d = data[lane + 2 * line] >> shift;
      let b = data[lane + 3 * line] >> shift;
      a += c;
      d -= b;
      const e = (a - d) >> 1;
      b = e - b;
      c = e - c;
      data[lane] = a - b;
      data[lane + line] = b;
      data[lane + 2 * line] = c;
      data[lane + 3 * line] = d + c;
    }
    return;
  }
  if (kind === SINE && n === 2) {
    for (let lane = 0; lane < lanes; lane += 1) {
      const a = data[lane];
      const b = data[lane + line];
      const c = data[lane + 2 * line];
      const d = data[lane + 3 * line];
      const first = 1321 * a + 3803 * c + 2482 * d;
      const second = 2482 * a - 1321 * c - 3803 * d;
      const third = 3344 * b;
      data[lane] = Math.floor((first + third + 2048) / 4096);
      data[lane + line] = Math.floor((second + third + 2048) / 4096);
      data[lane + 2 * line] = Math.floor((3344 * (a - c + d) + 2048) / 4096);
      data[lane + 3 * line] = Math.floor((first + second - third + 2048) / 4096);
    }
    return;
  }
  const steps = (made[kind * 8 + n] ??= kind === COSINE ? cosineSteps(n) : sineSteps(n));
  const most = 2 ** (bits - 1) - 1;
  for (let place = 0; place < Math.min(size, filled); place += 1) {
    const from = place * line;
    for (let lane = 0; lane < lanes; lane += 1) spare[from + lane] = data[from + lane];
  }
  for (let place = 0; place < size; place += 1) {
    const from = steps.order[place];
    const to = place * line;
    if (from >= filled) data.fill(0, to, to + lanes);
    else for (let lane = 0, source = from * line; lane < lanes; lane += 1) data[to + lane] = spare[source + lane];
  }
  run(steps.list, data, line, lanes, -most - 1, most, deep);
  if (!steps.result) return;
  for (let at = 0; at < size * line; at += 1) spare[at] = data[at];
  for (let place = 0; place < size; place += 1) {
    const from = steps.result[place];
    const to = place * line;
    if (from < 0) for (let lane = 0, source = (-from - 1) * line; lane < lanes; lane += 1) data[to + lane] = -spare[source + lane];
    else for (let lane = 0, source = from * line; lane < lanes; lane += 1) data[to + lane] = spare[source + lane];
  }
}
