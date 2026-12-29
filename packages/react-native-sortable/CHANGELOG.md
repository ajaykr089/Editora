# @editora/react-native-sortable

## 0.1.1

### Patch Changes

- cc83724: `SortableBoard` reads the type of its items from `columns`, so callbacks need no types of their own.
- 55d8505: An item that is moved with a long press and is a button at the same time was read twice by a screen reader. With `useSortableActions()` on the button, the button is the only element.
- 1466d5c: While you develop, a list with `scrollEnabled={false}` in a plain `ScrollView` warns that the page moves along with a dragged item, and names `SortableScrollView`.
- 281cf40: The guide tells how to keep the swipe back of iOS 26 from taking a drag.

## 0.1.0

### Minor Changes

- 31ec9f9: First release: drag-and-drop lists, grids, tags and boards for React Native and Expo. Long press or a handle, items of any size, long lists that draw only what is near the screen, columns that can be moved, several selected items at once, items that stay at their place, moves between lists, drop areas, scrolling at the edges, moves that can be refused, right-to-left layouts, reduced motion and screen reader actions. No native code and no other dependencies.
