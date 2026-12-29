import { dayFor, parseDay, parseTime, today, type Day } from './day';
import { filesIn, isType, mapFiles, tidy } from './files';
import { inLanguage } from './language';
import { addressOf, fetchOptions, readOptions, type LoadOptions, type OptionsRequest } from './options';
import { findProblems, FormError, readForm } from './read';
import { calculate, holds, isAnswered, isObject, own, type Scope } from './rules';
import { batch, Cell, Memo } from './signals';
import type { Answers, CheckLabels, ChoiceField, ChoicesField, Field, FieldError, FieldState, FileAnswer, FormDefinition, ListField, Option } from './types';

export { fetchOptions, filesIn, findProblems, FormError, inLanguage, mapFiles, readForm, type LoadOptions, type OptionsRequest };
export type * from './types';

export const defaultLabels: CheckLabels = {
  required: 'Please fill this in.',
  number: 'Please enter a number.',
  type: 'This answer does not fit.',
  email: 'Please enter an email address.',
  url: 'Please enter a web address.',
  phone: 'Please enter a phone number.',
  choice: 'Please choose one of the options.',
  minLength: (count) => `Please enter at least ${count} characters.`,
  maxLength: (count) => `Please enter at most ${count} characters.`,
  min: (value) => `Please enter ${value} or more.`,
  max: (value) => `Please enter ${value} or less.`,
  decimals: (count) => (count ? `At most ${count} digits after the point.` : 'Please enter a whole number.'),
  minRows: (count) => `Please add at least ${count}.`,
  maxRows: (count) => `At most ${count}.`,
  minChoices: (count) => `Please choose at least ${count}.`,
  maxChoices: (count) => `Please choose at most ${count}.`,
  earliest: (date) => `Please choose ${date} or later.`,
  latest: (date) => `Please choose ${date} or earlier.`,
  minFiles: (count) => `Please add at least ${count}.`,
  maxFiles: (count) => `At most ${count}.`,
  fileType: 'This kind of file cannot be used here.',
  fileSize: (megabytes) => `At most ${megabytes} MB for each file.`,
};

/** More rows than anyone fills in on a phone. Protects a server from made-up answers. */
const MOST_ROWS = 1000;

