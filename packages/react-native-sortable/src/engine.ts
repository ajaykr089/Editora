import { AccessibilityInfo, Animated, Easing, I18nManager, Platform, type ScrollView, type View } from 'react-native';
import { edge, hasRows, inside, nearest, nearestWrapped, place, type Frame, type Point, type Shape, type Size } from './geometry';
import { fill, LABELS, type SortableLabels } from './labels';

export interface SortablePlace {
  /** The `id` of the list. */
  list: string;
  index: number;
}
export interface SortablePiece<T = any> {
  item: T;
  key: string;
  from: SortablePlace;
}
/** `item`, `key` and `from` are of the one under the finger. */
export interface SortableMove<T = any> extends SortablePiece<T> {
  /** Where it goes, or the first of several. */
  to: SortablePlace;
  /** All that is moved, in its order: several if a selected one was dragged. */
  items: SortablePiece<T>[];
}
/** `false`, or a promise that gives it or rejects, puts everything back. */
export type Answer = void | boolean | Promise<unknown>;

export interface ListProps<T> {
  data: readonly T[];
  keyExtractor: (item: T, index: number) => string;
  onChange?: (items: T[], move: SortableMove<T>) => Answer;
  canDrag?: (item: T) => boolean;
  /** It stays at its place, whatever is moved around it. At the end of the list it stays the last one. */
  isFixed?: (item: T) => boolean;
  canDrop?: (move: SortableMove<any>) => boolean;
  getLabel?: (item: T) => string;
  title?: string;
  /** Keys of the items that are selected. Dragging one of them brings the others, also those in other lists of the group. */
  selected?: readonly string[] | ReadonlySet<string>;
}
export interface GroupProps {
  /** `lists` has the new items of each list that changed, by its `id`. */
  onMove?: (move: SortableMove, lists: Record<string, any[]>) => Answer;
  onDragStart?: (item: any, from: SortablePlace) => void;
  /** Each time it would land somewhere else: the moment for a light tap of the phone. `null` over a drop area. */
  onDragMove?: (to: SortablePlace | null) => void;
  /** After it was let go: with the move, or `null` if it is where it was, was refused at once, or was dropped on an area. */
  onDragEnd?: (move: SortableMove | null) => void;
  labels?: Partial<SortableLabels>;
}

type Listener = () => void;
class Store {
  private listeners = new Set<Listener>();
  version = 0;
  subscribe = (listener: Listener): Listener => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  bump = (): void => {
    this.version += 1;
    this.listeners.forEach((listener) => listener());
  };
  getVersion = (): number => this.version;
}

/** Remembers the last answer for as long as nothing it was made from has changed. */
const once = <R>() => {
  let from: readonly unknown[] = [];
  let answer: R;
  return (now: readonly unknown[], make: () => R): R => {
    if (now.length !== from.length || now.some((one, index) => one !== from[index])) {
      answer = make();
      from = now;
    }
    return answer;
  };
};

type Keys = ReadonlySet<string>;
const NONE: Keys = new Set();
const ZERO: Point = { x: 0, y: 0 };
/** So many sizes tell what the others are like. */
const ENOUGH = 40;
interface Shift {
  value: Animated.ValueXY;
  to: Point;
}

/** Between two ends. One that is beyond them already, by an inset or a pull, is not brought back with a jump. */
const within = (wanted: number, now: number, least: number, most: number): number => Math.min(Math.max(most, now), Math.max(Math.min(least, now), wanted));

/** What the engine knows of one list. Its component keeps it up to date. */
export class ListModel<T = any> extends Store {
  props!: ListProps<T>;
  shape: Shape = { horizontal: false, columns: 1, gap: 0, cell: 0 };
  scrollView: ScrollView | null = null;
  /** What counts as over this list, when that is more than the list itself. */
  area: View | null = null;
  /** The raw offset, from the left also in right-to-left layouts. */
  scroll = 0;
  /** False until it is known where a list that starts at its other end is. */
  scrollKnown = true;
  viewport: Size = { width: 0, height: 0 };
  content: Size = { width: 0, height: 0 };
  body: Frame = { x: 0, y: 0, width: 0, height: 0 };
  /** Room at the end for something that is held over the list. */
  extra = 0;
  frame: Frame | null = null;
  areaFrame: Frame | null = null;
  private sizes = new Map<string, Size>();
  private revision = 0;
  private placed = once<Point[]>();
  private otherSizes = once<Size[]>();
  private chosen = once<Keys>();
  private sum: Size = { width: 0, height: 0 };
  /** What is taken for the size of one that was not on the screen yet. */
  private guess: Size = { width: 100, height: 50 };
  /** Told when sizes are others than before. */
  onSizes: (() => void) | null = null;
  /** Differs from `drawnTurn` when rows have to be drawn where they belong, however often that came up since. */
  turn = 0;
  drawnTurn = 0;
  private shifts = new Map<string, Shift>();
  private aims: Map<string, Point> | null = null;
  private pending: { base: readonly T[]; items: readonly T[] } | null = null;
  private known: { items: readonly T[]; keys: string[] } | null = null;

  constructor(readonly id: string, readonly isRTL = I18nManager.isRTL) {
    super();
  }

