---
title: React Native drag and drop lists and boards
sidebar_label: Drag and drop
sidebar_position: 9
description: "Drag-and-drop lists, grids, tags and boards for React Native and Expo: long press or handles, moves between lists, several items at once, no native code."
keywords: [react native drag and drop, sortable list, draggable flatlist, kanban board, reorder, expo]
---

# React Native drag and drop lists and boards

**Package:** `@editora/react-native-sortable`

Drag-and-drop lists, grids, tags and boards for React Native and Expo.

![A card held between two columns of a board on an iPhone, and a photo held over an album with an Add tile and tags on an Android phone](/img/react-native/sortable.webp)

- **Lists** that scroll down or sideways, **grids**, **tags** of different widths, and **boards** with columns
- Start with a **long press** on the item, or at once with a **handle**
- Items of any size, also of different sizes; long lists, grids and tags draw only what is near the screen, also in a page that scrolls
- Scrolls by itself when the item comes near an edge
- Move the **columns** of a board, too
- Move **several selected items** at once, also from different lists
- Move items **between lists**, or drop them on an area such as a bin
- Items that **stay at their place**, such as an "Add" tile at the end
- A move can be **refused**, at once or after your server says no
- Works with a **screen reader**, from right to left, and with reduced motion
- No native code and no other dependencies: it runs in Expo Go

## Install

```bash
npm install @editora/react-native-sortable
```

It needs React Native 0.76 or newer and React 18 or newer.

## A list

```tsx
import { useState } from 'react';
import { Text } from 'react-native';
import { SortableList } from '@editora/react-native-sortable';

type Task = { id: string; title: string };

export function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([
    { id: '1', title: 'Buy milk' },
    { id: '2', title: 'Call Ana' },
  ]);
  return (
    <SortableList
      data={tasks}
      keyExtractor={(task) => task.id}
      onChange={(next) => setTasks(next)}
      getLabel={(task) => task.title}
      gap={8}
      renderItem={({ item, held }) => (
        <Text style={{ padding: 16, backgroundColor: held ? '#dbeafe' : '#f1f5f9' }}>{item.title}</Text>
      )}
      style={{ flex: 1 }}
    />
  );
}
```

The new order shows at once, before your state has changed. Keys must be unique and stay with their item.

Use `horizontal` for a list that scrolls sideways, and `numColumns={3}` for a grid. Space between items is best given as `gap`; padding around them goes in `contentContainerStyle`. `renderItem` is only called again when the item, its index or `renderItem` itself changes, so define it outside of the component or with `useCallback` for a long list.

## Tags

With `wrap`, items are as wide as they are and take as many rows as they need.

```tsx
import { useState } from 'react';
import { Text } from 'react-native';
import { SortableList } from '@editora/react-native-sortable';

export function Tags({ start }: { start: string[] }) {
  const [tags, setTags] = useState(start);
  return (
    <SortableList
      wrap
      gap={8}
      data={tags}
      keyExtractor={(tag) => tag}
      getLabel={(tag) => tag}
      onChange={(next) => setTags(next)}
      renderItem={({ item }) => <Text style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 16, backgroundColor: '#e0e7ff' }}>{item}</Text>}
    />
  );
}
```

## Items that stay at their place

`isFixed` keeps an item where it is: it cannot be dragged, and the others move around it. At the end of a list it stays the last one, also when the list gets longer. That is how a grid gets an "Add" tile:

```tsx
import { Pressable, Text } from 'react-native';
import { SortableList } from '@editora/react-native-sortable';

const ADD = 'add';

export function Photos({ names, onChange, onAdd }: { names: string[]; onChange: (names: string[]) => void; onAdd: () => void }) {
  return (
    <SortableList
      numColumns={3}
      gap={8}
      data={[...names, ADD]}
      keyExtractor={(name) => name}
      isFixed={(name) => name === ADD}
      onChange={(next) => onChange(next.filter((name) => name !== ADD))}
      renderItem={({ item }) => (item === ADD ? <Pressable onPress={onAdd} accessibilityRole="button"><Text>Add a photo</Text></Pressable> : <Text>{item}</Text>)}
    />
  );
}
```