const isChoice = (field: Field): field is ChoiceField | ChoicesField => field.type === 'choice' || field.type === 'choices';
/** Those that stand in the form. */
const optionsOf = (field: ChoiceField | ChoicesField): Option[] => (field.options ?? []).map((option) => (typeof option === 'string' ? { value: option, label: option } : option));

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const URL = /^https?:\/\/[^\s/.?#]+\.[^\s]+$/i;
const PHONE = /^\+?[\d\s()./-]{5,30}$/;

const isValue = (value: unknown) => typeof value === 'string' || typeof value === 'number';
const fits = (field: Field, value: unknown): boolean => {
  switch (field.type) {
    case 'number': case 'rating': case 'slider': return Number.isFinite(value);
    case 'yesno': return typeof value === 'boolean';
    case 'choice': return isValue(value);
    case 'choices': return Array.isArray(value) && value.every(isValue) && new Set(value).size === value.length;
    case 'date': return typeof value === 'string' && !!parseDay(value);
    case 'time': return typeof value === 'string' && value.length === 5 && !!parseTime(value);
    case 'text': return typeof value === 'string';
    case 'photo': case 'file': case 'signature': case 'location': return tidy(field, value) !== undefined;
    default: return Array.isArray(value);
  }
};

/** What can still be used of an answer that was given to another version of the form. */
function rescue(field: Field, value: unknown, options = isChoice(field) && !field.optionsFrom ? optionsOf(field) : undefined): unknown {
  if (field.type === 'choices' && Array.isArray(value) && options) {
    const known = options.map((option) => option.value);
    const left = [...new Set(value)].filter((one) => known.includes(one));
    return left.length ? left : undefined;
  }
  if ((field.type === 'photo' || field.type === 'file') && Array.isArray(value)) {
    const left = value.filter((file) => tidy(field, [file]));
    return left.length ? tidy(field, left) : undefined;
  }
  if (!fits(field, value)) return undefined;
  return field.type === 'choice' && options && !options.some((option) => option.value === value) ? undefined : value;
}

/** Shown, but never answered. */
export const isStill = ({ type }: Field) => type === 'note' || type === 'picture';

/** `options`: `undefined` while those of a server are not there. */
function complain(field: Field, value: unknown, options: readonly Option[] | undefined, scope: Scope, labels: CheckLabels, now: () => Day): string | null {
  if (field.type === 'text') {
    const text = value as string;
    if (field.minLength !== undefined && text.length < field.minLength) return labels.minLength(field.minLength);
    if (field.maxLength !== undefined && text.length > field.maxLength) return labels.maxLength(field.maxLength);
    // Long texts are not looked at: no address has so many characters.
    const shape = field.format && { email: EMAIL, url: URL, phone: PHONE }[field.format];
    if (shape && (text.length > 2000 || !shape.test(text.trim()))) return labels[field.format!];
  } else if (field.type === 'number') {
    const number = value as number;
    if (field.min !== undefined && number < field.min) return labels.min(field.min);
    if (field.max !== undefined && number > field.max) return labels.max(field.max);
    if (field.decimals !== undefined && Number(number.toFixed(field.decimals)) !== number) return labels.decimals(field.decimals);
  } else if (field.type === 'choice') {
    if (options && !options.some((option) => option.value === value)) return labels.choice;
  } else if (field.type === 'choices') {
    const chosen = value as Array<string | number>;
    const known = options?.map((option) => option.value);
    if (known && !chosen.every((one) => known.includes(one))) return labels.choice;
    if (field.minChoices !== undefined && chosen.length < field.minChoices) return labels.minChoices(field.minChoices);
    if (field.maxChoices !== undefined && chosen.length > field.maxChoices) return labels.maxChoices(field.maxChoices);
  } else if (field.type === 'date' || field.type === 'time') {
    const [min, max] = [field.min, field.max].map((bound) => (bound === undefined || field.type === 'time' ? bound?.slice(0, 5) : dayFor(bound, now())));
    if (min && (value as string) < min) return labels.earliest(min);
    if (max && (value as string) > max) return labels.latest(max);
  } else if (field.type === 'rating' || field.type === 'slider') {
    const number = value as number;
    const [min, max] = field.type === 'rating' ? [field.min ?? 1, field.max ?? 5] : [field.min, field.max];
    if (number < min) return labels.min(min);
    if (number > max) return labels.max(max);
    if (field.type === 'rating' && !Number.isInteger(number)) return labels.decimals(0);
    const steps = field.type === 'slider' ? (number - min) / (field.step ?? 1) : 0;
    // The upper end can always be reached, also between two steps.
    if (number !== max && Math.abs(steps - Math.round(steps)) > 1e-6) return labels.type;
  } else if (field.type === 'photo' || field.type === 'file') {
    const files = value as FileAnswer[];
    if (field.min !== undefined && files.length < field.min) return labels.minFiles(field.min);
    if (field.max !== undefined && files.length > field.max) return labels.maxFiles(field.max);
    if (!files.every(({ type }) => isType(type, field.type === 'photo' ? ['image/*'] : field.types ?? ['*/*']))) return labels.fileType;
    const most = field.type === 'file' ? field.maxSize : undefined;
    if (most !== undefined && files.some(({ size = 0 }) => size > most * 1024 * 1024)) return labels.fileSize(most);
  } else if (field.type === 'signature') {
    if (field.typing === false && !(value as { strokes: unknown[] }).strokes.length) return labels.type;
  } else if (field.type === 'list') {
    const count = (value as unknown[]).length;
    if (field.minRows !== undefined && count < field.minRows) return labels.minRows(field.minRows);
    if (field.maxRows !== undefined && count > field.maxRows) return labels.maxRows(field.maxRows);
  }
  if ('checks' in field) for (const { if: condition, say } of field.checks ?? []) if (holds(condition, scope)) return say;
  return null;
}

interface Row { key: string; group: Group }
/** The fields of the form, or of one row. */
interface Group { fields: Map<string, Node>; scope: Scope }

interface Node {
  id: string;
  field: Field;
  scope: Scope;
  raw: Cell<unknown>;
  /** What was typed cannot be read, for instance letters in a number. */
  unreadable: Cell<string | null>;
  typed: Cell<string | undefined>;
  touched: Cell<boolean>;
  /** An error from the app or its server. Goes when the answer changes. */
  told: Cell<string | null>;
  rows: Cell<Row[]>;
  /** With `optionsFrom`: what was got from there, and for which address. */
  got: Cell<{ url: string; options?: Option[] } | null>;
  address?: Memo<{ url: string } | { needs: string }>;
  options: Memo<readonly Option[] | undefined>;
  /** The address the answer belongs to. With another one, another answer is needed. */
  answeredAt?: string;
  visible: Memo<boolean>;
  value: Memo<unknown>;
  message: Memo<string | null>;
  state: Memo<FieldState>;
}

export interface PageState { title?: string; visible: boolean; ids: string[] }

export interface FormEngine {
  /** With its texts in one language. */
  readonly form: FormDefinition<string>;
  pages(): PageState[];
  /** The fields of a row, in order. */
  fieldsOf(listId: string, rowKey: string): string[];
  state(id: string): FieldState;
  /** `undefined` takes the answer away. With `unreadable`, the text is an error that is shown in its place. */
  set(id: string, value: unknown, unreadable?: string, typed?: string): void;
  /** Someone has left the field: from now on its error is shown. */
  leave(id: string): void;
  addRow(listId: string): string | null;
  removeRow(listId: string, rowKey: string): void;
  /** What is to be sent: without the hidden fields. */
  answers(): Answers;
  /** Shown fields whose options have to come from a server. `at` is their place. */
  missingOptions(): Array<OptionsRequest & { id: string; at: string }>;
  /** The address of its options, with the answers in it. */
  optionsUrl(id: string): string | undefined;
  /** Hands them over, as the server sent them. `failed`: it did not work. `null`: it is tried again. Does nothing when others are needed by now. */
  setOptions(id: string, url: string, data: unknown): void;
  /** All that was entered, also in fields that are hidden now. Give it to `createForm` as `answers` to go on later. */
  draft(): Answers;
  /** Shows and returns all errors, in the order of the form, or only those of one page. */
  check(page?: number): FieldError[];
  /** The same without showing them. */
  errors(page?: number): FieldError[];
  /** The page a field is on, also one inside a list. */
  pageOf(id: string): number;
  /** Errors from a server: `{ plate: 'Unknown', 'parts[0].count': 'Too many' }`. Returns those that fit no field. */
  tell(errors: Record<string, string>): string[];
  /** Whether there is such a field. Those of a row are gone with it. */
  has(id: string): boolean;
  /** The place of a field as people and servers write it, such as `parts[0].count`. */
  placeOf(id: string): string | undefined;
  /** The field at such a place. */
  idAt(place: string): string | undefined;
  /** Called when the state of this field is another one. */
  watch(id: string, run: () => void): () => void;
  watchPages(run: () => void): () => void;
  /** Called after every change of an answer. */
  watchAnswers(run: () => void): () => void;
  batch(work: () => void): void;
}

export interface EngineOptions {
  answers?: Answers;
  labels?: Partial<CheckLabels>;
  /** For texts in several languages, such as `de` or `de-CH`. */
  language?: string;
  /** Leaves out given answers that no longer fit the form, such as an option that is gone. For drafts, not for a server. */
  tolerant?: boolean;
  /** `YYYY-MM-DD`, for `min` and `max` such as `today`. Default: the day where this runs. */
  today?: string;
}

/** The same list when nothing was taken out of it. */
const keepSame = (before: unknown, after: unknown) => (Array.isArray(before) && Array.isArray(after) && before.length === after.length ? before : after);

const sameState = (a: FieldState, b: FieldState) =>
  a.value === b.value && a.visible === b.visible && a.required === b.required && a.readOnly === b.readOnly && a.error === b.error && a.typed === b.typed &&
  a.options === b.options && a.optionsState === b.optionsState && a.optionsNeed === b.optionsNeed &&
  (a.rows === b.rows || (!!a.rows && !!b.rows && a.rows.length === b.rows.length && a.rows.every((key, index) => key === b.rows![index])));

/** Everything a form does, without a screen. Throws a `FormError` if the form is not right. */
export function createForm(definition: FormDefinition, { answers, labels: changed, language, tolerant = false, today: day }: EngineOptions = {}): FormEngine {
  const form = inLanguage(readForm(definition), language);
  const labels = { ...defaultLabels, ...changed };
  const nodes = new Map<string, Node>();
  /** Those with options of a server. */
  const asking = new Set<Node>();
  const given = parseDay(day);
  const now = () => given ?? today();
  const revision = new Cell(0);
  let rowKeys = 0;

  const makeGroup = (fields: Field[], before: string, shown: (field: Field) => () => boolean, outer?: Scope, given?: Record<string, unknown>): Group => {
    const own_ = new Map<string, Node>();
    const scope: Scope = {
      read: (name) => (own_.has(name) ? own_.get(name)!.value.get() : outer?.read(name)),
      rows: (name) => {
        const node = own_.get(name);
        return node ? (node.visible.get() ? node.rows.get().map((row) => row.group.scope) : []) : outer?.rows(name) ?? [];
      },
      nameOf: (name) => (own_.has(name) ? own_.get(name)!.field.label ?? name : outer?.nameOf?.(name) ?? name),
    };
    for (const field of fields) {
      const node = makeNode(field, before + field.name, scope, shown(field));
      own_.set(field.name, node);
      nodes.set(node.id, node);
      load(node, given ? (own(given, field.name) ? given[field.name] : undefined) : 'default' in field ? field.default : undefined, !given);
    }
    return { fields: own_, scope };
  };

  const makeNode = (field: Field, id: string, scope: Scope, shown: () => boolean): Node => {
    const yes = (rule: unknown) => (typeof rule === 'object' ? holds(rule as never, scope) : !!rule);
    const raw = new Cell<unknown>(undefined);
    const unreadable = new Cell<string | null>(null);
    const typed = new Cell<string | undefined>(undefined);
    const touched = new Cell(false);
    const told = new Cell<string | null>(null);
    const rows = new Cell<Row[]>([]);
    const got = new Cell<{ url: string; options?: Option[] } | null>(null);
    const from = isChoice(field) ? field.optionsFrom : undefined;
    const address = from && new Memo(() => addressOf(from, scope), (a, b) => ('url' in a ? 'url' in b && a.url === b.url : 'needs' in b && a.needs === b.needs));
    const fixed = isChoice(field) && !from ? optionsOf(field) : undefined;
    const options = new Memo<readonly Option[] | undefined>(() => {
      if (!address) return fixed;
      const [to, there] = [address.get(), got.get()];
      return 'url' in to && there?.url === to.url ? there.options : undefined;
    });
    const optionsState = (): Partial<FieldState> => {
      if (!address || options.get()) return { options: options.get() };
      const to = address.get();
      return 'needs' in to ? { optionsState: 'waiting', optionsNeed: scope.nameOf!(to.needs) } : { optionsState: got.get()?.url === to.url ? 'failed' : 'loading' };
    };
    const visible = new Memo(() => shown() && (!field.showIf || holds(field.showIf, scope)));
    const value = new Memo<unknown>(() => (!visible.get() ? undefined : field.type === 'result' ? calculate(field.value, scope) : field.type === 'list' ? rows.get() : raw.get()));
    const required = new Memo(() => 'required' in field && yes(field.required));
    const message = new Memo<string | null>(() => {
      if (!visible.get() || field.type === 'result' || isStill(field)) return null;
      const bad = unreadable.get();
      if (bad) return bad;
      const answer = value.get();
      if (!isAnswered(answer)) return required.get() ? labels.required : field.type === 'list' && field.minRows ? labels.minRows(field.minRows) : null;
      // Without the answer it hangs on, nobody can have chosen it.
      if (address && 'needs' in address.get()) return labels.choice;
      return fits(field, answer) ? complain(field, answer, options.get(), scope, labels, now) : labels.type;
    });
    const state = new Memo<FieldState>(() => ({
      id, field,
      // A hidden field keeps what was typed, for when it is shown again.
      value: field.type === 'result' ? value.get() : field.type === 'list' ? undefined : raw.get(),
      visible: visible.get(),
      required: required.get(),
      readOnly: 'readOnly' in field && yes(field.readOnly),
      error: told.get() ?? (touched.get() ? message.get() : null),
      typed: typed.get(),
      ...(field.type === 'list' && { rows: rows.get().map((row) => row.key) }),
      ...(isChoice(field) && optionsState()),
    }), sameState);
    const node: Node = { id, field, scope, raw, unreadable, typed, touched, told, rows, got, address, options, visible, value, message, state };
    if (address) asking.add(node);
    return node;
  };

  const makeRow = (node: Node, given?: Record<string, unknown>): Row => {
    const key = String(++rowKeys);
    const visible = () => node.visible.get();
    return { key, group: makeGroup((node.field as ListField).fields, `${node.id}/${key}/`, () => visible, node.scope, given) };
  };

  function load(node: Node, value: unknown, fresh: boolean) {
    const { field } = node;
    if (field.type === 'result' || isStill(field)) return;
    if (field.type === 'list') { if (tolerant && !(Array.isArray(value) && value.every(isObject))) { value = undefined; fresh = true; } }
    else {
      const known = value === null || value === undefined ? undefined : fresh && field.type === 'date' ? dayFor(value as string, now()) : tidy(field, value) ?? value;
      return node.raw.set(tolerant && known !== undefined ? rescue(field, known) : known);
    }
    if (value !== undefined && value !== null && !Array.isArray(value)) return node.unreadable.set(labels.type);
    const given = (value as unknown[] | undefined) ?? [];
    if (given.length > MOST_ROWS) node.unreadable.set(labels.maxRows(MOST_ROWS));
    else if (!given.every(isObject)) node.unreadable.set(labels.type);
    const rows = given.slice(0, MOST_ROWS).map((row) => makeRow(node, isObject(row) ? row : {}));
    // A new form starts with the rows that are needed.
    if (fresh) for (let count = rows.length; count < Math.min(field.minRows ?? 0, MOST_ROWS); count++) rows.push(makeRow(node));
    node.rows.set(rows);
  }

  const pageShown = form.pages.map((page) => new Memo(() => !page.showIf || holds(page.showIf, top.scope)));
  const pageOf = new Map<Field, number>();
  form.pages.forEach((page, index) => page.fields.forEach((field) => pageOf.set(field, index)));
  const top: Group = { fields: new Map(), scope: undefined as never };
  Object.assign(top, makeGroup(form.pages.flatMap((page) => page.fields), '', (field) => () => pageShown[pageOf.get(field)!].get(), undefined, answers as Record<string, unknown> | undefined));
  const pages = form.pages.map((page) => page.fields.map((field) => field.name));
  const pageState = new Memo(() => pageShown.map((shown) => shown.get()).join());

  const nodeOf = (id: string) => {
    const node = nodes.get(id);
    if (!node) throw new Error(`There is no field "${id}" in this form.`);
    return node;
  };
  const drop = (group: Group) => {
    for (const node of group.fields.values()) {
      node.rows.get().forEach((row) => drop(row.group));
      for (const memo of [node.state, node.message, node.value, node.visible, node.options, node.address]) memo?.drop();
      nodes.delete(node.id);
      asking.delete(node);
    }
  };
  let revisions = 0;
  /** A city of another country is no answer any more. One that goes can take the next with it. */
  const forget = () => {
    for (let again = asking.size > 0; again;) {
      again = false;
      for (const node of asking) {
        if (!node.visible.peek()) continue;
        const to = node.address!.peek();
        const url = 'url' in to ? to.url : '';
        if (url === node.answeredAt) continue;
        const known = node.answeredAt !== undefined;
        node.answeredAt = url;
        if (!known || !isAnswered(node.raw.get())) continue;
        node.raw.set(undefined);
        node.told.set(null);
        again = true;
      }
    }
  };
  forget();
  const edit = (work: () => void) => batch(() => {
    work();
    forget();
    revision.set(++revisions);
  });

  const collect = (group: Group): Answers => {
    const found: Answers = {};
    for (const [name, node] of group.fields) {
      if (!node.visible.peek()) continue;
      const value = node.value.peek();
      if (isAnswered(value)) found[name] = node.field.type === 'list' ? node.rows.get().map((row) => collect(row.group)) : (value as string);
    }
    return found;
  };
  const keep = (group: Group): Answers => {
    const found: Answers = {};
    for (const [name, node] of group.fields) {
      if (node.field.type === 'list') found[name] = node.rows.get().map((row) => keep(row.group));
      else if (isAnswered(node.raw.get())) found[name] = node.raw.get() as string;
    }
    return found;
  };
  const onPage = (page: number | undefined): Group => (page === undefined ? top : { scope: top.scope, fields: new Map(pages[page].map((name) => [name, top.fields.get(name)!])) });
  const errorsOf = (group: Group, before = ''): FieldError[] => {
    const found: FieldError[] = [];
    for (const [name, node] of group.fields) {
      if (!node.visible.peek()) continue;
      const message = node.told.get() ?? node.message.peek();
      if (message) found.push({ at: before + name, id: node.id, message });
      node.rows.get().forEach((row, index) => found.push(...errorsOf(row.group, `${before}${name}[${index}].`)));
    }
    return found;
  };
  /** Not the hidden ones: a field that appears later is not wrong before anyone has seen it. */
  const eachShown = (group: Group, run: (node: Node) => void) => {
    for (const node of group.fields.values()) {
      if (!node.visible.peek()) continue;
      run(node);
      node.rows.get().forEach((row) => eachShown(row.group, run));
    }
  };
  const places = () => {
    const found = new Map<string, Node>();
    const walk = (group: Group, before: string) => {
      for (const [name, node] of group.fields) {
        found.set(before + name, node);
        node.rows.get().forEach((row, index) => walk(row.group, `${before}${name}[${index}].`));
      }
    };
    walk(top, '');
    return found;
  };
  const answerWatch = new Memo(() => revision.get());

  return {
    form,
    pages: () => pages.map((ids, index) => ({ title: form.pages[index].title, visible: pageShown[index].peek(), ids })),
    fieldsOf: (listId, rowKey) => {
      const row = nodeOf(listId).rows.get().find(({ key }) => key === rowKey);
      return row ? [...row.group.fields.values()].map((node) => node.id) : [];
    },
    state: (id) => nodeOf(id).state.peek(),
    set: (id, value, unreadable, typed) => {
      const node = nodeOf(id);
      if (node.field.type === 'list' || node.field.type === 'result' || isStill(node.field)) throw new Error(`"${id}" cannot be set.`);
      edit(() => {
        node.raw.set(value === null || value === '' ? undefined : tidy(node.field, value) ?? value);
        node.unreadable.set(unreadable ?? null);
        node.typed.set(typed);
        node.told.set(null);
      });
    },
    leave: (id) => nodes.get(id)?.touched.set(true),
    addRow: (listId) => {
      const node = nodeOf(listId);
      const { field } = node;
      if (field.type !== 'list') throw new Error(`"${listId}" is not a list.`);
      if (node.rows.get().length >= Math.min(field.maxRows ?? MOST_ROWS, MOST_ROWS)) return null;
      const row = makeRow(node);
      edit(() => {
        node.rows.set([...node.rows.get(), row]);
        node.told.set(null);
      });
      return row.key;
    },
    removeRow: (listId, rowKey) => {
      const node = nodeOf(listId);
      const row = node.rows.get().find(({ key }) => key === rowKey);
      if (!row) return;
      edit(() => {
        node.rows.set(node.rows.get().filter((one) => one !== row));
        node.told.set(null);
      });
      drop(row.group);
    },
    answers: () => collect(top),
    draft: () => keep(top),
    missingOptions: () => {
      const found: ReturnType<FormEngine['missingOptions']> = [];
      if (!asking.size) return found;
      const all = new Map([...places()].map(([at, node]) => [node, at]));
      for (const node of asking) {
        const to = node.address!.peek();
        if (node.visible.peek() && 'url' in to && node.got.get()?.url !== to.url) found.push({ id: node.id, at: all.get(node)!, url: to.url, name: node.field.name, ...(language && { language }) });
      }
      return found;
    },
    optionsUrl: (id) => {
      const to = nodes.get(id)?.address?.peek();
      return to && 'url' in to ? to.url : undefined;
    },
    setOptions: (id, url, data) => {
      const node = nodes.get(id);
      const to = node?.address?.peek();
      if (!node || !to || !('url' in to) || to.url !== url) return;
      if (data === null || data === 'failed') return node.got.set(data === null ? null : { url });
      const options = readOptions(data, (node.field as ChoiceField).optionsFrom!);
      const work = () => {
        node.got.set({ url, options });
        // For a server it stays, and is an error.
        if (tolerant && node.raw.get() !== undefined) node.raw.set(keepSame(node.raw.get(), rescue(node.field, node.raw.get(), options)));
      };
      const before = node.raw.get();
      batch(work);
      if (node.raw.get() !== before) edit(() => {});
    },
    pageOf: (id) => pageOf.get(top.fields.get(id.split('/')[0])!.field)!,
    errors: (page) => errorsOf(onPage(page)),
    check: (page) => {
      batch(() => eachShown(onPage(page), (node) => node.touched.set(true)));
      return errorsOf(onPage(page));
    },
    tell: (errors) => {
      const all = places();
      const lost: string[] = [];
      batch(() => {
        for (const [at, message] of Object.entries(errors)) {
          const node = all.get(at);
          if (node) node.told.set(message);
          else lost.push(at);
        }
      });
      return lost;
    },
    has: (id) => nodes.has(id),
    placeOf: (id) => [...places()].find(([, node]) => node.id === id)?.[0],
    idAt: (place) => places().get(place)?.id,
    watch: (id, run) => nodes.get(id)?.state.watch(run) ?? (() => {}),
    watchPages: (run) => pageState.watch(run),
    watchAnswers: (run) => answerWatch.watch(run),
    batch: (work) => void batch(work),
  };
}

export interface CheckOptions {
  labels?: Partial<CheckLabels>;
  /** Of the errors, where the form has its texts in several languages. */
  language?: string;
  /** `YYYY-MM-DD`. Default: the day where this runs. */
  today?: string;
}
export interface CheckedAnswers {
  answers: Answers;
  errors: FieldError[];
  /** The places of choices that could not be compared with their options, as those come from a server. See `checkAnswersWithOptions`. */
  unchecked: string[];
}

function checked(form: FormDefinition, answers: unknown, { labels, today, language }: CheckOptions): { engine?: FormEngine; result(): CheckedAnswers } {
  if (!isObject(answers)) return { result: () => ({ answers: {}, errors: [{ at: '', id: '', message: labels?.type ?? defaultLabels.type }], unchecked: [] }) };
  const engine = createForm(form, { answers: answers as Answers, labels, language, today });
  return { engine, result: () => ({ answers: engine.answers(), errors: engine.errors(), unchecked: engine.missingOptions().filter(({ id }) => isAnswered(engine.state(id).value)).map(({ at }) => at) }) };
}

/**
 * For a server: checks answers from outside against the form. Names that are not in the form, and fields that are hidden
 * with these answers, are left out. Results are calculated again.
 */
export const checkAnswers = (form: FormDefinition, answers: unknown, options: CheckOptions = {}): CheckedAnswers => checked(form, answers, options).result();

/** Different addresses for one form. Made-up answers must not make a server ask another one a thousand times. */
const MOST_ADDRESSES = 50;

/**
 * The same, and also compares choices with the options that come from a server. `loadOptions` can look them up in your own
 * database; without it they are fetched. Rejects when they cannot be got: then nothing is known about the answers.
 */
export async function checkAnswersWithOptions(form: FormDefinition, answers: unknown, { loadOptions = fetchOptions, ...options }: CheckOptions & { loadOptions?: LoadOptions } = {}): Promise<CheckedAnswers> {
  const { engine, result } = checked(form, answers, options);
  if (!engine) return result();
  const open = engine.missingOptions().filter(({ id }) => isAnswered(engine.state(id).value));
  const lists = new Map<string, Promise<unknown>>();
  for (const { url, name, language } of open) if (!lists.has(url) && lists.size < MOST_ADDRESSES) lists.set(url, loadOptions({ url, name, ...(language && { language }) }));
  await Promise.all(lists.values());
  for (const { id, url } of open) if (lists.has(url)) engine.setOptions(id, url, (await lists.get(url)) ?? undefined);
  return result();
}
