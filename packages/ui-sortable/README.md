<h1 align="center">@editora/ui-sortable</h1>

<p align="center">
  Drag-and-drop lists and boards as one web component, <code>&lt;ui-sortable&gt;</code>: reorder within a list, move
  between lists, nest, clone and select several items, with full keyboard support. A small React wrapper is included.
  Or make <a href="#headless-your-own-markup">your own markup</a> sortable with <code>createSortable</code> or the
  <code>useSortable</code> React hook (5 KB).
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@editora/ui-sortable"><img src="https://img.shields.io/npm/v/@editora/ui-sortable.svg" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/@editora/ui-sortable"><img src="https://img.shields.io/npm/dm/@editora/ui-sortable.svg" alt="npm downloads"></a>
  <a href="https://github.com/ajaykr089/Editora/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@editora/ui-sortable.svg" alt="license"></a>
  <a href="https://www.npmjs.com/package/@editora/ui-sortable"><img src="https://img.shields.io/npm/types/@editora/ui-sortable.svg" alt="TypeScript types included"></a>
</p>

<p align="center">
  <a href="https://editora-ecosystem.netlify.app/docs/ui-react/interactive/sortable">Docs and examples</a> ·
  <a href="https://editora-ecosystem-storybook.netlify.app/">Storybook</a> ·
  <a href="https://github.com/ajaykr089/Editora">GitHub</a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-sortable/docs/images/board.png" alt="A board with four lists: Templates, Backlog with a nested item, In Progress and Done, each holding draggable cards with a drag handle" width="900">
</p>

## Features

- **One component, many layouts.** A single list, several lists side by side (a board), horizontal lists, nested
  hierarchies.
- **Reorder, transfer, nest and clone.** Drop an item between others, into another list, inside another item, or drag
  a copy out of a template list.
- **Multi-selection**: select several items and move them together.
- **A drag that is always a reorder**: nesting takes a deliberate gesture (hold Alt, or drop on the far side of a card),
  so a plain drag never nests by accident. On touch a card is lifted by holding it, so the page still scrolls.
- **Guard rails**: `maxItems` per list, a `canDrop` function, and a cancelable `before-change` event, so your app has
  the last word on a move.
- **Keyboard and screen readers.** Space lifts the focused item, the arrow keys choose the place, Alt with an arrow key
  jumps to the next list or board, Space drops it, and the move is announced.
- **Persistence built in**: a `persist-request` event with the new positions, and a `persistKey` that keeps the positions across reloads.
- **Small.** The component is 17 KB gzipped (19 KB with the React wrapper), against about 490 KB for the whole
  [`@editora/ui-core`](https://www.npmjs.com/package/@editora/ui-core) catalog it comes from.
- **More than one board**: sortables with the same `group` take each other's cards, and a list can have a height of its
  own and scroll by itself.
- **Your own markup, with or without React**: custom cards, list headers and empty states, and a free `data` field on
  every item and list.
- **Translatable and quiet**: every text it shows or announces can be replaced (`labels`), and the hint line can be hidden.
- **Headless, for the markup you already have**: `createSortable(element)` and the `useSortable()` React hook add
  dragging (mouse, touch, keyboard, between lists, auto-scroll) to your own list, grid or board, in 5 KB gzipped and with
  no stylesheet. See [Headless](#headless-your-own-markup).

## Install

```bash
npm install @editora/ui-sortable
```

For the React wrapper, React is a peer dependency: `npm install @editora/ui-sortable react react-dom`.

## Quick start

Import the package once to register the element, then give it `lists` and `items`:

```html
<script type="importmap">
  {
    "imports": {
      "@editora/ui-sortable": "https://cdn.jsdelivr.net/npm/@editora/ui-sortable/dist/index.esm.js",
      "@editora/ui-core/sortable": "https://cdn.jsdelivr.net/npm/@editora/ui-core/dist/sortable.esm.js"
    }
  }
</script>
<ui-sortable></ui-sortable>

<script type="module">
  import '@editora/ui-sortable';

  const sortable = document.querySelector('ui-sortable');

  sortable.lists = [
    { id: 'backlog', label: 'Backlog' },
    { id: 'in-progress', label: 'In Progress' },
    { id: 'done', label: 'Done' }
  ];

  sortable.items = [
    { id: 'story-1', label: 'Audit onboarding', listId: 'backlog' },
    { id: 'story-2', label: 'Ship release notes', listId: 'in-progress' },
    { id: 'story-3', label: 'Review handoff', listId: 'done' }
  ];

  sortable.addEventListener('change', (event) => console.log('order', event.detail.items));
</script>
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-sortable/docs/images/quick-start.png" alt="Three lists, Backlog, In Progress and Done, each with one card" width="900">
</p>

The element does not move your data: it fires `change` with the new `items`, and you store them. With a bundler, drop the
import map and `import '@editora/ui-sortable'`; without one, the import map above is all it needs.

## React

```tsx
import { Sortable, type SortableItem, type SortableList } from '@editora/ui-sortable/react';

const lists: SortableList[] = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'done', label: 'Done' }
];

