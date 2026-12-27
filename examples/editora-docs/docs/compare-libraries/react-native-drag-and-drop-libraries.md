---
title: "react-native-draggable-flatlist alternatives (2026)"
sidebar_label: React Native drag and drop
sidebar_position: 6
description: "Draggable lists, grids and boards for React Native: react-native-sortables, reorderable-list, reanimated-dnd, drax and Editora compared."
keywords: [react-native-draggable-flatlist alternative, react native drag and drop, react native sortable list, react native kanban board, expo drag and drop list, react-native-sortables, react native reorder list, draggable list expo go]
---

# react-native-draggable-flatlist alternatives

`react-native-draggable-flatlist` made drag and drop easy in React Native and still has 501,000 downloads a week. Its last release was in May 2025, and 235 issues were open when we looked. Several younger libraries now cover more.

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## The short answer

- **Reorder a grid or tags, with Reanimated in your app already**: [react-native-sortables](#react-native-sortables).
- **Reorder a long FlatList**: [react-native-reorderable-list](#react-native-reorderable-list).
- **Boards with columns, screen readers, or no Reanimated**: [`@editora/react-native-sortable`](#editora-sortable).
- **Free dragging onto targets**: [reanimated-dnd or drax](#free-dragging-reanimated-dnd-and-drax).

## At a glance

| | Editora | sortables | reorderable-list | reanimated-dnd | drax | draggable-flatlist |
| --- | --- | --- | --- | --- | --- | --- |
| Version | Not on npm yet | 1.11.1 | 0.18.3 | 2.0.0 | 1.1.0 | 4.0.3 |
| Released | In the next release | December 2026 | November 2026 | March 2026 | March 2026 | May 2025 |
| Downloads a week | None yet | 289,000 | 139,000 | 43,000 | 39,000 | 501,000 |
| Needs Reanimated and Gesture Handler | No | Yes | Yes | Yes | Yes | Yes |
| List | Yes | Yes | Yes | Yes | Yes | Yes |
| Grid | Yes | Yes | No | Yes | Yes | No |
| Tags of different widths | Yes | Yes (Flex) | No | No | See its docs | No |
| Between lists, boards | Yes, columns move too | No | No | Drop targets | Experimental | No |
| Several items at once | Yes | No | No | No | No | No |
| Screen readers described in its README | Yes, with moves | No | No | No | Labels, reduced motion | No |
| Free drag and drop | Drop areas for items | No | No | Yes | Yes | No |

All six are MIT, and none has native code of its own. They can run in Expo Go when the versions of Reanimated and Gesture Handler in it fit. "No" means that the project's README does not list it.

## Editora sortable

[`@editora/react-native-sortable`](../react-native/sortable.md) has lists, grids, tags and boards and installs nothing else:

```tsx
import { SortableList } from '@editora/react-native-sortable';

<SortableList
  data={tasks}
  keyExtractor={(task) => task.id}
  getLabel={(task) => task.title}
  onChange={(next) => setTasks(next)}
  gap={8}
  renderItem={({ item }) => <Text style={{ padding: 16 }}>{item.title}</Text>}
/>
```

**Better at**: whole tasks. Cards move between columns and columns move too, several selected items go together, some items can stay fixed, and your server can refuse a move afterwards. With a screen reader, items move through actions instead of a drag. Long lists draw only what is near the screen.

**Worse at**: custom motion. Reanimated runs your own animations on the UI thread, and libraries built on it let you change every detail. This one gives you a style for the held item and little more. It needs the New Architecture, and it is new.

## react-native-sortables

[react-native-sortables](https://github.com/MatiPl01/react-native-sortables) is the most active of the group. Grid and Flex layouts, items of different sizes, haptic feedback, and animations for added and removed items. It takes children, not a virtualized list, so it fits a few dozen items better than thousands.

## react-native-reorderable-list

[react-native-reorderable-list](https://github.com/omahili/react-native-reorderable-list) extends `FlatList`, vertical or horizontal, also nested. It is the most direct replacement for draggable-flatlist. It is still 0.x, and its README says minor versions may break the API.

## Free dragging: reanimated-dnd and drax

[react-native-reanimated-dnd](https://github.com/entropyconquers/react-native-reanimated-dnd) and [react-native-drax](https://github.com/nuclearpasta/react-native-drax) are toolkits: draggable things, drop zones, collision rules and many events. Choose them for a game board or a planner, where "sort a list" is not the task. Drax marks its reordering across lists as experimental.

## Moving from draggable-flatlist to Editora

| draggable-flatlist | Editora |
| --- | --- |
| `onDragEnd={({ data }) => setData(data)}` | `onChange={(data) => setData(data)}` |
| `drag` in `renderItem`, called on long press | Long press is built in; or a handle |
| `isActive` | `held` |
| `NestableScrollContainer` | See [lists in a page that scrolls](../react-native/sortable.md) |
| `numColumns` is not supported | `numColumns={3}` |

## On the web too?

See [react-beautiful-dnd alternatives](./react-beautiful-dnd-alternatives.md).

## Sources

- npm: [react-native-draggable-flatlist](https://www.npmjs.com/package/react-native-draggable-flatlist), [react-native-sortables](https://www.npmjs.com/package/react-native-sortables), [react-native-reorderable-list](https://www.npmjs.com/package/react-native-reorderable-list), [react-native-reanimated-dnd](https://www.npmjs.com/package/react-native-reanimated-dnd), [react-native-drax](https://www.npmjs.com/package/react-native-drax)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
