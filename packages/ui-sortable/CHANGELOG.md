# Change Log

## 0.3.5

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/ui-core@0.15.1

## 0.3.4

### Patch Changes

- Updated dependencies [bb4890e]
  - @editora/ui-core@0.15.0

## 0.3.3

### Patch Changes

- Updated dependencies [231b82e]
- Updated dependencies [8a2006e]
- Updated dependencies [3bea964]
- Updated dependencies [b0a88ba]
- Updated dependencies [1809168]
- Updated dependencies [51e129c]
- Updated dependencies [51f3773]
- Updated dependencies [299014c]
  - @editora/ui-core@0.14.0

## 0.3.2

### Patch Changes

- 8d1b331: Timers that run just after a drop (the focus check after a keyboard drop, the end of a drag's click guard, the check after focus leaves a picked-up item) now use the item's own document and window. A list inside an iframe checks focus in its own frame, and a test that ends within 50 ms of a drop no longer fails with "document is not defined".

## 0.3.1

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.
- Updated dependencies [df380f3]
  - @editora/ui-core@0.13.2

## 0.3.0

### Minor Changes

- f120d03: Sortable: moving a card between lists and boards from the keyboard, and moves that wait for your server.

  - **Alt with an arrow key** while a card is held (after Space) jumps it to the top of the next or previous list: the other lists of the same sortable first, then the lists of the other sortables in its `group`, in page order. Lists that are full or refuse the card are skipped. The arrow keys then choose the place there, and Space or Enter drops it; both sortables report the move as they do for a drag. Before, moving between boards needed a pointer or `moveSelectionTo`.
  - **`before-change` can wait:** call `event.detail.waitUntil(promise)`, or return a promise from `onBeforeChange` in React. The cards show at their new place, marked `data-pending` and faded, the sortable is `aria-busy`, and nothing else can be dragged. The move is made, and `change` fires, when the promise resolves; it is undone when the promise rejects or resolves to `false`. A move between two sortables waits in both and is made in both or in neither. Replacing `items` or `lists` meanwhile drops it.
  - New labels: `hintKeyboardLists`, `announceLiftedHelpLists`, `announcePending`, `targetInList`. A page that translated `hintKeyboard` or `announceLiftedHelp` but not the new variants keeps its own text.

### Patch Changes

- 33eeda3: Sortable: while a move between two sortables waits for `before-change`'s `waitUntil`, the sortable the cards are leaving no longer says "1 item selected" for cards it no longer shows. Both show the selection the move will leave (none there, the arriving cards here), and the real selection comes back if the move is undone.
- Updated dependencies [7a2771a]
- Updated dependencies [1590040]
- Updated dependencies [afb5dc7]
- Updated dependencies [ffc0377]
- Updated dependencies [55af7e1]
- Updated dependencies [989df27]
- Updated dependencies [5644a14]
- Updated dependencies [582cd80]
- Updated dependencies [f68315a]
- Updated dependencies [49cf0ab]
- Updated dependencies [f7f2c7a]
- Updated dependencies [94288dc]
- Updated dependencies [dcce455]
- Updated dependencies [1a7e9ce]
- Updated dependencies [285cbdb]
- Updated dependencies [80fd3eb]
- Updated dependencies [9c1198a]
- Updated dependencies [16d0aec]
- Updated dependencies [f120d03]
- Updated dependencies [33eeda3]
- Updated dependencies [efa7cc5]
- Updated dependencies [c3853d5]
- Updated dependencies [2973ab3]
- Updated dependencies [f8fb78c]
- Updated dependencies [e7d36ef]
- Updated dependencies [8773c46]
- Updated dependencies [95b310d]
- Updated dependencies [a2ad9bc]
  - @editora/ui-core@0.13.0

## 0.2.7

### Patch Changes

- f292fdb: Plain Node can now import every package, on any Node version from 16 to the newest release. Until now the ES build
  was published only as `.js` in packages that also ship CommonJS, so Node read it as CommonJS: `import` failed on
  Node 16, 18 and 20.0-20.18, and newer Nodes only managed by guessing from the syntax. Each ES file now also ships as
  an `.mjs` copy, and the `import` condition points Node at it.

  Nothing changes for apps that use a bundler: a new `module` condition, ahead of `import`, keeps webpack (4 and 5),
  Vite, esbuild, Rollup and Next.js on exactly the `.js` files they used before. The `module` and `main` fields,
  `require`, and every existing file path (CDN links and import maps included) are unchanged.

- Updated dependencies [f292fdb]
  - @editora/ui-core@0.12.3

## 0.2.6

### Patch Changes

- Updated dependencies [8d9fb22]
- Updated dependencies [4125871]
  - @editora/ui-core@0.12.0

## 0.2.5

### Patch Changes

- Updated dependencies [fad2d72]
- Updated dependencies [dab83aa]
- Updated dependencies [c65ae5a]
- Updated dependencies [51701cb]
- Updated dependencies [9c3ab9a]
- Updated dependencies [2f73443]
- Updated dependencies [d037c41]
  - @editora/ui-core@0.11.0

## 0.2.4

### Patch Changes

- Updated dependencies [3c5af23]
- Updated dependencies [95b5104]
- Updated dependencies [d064bfa]
- Updated dependencies [e33c004]
  - @editora/ui-core@0.10.0

## 0.2.3

### Patch Changes

- Updated dependencies [94288b4]
- Updated dependencies [f425022]
- Updated dependencies [ad82fd6]
- Updated dependencies [70eedbb]
- Updated dependencies [76430ab]
- Updated dependencies [fbba4bd]
  - @editora/ui-core@0.9.0

## 0.2.2

### Patch Changes

- Updated dependencies [2d54245]
- Updated dependencies [b7ecc22]
- Updated dependencies [4cab00f]
- Updated dependencies [7c363b8]
  - @editora/ui-core@0.8.0

## 0.2.1

### Patch Changes

- Updated dependencies [bb0be84]
  - @editora/ui-core@0.7.0

## 0.2.0

### Minor Changes

- cdc2a95: Make your own markup sortable: `@editora/ui-sortable/headless` and `@editora/ui-sortable/headless/react`.

  - **`createSortable(element, options)`** adds drag-and-drop to the children of an element you render: the mouse (a copy follows the pointer while the others slide aside; Escape cancels), touch (a short press lifts an item, so a swipe still scrolls), the keyboard (Space, arrows, Home/End, Space; Escape cancels) with screen-reader announcements, lists, rows and grids, lists with the same `group` exchanging items (also by keyboard, with the cross arrows), auto-scroll near the edges of a scrolling list or the window, a `handle`, `canMove` to refuse a move, and `revert` for frameworks that own the DOM. A click is still a click, and a press in a field or a link inside an item is left alone. It returns `toArray()`, `sort(ids)`, `update(options)` and `destroy()`. No stylesheet and no ui-core: about 5 KB gzipped.
  - **`useSortable({ items, onChange })`** for React: a `ref` for the list, and `onChange` with the reordered array. Lists of a group each keep their own state; a move between them calls both `onChange`s. React 16.8 to 19, StrictMode, server rendering.
  - **`moveItem`, `moveBetween`, `applySortEvent`** reorder plain arrays.
  - **The typings are generated from the source** (they were written by hand). Every name and type of the hand-written ones is unchanged, checked both ways.

## 0.1.13

### Patch Changes

- Updated dependencies [4120258]
  - @editora/ui-core@0.6.0

## 0.1.12

### Patch Changes

- Updated dependencies [ad3d5ac]
- Updated dependencies [607fb54]
- Updated dependencies [0d12323]
- Updated dependencies [f930497]
- Updated dependencies [a69e637]
- Updated dependencies [221623d]
- Updated dependencies [a41f734]
- Updated dependencies [fba4051]
- Updated dependencies [2733cb4]
- Updated dependencies [23213a0]
- Updated dependencies [de66cc9]
- Updated dependencies [95df4c7]
- Updated dependencies [bffe35d]
- Updated dependencies [5658cdf]
- Updated dependencies [27951e7]
- Updated dependencies [f2242ac]
- Updated dependencies [2382831]
- Updated dependencies [278a0b7]
- Updated dependencies [1bdfc32]
- Updated dependencies [2c3a8d8]
- Updated dependencies [baf3202]
- Updated dependencies [c09ba5f]
- Updated dependencies [857e8e4]
- Updated dependencies [17aa80c]
- Updated dependencies [a179786]
- Updated dependencies [d3fcdc4]
- Updated dependencies [b0cc0e2]
- Updated dependencies [8a28491]
- Updated dependencies [9bb78e9]
- Updated dependencies [6d61b37]
- Updated dependencies [f055ee4]
- Updated dependencies [9bec255]
- Updated dependencies [724bbb3]
- Updated dependencies [eed5448]
- Updated dependencies [8333a1d]
- Updated dependencies [e5ec922]
- Updated dependencies [0d61f0a]
- Updated dependencies [fe4a85a]
- Updated dependencies [c73698b]
- Updated dependencies [67c9252]
- Updated dependencies [fc212ed]
- Updated dependencies [c5ad082]
- Updated dependencies [590a6ef]
- Updated dependencies [0e3c827]
- Updated dependencies [bfc158c]
- Updated dependencies [bd3b91b]
- Updated dependencies [98e723f]
- Updated dependencies [84edd8f]
- Updated dependencies [21cdb6c]
- Updated dependencies [647a63e]
- Updated dependencies [83869a0]
- Updated dependencies [8dfa855]
- Updated dependencies [edf8a80]
- Updated dependencies [29e7ae8]
- Updated dependencies [48c41ca]
- Updated dependencies [048fc0d]
- Updated dependencies [e764187]
- Updated dependencies [b1cb04b]
- Updated dependencies [a37e9f9]
  - @editora/ui-core@0.5.0

## 0.1.11

### Patch Changes

- Updated dependencies [48455d8]
- Updated dependencies [1a8e02d]
- Updated dependencies [a924a61]
- Updated dependencies [93a7258]
- Updated dependencies [69068ed]
- Updated dependencies [da7c0bd]
- Updated dependencies [e428bb3]
  - @editora/ui-core@0.4.0

## 0.1.10

### Patch Changes

- Updated dependencies [b25a486]
- Updated dependencies [8c7ae64]
- Updated dependencies [4c0898f]
- Updated dependencies [56cc0f7]
- Updated dependencies [7b34943]
- Updated dependencies [cddc05a]
- Updated dependencies [12ef8d6]
- Updated dependencies [e7315af]
- Updated dependencies [1e7ba3a]
- Updated dependencies [d0aec84]
- Updated dependencies [ea0ae06]
- Updated dependencies [5e8cd10]
- Updated dependencies [f303688]
- Updated dependencies [4a5aea1]
- Updated dependencies [2042a85]
- Updated dependencies [783d56b]
- Updated dependencies [74dce9b]
- Updated dependencies [1c27821]
- Updated dependencies [db566c8]
- Updated dependencies [179505e]
- Updated dependencies [616fed6]
- Updated dependencies [8c7a9f9]
- Updated dependencies [6f5a0cc]
- Updated dependencies [95a2110]
- Updated dependencies [3df4735]
  - @editora/ui-core@0.3.0

## 0.1.9

### Patch Changes

- Updated dependencies [c148036]
- Updated dependencies [0453386]
- Updated dependencies [0eafaf4]
- Updated dependencies [fa93f3a]
- Updated dependencies [8cd343c]
- Updated dependencies [e6291c8]
  - @editora/ui-core@0.2.0

## 0.1.8

### Patch Changes

- 6d6ed5f: `<ui-sortable>`: cards can move between two sortables, lists can scroll by themselves, and there is one drag path.

  New:
  - **Between sortables**: elements with the same `group` (React `group`) take each other's cards. Hold a card over another one and it marks the place; drop and both report it, each with its own `before-change` (either can cancel it) and `change`, which carries `external: { direction: 'in' | 'out', peer }`, so each keeps its own state. A card goes with its children; a copy leaves the first board as it was and gets a fresh id. The receiving sortable's `canDrop` (`info.from` is the sender), `maxItems`, `accepts`, `allow-nesting` and lock state apply, ids must be unique across the group, and Alt nests in a card of the other one. Dragging between sortables is pointer-only; `moveSelectionTo(peer, { targetListId, beforeId?, parentId?, clone? })` does it from code and for the keyboard.
  - **Lists with a height of their own**: `lists[].maxHeight` and `list-max-height` / `listMaxHeight` (a number of px or a plain CSS length). A list taller than that scrolls by itself, dragging at its edge scrolls it, and the keyboard keeps the focused card (and the keyboard-drag placeholder) in view. A list whose cards fit does not scroll.

  Changed:
  - **One drag path.** The native HTML5 drag (`dragstart`/`dragover`/`drop`, used only by custom drag handles marked `draggable`) is gone: measured with a real mouse in Chromium, Firefox and WebKit, custom handles already used the pointer drag. The wrappers no longer set `draggable` on them, and the browser is not allowed to start a native drag while a card is held. The hidden "drop preview" box and the two labels only the native drag image used (`draggingOne`, `draggingMany`) are removed (both were never released).

- 8c417f0: `<ui-sortable>` is safer by default and much easier to use in other scenarios.

  **Behaviour change: a plain drag no longer nests.** The middle 40% of every card used to mean "drop inside", so reordering a flat list by dropping on the middle of a card nested it. Now the top half of a card is "before it" and the bottom half "after it". To nest with the pointer, hold Alt (Option) or drop on the far side of the card; the card highlights before you let go (`nest-trigger` / `nestTrigger`: `gutter` is the default, `modifier` is Alt only, `area` restores the old rule). The keyboard's "Nest inside" destinations and `allow-nesting="false"` are unchanged.

  New:
  - **Touch**: a card dragged by its body (or a custom handle) is lifted by holding it for 350 ms (`touch-hold-delay` / `touchHoldDelay`, 0 for none). Before, a touch drag on such a card scrolled the page and could not be dragged at all. The built-in handle still lifts at once.
  - **Guard rails**: `lists[].maxItems`, a `canDrop(info)` function (React `canDrop`), and a cancelable `before-change` event (React `onBeforeChange`, return `false` to cancel). A refused place never highlights, the keyboard skips it, and the lifted card turns red over it. `moveSelection()` now returns whether anything moved.
  - **`data`** on items and lists: any JSON value, carried through moves, copies, events and callbacks (always as a copy).
  - **`labels`** (React `labels`): replace any of the 56 texts the component shows or announces; **`hide-toolbar`** (React `hideToolbar`) hides the hint line from sight.
  - **Plain-JS rendering**: `renderItem`, `renderListHeader` and `renderEmptyState` as properties of the element, returning a DOM node or a string of HTML.

  Fixed:
  - The component took the focus after every render, even when it was not inside it: a focus ring on the first card before anyone touched the board, and focus stolen from a search box whenever the parent re-rendered it while someone typed. The focus is now put back only when it was on a card, or when a move, a click or `focusItem()` asked for it.
  - A highlighted drop position stayed on when the pointer stopped over a place that refuses the drop.

- ca08a36: A new look for `<ui-sortable>`, and a few fixes that came with it.

  - Flat, lightly bordered cards on a quiet surface, tight spacing (a list is about half as tall as before: the invisible drop rails no longer take up room), a faint drag grip that shows fully on hover, focus, selection and touch, and a guide line under nested cards. The first card no longer looks focused when nothing is.
  - Dragging with the pointer now lifts the real card under the pointer (a copy, with a count badge for several items and a `+` for a copy), leaves an empty slot where it was, and marks the drop position with a thin line. The "Moving item" pill and the floating "Drop preview" box are gone. `drag-preview-size="compact"` now narrows the lifted card.
  - Lists sit side by side and the board scrolls sideways when they do not fit (min width `--ui-sortable-list-min-size`, 260px), and it keeps its scroll position across renders and scrolls to a card dropped into a far list. Holding a card at the edge of the board, or of a list that has its own scrollbar (`::part(items)`), scrolls it.
  - The "N items selected" line is hidden until something is selected. New parts: `items`, `drag-ghost`.
  - The README pictures show the new look.

- Updated dependencies [6d6ed5f]
- Updated dependencies [8c417f0]
- Updated dependencies [f5bd2ae]
- Updated dependencies [ca08a36]
  - @editora/ui-core@0.1.24

## 0.1.7

### Patch Changes

- 16ae8ee: Rewrite the READMEs of `@editora/light-code-editor`, `@editora/themes`, `@editora/ui-core`, `@editora/ui-react`, `@editora/ui-sortable` and `@editora/toast`, which are the npm pages of these packages, with screenshots and examples.

  Their images and links were relative paths that npm cannot show, and several examples did not run. Every example is now a file that is type-checked in strict mode and run in Chromium (React ones under `StrictMode`, drag and drop with the pointer and the keyboard), and the README quotes it word for word (`npm run check:readme-examples`). The screenshots are taken from the same examples (`npm run readme:screenshots`).

  Things the READMEs now get right that they did not: the `@editora/themes` tokens only set text, border and shadow colours (backgrounds are set by rules), the helpers it exports are documented; `@editora/ui-core` and `@editora/ui-react` list measured bundle sizes (a Button imported from the `@editora/ui-react` root is 1 MB gzipped up front, from its own entry 54 KB up front plus the rest of `ui-core` loaded later); `@editora/toast` documents its defaults (bottom right, four seconds, three visible, theme `system`) and that it is safe to import on the server.

- Updated dependencies [16ae8ee]
- Updated dependencies [8a37a0c]
- Updated dependencies [3bfac80]
- Updated dependencies [b2dc737]
  - @editora/ui-core@0.1.23

## 0.1.6

### Patch Changes

- ac24c10: An accessibility and layout pass over the UI components, measured with axe-core over all 602 Storybook stories (292 stories had violations; none remain). The names pass from the previous release stays at 0 unnamed controls.

  **Descriptions and names now reach the control**

  - A `ui-field` description and error were pointed at with ids inside the field's shadow root, which the control can never follow. The field now puts their text on the control as `aria-description`. `ui-input`, `ui-textarea`, `ui-number-field`, `ui-password-field`, `ui-tags-input`, `ui-combobox`, `ui-select`, `ui-multi-select`, `ui-pin-input`, `ui-date-field`, `ui-time-field` and the date pickers forward it (and an `aria-describedby` the author put on the host) to the element inside them. `ui-tags-input` now wires its own description and error too.
  - `ui-dock` items fold a visible badge count into their name ("Inbox, 9"), `ui-avatar` keeps its generated name current when `alt` or `badge` arrive after the first render and includes the badge, the `ui-color-picker` trigger is named by its label and the value it shows (and no longer points `aria-labelledby` into its shadow root), and the `ui-carousel` text controls ("Back", "Forward") are named with the words they show. `ui-date-field` and `ui-time-field` name their group from `aria-label`.

  **Valid ARIA**

  - Roles sit on elements that allow them: `ui-card`, `ui-drawer`, the calendar grid, `ui-floating-toolbar` and `ui-quick-actions` use `div` instead of `article`, `aside` and `section`. `ui-tabs` and `ui-wizard` no longer set `aria-controls` / `aria-activedescendant` to ids in another tree. `ui-gantt` exposes a tree grid with real header, row and cell roles and a labelled timeline, `ui-placement-grid` is a list of list items, an empty `ui-sortable` list is a group rather than an empty listbox, and the sortable handle is a decorative element with no `aria-grabbed`. A custom drag handle is taken out of the tab order, since the item is the keyboard stop.
  - A `ui-menu` / `ui-dropdown` trigger puts `aria-haspopup` / `aria-expanded` on the real button inside the trigger wrapper (a `ui-button` forwards them to its inner button) instead of on a generic wrapper. `ui-switch`, `ui-toggle` and `ui-rating` no longer nest buttons inside a role-bearing host. A labelled, non-interactive `Orbiter.Item` is an image.

  **Contrast**

  - Muted text, status colours (success, warning, info, error) and tone accents are darker where they sat below 4.5:1, including the translucent mixes in the sidebar, menus and listbox, the solid variants of tabs, alert dialog and app header, the pressed `ui-toggle` fills, the `ui-animated-text` info tone and `Stat` tones. The `contrast` variants of the form controls, meter and transfer list are for dark surfaces, as before.
  - **Text on a solid fill follows the theme.** `ui-button` drew white text on its primary fill whatever the theme said, so the library's own default theme (amber `#ffc53d`) gave white on amber at 1.6:1. It now uses the theme's on-primary colour (`--ui-color-foreground-on-primary`), and `ui-toggle`, `ui-switch`, `ui-tabs` and `ui-select`, which read a variable the theme never set, fall back to it. The built-in accent palettes pick a text colour that reads at 4.5:1 (`blue` and `gray` now use near-black on their fill instead of white at 3.3:1; the fill colours are unchanged), and a theme that changes `colors.primary` without a text colour gets one derived from it instead of keeping amber's dark one (`createThemeTokens`, `ThemeProvider`; `readableForeground` and `deriveForegroundOnPrimary` are exported from `@editora/ui-core/runtime`). A text colour you set yourself is kept.
  - Secondary and ghost `ui-button` text takes more of the text colour, soft buttons mix their tint with the theme's surface instead of white (they were light panels in a dark theme), and the contrast `ui-sidebar`'s active item has a darker fill so its white label reads.

  **Themes and layout**

  - A theme that overrides `colors.surface` / `colors.background` (a dark theme) but not `surfaces` kept the baseline's light panels, so sidebars, menus and cards stayed white under light text. Unset surfaces now follow the colours the theme sets (`createThemeTokens`, `ThemeProvider`; `deriveThemeSurfaces` is exported from `@editora/ui-core/runtime`).
  - `ui-data-table` and `ui-table` scroll inside their own frame instead of widening a grid or flex parent, `ui-pin-input` digits shrink on a narrow container, `ui-rating`'s label wraps, `ui-combobox`'s control no longer overflows a narrow cell, and the `ui-react` carousel indicators and the code-editor fold buttons have non-overlapping 24px targets (the carousel dots are now spaced by their padding, so they sit slightly further apart).
  - **`ui-number-field` steppers are side by side** (decrease, then increase) and as tall as the field instead of stacked at about 20px each, and the `ui-color-picker` hue and alpha sliders have a 24px hit area around the same 12px track. `ui-react`'s `Dock.Item` separates its label and badge with a space.
  - **`@editora/light-code-editor` lines are 24px tall (they were 21px)**, and its fold column is 24px wide, so the fold buttons are 24x24 targets that no longer overlap when two consecutive lines fold (WCAG 2.5.8). Code is about 14% airier; line numbers, decorations and folding all follow the one line-height constant.
  - **`ui-calendar`**: a day's button holds only the day number, and its event marks and tooltip are drawn beside it in the same `.day-cell` (the marks are `aria-hidden`; the events stay in the tooltip the button's `aria-describedby` points at). The text shown on the button is then part of its name. The tooltip, which was clipped by the button and never visible, now shows on hover and focus, opening inward at the edge columns. An unusable `locale` falls back to `en-US` instead of leaving the calendar empty.
  - **An interactive `ui-card` is named from all the text it shows**, in the order it is drawn (it was the title only, so the description shown on the card was not part of its name); `ui-react`'s `Card` puts a space between its sections so that text does not run together. A disabled `ui-number-field` or `ui-multi-select` marks its shell `aria-disabled`, so the suffix, chips and steppers in it are inactive like the input.

  **Known limit**

  - A link or button inside a `ui-switch` is an interactive element inside `role="switch"`, which is invalid ARIA; the docs now say to keep them beside the switch (the click guard still works for existing markup).