const items: SortableItem[] = [
  { id: 'story-1', label: 'Audit onboarding', listId: 'backlog' },
  { id: 'story-2', label: 'Ship release notes', listId: 'done' }
];

export default function Example() {
  return (
    <Sortable
      lists={lists}
      items={items}
      dropzoneStyle="container"
      onChange={(detail) => {
        console.log(detail.items);
      }}
    />
  );
}
```

`@editora/ui-sortable/react` is the wrapper on its own, without the rest of `@editora/ui-react`.

### A controlled board

Keep the items, and the selection, in state. This board has a template list that clones what you drag out of it, a
horizontal list, a nested item and a `persistKey` that remembers the positions:

```tsx
import * as React from 'react';
import { Sortable, type SortableItem, type SortableList } from '@editora/ui-sortable/react';

const lists: SortableList[] = [
  { id: 'templates', label: 'Templates', cloneOnDrag: true },
  { id: 'backlog', label: 'Backlog' },
  { id: 'active', label: 'In Progress' },
  { id: 'done', label: 'Done', orientation: 'horizontal' }
];

const initialItems: SortableItem[] = [
  { id: 'template-brief', label: 'Launch brief template', listId: 'templates', cloneOnDrag: true },
  { id: 'epic', label: 'Release epic', listId: 'backlog' },
  { id: 'brief', label: 'Draft launch brief', listId: 'backlog', parentId: 'epic' },
  { id: 'review', label: 'Design review', listId: 'active' }
];

export default function ReleaseBoard() {
  const [items, setItems] = React.useState(initialItems);
  const [selection, setSelection] = React.useState<string[]>(['epic']);

  return (
    <Sortable
      lists={lists}
      items={items}
      selection={selection}
      persistKey="release-board"
      onItemsChange={setItems}
      onSelectionChange={(detail) => setSelection(detail.selection)}
      onPersistRequest={(detail) => {
        console.log(detail.persistence.records);
      }}
    />
  );
}
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-sortable/docs/images/dragging.png" alt="The board while an item is dragged: the card is lifted under the pointer, its place in Backlog is an empty dashed slot, and a blue line in In Progress shows where it will land" width="900">
</p>

### A flat list

For a single list that only reorders, turn nesting off:

```tsx
import * as React from 'react';
import { Sortable, type SortableItem, type SortableList } from '@editora/ui-sortable/react';

const lists: SortableList[] = [
  { id: 'queue', label: 'Editorial Queue' }
];

const initialItems: SortableItem[] = [
  { id: 'headline', label: 'Headline polish', listId: 'queue' },
  { id: 'legal', label: 'Legal review', listId: 'queue' },
  { id: 'seo', label: 'SEO metadata', listId: 'queue' }
];

export default function FlatSortableQueue() {
  const [items, setItems] = React.useState(initialItems);

  return (
    <Sortable
      lists={lists}
      items={items}
      allowNesting={false}
      onItemsChange={setItems}
    />
  );
}
```

### Your own markup

`renderItem`, `renderListHeader` and `renderEmptyState` replace the default item, list header and empty message. The
context says whether the item is selected, how many items a list holds, and so on:

```tsx
import * as React from 'react';
import { Sortable, type SortableItem, type SortableList } from '@editora/ui-sortable/react';

const lists: SortableList[] = [
  { id: 'todo', label: 'To do' },
  { id: 'done', label: 'Done' }
];

const initialItems: SortableItem[] = [
  { id: 'brief', label: 'Write the brief', description: 'One page, with the audience.', listId: 'todo' },
  { id: 'review', label: 'Legal review', listId: 'todo' }
];

export default function CustomRendering() {
  const [items, setItems] = React.useState(initialItems);
  const [selection, setSelection] = React.useState<string[]>(['brief']);

  return (
    <Sortable
      lists={lists}
      items={items}
      selection={selection}
      onItemsChange={setItems}
      onSelectionChange={(detail) => setSelection(detail.selection)}
      renderItem={(item, context) => (
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <strong>{item.label}</strong>
            <span>{context.selected ? 'Selected' : 'Ready'}</span>
          </div>
          {item.description && <div>{item.description}</div>}
          <small>{context.list?.label}</small>
        </div>
      )}
      renderListHeader={(list, context) => (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <strong>{list.label}</strong>
          <span>{context.itemCount} items</span>
        </div>
      )}
      renderEmptyState={(list) => (
        <div>
          No items in {list.label} yet. Drag something here to get started.
        </div>
      )}
    />
  );
}
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-sortable/docs/images/custom.png" alt="Two lists with custom markup: a header showing the item count, cards showing Selected or Ready, and a custom message in the empty list" width="900">
</p>

### Refusing moves

A list can hold a limited number of items (`maxItems`, counted at every nesting level), `canDrop` decides whether items
may go somewhere, and `onBeforeChange` is the last word before anything changes. A place that is refused is never
highlighted, the keyboard skips it, and the card you are holding turns red over it:

```tsx
import * as React from 'react';
import { Sortable, type SortableItem, type SortableList } from '@editora/ui-sortable/react';

type Task = { reviewed: boolean };

const lists: SortableList[] = [
  { id: 'todo', label: 'To do' },
  { id: 'doing', label: 'Doing', maxItems: 2 },
  { id: 'done', label: 'Done' }
];

const initialItems: SortableItem[] = [
  { id: 'brief', label: 'Write the brief', listId: 'todo', data: { reviewed: true } },
  { id: 'budget', label: 'Approve the budget', listId: 'todo', data: { reviewed: false } },
  { id: 'launch', label: 'Plan the launch', listId: 'todo', data: { reviewed: true } },
  { id: 'assets', label: 'Collect the assets', listId: 'doing', data: { reviewed: true } }
];

export default function GuardedBoard() {
  const [items, setItems] = React.useState(initialItems);

  return (
    <Sortable
      lists={lists}
      items={items}
      allowNesting={false}
      // Only reviewed work goes to Done: over it the lifted card turns red, and a drop does nothing.
      canDrop={(drop) =>
        drop.targetListId !== 'done' || drop.items.every((item) => (item.data as Task).reviewed)
      }
      // The last word before anything changes: return false to cancel (here, at most two cards at a time).
      onBeforeChange={(detail) => detail.movedIds.length <= 2}
      onItemsChange={setItems}
    />
  );
}
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-sortable/docs/images/guard.png" alt="A board where Doing shows 1/2 and a card that was not reviewed is held over Done: the lifted card is outlined in red because Done will not take it" width="900">
</p>

`before-change` is a cancelable event (`detail` is what `change` will report, plus `target` and `clone`):
`event.preventDefault()` cancels the move, puts a dragged card back, and fires no `change`. `moveSelection()` returns
`false` when a move did not happen.

To make a move wait for your server, return a promise from `onBeforeChange` (or, without React, call
`event.detail.waitUntil(promise)` while handling `before-change`). Meanwhile the cards show at their new place, faded,
and nothing else can be dragged. The move is made, and `change` fires, when the promise resolves; it is undone when the
promise rejects or resolves to `false`:

```tsx
<Sortable
  lists={lists}
  items={items}
  // Save first: the card shows at its new place, faded, until the server answers.
  onBeforeChange={async (detail) => {
    const response = await fetch('/api/board', { method: 'PUT', body: JSON.stringify(detail.persistence) });
    return response.ok; // false puts the card back
  }}
  onItemsChange={setItems}
/>
```

