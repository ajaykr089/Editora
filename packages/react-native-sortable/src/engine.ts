import { AccessibilityInfo, Animated, Easing, I18nManager, Platform, type ScrollView, type View } from 'react-native';
import { edge, inside, moved, nearest, place, type Frame, type Point, type Shape, type Size } from './geometry';
import { fill, LABELS, type SortableLabels } from './labels';

export interface SortablePlace {
  /** The `id` of the list. */
  list: string;
  index: number;
}
export interface SortableMove<T = any> {
  item: T;
  key: string;
  from: SortablePlace;
  to: SortablePlace;
}
/** `false`, or a promise that gives it or rejects, puts everything back. */
export type Answer = void | boolean | Promise<unknown>;

export interface ListProps<T> {
  data: readonly T[];
  keyExtractor: (item: T, index: number) => string;
  onChange?: (items: T[], move: SortableMove<T>) => Answer;
  canDrag?: (item: T) => boolean;
  canDrop?: (move: SortableMove<any>) => boolean;
  getLabel?: (item: T) => string;
  title?: string;
}
export interface GroupProps {
  onMove?: (move: SortableMove) => Answer;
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

const ZERO: Point = { x: 0, y: 0 };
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
  private sum: Size = { width: 0, height: 0 };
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
    const known = this.sizes.get(key);
    if (known) return known;
    const count = this.sizes.size;
    return count ? { width: this.sum.width / count, height: this.sum.height / count } : { width: 100, height: 50 };
  }
  /** What sizes and places depend on, to work them out only once. */
  private get state(): readonly unknown[] {
    const { horizontal, columns, gap, cell } = this.shape;
    return [this.keys, this.revision, horizontal, columns, gap, cell];
  }
  places(): Point[] {
    return this.placed(this.state, () => place(this.keys.map((key) => this.size(key)), this.shape));
  }
  /** The sizes of all but one. */
  others(without: string | null): Size[] {
    return this.otherSizes([...this.state, without], () => this.keys.filter((key) => key !== without).map((key) => this.size(key)));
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
  /** Moves everything to where it would be in this order. `null` moves it back. */
  arrange(order: readonly string[] | null, held: { key: string; size: Size } | null, duration: number): Point {
    const { keys } = this;
    const aims = new Map<string, Point>();
    let slot = ZERO;
    if (order) {
      const before = new Map<string, Point>();
      this.places().forEach((point, index) => before.set(keys[index], point));
      place(order.map((key) => (key === held?.key ? held.size : this.size(key))), this.shape).forEach((point, index) => {
        const key = order[index];
        if (key === held?.key) slot = point;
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
  onDrop: (item: any, from: SortablePlace) => void;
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
  target: Target | null;
  ready: boolean;
  over: boolean;
  /** Let go, and on its way to its place: lands it at once. */
  land?: () => void;
}

export interface Held {
  model: ListModel;
  key: string;
  item: any;
  index: number;
  size: Size;
  origin: Point;
  position: Animated.ValueXY;
}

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
    if (index < 0 || model.props.canDrag?.(model.items[index]) === false) return;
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
    if (!active.ready) this.abort();
    else this.drop(cancelled);
  }

  private begin(now: Point): void {
    const { model, key, start } = this.pending!;
    this.forgetPress();
    const index = model.keys.indexOf(key);
    if (index < 0) return this.lock(false);
    const active: Active = { model, key, item: model.items[index], index, start, now, size: model.size(key), origin: ZERO, root: { ...ZERO, width: 0, height: 0 }, position: new Animated.ValueXY(), target: null, ready: false, over: false };
    this.active = active;
    this.lock(true);
    this.resized = this.relaid = false;
    void this.measureAll(true).then((root) => {
      if (this.active !== active) return;
      const at = model.keys.indexOf(key);
      if (!root || !model.frame || at < 0) return this.abort();
      active.index = at;
      active.root = root;
      active.origin = model.outward(model.places()[at], active.size, model.frame);
      active.ready = true;
      active.target = { model, index: at, slot: model.places()[at] };
      this.held = { model, key, item: active.item, index: at, size: active.size, origin: active.origin, position: active.position };
      this.bump();
      this.say('lifted', active, { model, index: at });
      this.lastTick = 0;
      this.frameId = requestAnimationFrame(this.tick);
      this.props.onDragStart?.(active.item, { list: model.id, index: at });
      if (this.active === active && !active.over) this.update();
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
    const { horizontal, columns } = model.shape;
    const line = this.inLine && !this.areas.size && columns === 1;
    const by = { x: line && !horizontal ? 0 : now.x - start.x, y: line && horizontal ? 0 : now.y - start.y + this.drift };
    active.position.setValue(by);
    const corner = { x: origin.x + by.x, y: origin.y + by.y };
    const finger = this.finger(active);

    const area = Array.from(this.areas).find(({ frame, within, accepts }) => frame && inside(finger, within ? this.at(frame) : frame) && accepts?.(active.item, this.home(active)) !== false);
    if (area) return this.aim({ area }, again);
    const before = active.target && 'model' in active.target ? active.target.model : model;
    const over = this.lists.size === 1 ? model : Array.from(this.lists.values()).find(({ areaFrame }) => areaFrame && inside(finger, this.at(areaFrame))) ?? before;
    for (const list of over === before ? [over] : [over, before]) {
      if (!list.frame) continue;
      const index = nearest(list.others(list === model ? active.key : null), size, list.inward(corner, size, this.at(list.frame)), list.shape);
      if (list === model && index === active.index ? true : list.props.canDrop?.(this.moveOf(active, { model: list, index })) !== false) return this.aim({ model: list, index, slot: ZERO }, again);
    }
    // Refused here: it stays where it was allowed last, but not over an area it left.
    const { target } = active;
    if (!target || 'area' in target) this.aim({ model, index: active.index, slot: ZERO });
    else if (again) this.aim({ ...target, index: target.model === model ? active.index : Math.min(target.index, target.model.keys.length) }, true);
  }
  private aim(target: Target, again = false): void {
    const active = this.active!;
    const { target: old, model, key, size } = active;
    if (!again && old && ('area' in target ? 'area' in old && old.area === target.area : 'model' in old && old.model === target.model && old.index === target.index)) return;
    active.target = target;
    const same = !!old && ('area' in target ? 'area' in old && old.area === target.area : 'model' in old && old.model === target.model && old.index === target.index);
    if (old && 'area' in old) old.area.setOver(false);
    const goal = 'model' in target ? target.model : null;
    if (old && 'model' in old && old.model !== goal && old.model !== model) this.leave(old.model);
    const duration = this.reduceMotion ? 0 : SLIDE;
    if ('model' in target) {
      const { model: list, index } = target;
      const order = list.keys.filter((other) => list !== model || other !== key);
      order.splice(index, 0, key);
      target.slot = list.arrange(order, { key, size }, duration);
      if (list !== model) {
        const extra = (list.shape.horizontal ? size.width : size.height) + list.shape.gap;
        if (list.extra !== extra) {
          list.extra = extra;
          list.bump();
        }
      }
    } else target.area.setOver(true);
    if (goal !== model) model.arrange(model.keys.filter((other) => other !== key), null, duration);
    if (!same) this.props.onDragMove?.('model' in target ? { list: target.model.id, index: target.index } : null);
  }
  private leave(list: ListModel): void {
    list.arrange(null, null, this.reduceMotion ? 0 : SLIDE);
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
        scrolled = true;
      }
    }
    if (scrolled) this.update();
  };

  // Letting go

  private drop(cancelled: boolean): void {
    const active = this.active!;
    const { model, size, origin, position, index } = active;
    active.over = true;
    cancelAnimationFrame(this.frameId);
    // What it was over may be gone.
    if (cancelled || !active.target || ('model' in active.target && !active.target.model.frame)) this.aim({ model, index, slot: ZERO });
    const target = active.target!;
    if ('area' in target) {
      const from = this.home(active);
      target.area.setOver(false);
      model.arrange(null, null, this.reduceMotion ? 0 : SLIDE);
      this.finish();
      target.area.onDrop(active.item, from);
      this.props.onDragEnd?.(null);
      return;
    }
    const frame = this.at(target.model.frame!);
    const goal = target.model.outward(target.slot, size, frame);
    const done = () => {
      if (this.active !== active) return;
      const to = { model: target.model, index: target.index };
      const same = to.model === model && to.index === active.index;
      this.finish();
      if (same) this.say('back', active, to);
      const move = same ? null : this.commit(active, to);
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

  private home({ model, index }: Active): SortablePlace {
    return { list: model.id, index };
  }
  private moveOf(what: { model: ListModel; key: string; item: any; index: number }, to: { model: ListModel; index: number }): SortableMove {
    return { item: what.item, key: what.key, from: { list: what.model.id, index: what.index }, to: { list: to.model.id, index: to.index } };
  }

  private commit(what: { model: ListModel; key: string; item: any }, { model: goal, index }: { model: ListModel; index: number }): SortableMove | null {
    const { model, key } = what;
    // The data may have changed while it was held.
    const from = model.keys.indexOf(key);
    if (from < 0) return null;
    const item = model.items[from];
    const move = this.moveOf({ model, key, item, index: from }, { model: goal, index: Math.min(index, goal.keys.length - (goal === model ? 1 : 0)) });
    const back: Listener[] = [];
    const answers: Answer[] = [];
    const refuse = () => {
      back.forEach((undo) => undo());
      this.say('refused', { model, item }, { model, index: from });
    };
    const ask = (question: () => Answer) => {
      try {
        answers.push(question());
      } catch (error) {
        refuse();
        throw error;
      }
    };
    if (goal === model) {
      const next = moved(model.items, from, move.to.index);
      back.push(model.expect(next));
      model.bump();
      ask(() => model.props.onChange?.(next, move));
    } else {
      const rest = model.items.filter((_other, at) => at !== from);
      const next = goal.items.slice();
      next.splice(move.to.index, 0, item);
      back.push(model.expect(rest), goal.expect(next));
      goal.setSize(key, goal.shape.columns > 1 || !goal.shape.horizontal !== !model.shape.horizontal ? goal.size(key) : model.size(key));
      model.bump();
      goal.bump();
      ask(() => model.props.onChange?.(rest, move));
      ask(() => goal.props.onChange?.(next, move));
    }
    ask(() => this.props.onMove?.(move));
    this.say('moved', { model, item }, { model: goal, index: move.to.index });
    if (answers.includes(false)) {
      refuse();
      return null;
    }
    const later = answers.filter((answer): answer is Promise<unknown> => typeof (answer as Promise<unknown>)?.then === 'function');
    if (later.length) void Promise.all(later).then((all) => all.includes(false) && refuse(), refuse);
    return move;
  }

  /** The data of a list changed. */
  changed(model: ListModel): void {
    model.prune();
    this.roster.bump();
    const { active } = this;
    if (!active?.ready || active.over) return;
    if (active.model === model) {
      const at = model.keys.indexOf(active.key);
      if (at < 0) return this.abort();
      active.index = at;
    }
    this.update(true);
  }

  // Without dragging

  /** Where an item can go by the actions of a screen reader. */
  options(model: ListModel, key: string): { lists: ListModel[]; back: boolean; on: boolean } {
    const index = model.keys.indexOf(key);
    if (index < 0 || model.props.canDrag?.(model.items[index]) === false) return { lists: [], back: false, on: false };
    const may = (list: ListModel, to: number) => list.props.canDrop?.(this.moveOf({ model, key, item: model.items[index], index }, { model: list, index: to })) !== false;
    return { back: index > 0 && may(model, index - 1), on: index < model.keys.length - 1 && may(model, index + 1), lists: Array.from(this.lists.values()).filter((list) => list !== model && may(list, list.keys.length)) };
  }
  shift(model: ListModel, key: string, by: -1 | 1): void {
    const { back, on } = this.options(model, key);
    if (this.active || !(by < 0 ? back : on)) return;
    this.commit({ model, key, item: null }, { model, index: model.keys.indexOf(key) + by });
  }
  send(model: ListModel, key: string, goal: ListModel): void {
    if (!this.active && this.options(model, key).lists.includes(goal)) this.commit({ model, key, item: null }, { model: goal, index: goal.keys.length });
  }

  private say(what: 'lifted' | 'moved' | 'back' | 'refused', { model, item }: { model: ListModel; item: any }, to: { model: ListModel; index: number }): void {
    const { labels } = this;
    const text = what === 'moved' && to.model !== model && to.model.props.title ? labels.movedTo : labels[what];
    if (text) AccessibilityInfo.announceForAccessibility(fill(text, { item: model.props.getLabel?.(item) ?? labels.item, position: to.index + 1, count: to.model.keys.length, list: to.model.props.title ?? '' }));
  }
}
