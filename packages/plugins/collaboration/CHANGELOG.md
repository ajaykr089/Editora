# @editora/collaboration

## 0.3.4

### Patch Changes

- 8257055: A plugin's `destroy` hook now runs, once for every `init`.

  - `destroy` runs when an editor is removed, before `<editora-editor>` is built again (`setConfig()`, or a move in the page), when the React editor unmounts, and when a plugin leaves its list. It used to be never called.
  - `destroy` gets `{ editorElement }`, the editor that is going away. The same plugin object can serve several editors, so undo only what was done for that one. The object can be started again afterwards.
  - `<editora-editor>` runs `init` once per build, with `{ editorElement }`. It used to run a second time without it.
  - The React editor runs `init` when the editor is on the page instead of while rendering. A plugin object that stays in the list is no longer started again when other props change.
  - The built-in plugins clean up only the editor that goes away. The others on the page keep their open panels, menus, tracking, approval lock and live connection.
  - With two editors on a page, slash commands work only in the editors that have the plugin, each with its own commands.
  - AI review, agent, authorship and paste cleaner listen from `init` on instead of from the moment they are created. A page that uses these plugins without an Editora editor has to call `init()` itself.

- Updated dependencies [8257055]
  - @editora/core@1.10.0

## 0.3.3

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1

## 0.3.2

### Patch Changes

- 5642008: The caret of someone else on an empty line is shown on that line. It was in the top left corner of the window.
- 8bd136b: Writing together with suggestions on: what someone else changes while a word is composed (every word on an Android keyboard, and Chinese, Japanese or Korean input) stays theirs. All text between the two was struck out and suggested again. A word composed in a line that someone else is writing in keeps its suggestion mark.
- 7953676: Redo and cut-and-paste no longer lose text when others have the document open. Text that came back in a later step than the one that removed it was taken for text someone else had deleted, and was deleted again for everyone.
- f9bcc22: A photo that is still uploading is no longer shared with the other people in the document. They saw an empty stand-in for it, which stayed if the upload never finished. It now appears for them once it is stored, in its place.
- Updated dependencies [b202bfd]
- Updated dependencies [727fdec]
- Updated dependencies [ae9c9fc]
- Updated dependencies [f91df28]
- Updated dependencies [d44d573]
- Updated dependencies [f59805a]
- Updated dependencies [2900b6a]
- Updated dependencies [d91d5cf]
- Updated dependencies [1a809ce]
  - @editora/core@1.9.0

## 0.3.1

### Patch Changes

- cdc88e9: The provider the plugin creates passes on only its user's own presence, not every cursor move it hears from the server. In a busy room this cuts presence traffic by the number of people in it.
- Updated dependencies [00b2fb1]
- Updated dependencies [3686e0b]
- Updated dependencies [9132f80]
- Updated dependencies [3f706b0]
- Updated dependencies [3f706b0]
- Updated dependencies [a58e878]
- Updated dependencies [cdbd90c]
- Updated dependencies [5125421]
- Updated dependencies [4443a5c]
- Updated dependencies [20e54fd]
  - @editora/core@1.7.0

## 0.3.0

### Minor Changes

- edf81d3: Collaboration takes a `token` option (a string, or a function that returns one) for servers that check permissions, such as `@editora/collab-server`. The plugin reads the person's role from the token:

  - The token travels in the WebSocket handshake's `Sec-WebSocket-Protocol` header, so it stays out of URLs and access logs. `tokenTransport: 'query'` sends it as a `token` query parameter instead, for a server of your own.
  - A viewer's editor is read-only.
  - Reviewers and viewers never write starting content into an empty room.
  - When the token runs out, the plugin asks for a new one and reconnects.
  - When the server refuses a change, the editor drops it and reloads the shared copy.
  - `editora:collaboration-refused` and `editora:collaboration-error` events report what happened.

  A formatting suggestion made by one collaborator now reaches the others wrapped around the formatting it changed. Before, rejecting a collaborator's "bold this" suggestion on another screen kept the bold.

  A collaborator who joins no longer shows up briefly as running an older version, which logged a needless "update every client" warning.

### Patch Changes

- Updated dependencies [edf81d3]
  - @editora/core@1.6.2

## 0.2.0

### Minor Changes

