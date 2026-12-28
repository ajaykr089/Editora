// Where rows and columns are, and which of them to draw. No React in here.

export interface Span {
  /** First index drawn. */
  first: number;
  /** One past the last index drawn. */
  end: number;
}

export interface Track {
  readonly count: number;
  /** The length of all items together. */
  readonly size: number;
  readonly even: boolean;
  /** Of items that change: the least length one has. */
  readonly least?: number;
  offset(index: number): number;
  itemSize(index: number): number;
  /** The item at a distance from the start, held to the first and the last one. */
  at(distance: number): number;
}

const hold = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Items of one size: rows. */
export function evenTrack(count: number, length: number): Track {
  if (!(length > 0) || !Number.isFinite(length)) throw new Error(`rowHeight must be a number above 0, not ${length}`);
  const items = Math.max(0, Math.floor(count) || 0);
  return {
    count: items,
    size: items * length,
    even: true,
    itemSize: () => length,
    offset: (index) => index * length,
    at: (distance) => hold(Math.floor(distance / length), 0, Math.max(0, items - 1)),
  };
}

/** Items that each have their own size: columns. */
export function mixedTrack(lengths: readonly number[]): Track {
  const starts = [0];
  lengths.forEach((length, index) => {
    if (!(length > 0) || !Number.isFinite(length)) throw new Error(`Column ${index} needs a width above 0, not ${length}`);
    starts.push(starts[index] + length);
  });
  const count = lengths.length;
  return {
    count,
    size: starts[count],
    even: false,
    itemSize: (index) => lengths[index],
    offset: (index) => starts[index],
    at(distance) {
      let low = 0;
      let high = Math.max(0, count - 1);
      while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (starts[middle] <= distance) low = middle;
        else high = middle - 1;
      }
      return low;
    },
  };
}

/** Rows of different heights, some of them not known before they are drawn. Changing one does not count all again. */
export class Heights {
  private readonly own: Float64Array;
  /** Sums of what items are longer than `base`, in the way of Fenwick. */
  private readonly sums: Float64Array;
  private more = 0;
  constructor(readonly count: number, readonly base: number, at: (index: number) => number) {
    if (!(base > 0) || !Number.isFinite(base)) throw new Error(`rowHeight must be a number above 0, not ${base}`);
    this.own = new Float64Array(count);
    this.sums = new Float64Array(count + 1);
    for (let index = 0; index < count; index++) {
      const extra = this.extra(at(index));
      this.own[index] = extra;
      this.sums[index + 1] += extra;
      this.more += extra;
      const up = index + 1 + ((index + 1) & -(index + 1));
      if (up <= count) this.sums[up] += this.sums[index + 1];
    }
  }
  private extra(length: number): number {
    return Number.isFinite(length) ? Math.max(0, length - this.base) : 0;
  }
  sizeOf(index: number): number {
    return this.base + this.own[index];
  }
  /** Whether it was another one. */
  set(index: number, length: number): boolean {
    const by = this.extra(length) - this.own[index];
    if (Math.abs(by) < 0.5) return false;
    this.own[index] += by;
    this.more += by;
    for (let at = index + 1; at <= this.count; at += at & -at) this.sums[at] += by;
    return true;
  }
  /** Where the items are now. Another object after each change, so that what is drawn follows. */
  track(): Track {
    const { count, base, sums } = this;
    return {
      count,
      size: count * base + this.more,
      even: false,
      least: base,
      itemSize: (index) => base + this.own[index],
      offset(index) {
        let sum = index * base;
        for (let at = Math.min(index, count); at > 0; at -= at & -at) sum += sums[at];
        return sum;
      },
      at(distance) {
        let index = 0;
        let left = distance;
        let step = 1;
        while (step * 2 <= count) step *= 2;
        for (; step > 0; step >>= 1) {
          const to = index + step;
          if (to > count) continue;
          const length = step * base + sums[to];
          if (length > left) continue;
          index = to;
          left -= length;
        }
        return hold(index, 0, Math.max(0, count - 1));
      },
    };
  }
}