An item for which `canDrag` gives `false` cannot be dragged either, but makes room for the others.

## With a handle

The rest of the item is free to be pressed or scrolled.

```tsx
import { Text, View } from 'react-native';
import { SortableHandle, SortableList } from '@editora/react-native-sortable';

type Song = { id: string; title: string };

export function Playlist({ songs, onChange }: { songs: Song[]; onChange: (songs: Song[]) => void }) {
  return (
    <SortableList
      activation="handle"
      data={songs}
      keyExtractor={(song) => song.id}
      getLabel={(song) => song.title}
      onChange={(next) => onChange(next)}
      renderItem={({ item }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <SortableHandle style={{ padding: 12 }}>
            <Text>≡</Text>
          </SortableHandle>
          <Text>{item.title}</Text>
        </View>
      )}
    />
  );
}
```

## A board

```tsx
import { useState } from 'react';
import { Text } from 'react-native';
import { SortableBoard, SortableDropArea, SortableHandle, type SortableColumn } from '@editora/react-native-sortable';

type Card = { id: string; title: string };

export function Board({ start }: { start: SortableColumn<Card>[] }) {
  const [columns, setColumns] = useState(start);
  return (
    <SortableBoard
      columns={columns}
      keyExtractor={(card) => card.id}
      getLabel={(card) => card.title}
      onChange={(next) => setColumns(next)}
      renderItem={({ item }) => <Text style={{ padding: 12, backgroundColor: 'white' }}>{item.title}</Text>}
      onColumnMove={(next) => setColumns(next)}
      renderColumnHeader={(column) => (
        <SortableHandle>
          <Text>≡ {column.title} ({column.items.length})</Text>
        </SortableHandle>
      )}
      renderEmpty={() => <Text>Nothing here yet</Text>}
      columnStyle={{ padding: 8, backgroundColor: '#f1f5f9', borderRadius: 12 }}
    >
      <SortableDropArea<Card>
        onDrop={(card) => setColumns((all) => all.map((one) => ({ ...one, items: one.items.filter(({ id }) => id !== card.id) })))}
      >
        {({ over, dragging }) => dragging && <Text style={{ padding: 20, backgroundColor: over ? 'red' : 'pink' }}>Remove</Text>}
      </SortableDropArea>
    </SortableBoard>
  );
}
```

`onChange` gives new columns; those that did not change are the same objects as before. Any other fields you put on a column are kept.

Columns can be moved once there is an `onColumnMove` and a `SortableHandle` in the header. Like `onChange`, it can refuse a move; `canDragColumn` keeps some columns where they are.

A drop area may appear only while something is held, as here. Lists and areas may also grow, move or go away during a drag.

## Lists of your own that exchange items

```tsx
import { useState } from 'react';
import { Text } from 'react-native';
import { SortableGroup, SortableList } from '@editora/react-native-sortable';

export function Team() {
  const [playing, setPlaying] = useState(['Ana', 'Ben', 'Cem']);
  const [bench, setBench] = useState(['Dee']);
  const item = ({ item: name }: { item: string }) => <Text style={{ padding: 16 }}>{name}</Text>;
  const key = (name: string) => name;
  return (
    <SortableGroup style={{ flex: 1 }}>
      <SortableList id="playing" title="Playing" data={playing} keyExtractor={key} renderItem={item} onChange={(next) => setPlaying(next)} canDrop={({ from, to }) => from.list === to.list || playing.length < 5} />
      <SortableList id="bench" title="Bench" data={bench} keyExtractor={key} renderItem={item} onChange={(next) => setBench(next)} />
    </SortableGroup>
  );
}
```

Both lists get their `onChange`. To handle a move in one place, use `onMove(move, lists)` of the group instead: `lists.bench` are the new items of the bench, if it changed. The item is drawn over the whole group while it is held, so let the group cover the area in which items are dragged.

## Several items at once