- 6a65dc9: Edits two people make to the same place while out of sync now merge instead of repeating or losing text.

  - **Formatting.** "The fox ran." with "The" bolded on one side and "ran" italicised on the other merged as "The fox ran.ran."; it now merges as "**The** fox _ran_.". Tracked-change suggestions made at the same time merge the same way. Formatting inside a block is now stored as formatting on that block's text instead of as separate nodes.
  - **Structure.** Adding or removing a paragraph or list item while someone edits the next one no longer rewrites that next one and drops their edit: blocks are matched by content. Indenting or outdenting a list item, or turning a paragraph into a heading, while someone types into it keeps their words. Nested lists are stored as one flat list of items with depths, and a block's type change is recorded on the same element.
  - **Caret.** Your caret and remote cursors stay on the same character when a collaborator's change re-renders the paragraph you are in, and follow a list item that moves to another level.
  - **Input methods.** Remote changes to the paragraph you are composing in (Japanese, Chinese, Korean input) wait until the composition ends and are then merged, instead of breaking the composition.
  - **Opening a room.** Two people opening the same empty room at the same moment with the same starting content no longer get it twice. The starting content is no longer undoable.
  - **Moving text.** Splitting a paragraph with Enter, joining two, dragging text to another block, or cutting and pasting it while a collaborator types inside that text no longer leaves their words behind or loses them: their words, deletions and formatting follow the text to its new place. Two people pressing Enter or Backspace in the same place at once get one result instead of lost or doubled lines; pressing Enter in one paragraph at different places at once keeps both splits, in the right order; and undoing words that were carried over removes them where they are now.
  - **Typing at the edge of formatting.** Text typed right next to words someone is formatting at the same moment keeps the formatting it was typed with, the same on every screen.
  - **Different starting content.** Two people opening the same empty room at once with different starting content now end up with one of them, the same for everyone, instead of both one after the other.

  Two places changed in one go (autocorrect, replace all) no longer re-type the text between them.

  Documents saved by earlier versions load as before. A paragraph or list switches to the new shape the first time its formatting or structure changes; no migration is needed. Everyone in a room should update: an older client shows a paragraph saved in the new shape as its markup and a nested list as a flat list, and logs no warning. Newer clients warn once when they see one.

  What remains is listed under Limitations in the README: a typist who closes the page within about one network round trip of a collaborator's move cannot have their words carried over; mixes of many edits are checked by 40,000 randomized runs (all correct), not proven; clients before this version write no move log; and typing into starting content that loses to another client's is removed with it.

### Patch Changes

- Updated dependencies [6a65dc9]
- Updated dependencies [7725d90]
- Updated dependencies [cbcbd02]
- Updated dependencies [d6b8442]
- Updated dependencies [9e3ad18]
- Updated dependencies [fcc70f3]
  - @editora/core@1.6.1

## 0.1.11

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 0.1.10

### Patch Changes

- f292fdb: Plain Node can now import every package, on any Node version from 16 to the newest release. Until now the ES build
  was published only as `.js` in packages that also ship CommonJS, so Node read it as CommonJS: `import` failed on
  Node 16, 18 and 20.0-20.18, and newer Nodes only managed by guessing from the syntax. Each ES file now also ships as
  an `.mjs` copy, and the `import` condition points Node at it.

  Nothing changes for apps that use a bundler: a new `module` condition, ahead of `import`, keeps webpack (4 and 5),
  Vite, esbuild, Rollup and Next.js on exactly the `.js` files they used before. The `module` and `main` fields,
  `require`, and every existing file path (CDN links and import maps included) are unchanged.

- Updated dependencies [17f7c54]
- Updated dependencies [f292fdb]
  - @editora/core@1.5.2

## 0.1.9

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/core@1.2.1

## 0.1.8

### Patch Changes

- 212b0b3: Collaboration keeps one connection per editor when `<editora-editor>` rebuilds itself, and closes it when the editor leaves the page.

  **What was wrong.** `<editora-editor>` rebuilds its contents when a rebuilding attribute changes (`plugins`, `toolbar`, `toolbar-items`, `statusbar` and the like), when `setConfig()` is called on a connected editor, and when the element is moved in the DOM. The rebuild empties the element without telling the collaboration plugin, so the old provider stayed bound to the detached content element with its WebSocket still open. What happened next depended on which plugin instance the rebuild got back:

  - a new instance (two plugin loads in flight at once, for example setting `plugins` right after appending the element) connected again, so the editor held **two open sockets to the same room**;
  - the same instance refused to start again, so the rebuilt editor **stopped collaborating** (no presence bar, no sync) while the old socket stayed open.

  Removing an editor from the page also left its socket open.

  **Now** the plugin closes the connection of any editor whose content element has left the document, and a plugin instance whose editor was rebuilt connects the new content element once. One socket per editor, and none after it is removed.

