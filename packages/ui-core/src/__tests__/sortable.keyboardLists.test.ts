import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-sortable';

const flush = () => Promise.resolve();
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const aLists = [{ id: 'a-todo', label: 'A to do' }, { id: 'a-done', label: 'A done' }];
const aItems = [
  { id: 'one', label: 'One', listId: 'a-todo' },
  { id: 'two', label: 'Two', listId: 'a-todo' },
  { id: 'three', label: 'Three', listId: 'a-done' },
];
const bLists = [{ id: 'b-todo', label: 'B to do' }];
const bItems = [
  { id: 'x', label: 'X', listId: 'b-todo' },
  { id: 'y', label: 'Y', listId: 'b-todo' },
];

async function board(lists: unknown[], items: unknown[], attrs: Record<string, string> = {}): Promise<any> {
  const el = document.createElement('ui-sortable') as any;
  el.setAttribute('lists', JSON.stringify(lists));
  el.setAttribute('items', JSON.stringify(items));
  Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value));
  document.body.appendChild(el);
  await flush();
  return el;
}

function key(el: any, name: string, extra: Record<string, unknown> = {}) {
  const item = el.shadowRoot.querySelector('.item[tabindex="0"]') || el.shadowRoot.querySelector('.item');
  let prevented = false;
  el._onKeyDown({
    key: name,
    code: name === ' ' ? 'Space' : name,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    preventDefault() {
      prevented = true;
    },
    target: item,
    composedPath: () => [item],
    ...extra,
  });
  return prevented;
}

const alt = (el: any, name: string) => key(el, name, { altKey: true });
const lift = (el: any, id: string) => {
  el.focusItem(id);
  key(el, ' ');
};
const ids = (el: any) => el.items.map((item: any) => `${item.listId}:${item.id}`).join(' ');
const live = (el: any) => el.shadowRoot.querySelector('.sr-only[aria-live]').textContent;
const changes = (el: any) => {
  const log: any[] = [];
  el.addEventListener('change', ((event: CustomEvent) => log.push(event.detail)) as EventListener);
  return log;
};

afterEach(() => {
  document.querySelectorAll('ui-sortable').forEach((element) => element.remove());
});

describe('ui-sortable: Alt with an arrow key while a card is held', () => {
  it('jumps to the next and previous list of the same element, and says where', async () => {
    const a = await board(aLists, aItems);
    lift(a, 'one');
    expect(live(a)).toContain('Alt with an arrow key');

    expect(alt(a, 'ArrowRight')).toBe(true); // the browser's own Alt+Arrow (history) does not run
    expect(a._dragState.dropTarget).toMatchObject({ listId: 'a-done', beforeId: 'three' });
    expect(live(a)).toBe('Before Three, in A done');

    alt(a, 'ArrowRight'); // no list after the last: it stays
    expect(a._dragState.dropTarget.listId).toBe('a-done');

    alt(a, 'ArrowLeft');
    expect(a._dragState.dropTarget.listId).toBe('a-todo');

    alt(a, 'ArrowDown');
    key(a, 'Enter');
    expect(ids(a)).toBe('a-todo:two a-done:one a-done:three');
  });

  it('carries the card into the next element of its group, walks its places with the arrows, and drops it there', async () => {
    const a = await board(aLists, aItems, { group: 'g' });
    const b = await board(bLists, bItems, { group: 'g' });
    const aLog = changes(a);
    const bLog = changes(b);
    lift(a, 'one');

    alt(a, 'ArrowRight'); // A done
    alt(a, 'ArrowRight'); // B to do
    expect(a._dragState.dropTarget).toBeNull();
    expect(a._dragState.external.peer).toBe(b);
    expect(b._externalTarget).toMatchObject({ listId: 'b-todo', beforeId: 'x' });
    expect(live(a)).toBe('Before X, in B to do');

    key(a, 'ArrowDown');
    expect(b._externalTarget).toMatchObject({ listId: 'b-todo', parentId: 'x', mode: 'inside' });
    expect(live(a)).toBe('Nest inside X');
    key(a, 'ArrowDown');
    expect(b._externalTarget).toMatchObject({ listId: 'b-todo', beforeId: 'y' });
    expect(live(a)).toBe('Before Y');

    key(a, 'Enter');
    await flush();
    expect(ids(b)).toBe('b-todo:x b-todo:one b-todo:y');
    expect(ids(a)).toBe('a-todo:two a-done:three');
    expect(aLog.at(-1)).toMatchObject({ source: 'keyboard', external: { direction: 'out', peer: b } });
    expect(bLog.at(-1)).toMatchObject({ source: 'keyboard', external: { direction: 'in', peer: a } });
    expect(b._externalTarget).toBeNull();
    expect(a._dragState).toBeNull();
  });

  it('comes back from the other element, and Escape puts everything back', async () => {
    const a = await board(aLists, aItems, { group: 'g' });
    const b = await board(bLists, bItems, { group: 'g' });
    lift(a, 'two');
    alt(a, 'ArrowRight');
    alt(a, 'ArrowRight');
    expect(a._dragState.external.peer).toBe(b);

    alt(a, 'ArrowLeft');
    expect(a._dragState.external).toBeNull();
    expect(b._externalTarget).toBeNull();
    expect(a._dragState.dropTarget.listId).toBe('a-done');

    alt(a, 'ArrowRight');
    key(a, 'Escape');
    expect(a._dragState).toBeNull();
    expect(b._externalTarget).toBeNull();
    expect(ids(a)).toBe('a-todo:one a-todo:two a-done:three');
    expect(ids(b)).toBe('b-todo:x b-todo:y');
  });

  it('skips a list that will not take the card, and leaves other groups alone', async () => {
    const a = await board(aLists, aItems, { group: 'g' });
    await board([{ id: 'c-full', label: 'Full', maxItems: 2 }], [
      { id: 'c1', label: 'C1', listId: 'c-full' },
      { id: 'c2', label: 'C2', listId: 'c-full' },
    ], { group: 'g' });
    await board([{ id: 'other', label: 'Other' }], [], { group: 'elsewhere' });
    const d = await board([{ id: 'd-open', label: 'D open' }], [], { group: 'g' });
    lift(a, 'one');
    alt(a, 'ArrowRight');
    alt(a, 'ArrowRight');
    expect(a._dragState.external.peer).toBe(d);
    expect(live(a)).toBe('End of D open, in D open');
  });

  it('keeps a host translation of the plain help text when the new one is not translated', async () => {
    const a = await board(aLists, aItems, { labels: JSON.stringify({ announceLiftedHelp: 'Flèches pour choisir.' }) });
    lift(a, 'one');
    expect(live(a)).toContain('Flèches pour choisir.');
    a.cancelDrag();

    const single = await board([{ id: 'only', label: 'Only' }], [{ id: 'z', label: 'Z', listId: 'only' }]);
    lift(single, 'z');
    expect(live(single)).toContain('Use arrow keys to choose a destination.');
    expect(live(single)).not.toContain('Alt');
  });
});