A move between two boards waits in both, and is made in both or in neither. If you replace `items` or `lists` while a
move waits, that move is dropped.

### Without React

`renderItem`, `renderListHeader` and `renderEmptyState` are properties of the element too. Each returns a new DOM node, a
string of HTML (escape anything that came from a user), or nothing to keep the built-in markup. A card is drawn again when
its `data` changes and when it is selected or deselected:

```html
<script type="importmap">
  {
    "imports": {
      "@editora/ui-sortable": "https://cdn.jsdelivr.net/npm/@editora/ui-sortable/dist/index.esm.js",
      "@editora/ui-core/sortable": "https://cdn.jsdelivr.net/npm/@editora/ui-core/dist/sortable.esm.js"
    }
  }
</script>
<ui-sortable></ui-sortable>

<script type="module">
  import '@editora/ui-sortable';

  const board = document.querySelector('ui-sortable');

  board.lists = [
    { id: 'todo', label: 'To do', maxItems: 3 },
    { id: 'done', label: 'Done' }
  ];

  board.items = [
    { id: 'acme', label: 'Invoice Acme', listId: 'todo', data: { amount: 1200 } },
    { id: 'globex', label: 'Quote Globex', listId: 'todo', data: { amount: 450 } },
    { id: 'initech', label: 'Chase Initech', listId: 'done', data: { amount: 80 } }
  ];

  // Draw each card yourself. Return a new DOM node (or a string of HTML you have escaped).
  board.renderItem = (item, { selected }) => {
    const row = document.createElement('div');
    row.style.cssText = 'display: flex; justify-content: space-between; gap: 12px';

    const name = document.createElement('strong');
    name.textContent = item.label;

    const amount = document.createElement('span');
    amount.textContent = `$${item.data.amount}${selected ? ' (selected)' : ''}`;

    row.append(name, amount);
    return row;
  };

  // Say no before a move happens: nothing over $1,000 goes to Done.
  board.canDrop = ({ targetListId, items }) =>
    targetListId !== 'done' || items.every((item) => item.data.amount <= 1000);

  board.addEventListener('change', (event) => console.log('moved', event.detail.movedIds));
</script>
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-sortable/docs/images/vanilla.png" alt="Two lists whose cards were drawn by a JavaScript function, each showing a name and an amount, and a To do header counting 2/3" width="900">
</p>

### Two boards

Give two sortables the same `group` and a card held over one of them can be dropped in the other. Each one reports its own
`change` (the one it left with `external.direction === 'out'`, the one it reached with `'in'`), so each keeps its own state;
`onBeforeChange` on either can cancel the move, and the other one's `canDrop` and `maxItems` apply:

```tsx
import * as React from 'react';
import { Sortable, type SortableItem, type SortableList } from '@editora/ui-sortable/react';

const backlogLists: SortableList[] = [{ id: 'backlog', label: 'Backlog' }];
const sprintLists: SortableList[] = [{ id: 'sprint', label: 'This sprint', maxItems: 3, maxHeight: 280 }];

export default function TwoBoards() {
  const [backlog, setBacklog] = React.useState<SortableItem[]>([
    { id: 'audit', label: 'Audit onboarding', listId: 'backlog' },
    { id: 'notes', label: 'Ship release notes', listId: 'backlog' },
    { id: 'handoff', label: 'Review handoff', listId: 'backlog' }
  ]);
  const [sprint, setSprint] = React.useState<SortableItem[]>([
    { id: 'login', label: 'Fix login', listId: 'sprint' },
    { id: 'docs', label: 'Write docs', listId: 'sprint' }
  ]);

  // Sortables with the same group take each other's cards. Each one reports its own change,
  // so each keeps its own state.
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignItems: 'start' }}>
      <Sortable lists={backlogLists} items={backlog} group="planning" allowNesting={false} onItemsChange={setBacklog} />
      <Sortable lists={sprintLists} items={sprint} group="planning" allowNesting={false} onItemsChange={setSprint} />
    </div>
  );
}
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-sortable/docs/images/two-boards.png" alt="Two sortables side by side: a card of the Backlog is held over This sprint, which marks with a blue line the place between its cards where it would land" width="900">
</p>