- Updated dependencies [212b0b3]
- Updated dependencies [12f29b0]
  - @editora/core@1.0.32

## 0.1.7

### Patch Changes

- 91163fa: Stop sending documents to a public server by default. Collaboration now does nothing until you give it a server, and `<editora-editor>` no longer loads it unless you ask.

  **What was wrong.** `<editora-editor>` with no `plugins` attribute (the documented basic usage) loads every plugin of the full bundle, and that included `collaboration`. Without a `websocketUrl` the plugin connected to Yjs's public demo server (`wss://demos.yjs.dev`) and synced the editor's content there, in the room named after the editable element's `id`, which the web component does not set, so `editora-default-room`. Every such page, on every site, shared that one room. Anyone who knew the room name could read the document and edit it, and a page that joined the room replaced its own starting content with whatever the room held. `CollaborationPlugin()` with no options behaved the same way in React and in any other host.

  **Behaviour change (load time).**

  - **`@editora/collaboration` (and the copies in `@editora/plugins` and `@editora/core`):** the plugin connects only if you pass a `websocketUrl` (your own y-websocket server) or a `provider`. With neither it stays off, claims no editor, shows no presence bar and logs one warning that names the options. An empty or blank `websocketUrl` counts as none.
  - **New option `allowPublicDemoServer: true`** keeps the old "just try it" behaviour for demos: it syncs through the public demo server and logs a warning. Give such a demo a long, unguessable `roomName`.
  - **`@editora/core`:** the default plugin set of `<editora-editor>` (no `plugins` given) no longer includes `collaboration`. It still loads when you name it in `plugins` (attribute or array) or configure it under `pluginConfig.collaboration`. A page that used the default editor therefore stops opening a connection, stops showing the collaboration presence bar, and downloads one 216 kB (51 kB gzipped) chunk less.
  - **Not affected:** anyone who already passes a `websocketUrl` or a `provider`, and anyone who never used collaboration (they only lose the unwanted connection).
  - **If you relied on the old default** (editors on a page syncing with each other through the public server), add `allowPublicDemoServer: true` and a `roomName`, or better, run `npx y-websocket` and pass its URL as `websocketUrl`.

- Updated dependencies [91163fa]
  - @editora/core@1.0.30

## 0.1.6

### Patch Changes

- c8aff5f: New package `@editora/authorship`: record where every piece of text came from (typed, pasted with its source app, AI with its model, collaborator, editor tool, external), highlight it, replay the writing, export annotated HTML, and verify records with a witness server that only sees hashes.

  `@editora/ai-review` suggestion marks now carry `data-provenance="ai"` with the model and provider, and `@editora/collaboration` announces remote edits with a `provenance:expect` event, so authorship recorders label that text without extra code.

## 0.1.5

### Patch Changes

- b8ce465: Add npm keywords, so the package can be found by searching for what it does (for example "media library", "latex" or "undo") and not only by its name.

## 0.1.4

### Patch Changes

- da5bebd: Fixes from a real-browser audit of the UI packages.

  **ui-react / ui-sortable:** `className` was rendered as a literal `classname` attribute on custom-element hosts under React 16-18, so it never applied (about 115 wrappers); it is now mapped to `class`. Alert, Badge, Container, ContextMenu, DataTable, EmptyState, Field, Flex, Grid, Skeleton, Table, NavigationMenu and FloatingOverlay now forward refs. `Sortable` no longer crashes while `lists`/`items` are still undefined.

  **ui-core:** invalid selectors in `item-selector`, `direct-item-selector`, portal `target` and positioner `anchor`, and negative or oversized textarea `minlength`/`maxlength`, no longer throw. The transfer list, sortable lists, tab panels, multi-select, date-time picker and colour picker expose accessible names. `<ui-sortable>`: horizontal lanes now actually lay out horizontally; dropping on an empty list or below the last card works and a release no longer commits a stale target; keys typed into controls inside a card are no longer swallowed; keyboard dragging no longer stalls with `allow-nesting="false"`; a cancelled drag no longer leaves a card faded; right-to-left lanes navigate and drop in reading order; dragging near the page edge auto-scrolls.

  **collaboration:** content received from peers can no longer execute (scripts, event handlers, `javascript:` URLs and embeds are filtered), a destroyed binding fully detaches, a caller-supplied doc is no longer destroyed, a supplied provider's own doc is used, editors without an id no longer share the empty room, and a warning is logged when the public demo server is used by default.

  **plugins:** 39 duplicate/generic ids (e.g. `id="icon"`) removed from toolbar icon SVGs.

  **core / react:** the editing surface always has an accessible name (host `aria-label`, then the placeholder, then "Rich text editor").

