---
title: "react-beautiful-dnd is deprecated: alternatives (2026)"
sidebar_label: react-beautiful-dnd alternatives
sidebar_position: 11
description: "react-beautiful-dnd is deprecated and stops at React 18. Compare the drop-in fork @hello-pangea/dnd, dnd-kit, Pragmatic, SortableJS and Editora."
keywords: [react-beautiful-dnd alternative, react-beautiful-dnd deprecated, react-beautiful-dnd react 19, hello-pangea dnd, dnd-kit alternative, react drag and drop library, react kanban board library, accessible drag and drop react, sortablejs alternative]
---

# react-beautiful-dnd is deprecated: alternatives

`react-beautiful-dnd` still has 2 million downloads a week. Its last release was in August 2022, npm marks it as deprecated, and Atlassian has archived the repository. Its peer dependencies end at React 18, so an app on **React 19** cannot install it without forcing npm.

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## The short answer

- **You want it to keep working**: [`@hello-pangea/dnd`](#hello-pangeadnd). Change the import and you are nearly done.
- **You build something of your own**: [dnd-kit](#dnd-kit), or [Pragmatic drag and drop](#pragmatic-drag-and-drop) if you don't use React.
- **You want a finished board with keyboard support in any framework**: [`@editora/ui-sortable`](#editora-sortable).

## At a glance

| | hello-pangea/dnd | dnd-kit | Pragmatic | SortableJS | Editora Sortable |
| --- | --- | --- | --- | --- | --- |
| Package | `@hello-pangea/dnd` | `@dnd-kit/core`, new: `@dnd-kit/react` | `@atlaskit/pragmatic-drag-and-drop` | `sortablejs` | `@editora/ui-sortable` |
| Version | 18.0.1 | 6.3.1, 0.5.4 | 4.0.2 | 1.15.7 | 0.3.5 |
| Released | February 2025 | December 2024, December 2026 | December 2026 | February 2026 | December 2026 |
| Downloads a week | 7.5 million | 45 million | 3.5 million | 5.3 million | 692 |
| License | Apache-2.0 | MIT | Apache-2.0 | MIT | MIT |
| Frameworks | React | React; the new version has other adapters | Any | Any | Any; React wrapper |
| Same API as react-beautiful-dnd | Yes | No | No, has a migration package | No | No |
| React 19 | Yes | Yes | Yes | Not tied to React | Yes |
| Lists and boards | Yes | You compose them | You compose them | Yes | Yes |
| Grids | No | Yes | Yes | Yes | With the headless hook |
| Keyboard dragging | Built in | Built in, you set it up | You add other controls | Not in its README | Built in |
| Several items at once | A pattern you write | You write it | You write it | Plugin | Built in |
| Nested items | No | You write it | You write it | Yes | Built in |
| Virtual lists | Yes | Yes | Yes | No | No |

## @hello-pangea/dnd

[@hello-pangea/dnd](https://github.com/hello-pangea/dnd) is a community fork with the same components, the same smooth movement and the same excellent keyboard and screen reader support:

```diff
- import { DragDropContext, Droppable, Draggable } from 'react-beautiful-dnd';
+ import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
```

For an existing app this is almost always the best step. Its limits are the original's: vertical and horizontal lists, no grids, no nesting. The last release was in February 2025.

## dnd-kit

[dnd-kit](https://github.com/clauderic/dnd-kit) is a toolkit: sensors, collision rules and a sortable preset. It fits grids, canvases and unusual interactions. Note the two generations. `@dnd-kit/core` is what most tutorials use and had its last release in December 2024; the rewrite, `@dnd-kit/react`, is still 0.x.

## Pragmatic drag and drop

[Pragmatic drag and drop](https://github.com/atlassian/pragmatic-drag-and-drop) is what Atlassian itself uses now, in Trello and Jira. The core is tiny (about 4.7 kB) and works with any framework. It uses the browser's own drag and drop, so there is no keyboard dragging: you add menus or buttons for it, and Atlassian publishes good guidelines.

## SortableJS

[SortableJS](https://github.com/SortableJS/Sortable) needs no framework and has been reliable for over ten years. It moves DOM nodes itself, which can fight with React, so use a wrapper there. Plan keyboard access separately.

## Editora Sortable

[`@editora/ui-sortable`](../ui-react/api/sortable.md) is a component, not a toolkit. Give it lists and items, and store what comes back:

```tsx
import { Sortable } from '@editora/ui-sortable/react';

<Sortable
  lists={[{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }]}
  items={items}
  onChange={(detail) => setItems(detail.items)}
/>
```

**Better at**: boards without assembly. Move between lists, select several cards, nest and clone, set a limit for a list, refuse a move, and use all of it with the keyboard, with announcements for screen readers. It is a web component, so Vue, Svelte and plain HTML work as well. About 17 kB gzipped. For your own markup there is a `useSortable` hook of 5 kB.

**Worse at**: very long lists, because it does not virtualize, and free-form canvases. Its community is tiny next to all the others here.

## What about react-dnd?

[react-dnd](https://github.com/react-dnd/react-dnd) still has 5.4 million downloads a week, but its last release was in April 2022. We would not start a new project with it.

## On phones too?

See [drag and drop for React Native](./react-native-drag-and-drop-libraries.md).

## Sources

- Deprecation: [react-beautiful-dnd on npm](https://www.npmjs.com/package/react-beautiful-dnd), [the announcement](https://github.com/atlassian/react-beautiful-dnd/issues/2672)
- npm: [@hello-pangea/dnd](https://www.npmjs.com/package/@hello-pangea/dnd), [@dnd-kit/core](https://www.npmjs.com/package/@dnd-kit/core), [@dnd-kit/react](https://www.npmjs.com/package/@dnd-kit/react), [@atlaskit/pragmatic-drag-and-drop](https://www.npmjs.com/package/@atlaskit/pragmatic-drag-and-drop), [sortablejs](https://www.npmjs.com/package/sortablejs), [@editora/ui-sortable](https://www.npmjs.com/package/@editora/ui-sortable)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