Ids must be unique across the group (a drop onto a board that already has one of the ids is refused; a copy gets a fresh
id there). From the keyboard, lift a card with Space and press **Alt** with an arrow key: it jumps to the
next (or previous) list, in this board and then in the next board of the group, in page order. Lists that are full or
refuse the card are skipped. The arrow keys then choose the place in that list, and Space or Enter drops the card there.
For code there is `moveSelectionTo(otherSortable, { targetListId, beforeId?, parentId?, clone? })`.

## Headless: your own markup

When you already render the list yourself (your components, your CSS, your state), use the headless entry instead of the
component. It adds dragging to the children of an element, and nothing else: no markup, no stylesheet, no ui-core. It is
5 KB gzipped (the component is 24 KB).

```html
<ul id="tasks" aria-label="Tasks">
  <li data-id="brief">Write the brief</li>
  <li data-id="copy">Review the copy</li>
  <li data-id="ship">Ship it</li>
</ul>

<style>
  #tasks { list-style: none; padding: 0; width: 280px; font: 15px system-ui, sans-serif; }
  #tasks li { padding: 10px 14px; margin: 6px 0; border: 1px solid #d0d7de; border-radius: 8px; background: #fff; cursor: grab; }
</style>

<script type="module">
  import { createSortable } from '@editora/ui-sortable/headless';

  // Your own list: drag an item, or focus one and press Space, then the arrow keys.
  const list = createSortable(document.getElementById('tasks'), {
    onSort: () => console.log('order', list.toArray().join(', '))
  });
</script>
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-sortable/docs/images/headless.png" alt="A plain list of three tasks; the second, Review the copy, is lifted and follows the pointer with a shadow while its place in the list stays faded" width="320">
</p>

A drag follows the pointer with a copy of the item while the others slide aside; Escape puts it back. On touch, an item
lifts after a short press, so a swipe still scrolls the page. From the keyboard, Space picks up the focused item, the
arrow keys move it (Up and Down in a column, Left and Right in a row, all four in a grid), Home and End jump, Space drops
and Escape cancels; each step is announced to screen readers. Near the edge of a scrolling list or of the window, the
list scrolls. A click on an item is still a click, and a press in a field or a link inside it is left alone.

### In React

`useSortable` gives you a `ref` for the list element and calls `onChange` with the reordered array. React keeps
rendering the list: after a drop the elements go back where React put them, and your state decides the order.

```tsx
import { useState } from 'react';
import { useSortable } from '@editora/ui-sortable/headless/react';

type Task = { id: string; title: string };

const card = { padding: '10px 14px', margin: '6px 0', border: '1px solid #d0d7de', borderRadius: 8, background: '#fff', cursor: 'grab' };

export default function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([
    { id: 'brief', title: 'Write the brief' },
    { id: 'copy', title: 'Review the copy' },
    { id: 'ship', title: 'Ship it' }
  ]);
  // Your markup and your state: after a drop, onChange gets the reordered array.
  const { ref } = useSortable({ items: tasks, onChange: setTasks });

  return (
    <ul ref={ref} aria-label="Tasks" style={{ listStyle: 'none', padding: 0, width: 280 }}>
      {tasks.map((task) => (
        <li key={task.id} style={card}>
          {task.title}
        </li>
      ))}
    </ul>
  );
}
```

Lists with the same `group` take each other's items. Each list keeps its own state: a move between two lists calls the
`onChange` of both, one without the item and one with it.

```tsx
import { useState } from 'react';
import { useSortable } from '@editora/ui-sortable/headless/react';

type Card = { id: string; title: string };