  /** The data, or what the user made of it until new data comes. */
  get items(): readonly T[] {
    const { pending } = this;
    const { data } = this.props;
    if (!pending) return data;
    // `data={all.filter(…)}` is another array each time, but not other data.
    if (pending.base !== data && pending.base.length === data.length && pending.base.every((item, index) => item === data[index])) pending.base = data;
    if (pending.base === data) return pending.items;
    // For good: an undo may bring back the very data it was made from.
    this.pending = null;
    return data;
  }
  get keys(): string[] {
    const { items } = this;
    if (this.known?.items !== items) this.known = { items, keys: items.map(this.props.keyExtractor) };
    return this.known!.keys;
  }
  /** Shows other items until the data changes. Gives a way back. */
  expect(items: readonly T[]): () => void {
    const own = (this.pending = { base: this.props.data, items });
    return () => {
      if (this.pending !== own) return;
      this.pending = null;
      this.bump();
    };
  }

  /** Gives whether it is another size than before. */
  setSize(key: string, size: Size): boolean {
    const old = this.sizes.get(key);
    if (old && Math.abs(old.width - size.width) < 0.1 && Math.abs(old.height - size.height) < 0.1) return false;
    this.revision += 1;
    this.sum = { width: this.sum.width + size.width - (old?.width ?? 0), height: this.sum.height + size.height - (old?.height ?? 0) };
    this.sizes.set(key, size);
    this.onSizes?.();
    return true;
  }
  /** Forgets the sizes of what is long gone. */
  prune(): void {
    if (this.sizes.size < 2 * this.keys.length + 100) return;
    const left = new Set(this.keys);
    Array.from(this.sizes).forEach(([key, { width, height }]) => {
      if (left.has(key)) return;
      this.sizes.delete(key);
      this.sum = { width: this.sum.width - width, height: this.sum.height - height };
    });
    this.revision += 1;
  }
  /** One that was not on the screen yet is taken to be like the others. */
  size(key: string): Size {
    return this.sizes.get(key) ?? this.guess;
  }
  /**
   * Only when the list is drawn, or places would not be those of what is on the screen. And not for ever, or what is above
   * would grow and shrink while one scrolls.
   */
  learn(): void {
    const count = this.sizes.size;
    if (!count || this.learned >= ENOUGH || this.learned === count) return;
    this.learned = count;
    this.guess = { width: this.sum.width / count, height: this.sum.height / count };
    this.revision += 1;
  }
  private learned = 0;
  /** What sizes and places depend on, to work them out only once. */
  private get state(): readonly unknown[] {
    const { horizontal, columns, gap, cell, wrap } = this.shape;
    return [this.keys, this.revision, horizontal, columns, gap, cell, wrap];
  }
  places(): Point[] {
    return this.placed(this.state, () => place(this.keys.map((key) => this.size(key)), this.shape));
  }
  /** The sizes of all but some. */
  others(without: Keys): Size[] {
    return this.otherSizes([...this.state, without], () => this.keys.filter((key) => !without.has(key)).map((key) => this.size(key)));
  }
  /** Whether it can be moved at all. */
  mayMove(item: T): boolean {
    return this.props.canDrag?.(item) !== false && !this.props.isFixed?.(item);
  }
  /** The same order with everything that is fixed where it is now. */
  pin(order: readonly string[]): string[] {
    const { isFixed } = this.props;
    const { items, keys } = this;
    const fixed = isFixed ? keys.flatMap((key, index) => (isFixed(items[index]) ? [{ key, index }] : [])) : [];
    if (!fixed.length) return [...order];
    const all = new Set(fixed.map(({ key }) => key));
    const next = order.filter((key) => !all.has(key));
    // Those that end the list still do when it gets longer or shorter.
    let end = fixed.length;
    while (end && fixed[end - 1].index === keys.length - (fixed.length - end) - 1) end -= 1;
    const last = fixed.slice(end).map(({ key }) => key);
    fixed.slice(0, end).forEach(({ key, index }) => next.splice(Math.min(index, next.length), 0, key));
    return [...next, ...last];
  }
  isSelected(key: string): boolean {
    const { selected } = this.props;
    if (!selected) return false;
    return 'has' in selected ? selected.has(key) : this.chosen([selected], () => new Set(selected)).has(key);
  }

  /** From the side where reading starts. */
  get offset(): number {
    const { horizontal } = this.shape;
    if (!horizontal || !this.isRTL) return this.scroll;
    return Math.max(0, this.content.width - this.viewport.width) - this.scroll;
  }
  /** Scrolls by so much from where reading starts, as far as it goes. Gives whether it moved. */
  scrollBy(distance: number): boolean {
    const { horizontal } = this.shape;
    const most = Math.max(0, horizontal ? this.content.width - this.viewport.width : this.content.height - this.viewport.height);
    const next = within(this.scroll + (horizontal && this.isRTL ? -distance : distance), this.scroll, 0, most);
    if (Math.abs(next - this.scroll) < 0.5) return false;
    this.scroll = next;
    this.scrollView?.scrollTo(horizontal ? { x: next, animated: false } : { y: next, animated: false });
    return true;
  }

  /** A place in the list as one in the group, and the other way round. */
  private corner(frame: Frame): Point {
    const { horizontal } = this.shape;
    const side = this.isRTL ? this.content.width - this.body.x - this.body.width : this.body.x;
    return { x: (horizontal ? side - this.offset : this.body.x), y: frame.y + this.body.y - (horizontal ? 0 : this.scroll) };
  }
  outward({ x, y }: Point, size: Size, frame: Frame): Point {
    const corner = this.corner(frame);
    return { x: this.isRTL ? frame.x + frame.width - corner.x - x - size.width : frame.x + corner.x + x, y: corner.y + y };
  }
  inward({ x, y }: Point, size: Size, frame: Frame): Point {
    const corner = this.corner(frame);
    return { x: this.isRTL ? frame.x + frame.width - corner.x - x - size.width : x - frame.x - corner.x, y: y - corner.y };
  }