describe('ui-sortable: before-change waitUntil', () => {
  const deferred = () => {
    let resolve!: (value?: unknown) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };

  it('shows the move as pending, refuses other drags, and makes it when the promise resolves', async () => {
    const a = await board(aLists, aItems);
    const log = changes(a);
    const wait = deferred();
    a.addEventListener('before-change', ((event: CustomEvent) => event.detail.waitUntil(wait.promise)) as EventListener);

    a.select(['one']);
    expect(a.moveSelection({ targetListId: 'a-done' })).toBe(true);
    await flush();
    expect(log).toEqual([]);
    expect(ids(a)).toBe('a-todo:one a-todo:two a-done:three'); // not made yet
    const pending = a.shadowRoot.querySelector('.item[data-id="one"]');
    expect(pending.getAttribute('data-pending')).toBe('true');
    expect(pending.closest('.list').getAttribute('data-list-id')).toBe('a-done');
    expect(a.shadowRoot.querySelector('.root').getAttribute('aria-busy')).toBe('true');
    expect(live(a)).toBe('Saving the move.');

    lift(a, 'two');
    expect(a._dragState).toBeNull();

    wait.resolve();
    await settle();
    expect(ids(a)).toBe('a-todo:two a-done:three a-done:one');
    expect(log).toHaveLength(1);
    await flush();
    expect(a.shadowRoot.querySelector('[data-pending]')).toBeNull();
    expect(a.shadowRoot.querySelector('.root').hasAttribute('aria-busy')).toBe(false);
  });

  it('undoes the move when a promise rejects or resolves to false', async () => {
    for (const outcome of ['reject', 'false'] as const) {
      const a = await board(aLists, aItems);
      const log = changes(a);
      const wait = deferred();
      a.addEventListener('before-change', ((event: CustomEvent) => event.detail.waitUntil(wait.promise)) as EventListener);
      lift(a, 'one');
      alt(a, 'ArrowRight');
      key(a, 'Enter');
      await flush();
      expect(a.shadowRoot.querySelector('.item[data-id="one"]').getAttribute('data-pending')).toBe('true');

      if (outcome === 'reject') wait.reject(new Error('offline'));
      else wait.resolve(false);
      await settle();
      await flush();
      expect(log).toEqual([]);
      expect(ids(a)).toBe('a-todo:one a-todo:two a-done:three');
      expect(a.shadowRoot.querySelector('.item[data-id="one"]').closest('.list').getAttribute('data-list-id')).toBe('a-todo');
      expect(a.shadowRoot.querySelector('[data-pending]')).toBeNull();
      expect(live(a)).toBe('That move is not allowed.');
      a.remove();
    }
  });

  it('waits for every promise, and drops a wait when the host replaces the items meanwhile', async () => {
    const a = await board(aLists, aItems);
    const log = changes(a);
    const first = deferred();
    const second = deferred();
    a.addEventListener('before-change', ((event: CustomEvent) => event.detail.waitUntil(first.promise)) as EventListener);
    a.addEventListener('before-change', ((event: CustomEvent) => event.detail.waitUntil(second.promise)) as EventListener);
    a.select(['one']);
    a.moveSelection({ targetListId: 'a-done' });
    first.resolve();
    await settle();
    expect(log).toEqual([]);
    second.resolve();
    await settle();
    expect(log).toHaveLength(1);

    const stale = deferred();
    const b = await board(aLists, aItems);
    const bLog = changes(b);
    b.addEventListener('before-change', ((event: CustomEvent) => event.detail.waitUntil(stale.promise)) as EventListener);
    b.select(['one']);
    b.moveSelection({ targetListId: 'a-done' });
    b.setAttribute('items', JSON.stringify([{ id: 'fresh', label: 'Fresh', listId: 'a-todo' }]));
    stale.resolve();
    await settle();
    expect(bLog).toEqual([]);
    expect(ids(b)).toBe('a-todo:fresh');
  });

  it('refuses waitUntil after the event, and still lets preventDefault cancel', async () => {
    const a = await board(aLists, aItems);
    let late: ((promise: Promise<unknown>) => void) | null = null;
    a.addEventListener('before-change', ((event: CustomEvent) => (late = event.detail.waitUntil)) as EventListener);
    a.select(['one']);
    a.moveSelection({ targetListId: 'a-done' });
    expect(ids(a)).toBe('a-todo:two a-done:three a-done:one');
    expect(() => late!(Promise.resolve())).toThrow(/while before-change is being handled/);

    const b = await board(aLists, aItems);
    b.addEventListener('before-change', ((event: CustomEvent) => {
      event.detail.waitUntil(new Promise(() => {}));
      event.preventDefault();
    }) as EventListener);
    b.select(['one']);
    expect(b.moveSelection({ targetListId: 'a-done' })).toBe(false);
    expect(b._pending).toBeNull();
  });

  it('holds a move between two elements in both, and makes it in both or neither', async () => {
    for (const outcome of ['resolve', 'reject'] as const) {
      const a = await board(aLists, aItems, { group: 'g' });
      const b = await board(bLists, bItems, { group: 'g' });
      const aLog = changes(a);
      const bLog = changes(b);
      const wait = deferred();
      b.addEventListener('before-change', ((event: CustomEvent) => event.detail.waitUntil(wait.promise)) as EventListener);
      a.select(['one']);
      expect(a.moveSelectionTo(b, { targetListId: 'b-todo' })).toBe(true);
      await flush();
      expect(a.shadowRoot.querySelector('.item[data-id="one"]')).toBeNull();
      expect(b.shadowRoot.querySelector('.item[data-id="one"]').getAttribute('data-pending')).toBe('true');
      expect(aLog).toEqual([]);
      // The counts show the selection the move will leave: none here, the arriving card there.
      const count = (el: any) => el.shadowRoot.querySelector('.selection-pill').textContent;
      expect(count(a)).toBe('0');
      expect(count(b)).toBe('1');
      expect(b.shadowRoot.querySelector('.item[data-id="one"]').getAttribute('data-selected')).toBe('true');

      if (outcome === 'resolve') wait.resolve();
      else wait.reject();
      await settle();
      await flush();
      if (outcome === 'resolve') {
        expect(ids(a)).toBe('a-todo:two a-done:three');
        expect(ids(b)).toBe('b-todo:x b-todo:y b-todo:one');
        expect([aLog.length, bLog.length]).toEqual([1, 1]);
      } else {
        expect(ids(a)).toBe('a-todo:one a-todo:two a-done:three');
        expect(ids(b)).toBe('b-todo:x b-todo:y');
        expect(a.shadowRoot.querySelector('.item[data-id="one"]')).not.toBeNull();
        expect(b.shadowRoot.querySelector('.item[data-id="one"]')).toBeNull();
        expect([aLog.length, bLog.length]).toEqual([0, 0]);
        expect(count(a)).toBe('1'); // the card is back, still selected
        expect(count(b)).toBe('0');
      }
      a.remove();
      b.remove();
    }
  });
});