Give the keys of the selected items as `selected`. Dragging one of them brings the others along; dragging any other item moves only that one. How items get selected is up to you: here by a tap.

```tsx
import { useCallback, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { SortableList, type SortableItemInfo } from '@editora/react-native-sortable';

export function Photos({ start }: { start: string[] }) {
  const [names, setNames] = useState(start);
  const [selected, setSelected] = useState<string[]>([]);
  const renderItem = useCallback(
    ({ item, selected: on }: SortableItemInfo<string>) => (
      <Pressable
        onPress={() => setSelected((all) => (all.includes(item) ? all.filter((one) => one !== item) : [...all, item]))}
        style={{ padding: 16, backgroundColor: on ? '#dbeafe' : 'white' }}
      >
        <Text>{item}</Text>
      </Pressable>
    ),
    []
  );
  return <SortableList data={names} keyExtractor={(name) => name} selected={selected} renderItem={renderItem} getLabel={(name) => name} onChange={(next) => setNames(next)} />;
}
```

They keep their order and end up side by side. In a group or a board, selected items may come from several lists: give the same `selected` to each list, or to the board. `move.items` has all of them with where they came from, and `canDrop` is asked about all of them together. A badge shows their number; `renderCount` draws another one.

## Refusing a move

`canDrag` and `canDrop` say what is possible beforehand. To decide afterwards, return `false` from `onChange`, or a promise that gives `false` or rejects: the item goes back to where it was. If your function throws, it goes back too, and the error reaches your error handling as usual.

```tsx
import { useState } from 'react';
import { Text } from 'react-native';
import { SortableList } from '@editora/react-native-sortable';

export function Saved({ start, save }: { start: string[]; save: (order: string[]) => Promise<void> }) {
  const [order, setOrder] = useState(start);
  return (
    <SortableList
      data={order}
      keyExtractor={(name) => name}
      renderItem={({ item }) => <Text>{item}</Text>}
      onChange={async (next) => {
        await save(next); // If this fails, the old order is back.
        setOrder(next);
      }}
    />
  );
}
```

## In a page that scrolls

Put a list among other things in a `SortableScrollView`, and turn off its own scrolling. The page stays still while an item is held, and scrolls when it comes near the edge. A long list in it draws only what is near the screen, as one that scrolls by itself does. In a plain `ScrollView` it would draw all of its items.

```tsx
import { Text } from 'react-native';
import { SortableList, SortableScrollView } from '@editora/react-native-sortable';

export function Settings({ names, onChange }: { names: string[]; onChange: (names: string[]) => void }) {
  return (
    <SortableScrollView>
      <Text>Favourites</Text>
      <SortableList scrollEnabled={false} data={names} keyExtractor={(name) => name} renderItem={({ item }) => <Text>{item}</Text>} onChange={(next) => onChange(next)} />
      <Text>Other settings</Text>
    </SortableScrollView>
  );
}
```

## Vibration

`onDragStart` and `onDragMove` are the moments for it, with any package you like, such as `expo-haptics`: `onDragMove={() => Haptics.selectionAsync()}`.

## Screen readers

- Give every item a name with `getLabel`, and lists in a group a `title`.
- With a long press, an item is one element with the actions *Move up*, *Move down* and *Move to …*. If there are buttons in your items, use a handle: as one element, an item hides them.
- A handle is an element of its own with the same actions; swiping up or down on it moves the item too.
- If the whole item is a button with a handle in it, a screen reader only finds the button. Spread `useSortableActions()` on it:

```tsx
import { Pressable, Text } from 'react-native';
import { SortableHandle, useSortableActions } from '@editora/react-native-sortable';

export function Row({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={title} {...useSortableActions()}>
      <SortableHandle>
        <Text>≡</Text>
      </SortableHandle>
      <Text>{title}</Text>
    </Pressable>
  );
}
```

What is announced can be translated with `labels`; texts can contain `{item}`, `{position}`, `{count}` and `{list}`.

## Props

### SortableList

Takes all props of a `ScrollView`, and:

