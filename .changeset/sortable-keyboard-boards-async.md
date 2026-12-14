---
"@editora/ui-core": minor
"@editora/ui-react": minor
"@editora/ui-sortable": minor
---

Sortable: moving a card between lists and boards from the keyboard, and moves that wait for your server.

- **Alt with an arrow key** while a card is held (after Space) jumps it to the top of the next or previous list: the other lists of the same sortable first, then the lists of the other sortables in its `group`, in page order. Lists that are full or refuse the card are skipped. The arrow keys then choose the place there, and Space or Enter drops it; both sortables report the move as they do for a drag. Before, moving between boards needed a pointer or `moveSelectionTo`.
- **`before-change` can wait:** call `event.detail.waitUntil(promise)`, or return a promise from `onBeforeChange` in React. The cards show at their new place, marked `data-pending` and faded, the sortable is `aria-busy`, and nothing else can be dragged. The move is made, and `change` fires, when the promise resolves; it is undone when the promise rejects or resolves to `false`. A move between two sortables waits in both and is made in both or in neither. Replacing `items` or `lists` meanwhile drops it.
- New labels: `hintKeyboardLists`, `announceLiftedHelpLists`, `announcePending`, `targetInList`. A page that translated `hintKeyboard` or `announceLiftedHelp` but not the new variants keeps its own text.