/** Items in blocks of `many`. */
export function blockTrack(track: Track, many: number): Track {
  const count = Math.ceil(track.count / many);
  if (track.even) return evenTrack(count, track.itemSize(0) * many);
  const offset = (block: number) => track.offset(Math.min(track.count, block * many));
  return { count, size: track.size, even: false, least: track.least && track.least * many, offset, itemSize: (block) => offset(block + 1) - offset(block), at: (distance) => Math.floor(track.at(distance) / many) };
}

/** The items a stretch of the track touches. */
export function spanOf(track: Track, from: number, length: number): Span {
  if (!track.count || !(length > 0)) return { first: 0, end: 0 };
  const start = hold(from, 0, Math.max(0, track.size - 1));
  const stop = hold(from + length, start + 1, Math.max(start + 1, track.size));
  // An item that only begins where the stretch stops is not touched.
  const last = track.at(stop);
  return { first: track.at(start), end: track.offset(last) < stop ? last + 1 : last };
}

export const covers = (drawn: Span, needed: Span) => needed.first >= needed.end || (drawn.first <= needed.first && drawn.end >= needed.end);

/** The most items any stretch of this length can touch. */
export function mostIn(track: Track, length: number): number {
  // The last one may be a part of a block.
  if (track.least) return Math.min(track.count, Math.floor(length / track.least) + 2);
  let most = 0;
  let end = 0;
  for (let first = 0; first < track.count; first++) {
    // A stretch that begins at the very end of `first`.
    const reach = track.offset(first) + track.itemSize(first) + length;
    while (end < track.count && track.offset(end) < reach) end++;
    most = Math.max(most, end - first);
    if (track.even || end === track.count) break;
  }
  return Math.min(track.count, most);
}

/** From this speed on, in points per millisecond, nearly all spare items are ahead. */
const FAST = 2;

/**
 * Where a window of `count` items should be. `goal` itself while that still does: it is asked again when half of the
 * spare length ahead is used up.
 */
export function nextGoal(track: Track, goal: Span, from: number, length: number, count: number, speed: number, spare: number): Span {
  const lean = hold(speed / FAST, -1, 1) * 0.8;
  const margin = spare / 2;
  const wanted = spanOf(track, from - (lean < 0 ? margin : 0), length + (lean ? margin : 0));
  if ((track.least || goal.end - goal.first === count) && goal.end <= track.count && covers(goal, wanted)) return goal;
  if (track.least) {
    // Tall items: fewer of them fill the same reserve.
    const { first, end } = spanOf(track, from - spare * (1 - lean), length + spare * 2);
    return { first, end: Math.min(end, first + count) };
  }
  const first = hold(track.at(from - spare * (1 - lean)), 0, track.count - count);
  return first === goal.first && goal.end - first === count ? goal : { first, end: first + count };
}

/**
 * One step from what is drawn to `goal`, at most `most` new items, but always all that the screen needs. The window grows
 * to the goal's number of items and then keeps it, so each new item takes the views of one that left.
 */
export function stepTo(drawn: Span, goal: Span, needed: Span, most: number, backwards: boolean, count = goal.end - goal.first): Span {
  // Nothing drawn yet, or far from here: only the screen, the rest follows.
  if (drawn.end - drawn.first > count || !covers({ first: drawn.first - count, end: drawn.end + count }, needed) || drawn.end === drawn.first) return needed;
  let { first, end } = drawn;
  let left = most;
  const up = (to: number) => {
    first = to;
    end = Math.min(end, first + count);
  };
  const down = (to: number) => {
    end = to;
    first = Math.max(first, end - count);
  };
  if (needed.first < first) up(needed.first);
  if (needed.end > end) down(needed.end);
  const spend = (upwards: boolean) => {
    const by = Math.min(left, upwards ? first - goal.first : goal.end - end);
    if (by <= 0) return;
    left -= by;
    if (upwards) up(first - by);
    else down(end + by);
  };
  spend(backwards);
  spend(!backwards);
  return first === drawn.first && end === drawn.end ? drawn : { first, end };
}