- Updated dependencies [ac24c10]
- Updated dependencies [3d0b60e]
  - @editora/ui-core@0.1.22

## 0.1.5

### Patch Changes

- da5bebd: Fixes from a real-browser audit of the UI packages.

  **ui-react / ui-sortable:** `className` was rendered as a literal `classname` attribute on custom-element hosts under React 16-18, so it never applied (about 115 wrappers); it is now mapped to `class`. Alert, Badge, Container, ContextMenu, DataTable, EmptyState, Field, Flex, Grid, Skeleton, Table, NavigationMenu and FloatingOverlay now forward refs. `Sortable` no longer crashes while `lists`/`items` are still undefined.

  **ui-core:** invalid selectors in `item-selector`, `direct-item-selector`, portal `target` and positioner `anchor`, and negative or oversized textarea `minlength`/`maxlength`, no longer throw. The transfer list, sortable lists, tab panels, multi-select, date-time picker and colour picker expose accessible names. `<ui-sortable>`: horizontal lanes now actually lay out horizontally; dropping on an empty list or below the last card works and a release no longer commits a stale target; keys typed into controls inside a card are no longer swallowed; keyboard dragging no longer stalls with `allow-nesting="false"`; a cancelled drag no longer leaves a card faded; right-to-left lanes navigate and drop in reading order; dragging near the page edge auto-scrolls.

  **collaboration:** content received from peers can no longer execute (scripts, event handlers, `javascript:` URLs and embeds are filtered), a destroyed binding fully detaches, a caller-supplied doc is no longer destroyed, a supplied provider's own doc is used, editors without an id no longer share the empty room, and a warning is logged when the public demo server is used by default.

  **plugins:** 39 duplicate/generic ids (e.g. `id="icon"`) removed from toolbar icon SVGs.

  **core / react:** the editing surface always has an accessible name (host `aria-label`, then the placeholder, then "Rich text editor").

- Updated dependencies [da5bebd]
  - @editora/ui-core@0.1.21

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## 0.1.4 (2026-09-05)

**Note:** Version bump only for package @editora/ui-sortable
