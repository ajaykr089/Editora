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
  if (goal.end - goal.first === count && goal.end <= track.count && covers(goal, wanted)) return goal;
  const first = hold(track.at(from - spare * (1 - lean)), 0, track.count - count);
  return first === goal.first && goal.end - first === count ? goal : { first, end: first + count };
}

/**
 * One step from what is drawn to `goal`, at most `most` new items, but always all that the screen needs. The window grows
 * to the goal's number of items and then keeps it, so each new item takes the views of one that left.
 */
export function stepTo(drawn: Span, goal: Span, needed: Span, most: number, backwards: boolean): Span {
  const count = goal.end - goal.first;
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