| Prop | |
| --- | --- |
| `data`, `keyExtractor`, `renderItem` | As for a `FlatList`. `renderItem` gets `item`, `index`, `selected`, and for the copy under the finger `held` and `count` |
| `onChange(items, move)` | The new items, and the `move`: `item`, `key` and `from` of the one under the finger, `to`, and `items` with all that were moved. `from` and `to` have a `list` and an `index` |
| `activation` | `'longPress'` (default) or `'handle'` |
| `delay` | How long to press, 250 ms |
| `horizontal`, `numColumns`, `wrap`, `gap` | The layout |
| `canDrag(item)`, `canDrop(move)` | What is possible |
| `isFixed(item)` | The item stays at its place |
| `selected` | Keys of the selected items, which move together |
| `getLabel(item)`, `title` | Names for a screen reader |
| `id` | Of a list in a group |
| `header`, `footer`, `empty` | Around the items, or in place of them |
| `onEndReached` | Less than a screen is left |
| `scrollRef` | The `ScrollView`, to scroll it yourself. `SortableBoard` and `SortableScrollView` have it as well |
| `onDragStart`, `onDragMove`, `onDragEnd`, `labels`, `heldStyle`, `renderCount` | For a list on its own. In a group they belong on the group |

### SortableBoard

`columns`, `onChange(columns, move)`, `onColumnMove(columns, move)`, `canDragColumn(column)`, `isColumnFixed(column)`, `renderItem` (which also gets the `column`), `keyExtractor`, `renderColumnHeader`, `renderColumnFooter`, `renderEmpty`, `columnWidth` (280), `columnGap` (12), `gap` (8), `columnStyle`, `scrollProps` for the scroller around the columns, and `activation`, `delay`, `canDrag`, `isFixed`, `canDrop`, `getLabel`, `selected`, `onDragStart`, `onDragMove`, `onDragEnd`, `labels`, `heldStyle` and `renderCount` as above.

### SortableGroup, SortableDropArea and the rest

- `SortableGroup`: `onMove(move, lists)`, where `lists` has the new items of each list that changed by its `id`, `onDragStart(item, from)`, `onDragMove(to)`, `onDragEnd(move)`, `labels`, `heldStyle`, `renderCount`
- `SortableDropArea`: `onDrop(item, from, items)`, `accepts(item, from)`, which is asked for each item, and children that may be a function of `{ over, dragging }`
- `onDragEnd` gets the move, or `null` if the item is where it was, was refused at once, or was dropped on an area
- `useIsDragging()`: whether something is held in the group around a component

## Good to know

- On iOS 26, a swipe to the right anywhere on a page goes back, and it takes a drag to the right away from the list or board. In a stack of React Navigation or Expo Router, set `fullScreenGestureEnabled: false` in the `options` of that screen: only a swipe from the edge goes back then.
- On Android a shadow under the held item needs a background: `heldStyle={{ backgroundColor: 'white', borderRadius: 10, elevation: 8 }}`.
- The copy under the finger is a new instance of your item: state inside of the item, such as an open menu, is not in it. The item itself keeps its state.
- A drag ends without a move when the phone is turned or the app goes to the background.
- A touch on a list that still glides stops it, as everywhere on a phone; the next one lifts an item.
- On Android these lists have `overScrollMode="never"`: while Android stretches a list at its end, no touch gets to the items. To have the stretch back, pass `overScrollMode="auto"`.
- It is made for the new architecture, which React Native uses by default since 0.76.
- For the web there is [`@editora/ui-sortable`](https://www.npmjs.com/package/@editora/ui-sortable).

## Goes well with

- [`@editora/react-native-charts`](./charts.md): charts
- [`@editora/react-native-ui`](./ui.md): buttons, fields, sheets, date pickers and toasts
- [`@editora/react-native-icons`](./icons.md): 504 icons

## Compared with other libraries

[React Native drag-and-drop libraries compared](../compare-libraries/react-native-drag-and-drop-libraries.md): what else there is, and when another one is the better choice.