  shift(key: string): Animated.ValueXY {
    let shift = this.shifts.get(key);
    if (!shift) {
      const to = this.aims?.get(key) ?? ZERO;
      this.shifts.set(key, (shift = { value: new Animated.ValueXY(to), to }));
    }
    return shift.value;
  }
  /** Moves everything to where it would be in this order. `null` moves it back. Gives where `held` would be. */
  arrange(order: readonly string[] | null, duration: number, held?: string, sizes?: ReadonlyMap<string, Size>): Point {
    const { keys } = this;
    const aims = new Map<string, Point>();
    let slot = ZERO;
    if (order) {
      const before = new Map<string, Point>();
      this.places().forEach((point, index) => before.set(keys[index], point));
      place(order.map((key) => sizes?.get(key) ?? this.size(key)), this.shape).forEach((point, index) => {
        const key = order[index];
        if (key === held) slot = point;
        const from = before.get(key);
        if (from) aims.set(key, { x: (point.x - from.x) * (this.isRTL ? -1 : 1), y: point.y - from.y });
      });
    }
    this.aims = order ? aims : null;
    this.shifts.forEach((shift, key) => {
      const to = aims.get(key) ?? ZERO;
      if (to.x === shift.to.x && to.y === shift.to.y) return;
      shift.to = to;
      if (duration) Animated.timing(shift.value, { toValue: to, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
      else shift.value.setValue(to);
    });
    return slot;
  }
  /**
   * Everything back, together with the new order. Setting the values to 0 would be drawn on its own, before the new order: a
   * flash of the old one. So there are new values, and a new `turn`, by which React sees that it has to draw them: it does not
   * know how far the old ones had moved a row.
   */
  settle(): void {
    this.shifts.forEach(({ value }) => value.stopAnimation());
    this.shifts = new Map();
    this.turn = this.drawnTurn + 1;
    this.aims = null;
    this.extra = 0;
  }
}

export interface AreaModel {
  /** In what a board scrolls. */
  within: boolean;
  view: View | null;
  frame: Frame | null;
  onDrop: (item: any, from: SortablePlace, items: SortablePiece[]) => void;
  accepts?: (item: any, from: SortablePlace) => boolean;
  setOver: (over: boolean) => void;
}

/** What scrolls the lists of a board sideways: the list of its columns. */
export interface BoardModel {
  list: ListModel;
  start: number;
  frame: Frame | null;
}

/** The page around a group, when that scrolls. */
export class PageModel extends Store {
  scrollView: ScrollView | null = null;
  scroll = 0;
  viewport = 0;
  content = 0;
  start = 0;
  frame: Frame | null = null;
  locked = false;
  /** Tells the lists in it what is seen now: it was scrolled, or something has another size. */
  readonly seen = new Store();
  lock(locked: boolean): void {
    if (this.locked === locked) return;
    this.locked = locked;
    this.bump();
  }
}

export interface Touch extends Point {
  id: string | number;
}
interface Pending {
  model: ListModel;
  key: string;
  start: Touch;
  timer?: number;
  handle: boolean;
}
type Target = { model: ListModel; index: number; slot: Point } | { area: AreaModel };
interface Active {
  model: ListModel;
  key: string;
  item: any;
  index: number;
  start: Touch;
  now: Point;
  size: Size;
  origin: Point;
  root: Frame;
  position: Animated.ValueXY;
  load: Load;
  target: Target | null;
  /** Where in the list that is, counting what is fixed. */
  seat: number;
  ready: boolean;
  /** Let go before it was ready: it still goes where it was dragged. */
  released?: boolean;
  over: boolean;
  /** Let go, and on its way to its place: lands it at once. */
  land?: () => void;
}

/** One of those that are moved together. */
interface Piece {
  model: ListModel;
  key: string;
  item: any;
}
/** What is moved, and what that takes out of each list. */
interface Load {
  pieces: Piece[];
  taken: ReadonlyMap<ListModel, Keys>;
}

export interface Held {
  /** How many are moved. */
  count: number;
  taken: ReadonlyMap<ListModel, Keys>;
  model: ListModel;
  key: string;
  item: any;
  index: number;
  size: Size;
  origin: Point;
  position: Animated.ValueXY;
}

/** How large something is in a list. */
const sizeIn = (list: ListModel, { model, key }: Piece): Size => (list.shape.columns > 1 || list.shape.horizontal !== model.shape.horizontal ? list.size(key) : model.size(key));

const SLIDE = 180;
/** How far a finger may move during a long press, and must with a handle. */
const STILL = 10;
const START = 3;
/** In pixels a second, at the edge. */
const SPEED = 900;

type Measurable = { measure(done: (x: number, y: number, width: number, height: number, pageX: number, pageY: number) => void): void } | null;
/** Where a view is in the same terms as a touch. A view that went away does not answer. */
const measure = (view: Measurable): Promise<Frame | null> =>
  new Promise((resolve) => {
    if (!view) return resolve(null);
    const timer = setTimeout(() => resolve(null), 300);
    view.measure((_x, _y, width, height, x, y) => {
      clearTimeout(timer);
      resolve(typeof x === 'number' && width !== undefined ? { x, y, width, height } : null);
    });
  });

/**
 * iOS turns the content of a sideways scroller over from right to left, and React Native measures what is in it as if it had
 * not: as far from the wrong end.
 */
const isTurned = (): boolean => Platform.OS === 'ios' && !!(globalThis as any).nativeFabricUIManager;
/** On iOS, a new scroller may be a used one, and from right to left still be where that was. This takes it to its start. */
export function toStart(scrollView: ScrollView | null, width: number): void {
  if (I18nManager.isRTL && isTurned()) scrollView?.scrollTo({ x: width, animated: false });
}
/**
 * How far something is scrolled, from where its content is: the last scroll event may be a while ago, and from right to left
 * a list starts at its other end without one. `off` is how much too far to the right everything in it is measured.
 */
export const measureScroller = async (scrollView: ScrollView | null): Promise<{ frame: Frame | null; scroll: Point | null; off: number }> => {
  const [frame, content] = await Promise.all([measure(scrollView), measure(scrollView?.getInnerViewRef?.() ?? null)]);
  if (!frame || !content) return { frame, scroll: null, off: 0 };
  const measured = frame.x - content.x;
  const x = I18nManager.isRTL && isTurned() ? Math.max(0, content.width - frame.width) - measured : measured;
  return { frame, scroll: { x, y: frame.y - content.y }, off: x - measured };
};

/** How far from the top of a page a list in it is, however far that is scrolled. */
export const topOf = async (page: ScrollView | null, list: ScrollView | null): Promise<number | null> => {
  const [content, frame] = await Promise.all([measure(page?.getInnerViewRef?.() ?? null), measure(list)]);
  return content && frame && frame.y - content.y;
};

/** One drag at a time, among the lists of a group. */
export class Engine extends Store {
  props: GroupProps = {};
  root: View | null = null;
  board: BoardModel | null = null;
  page: PageModel | null = null;
  lists = new Map<string, ListModel>();
  areas = new Set<AreaModel>();
  /** Which lists there are and what is in them, for what can be done without dragging. */
  roster = new Store();
  held: Held | null = null;
  /** Nothing scrolls by finger. */
  locked = false;
  reduceMotion = false;
  /** Only one list, in one direction: what is held stays in line. */
  inLine = false;
  private pending: Pending | null = null;
  private active: Active | null = null;
  /** Sizes, or places on the screen, are not what they were when it was lifted. */
  private resized = false;
  private relaid = false;
  private frameId = 0;
  private lastTick = 0;

  get labels(): SortableLabels {
    return { ...LABELS, ...this.props.labels };
  }
  get isBusy(): boolean {
    return !!this.active;
  }

  add(model: ListModel): Listener {
    if (this.lists.has(model.id) && this.lists.get(model.id) !== model) throw new Error(`Two lists of a SortableGroup have the id "${model.id}".`);
    this.lists.set(model.id, model);
    if (this.lists.size > 1) this.roster.bump();
    this.relaid = true;
    return () => {
      if (this.lists.get(model.id) === model) this.lists.delete(model.id);
      this.roster.bump();
      if (this.pending?.model === model) this.forgetPress();
      if (this.active?.model === model) this.abort();
      else if (this.active && this.active.target && 'model' in this.active.target && this.active.target.model === model) {
        this.active.target = null;
        this.relaid = true;
      }
    };
  }
  addArea(area: AreaModel): Listener {
    this.areas.add(area);
    this.relaid = true;
    return () => {
      this.areas.delete(area);
      const { active } = this;
      if (active?.target && 'area' in active.target && active.target.area === area) active.target = null;
      this.relaid = true;
    };
  }
  /** Something has another size, or is somewhere else. */
  sized(): void {
    this.resized = true;
  }
  moved(): void {
    this.relaid = true;
  }
  /** The app went away, or the screen is another one. */
  cancel(): void {
    const { active, pending } = this;
    if (pending) this.release(pending.start.id, true);
    if (active) this.release(active.start.id, true);
  }

  private lock(locked: boolean): void {
    if (this.locked === locked) return;
    this.locked = locked;
    this.page?.lock(locked);
    this.bump();
  }

  // Touches

  press(model: ListModel, key: string, start: Touch, handle: boolean, delay: number): void {
    // Whoever is quick has the next one before the last one is in its place.
    this.active?.land?.();
    if (this.active) return;
    // A handle inside of an item that can be pressed long itself: the handle was first.
    if (this.pending) return;
    const index = model.keys.indexOf(key);
    if (index < 0 || !model.mayMove(model.items[index])) return;
    this.pending = { model, key, start, handle };
    if (handle) this.lock(true);
    else this.pending.timer = setTimeout(() => this.begin(start), delay);
  }
  private forgetPress(): void {
    clearTimeout(this.pending?.timer);
    this.pending = null;
  }
  move(touch: Touch): void {
    const { pending, active } = this;
    if (active) {
      if (touch.id !== active.start.id) return;
      active.now = touch;
      if (active.ready && !active.over) this.update();
    } else if (pending && touch.id === pending.start.id) {
      const far = Math.hypot(touch.x - pending.start.x, touch.y - pending.start.y);
      if (pending.handle ? far >= START : far <= STILL) {
        if (pending.handle) this.begin(touch);
      } else if (!pending.handle) this.forgetPress();
    }
  }
  release(id: Touch['id'], cancelled = false): void {
    const { active, pending } = this;
    if (pending && pending.start.id === id) {
      this.forgetPress();
      if (!active) this.lock(false);
    }
    if (!active || active.start.id !== id || active.over) return;
    if (active.ready) this.drop(cancelled);
    else if (cancelled) this.abort();
    else active.released = true;
  }

  /** An item, with all that are selected if it is one of those. */
  private loadOf(model: ListModel, key: string): Load {
    const pieces: Piece[] = [];
    const taken = new Map<ListModel, Keys>();
    const several = model.isSelected(key);
    for (const list of several ? Array.from(this.lists.values()) : [model]) {
      const { items, keys } = list;
      const mine = new Set<string>();
      keys.forEach((one, index) => {
        const isHeld = list === model && one === key;
        if (!isHeld && !(several && list.isSelected(one) && list.mayMove(items[index]))) return;
        mine.add(one);
        pieces.push({ model: list, key: one, item: items[index] });
      });
      if (mine.size) taken.set(list, mine);
    }
    return { pieces, taken };
  }
  /** Where it would go back to, among those that are not moved. */
  private homeOf(model: ListModel, key: string, { taken }: Load): number {
    const mine = taken.get(model) ?? NONE;
    let index = 0;
    for (const one of model.keys) {
      if (one === key) return index;
      if (!mine.has(one)) index += 1;
    }
    return index;
  }

  /** The order of a list with all that are moved at `index` among those that stay. */
  private orderAt(list: ListModel, { pieces, taken }: Load, index: number): string[] {
    const mine = taken.get(list) ?? NONE;
    const order = list.keys.filter((key) => !mine.has(key));
    order.splice(index, 0, ...pieces.map(({ key }) => key));
    return list.pin(order);
  }
  /** Where the first of them really comes to stand: what is fixed does not make room. */
  private seatOf(list: ListModel, load: Load, index: number): number {
    return list.props.isFixed ? this.orderAt(list, load, index).indexOf(load.pieces[0].key) : index;
  }

  private begin(now: Point): void {
    const { model, key, start } = this.pending!;
    this.forgetPress();
    const index = model.keys.indexOf(key);
    if (index < 0) return this.lock(false);
    const active: Active = { model, key, item: model.items[index], index, start, now, size: model.size(key), origin: ZERO, root: { ...ZERO, width: 0, height: 0 }, position: new Animated.ValueXY(), load: { pieces: [], taken: new Map() }, target: null, seat: -1, ready: false, over: false };
    this.active = active;
    this.lock(true);
    this.resized = this.relaid = false;
    void this.measureAll(true).then((root) => {
      if (this.active !== active) return;
      const at = model.keys.indexOf(key);
      if (!root || !model.frame || at < 0) return this.abort();
      active.load = this.loadOf(model, key);
      active.index = this.homeOf(model, key, active.load);
      active.root = root;
      active.origin = model.outward(model.places()[at], active.size, model.frame);
      active.ready = true;
      active.target = { model, index: active.index, slot: model.places()[at] };
      active.seat = this.seatOf(model, active.load, active.index);
      const { pieces, taken } = active.load;
      this.held = { count: pieces.length, taken, model, key, item: active.item, index: at, size: active.size, origin: active.origin, position: active.position };
      this.bump();
      this.say('lifted', active, active.load, { model, index: at });
      this.lastTick = 0;
      this.frameId = requestAnimationFrame(this.tick);
      this.props.onDragStart?.(active.item, { list: model.id, index: at });
      if (this.active !== active || active.over) return;
      this.update(pieces.length > 1);
      if (active.released) this.drop(false);
    });
  }
  /** Where everything is, as it was when it was lifted. `fresh`: it is lifted now. */
  private async measureAll(fresh: boolean): Promise<Frame | null> {
    const lists = Array.from(this.lists.values());
    const areas = Array.from(this.areas);
    const { board, page } = this;
    const [root, around, sideways, ofLists, ofParts, ofAreas] = await Promise.all([
      measure(this.root),
      measureScroller(page?.scrollView ?? null),
      measureScroller(board?.list.scrollView ?? null),
      Promise.all(lists.map(({ scrollView }) => measureScroller(scrollView))),
      Promise.all(lists.map(({ area }) => measure(area))),
      Promise.all(areas.map(({ view }) => measure(view))),
    ]);
    if (!root) return null;
    if (fresh) {
      lists.forEach((list, index) => {
        const { scroll } = ofLists[index];
        if (scroll) list.scroll = list.shape.horizontal ? scroll.x : scroll.y;
      });
      if (page) page.start = page.scroll = around.scroll?.y ?? page.scroll;
      if (board) board.start = board.list.scroll = sideways.scroll?.x ?? board.list.scroll;
    }
    // What was scrolled since is not part of it, as that is added elsewhere.
    const along = board ? (sideways.scroll?.x ?? board.list.scroll) - board.start - sideways.off : 0;
    const own = (frame: Frame | null, inBoard = false) => frame && { ...frame, x: frame.x - root.x + (inBoard ? along : 0), y: frame.y - root.y };
    if (page) page.frame = around.frame;
    if (board) board.frame = own(sideways.frame);
    lists.forEach((list, index) => {
      list.frame = own(ofLists[index].frame, true);
      list.areaFrame = own(ofParts[index], true) ?? list.frame;
    });
    areas.forEach((area, index) => (area.frame = own(ofAreas[index], area.within)));
    return { ...root, y: root.y + (page ? (around.scroll?.y ?? page.scroll) - page.start : 0) };
  }
  /** Something in the group moved, such as a list below one that made room. */
  private remeasure(active: Active): void {
    void this.measureAll(false).then((root) => {
      if (this.active !== active || active.over || !root) return;
      const { x, y, width } = active.root;
      // All of it moved, as when the phone is turned: what is held is not under the finger any more.
      if (Math.abs(root.x - x) > 1 || Math.abs(root.y - y) > 1 || Math.abs(root.width - width) > 1) return this.drop(true);
      active.root = root;
      this.update(true);
    });
  }
  /** How far the page was scrolled since: what is held stays with the finger, all else moves. */
  private get drift(): number {
    return this.page ? this.page.scroll - this.page.start : 0;
  }
  private finger({ now, root }: Active): Point {
    return { x: now.x - root.x, y: now.y - root.y + this.drift };
  }
  /** Lists move with the board they are in. */
  private at(frame: Frame): Frame {
    return this.board ? { ...frame, x: frame.x - (this.board.list.scroll - this.board.start) } : frame;
  }

  // While it is held

  /** `again`: also if it stays where it is. */
  private update(again = false): void {
    const active = this.active!;
    const { model, now, start, origin, size } = active;
    const { horizontal } = model.shape;
    const line = this.inLine && !this.areas.size && !hasRows(model.shape);
    const by = { x: line && !horizontal ? 0 : now.x - start.x, y: line && horizontal ? 0 : now.y - start.y + this.drift };
    active.position.setValue(by);
    const corner = { x: origin.x + by.x, y: origin.y + by.y };
    const finger = this.finger(active);

    const area = Array.from(this.areas).find(({ frame, within, accepts }) => frame && inside(finger, within ? this.at(frame) : frame) && (!accepts || active.load.pieces.every((piece) => accepts(piece.item, this.placeOf(piece)))));
    if (area) return this.aim({ area }, again);
    const before = active.target && 'model' in active.target ? active.target.model : model;
    const over = this.lists.size === 1 ? model : Array.from(this.lists.values()).find(({ areaFrame }) => areaFrame && inside(finger, this.at(areaFrame))) ?? before;
    for (const list of over === before ? [over] : [over, before]) {
      if (!list.frame) continue;
      const index = this.indexIn(list, active, list.inward(corner, size, this.at(list.frame)));
      if (list === model && this.seatOf(list, active.load, index) === this.seatOf(list, active.load, active.index) ? true : list.props.canDrop?.(this.moveOf(active, active.load, { model: list, index })) !== false) return this.aim({ model: list, index, slot: ZERO }, again);
    }
    // Refused here: it stays where it was allowed last, but not over an area it left.
    const { target } = active;
    if (!target || 'area' in target) this.aim({ model, index: active.index, slot: ZERO });
    else if (again) this.aim({ ...target, index: target.model === model ? active.index : Math.min(target.index, target.model.others(active.load.taken.get(target.model) ?? NONE).length) }, true);
  }
  /** Among those that stay, for all that are moved: so that the one under the finger is the nearest to it, not the first. */
  private indexIn(list: ListModel, { key, size, load: { pieces, taken } }: Active, at: Point): number {
    const others = list.others(taken.get(list) ?? NONE);
    const before = pieces.slice(0, pieces.findIndex((piece) => piece.key === key)).map((piece) => sizeIn(list, piece));
    const { horizontal, columns, gap, wrap } = list.shape;
    if (wrap) return nearestWrapped(others, size, at, list.shape, before);
    if (columns > 1) return Math.max(0, nearest(before.length ? [...others, ...before] : others, size, at, list.shape) - before.length);
    const length = before.reduce((sum, { width, height }) => sum + (horizontal ? width : height) + gap, 0);
    return nearest(others, size, horizontal ? { x: at.x - length, y: at.y } : { x: at.x, y: at.y - length }, list.shape);
  }
  private aim(target: Target, again = false): void {
    const active = this.active!;
    const { target: old, key, size, load: { pieces, taken } } = active;
    const seat = 'model' in target ? this.seatOf(target.model, active.load, target.index) : -1;
    const same = !!old && ('area' in target ? 'area' in old && old.area === target.area : 'model' in old && old.model === target.model && active.seat === seat);
    if (same && !again) return;
    active.target = target;
    active.seat = seat;
    if (old && 'area' in old) old.area.setOver(false);
    const goal = 'model' in target ? target.model : null;
    if (old && 'model' in old && old.model !== goal && !taken.has(old.model)) this.leave(old.model);
    const duration = this.reduceMotion ? 0 : SLIDE;
    if ('model' in target) {
      const { model: list, index } = target;
      const order = this.orderAt(list, active.load, index);
      // As large as they are where they come from, or as the others here if these are laid out in another way.
      const sizes = new Map(pieces.map((piece) => [piece.key, piece.key === key ? size : sizeIn(list, piece)]));
      target.slot = list.arrange(order, duration, key, sizes);
      const { horizontal, columns, gap, wrap } = list.shape;
      const more = pieces.filter((piece) => piece.model !== list).map((piece) => (horizontal ? sizes.get(piece.key)!.width : sizes.get(piece.key)!.height) + gap);
      const extra = wrap ? Math.max(0, ...more) : columns > 1 ? Math.ceil(more.length / columns) * Math.max(0, ...more) : more.reduce((sum, one) => sum + one, 0);
      if (list.extra !== extra) {
        list.extra = extra;
        list.bump();
      }
    } else target.area.setOver(true);
    taken.forEach((mine, list) => {
      if (list === goal) return;
      list.arrange(list.pin(list.keys.filter((other) => !mine.has(other))), duration);
      if (!list.extra) return;
      list.extra = 0;
      list.bump();
    });
    if (!same) this.props.onDragMove?.('model' in target ? { list: target.model.id, index: seat } : null);
  }
  private leave(list: ListModel): void {
    list.arrange(null, this.reduceMotion ? 0 : SLIDE);
    if (!list.extra) return;
    list.extra = 0;
    list.bump();
  }

  private tick = (now: number): void => {
    const { active } = this;
    if (!active?.ready || active.over) return;
    const passed = this.lastTick ? Math.min(50, now - this.lastTick) / 1000 : 0;
    this.lastTick = now;
    this.frameId = requestAnimationFrame(this.tick);
    if (this.relaid) {
      this.relaid = this.resized = false;
      this.remeasure(active);
    } else if (this.resized) {
      this.resized = false;
      this.update(true);
    }
    const finger = this.finger(active);
    let scrolled = false;
    const { target } = active;
    if (target && 'model' in target && target.model.frame) {
      const { model } = target;
      const frame = this.at(model.frame!);
      const { horizontal } = model.shape;
      const pull = horizontal ? edge(finger.x, frame.x, frame.width) * (model.isRTL ? -1 : 1) : edge(finger.y, frame.y, frame.height);
      if (pull) scrolled = model.scrollBy(pull * SPEED * passed);
    }
    const { board } = this;
    if (board?.frame) {
      const pull = edge(finger.x, board.frame.x, board.frame.width) * (board.list.isRTL ? -1 : 1);
      if (pull && board.list.scrollBy(pull * SPEED * passed)) scrolled = true;
    }
    const { page } = this;
    if (page?.frame && !scrolled) {
      // Not further than to the start or the end of the group.
      const { root } = active;
      const most = Math.min(page.content - page.viewport, page.start + root.y + root.height - page.frame.y - page.frame.height);
      const least = Math.max(0, page.start + root.y - page.frame.y);
      const next = within(page.scroll + edge(active.now.y, page.frame.y, page.frame.height) * SPEED * passed, page.scroll, least, most);
      if (Math.abs(next - page.scroll) >= 0.5) {
        page.scroll = next;
        page.scrollView?.scrollTo({ y: next, animated: false });
        page.seen.bump();
        scrolled = true;
      }
    }
    if (scrolled) this.update();
  };

  // Letting go

  private drop(cancelled: boolean): void {
    const active = this.active!;
    const { model, key, size, origin, position, index, load } = active;
    active.over = true;
    cancelAnimationFrame(this.frameId);
    const home = { model, index };
    // What it was over may be gone, or refuse it now. Several are together at once, also where they were: a move by itself.
    const isBack =
      cancelled ||
      !active.target ||
      ('model' in active.target && (!active.target.model.frame ||
          ((load.pieces.length > 1 || active.target.model !== model || active.target.index !== index) && active.target.model.props.canDrop?.(this.moveOf(active, load, active.target)) === false)));
    if (isBack) {
      if (active.target && 'area' in active.target) active.target.area.setOver(false);
      this.lists.forEach((list) => this.leave(list));
      active.target = { ...home, slot: model.places()[model.keys.indexOf(key)] };
    }
    const target = active.target!;
    if ('area' in target) {
      const from = this.placeOf(active);
      const pieces = this.piecesOf(load);
      target.area.setOver(false);
      this.finish();
      target.area.onDrop(active.item, from, pieces);
      this.props.onDragEnd?.(null);
      return;
    }
    const frame = this.at(target.model.frame!);
    const goal = target.model.outward(target.slot, size, frame);
    const done = () => {
      if (this.active !== active) return;
      const to = { model: target.model, index: target.index };
      const same = isBack || this.isSame(load, to);
      this.finish();
      if (same) this.say('back', active, load, to);
      const move = same ? null : this.commit(active, load, to);
      this.props.onDragEnd?.(move);
    };
    active.land = done;
    if (this.reduceMotion) done();
    else Animated.timing(position, { toValue: { x: goal.x - origin.x, y: goal.y - origin.y }, duration: SLIDE, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(done);
  }
  /** Everything as it was, at once. */
  private abort(): void {
    cancelAnimationFrame(this.frameId);
    const target = this.active?.target;
    if (target && 'area' in target) target.area.setOver(false);
    const was = this.active?.ready;
    if (was) {
      this.finish();
      this.props.onDragEnd?.(null);
    } else {
      // Nothing has moved yet.
      this.active = null;
      this.lock(false);
    }
  }
  /** The new order is drawn together with what follows in the same moment. */
  private finish(): void {
    this.active = null;
    this.held = null;
    this.locked = false;
    this.page?.lock(false);
    this.lists.forEach((list) => {
      list.settle();
      list.bump();
    });
    this.bump();
  }

  private placeOf({ model, key }: { model: ListModel; key: string }): SortablePlace {
    return { list: model.id, index: model.keys.indexOf(key) };
  }
  private piecesOf({ pieces }: Load): SortablePiece[] {
    return pieces.map((piece) => ({ item: piece.item, key: piece.key, from: this.placeOf(piece) }));
  }
  private moveOf(held: Piece, load: Load, to: { model: ListModel; index: number }): SortableMove {
    return { item: held.item, key: held.key, from: this.placeOf(held), to: { list: to.model.id, index: this.seatOf(to.model, load, to.index) }, items: this.piecesOf(load) };
  }
  /** Whether all is where it was. */
  private isSame({ pieces, taken }: Load, { model, index }: { model: ListModel; index: number }): boolean {
    if (taken.size > 1 || !taken.has(model)) return false;
    const { keys } = model;
    return this.orderAt(model, { pieces, taken }, index).every((key, at) => keys[at] === key);
  }

  private commit({ model, key }: { model: ListModel; key: string }, load: Load, { model: goal, index }: { model: ListModel; index: number }): SortableMove | null {
    // The data may have changed while it was held.
    const pieces = load.pieces.flatMap((piece) => {
      const at = piece.model.keys.indexOf(piece.key);
      return at < 0 ? [] : [{ ...piece, item: piece.model.items[at] }];
    });
    const held = pieces.find((piece) => piece.model === model && piece.key === key);
    if (!held) return null;
    const { taken } = load;
    /** The items of an order: some of the list, some that come to it. */
    const fetch = (list: ListModel, order: string[]) => {
      const all = new Map(list.keys.map((key, at): [string, any] => [key, list.items[at]]));
      if (list === goal) pieces.forEach(({ key: one, item }) => all.set(one, item));
      return order.map((one) => all.get(one));
    };
    const rest = (list: ListModel) => fetch(list, list.pin(list.keys.filter((one) => !taken.get(list)!.has(one))));
    const all_ = { pieces, taken };
    const at = Math.min(index, goal.keys.filter((one) => !taken.get(goal)?.has(one)).length);
    const move = this.moveOf(held, all_, { model: goal, index: at });
    const next = fetch(goal, this.orderAt(goal, all_, at));
    const changes = Array.from(taken.keys()).filter((list) => list !== goal).map((list): [ListModel, any[]] => [list, rest(list)]);
    changes.push([goal, next]);
    const now = { pieces, taken };
    pieces.forEach((piece) => piece.model !== goal && goal.setSize(piece.key, sizeIn(goal, piece)));

    const back = changes.map(([list, items]) => list.expect(items));
    changes.forEach(([list]) => list.bump());
    const answers: Answer[] = [];
    const refuse = () => {
      back.forEach((undo) => undo());
      this.say('refused', held, now, { model, index: move.from.index });
    };
    const ask = (question: () => Answer) => {
      try {
        answers.push(question());
      } catch (error) {
        refuse();
        throw error;
      }
    };
    changes.forEach(([list, items]) => ask(() => list.props.onChange?.(items, move)));
    ask(() => this.props.onMove?.(move, Object.fromEntries(changes.map(([list, items]) => [list.id, items]))));
    this.say('moved', held, now, { model: goal, index: move.to.index });
    if (answers.includes(false)) {
      refuse();
      return null;
    }
    const later = answers.filter((answer): answer is Promise<unknown> => typeof (answer as Promise<unknown>)?.then === 'function');
    if (later.length) void Promise.all(later).then((all) => all.includes(false) && refuse(), refuse);
    return move;
  }

  /** What is moved with it may be another selection now, or gone. */
  private reload(active: Active): void {
    const { model, key } = active;
    if (!model.keys.includes(key)) return this.abort();
    const load = this.loadOf(model, key);
    active.index = this.homeOf(model, key, load);
    if (load.pieces.length === active.load.pieces.length && load.pieces.every((piece, at) => piece.key === active.load.pieces[at].key && piece.model === active.load.pieces[at].model)) return;
    // Where it is may not take these.
    if (active.target && 'model' in active.target && active.target.model !== model) this.leave(active.target.model);
    if (active.target && 'model' in active.target) active.target = null;
    active.load.taken.forEach((_mine, list) => load.taken.has(list) || this.leave(list));
    active.load = load;
    this.held = { ...this.held!, count: load.pieces.length, taken: load.taken };
    this.bump();
  }
  /** The data of a list changed. */
  changed(model: ListModel): void {
    model.prune();
    this.roster.bump();
    const { active } = this;
    if (!active?.ready || active.over) return;
    this.reload(active);
    if (this.active === active) this.update(true);
  }

  // Without dragging

  /** Where an item can go by the actions of a screen reader. */
  options(model: ListModel, key: string): { lists: ListModel[]; back: number; on: number } {
    const index = model.keys.indexOf(key);
    if (index < 0 || !model.mayMove(model.items[index])) return { lists: [], back: 0, on: 0 };
    const load = this.loadOf(model, key);
    const home = this.homeOf(model, key, load);
    const others = (list: ListModel) => list.keys.length - (load.taken.get(list)?.size ?? 0);
    const may = (list: ListModel, to: number) => list.props.canDrop?.(this.moveOf({ model, key, item: model.items[index] }, load, { model: list, index: to })) !== false;
    const seat = this.seatOf(model, load, home);
    /** How far it is to the next place that is another one: past all that are fixed. */
    const step = (by: -1 | 1) => {
      for (let to = home + by; to >= 0 && to <= others(model); to += by) if (this.seatOf(model, load, to) !== seat) return may(model, to) ? to - home : 0;
      return 0;
    };
    return { back: step(-1), on: step(1), lists: Array.from(this.lists.values()).filter((list) => list !== model && may(list, others(list))) };
  }
  shift(model: ListModel, key: string, by: -1 | 1): void {
    const { back, on } = this.options(model, key);
    const far = by < 0 ? back : on;
    if (this.active || !far) return;
    const load = this.loadOf(model, key);
    this.commit({ model, key }, load, { model, index: this.homeOf(model, key, load) + far });
  }
  send(model: ListModel, key: string, goal: ListModel): void {
    if (!this.active && this.options(model, key).lists.includes(goal)) this.commit({ model, key }, this.loadOf(model, key), { model: goal, index: goal.keys.length });
  }

  private say(what: 'lifted' | 'moved' | 'back' | 'refused', { model, item }: { model: ListModel; item: any }, { pieces }: Load, to: { model: ListModel; index: number }): void {
    const { labels } = this;
    const name = pieces.length > 1 ? fill(labels.several, { count: pieces.length }) : model.props.getLabel?.(item) ?? labels.item;
    const text = what === 'moved' && to.model !== model && to.model.props.title ? labels.movedTo : labels[what];
    if (text) AccessibilityInfo.announceForAccessibility(fill(text, { item: name, position: to.index + 1, count: to.model.keys.length, list: to.model.props.title ?? '' }));
  }
}