function Column({ title, initial }: { title: string; initial: Card[] }) {
  const [cards, setCards] = useState(initial);
  // Columns with the same group take each other's cards; each one keeps its own state.
  const { ref } = useSortable({ items: cards, onChange: setCards, group: 'board' });

  return (
    <section style={{ width: 220, padding: 12, borderRadius: 10, background: '#f3f4f6' }}>
      <h3 style={{ margin: '0 0 8px', font: '600 14px system-ui' }}>{title}</h3>
      <ul ref={ref} aria-label={title} style={{ listStyle: 'none', margin: 0, padding: 0, minHeight: 48 }}>
        {cards.map((card) => (
          <li key={card.id} style={{ padding: '10px 12px', margin: '6px 0', borderRadius: 8, background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,0.08)', cursor: 'grab' }}>
            {card.title}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Board() {
  return (
    <div style={{ display: 'flex', gap: 16, font: '14px system-ui' }}>
      <Column title="To do" initial={[{ id: 'brief', title: 'Write the brief' }, { id: 'copy', title: 'Review the copy' }]} />
      <Column title="Done" initial={[{ id: 'kickoff', title: 'Kick-off call' }]} />
    </div>
  );
}
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-sortable/docs/images/headless-board.png" alt="Two columns, To do and Done; the card Review the copy is being dragged from To do into Done" width="520">
</p>

### Headless options

`createSortable(element, options)` and `useSortable({ items, onChange, ...options })` take:

| Option | |
| --- | --- |
| `itemSelector` | Which children are items (a selector); the others (a header, say) stay put. All of them by default. |
| `handle` | Start a pointer drag only from this part of an item, such as a grip icon. The handle is also what keyboard users focus. |
| `group` | Lists with the same group exchange items. |
| `id` | The list's id in events; its `data-sortable-id` or `id` otherwise. |
| `direction` | `'vertical'`, `'horizontal'` or `'grid'`, for the arrow keys. Worked out from the layout otherwise. |
| `disabled` | Turn it off for now. |
| `canMove(move)` | Return `false` to refuse a move (`{ item, from, to, newIndex }`): a full list, a locked item. |
| `animation` | How long the others take to slide aside, in ms. `150`; none with `prefers-reduced-motion`. |
| `touchDelay`, `threshold` | The press before a touch drag (`200` ms), and how far a mouse moves before a press is a drag (`4` px). |
| `keyboard` | `false` leaves the keys alone, and the items are not made focusable. |
| `ghostClass`, `placeholderClass` | Classes for the copy that follows the pointer and for the item left in place, instead of the built-in look. |
| `getId(item)` | Each item's id; its `data-id` or `id` otherwise. |
| `announcements` | What screen readers are told (`lifted`, `moved`, `movedToList`, `dropped`, `cancelled`, `instructions`), for another language. |
| `revert` | `createSortable` only: put the elements back after a drop and leave the reordering to you (`useSortable` does this). |

The callbacks, for `createSortable` (`useSortable` takes `onStart` and `onEnd` too):

| Callback | |
| --- | --- |
| `onSort(event)` | The order changed: `{ type, item, itemId, from, to, fromId, toId, oldIndex, newIndex, source }`. `type` is `'update'` within a list; between lists the list it left gets `'remove'` and the list it joined `'add'`. |
| `onStart(event)`, `onEnd(event)` | A drag or keyboard move began, and ended; `onEnd` also says whether anything `changed` and whether it was `cancelled`. |

The list it returns has `toArray()` (the ids in order), `sort(ids)`, `update(options)` and `destroy()`. Style the item
being dragged with `[data-sortable-dragging]` and the copy with `[data-sortable-ghost]`. `moveItem(array, from, to)`,
`moveBetween(from, to, fromIndex, toIndex)` and `applySortEvent(lists, event)` reorder plain arrays, for state kept outside
React. Both entries import on the server, where `createSortable` returns a list that does nothing.

## Items and lists

| Item field | |
| --- | --- |
| `id`, `label`, `listId` | Required: the item's id, its text and the list it is in. |
| `parentId` | The id of the item this one is nested under. |
| `description` | A second line of text. |
| `cloneOnDrag` | Dragging this item leaves it where it is and drops a copy. |
| `disabled`, `dragDisabled`, `hidden` | Disable the item, stop it being dragged, or hide it. |
| `data` | Anything of yours that can be written as JSON. It travels with the item through moves and copies and comes back in every event, so you do not need a side table. What you get back is a copy. |

| List field | |
| --- | --- |
| `id`, `label` | Required. |
| `description`, `emptyLabel` | A line under the title, and the text of the empty state. |
| `orientation` | `'vertical'` (the default) or `'horizontal'`. |
| `cloneOnDrag` | Items dragged out of this list are copied. |
| `disabled` | Turn the list off. |
| `accepts` | The ids of the lists it takes items from (the lists of another sortable count too). |
| `maxHeight` | The tallest its cards can be before the list scrolls by itself: a number of px or a CSS length such as `"20rem"`. Holding a card at its edge scrolls it, and the keyboard keeps the focused card in view. |
| `maxItems` | The most items it can hold. A move or copy that would go past it is refused; the header shows `3/5`. |
| `data` | Anything of yours that can be written as JSON, as on items. |

## Options

| React prop | Attribute | |
| --- | --- | --- |
| `lists`, `items` | `lists`, `items` | The data. In HTML, set them as properties or as JSON attributes. |
| `selection` | `selection` | The selected item ids. |
| `allowNesting` | `allow-nesting` | Allow dropping an item inside another. |
| `group` | `group` | Sortables with the same group take each other's cards (see Two boards). |
| `listMaxHeight` | `list-max-height` | `maxHeight` for every list that does not set its own. |
| `nestTrigger` | `nest-trigger` | What it takes to nest with the pointer: `gutter` (the default: hold Alt, or drop on the far side of a card), `modifier` (hold Alt) or `area` (the middle of any card, as before). Without it the top half of a card is "before it" and the bottom half "after it". |
| `touchHoldDelay` | `touch-hold-delay` | Milliseconds a finger must rest on a card before it lifts (for cards dragged by their body); `0` lifts at once. Default `350`. The built-in handle always lifts at once. |
| `labels` | `labels` | Replacements for any of its texts: `{ hintHandle, selectedMany, badgeSelected, announceMovedOne, listFull, ... }`. `{count}`, `{label}`, `{list}` and `{max}` are filled in. |
| `hideToolbar` | `hide-toolbar` | Hide the hint and the selection count from sight (screen readers still get the hint). |
| `canDrop` | `canDrop` (property) | A function that is given `{ items, movedIds, targetListId, parentId, beforeId, mode, clone, from? }` (`from` is the other sortable, for a card that comes from one) and returns whether they may go there. |
| `dropzoneStyle` | `dropzone-style` | `indicator` (an insertion rail, the default) or `container` (the whole list highlights). |
| `dropIndicatorVisibility` | `drop-indicator-visibility` | `active` or `always`. |
| `dragPreviewSize` | `drag-preview-size` | The card that follows the pointer: `match-item` (the card's own size) or `compact` (narrower, title only). |
| `dragHandleMode` | `drag-handle-mode` | `handle` (drag by the grip) or `item` (drag anywhere on the card). |
| `dragHandleSelector` | `drag-handle-selector` | A selector for your own drag handle. |
| `persistKey` | `persist-key` | Keep where each item is in `localStorage` under this key, and restore it on load. |
| `filterQuery`, `sort`, `allowFilteredDrag` | `filter-query`, `sort`, `allow-filtered-drag` | Filter the items, sort them (`manual` or `label`), and allow dragging while filtered. |
| `showSelectionBadge` | `show-selection-badge` | Show the *Selected* badge on selected items. |
| `disabled` | `disabled` | Turn the whole component off. |

The React wrapper also takes `itemRadius`, `handleRadius`, `listGap` and `itemSpacing` for the look.

## Nesting, touch and keyboard

With nesting on (the default), the top half of a card is "before it" and the bottom half "after it", so dragging onto a
card always reorders. To drop an item *inside* another, hold **Alt** (Option) or drop on the far side of the card (its
right, in a left-to-right page): the card highlights before you let go. Set `nestTrigger="area"` for the old rule, where the
middle of a card nests, or `allowNesting={false}` to turn it off. The keyboard has an explicit "Nest inside" destination, so it
needs none of this.

A card dragged by its body (`dragHandleMode="item"`, or your own handle) is lifted on touch by holding it for a third of a
second; a finger that moves first scrolls the page, and a tap still selects. The built-in handle lifts at once.

## Look and layout

Lists sit side by side and the board scrolls sideways when they do not fit (each list is at least 260px wide;
change it with `--ui-sortable-list-min-size`). Holding a card at the edge of the board scrolls it. A card you pick up is
lifted under the pointer, its place stays as an empty slot, and a thin line shows where it will land.

The colours come from `--ui-color-primary`, `--ui-color-surface`, `--ui-color-text`, `--ui-color-muted` and
`--ui-color-border`; set them on the element or a parent to theme it, dark included. The parts `root`, `toolbar`,
`lists`, `list`, `items`, `item`, `handle`, `dropzone` and `drag-ghost` can be styled from outside:

```css
/* Stack the lists instead of scrolling them sideways. */
ui-sortable::part(lists) {
  grid-auto-flow: row;
  overflow: visible;
}
```

A list can scroll by itself instead: `maxHeight` on a list, or `listMaxHeight` for all of them.

## Events

| Event | React prop | `detail` |
| --- | --- | --- |
| `before-change` | `onBeforeChange` | Cancelable. The same as `change`, before it is applied, plus `target`, `clone` and `waitUntil(promise)`. In React return `false` to cancel, or a promise to wait for it. |
| `change` | `onChange` | `{ items, lists, selection, previousSelection, movedIds, source, operation, persistence, external? }`. `external` (`{ direction, peer }`, where `direction` is `'in'` or `'out'`) is only there when the items crossed between two sortables. `source` is `pointer`, `keyboard`, `api` or `restore`; `operation` is `reorder`, `transfer`, `nest` or `clone`. |
| | `onItemsChange` | The new `items` array. |
| `selection-change` | `onSelectionChange` | `{ selection, previousSelection }` |
| `persist-request` | `onPersistRequest` | The same detail as `change`: `persistence.records` is `[{ id, listId, parentId, index }]`, ready to save. |

## Methods

On the element (or a ref to it): `select(ids)`, `clearSelection()`, `moveSelection({ targetListId, beforeId?, parentId?, mode?, clone? })`
(which returns whether anything moved), `moveSelectionTo(otherSortable, options)` (the same into another sortable), `focusItem(id)`, `cancelDrag()` and `getPersistenceSnapshot()`. The properties
`canDrop`, `labels`, `renderItem`, `renderListHeader` and `renderEmptyState` can be set on it as well.

## Keyboard

Focus an item, then press **Space** to lift it, the **arrow keys** to choose where it goes, and **Space** again to drop
it. The result is announced to screen readers ("Item reordered in Editorial Queue."), and a hint above the lists
explains the keys.

## Types

`@editora/ui-sortable` re-exports `UISortable`, `UISortableList`, `UISortableItem`, `UISortableChangeDetail`,
`UISortableBeforeChangeDetail`, `UISortableDropInfo`, `UISortableLabels`, `UISortableNestTrigger` and
`UISortableDropzoneStyle`, among others. `@editora/ui-sortable/react` exports `Sortable`, `SortableList`, `SortableItem`,
`SortableChangeDetail`, `SortableBeforeChangeDetail`, `SortableDropInfo`, `SortableLabels`, `SortableNestTrigger` and
`SortableDropzoneStyle`. `@editora/ui-sortable/headless` exports `Sortable`, `SortableOptions`, `SortableEvent`,
`SortableEndEvent`, `SortableMove` and `SortableAnnouncements`, and `@editora/ui-sortable/headless/react` the same plus
`UseSortableOptions`. The typings are built from the source.

## Server rendering

Both entries can be imported on the server: loading them does not touch the DOM, and the custom element is defined only
in the browser. On the server `Sortable` from `@editora/ui-sortable/react` renders an empty `<ui-sortable>` tag; the lists
and items are applied in the browser, once the element is defined and the component has mounted. A `'use client'` file
that renders it is still rendered on the server first (Next.js does this); that render produces the empty tag and does
not fail.

## Part of Editora

This is the sortable of [`@editora/ui-core`](https://www.npmjs.com/package/@editora/ui-core) as its own install. The same
component is also in [`@editora/ui-react`](https://www.npmjs.com/package/@editora/ui-react) and in the web components
catalog.

## License

MIT © [Ajay Kumar](https://github.com/ajaykr089)