- Updated dependencies [da5bebd]
  - @editora/core@1.0.20

## 0.1.3

### Patch Changes

- f1326f5: Ship TypeScript declarations. These packages declare `"types": "dist/index.d.ts"` in their `package.json`, but their build only produced JavaScript, so that file never existed in any published version and TypeScript users got no typings from them (TS7016, or an implicit `any`). Each package now includes a generated `dist/index.d.ts` (plus the declaration files it re-exports under `dist/_types/`), and the release workflow refuses to publish a package whose declared typings are missing.
- Updated dependencies [f1326f5]
  - @editora/core@1.0.19

## 0.1.2

### Patch Changes

- 84dc7ed: Re-release with the build output that was missing from the published packages. The CI publish workflow only built a handful of packages (`verify:release`), and `changeset publish` packs whatever is on disk, so these packages went to npm without their `dist/` folder: the latest published version of each installs but cannot be imported (`main` / `module` / `exports` point at files that are not in the tarball). `@editora/core`, `@editora/react`, `@editora/plugins`, `@editora/themes`, `@editora/ui-core`, `@editora/ui-react`, `@editora/light-code-editor` and `@editora/markdown-editor` were built and are unaffected.

  If you use one of the individual plugin packages, upgrade to this release; `@editora/plugins` (which bundles all of them) was never affected. The release workflow now builds every workspace and refuses to publish a package whose entry points are not in its tarball.

  Also: `@editora/code` and `@editora/plugins` import `@editora/light-code-editor` at runtime but did not declare it; it is now a dependency. `@editora/cli` writes its programmatic entry points (`dist/index.cjs`, `dist/index.mjs`) during `build` instead of relying on gitignored files that only existed on one machine.

## 0.1.1

### Patch Changes

- 49ed69d: Fix two bugs found during cross-implementation (web component vs React) QA:

  - The plugin never activated at all under `@editora/react` - its `init()` hook only ever received a real `editorElement` from the web component's own registration path; React's `PluginManager.register()` calls `init()` with no element at all, so an implementation that only bootstrapped from `init()`'s argument silently never found its contentEditable root. Replaced with a shared, document-wide scanner: every `CollaborationPlugin(options)` instance enqueues itself as a claim the moment it's constructed, and a single `MutationObserver` matches each unclaimed `.rte-content`/`.editora-content` root to the oldest unclaimed claim - this works identically regardless of which framework rendered the DOM, and is guarded against `init()` firing twice for one instance (a real thing `@editora/core` does for the web component).
  - Content that arrived from a remote peer updated the screen but never reached the host framework's `onChange`/controlled value - a DOM mutation made by script never fires a native `input` event, only real user interaction does, and that's exactly the event both `@editora/core`'s own content-change tracking and `@editora/react`'s controlled `onChange` are wired to. `YjsDomBinding` now dispatches a synthetic `input` event after applying a remote update (including the initial "adopt an existing room's content" case on mount, not just later live updates).

- Updated dependencies [202a5eb]
- Updated dependencies [a1640aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [c26b303]
- Updated dependencies [c913780]
- Updated dependencies [b9b30aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [e74d395]
  - @editora/core@1.0.16

## 0.1.0

### Initial Release

- Real-time collaborative editing backed by Yjs CRDT sync, mirroring the editor's contentEditable DOM into a Y.XmlFragment.
- Awareness-based presence: connected-peer avatars and live, labeled remote cursors/selections.
- Collaborative undo/redo scoped to each user's own edits via Y.UndoManager.
