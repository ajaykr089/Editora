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
  /** After it was let go, wherever it landed. */
  onDragEnd?: () => void;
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

const ZERO: Point = { x: 0, y: 0 };
interface Shift {
  value: Animated.ValueXY;
  to: Point;
}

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
  private sum: Size = { width: 0, height: 0 };
  turn = 0;
  private shifts = new Map<string, Shift>();
  private aims: Map<string, Point> | null = null;
  private pending: { base: readonly T[]; items: readonly T[] } | null = null;
  private known: { items: readonly T[]; keys: string[] } | null = null;

  constructor(readonly id: string, readonly isRTL = I18nManager.isRTL) {
    super();
  }

  /** The data, or what the user made of it until new data comes. */
  get items(): readonly T[] {
    return this.pending && this.pending.base === this.props.data ? this.pending.items : this.props.data;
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

  setSize(key: string, size: Size): void {
    const old = this.sizes.get(key);
    this.sum = { width: this.sum.width + size.width - (old?.width ?? 0), height: this.sum.height + size.height - (old?.height ?? 0) };
    this.sizes.set(key, size);
  }
  /** One that was not on the screen yet is taken to be like the others. */
  size(key: string): Size {
    const known = this.sizes.get(key);
    if (known) return known;
    const count = this.sizes.size;
    return count ? { width: this.sum.width / count, height: this.sum.height / count } : { width: 100, height: 50 };
  }
  places(keys: readonly string[] = this.keys): Point[] {
    return place(keys.map((key) => this.size(key)), this.shape);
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
    const next = Math.min(most, Math.max(0, this.scroll + (horizontal && this.isRTL ? -distance : distance)));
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
    this.turn += 1;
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

/** The sideways scroller of a board. */
export interface BoardModel {
  scrollView: ScrollView | null;
  scroll: number;
  viewport: number;
  content: number;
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
 * From right to left a list starts at its other end, which no scroll event tells. `off` is how much too far to the right
 * everything in it is measured.
 */
export const offsetOf = async (scrollView: ScrollView | null, on: boolean): Promise<{ scroll: number; off: number } | null> => {
  const inner = on ? scrollView?.getInnerViewRef?.() : null;
  if (!inner) return null;
  const [outside, content] = await Promise.all([measure(scrollView), measure(inner)]);
  if (!outside || !content) return null;
  const measured = outside.x - content.x;
  const scroll = isTurned() ? Math.max(0, content.width - outside.width) - measured : measured;
  return { scroll, off: scroll - measured };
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
    return () => {
      if (this.lists.get(model.id) === model) this.lists.delete(model.id);
      this.roster.bump();
      if (this.pending?.model === model) this.forgetPress();
      if (this.active?.model === model) this.abort();
      else if (this.active && this.active.target && 'model' in this.active.target && this.active.target.model === model) this.active.target = null;
    };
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
    void this.measureAll().then((root) => {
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
      this.props.onDragStart?.(active.item, { list: model.id, index: at });
      this.update();
      this.lastTick = 0;
      this.frameId = requestAnimationFrame(this.tick);
    });
  }
  private async measureAll(): Promise<Frame | null> {
    const lists = Array.from(this.lists.values());
    const areas = Array.from(this.areas);
    const { board: scroller } = this;
    let off = 0;
    await Promise.all([
      ...lists.map(async (list) => {
        list.scroll = (await offsetOf(list.scrollView, list.isRTL && list.shape.horizontal))?.scroll ?? list.scroll;
      }),
      scroller &&
        offsetOf(scroller.scrollView, I18nManager.isRTL).then((offset) => {
          scroller.scroll = offset?.scroll ?? scroller.scroll;
          off = offset?.off ?? 0;
        }),
    ]);
    const { page } = this;
    const [root, around, board, ...rest] = await Promise.all([measure(this.root), measure(page?.scrollView ?? null), measure(this.board?.scrollView ?? null), ...lists.map(({ scrollView }) => measure(scrollView)), ...lists.map(({ area }) => measure(area)), ...areas.map(({ view }) => measure(view))]);
    if (!root) return null;
    const own = (frame: Frame | null, within = false) => frame && { ...frame, x: frame.x - root.x - (within ? off : 0), y: frame.y - root.y };
    if (page) Object.assign(page, { frame: around, start: page.scroll });
    if (this.board) Object.assign(this.board, { frame: own(board), start: this.board.scroll });
    lists.forEach((list, index) => {
      list.frame = own(rest[index], true);
      list.areaFrame = own(rest[lists.length + index], true) ?? list.frame;
    });
    areas.forEach((area, index) => (area.frame = own(rest[2 * lists.length + index], area.within)));
    return root;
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
    return this.board ? { ...frame, x: frame.x - (this.board.scroll - this.board.start) } : frame;
  }

  // While it is held

  private update(): void {
    const active = this.active!;
    const { model, now, start, origin, size } = active;
    const { horizontal, columns } = model.shape;
    const line = this.inLine && !this.areas.size && columns === 1;
    const by = { x: line && !horizontal ? 0 : now.x - start.x, y: line && horizontal ? 0 : now.y - start.y + this.drift };
    active.position.setValue(by);
    const corner = { x: origin.x + by.x, y: origin.y + by.y };
    const finger = this.finger(active);

    const area = Array.from(this.areas).find(({ frame, within, accepts }) => frame && inside(finger, within ? this.at(frame) : frame) && accepts?.(active.item, this.home(active)) !== false);
    if (area) return this.aim({ area });
    const before = active.target && 'model' in active.target ? active.target.model : model;
    const over = this.lists.size === 1 ? model : Array.from(this.lists.values()).find(({ areaFrame }) => areaFrame && inside(finger, this.at(areaFrame))) ?? before;
    for (const list of over === before ? [over] : [over, before]) {
      if (!list.frame) continue;
      const others = list.keys.filter((key) => list !== model || key !== active.key);
      const index = nearest(others.map((key) => list.size(key)), size, list.inward(corner, size, this.at(list.frame)), list.shape);
      if (list === model && index === active.index ? true : list.props.canDrop?.(this.moveOf(active, { model: list, index })) !== false) return this.aim({ model: list, index, slot: ZERO });
    }
    // Refused here: it stays where it was allowed last, but not over an area it left.
    if (active.target && 'area' in active.target) this.aim({ model, index: active.index, slot: ZERO });
  }
  private aim(target: Target): void {
    const active = this.active!;
    const { target: old, model, key, size } = active;
    if (old && ('area' in target ? 'area' in old && old.area === target.area : 'model' in old && old.model === target.model && old.index === target.index)) return;
    active.target = target;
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
    this.props.onDragMove?.('model' in target ? { list: target.model.id, index: target.index } : null);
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
      const next = Math.min(Math.max(0, board.content - board.viewport), Math.max(0, board.scroll + edge(finger.x, board.frame.x, board.frame.width) * SPEED * passed));
      if (Math.abs(next - board.scroll) >= 0.5) {
        board.scroll = next;
        board.scrollView?.scrollTo({ x: next, animated: false });
        scrolled = true;
      }
    }
    const { page } = this;
    if (page?.frame && !scrolled) {
      // Not further than to the start or the end of the group.
      const { root } = active;
      const most = Math.max(page.scroll, Math.min(page.content - page.viewport, page.start + root.y + root.height - page.frame.y - page.frame.height));
      const least = Math.min(page.scroll, Math.max(0, page.start + root.y - page.frame.y));
      const next = Math.min(most, Math.max(least, page.scroll + edge(active.now.y, page.frame.y, page.frame.height) * SPEED * passed));
      if (Math.abs(next - page.scroll) >= 0.5) {
        page.scroll = next;
        page.scrollView?.scrollTo({ y: next, animated: false });
        scrolled = true;
      }
    }
    if (scrolled) this.update();
    this.frameId = requestAnimationFrame(this.tick);
  };

  // Letting go

  private drop(cancelled: boolean): void {
    const active = this.active!;
    const { model, size, origin, position, index } = active;
    active.over = true;
    cancelAnimationFrame(this.frameId);
    if (cancelled) this.aim({ model, index, slot: ZERO });
    const target = active.target!;
    if ('area' in target) {
      const from = this.home(active);
      target.area.setOver(false);
      model.arrange(null, null, this.reduceMotion ? 0 : SLIDE);
      this.finish();
      target.area.onDrop(active.item, from);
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
      else this.commit(active, to);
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
    this.lists.forEach((list) => {
      list.settle();
      list.bump();
    });
    if (was) this.finish();
    else {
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
    this.props.onDragEnd?.();
  }

  private home({ model, index }: Active): SortablePlace {
    return { list: model.id, index };
  }
  private moveOf(what: { model: ListModel; key: string; item: any; index: number }, to: { model: ListModel; index: number }): SortableMove {
    return { item: what.item, key: what.key, from: { list: what.model.id, index: what.index }, to: { list: to.model.id, index: to.index } };
  }

  private commit(what: { model: ListModel; key: string; item: any }, { model: goal, index }: { model: ListModel; index: number }): void {
    const { model, key } = what;
    // The data may have changed while it was held.
    const from = model.keys.indexOf(key);
    if (from < 0) return;
    const item = model.items[from];
    const move = this.moveOf({ model, key, item, index: from }, { model: goal, index: Math.min(index, goal.keys.length - (goal === model ? 1 : 0)) });
    const back: Listener[] = [];
    const answers: Answer[] = [];
    if (goal === model) {
      const next = moved(model.items, from, move.to.index);
      back.push(model.expect(next));
      model.bump();
      answers.push(model.props.onChange?.(next, move));
    } else {
      const rest = model.items.filter((_other, at) => at !== from);
      const next = goal.items.slice();
      next.splice(move.to.index, 0, item);
      back.push(model.expect(rest), goal.expect(next));
      goal.setSize(key, goal.shape.columns > 1 || !goal.shape.horizontal !== !model.shape.horizontal ? goal.size(key) : model.size(key));
      model.bump();
      goal.bump();
      answers.push(model.props.onChange?.(rest, move), goal.props.onChange?.(next, move));
    }
    answers.push(this.props.onMove?.(move));
    this.say('moved', { model, item }, { model: goal, index: move.to.index });
    const refuse = () => {
      back.forEach((undo) => undo());
      this.say('refused', { model, item }, { model, index: from });
    };
    if (answers.includes(false)) return refuse();
    const later = answers.filter((answer): answer is Promise<unknown> => typeof (answer as Promise<unknown>)?.then === 'function');
    if (later.length) void Promise.all(later).then((all) => all.includes(false) && refuse(), refuse);
  }

  /** The data of a list changed. */
  changed(model: ListModel): void {
    this.roster.bump();
    const { active } = this;
    if (!active?.ready || active.over) return;
    if (active.model === model) {
      const at = model.keys.indexOf(active.key);
      if (at < 0) return this.abort();
      active.index = at;
    }
    active.target = active.target && 'area' in active.target ? active.target : null;
    this.update();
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
