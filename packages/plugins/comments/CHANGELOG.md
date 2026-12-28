# @editora/comments

## 1.2.6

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

## 1.2.5

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1
  - @editora/toast@2.2.4

## 1.2.4

### Patch Changes

- 8b132a8: Comments stay on the text they were put on. Commenting on text in several paragraphs, list items or table cells no longer splits them and puts one highlight around the pieces: each gets a highlight of its own, for the same comment, and links and suggestions are not cut in two. Text typed or pasted right behind a comment is not added to it any more, with track changes on as well, and Enter at the end of a comment no longer carries the highlight into the next paragraph. In Chrome and Safari, text typed after deleting all of a comment's text is not yellow any more.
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

## 1.2.3

### Patch Changes

- cedf4da: The editor toolbar is flat: buttons have no box of their own, a thin line separates the groups, and the button that is on
  has a tint of the theme's main colour. This is the default look of the React editor and of the web component, in the
  light, dark and acme themes. The comments icons are drawn as outlines like the others, and plugins no longer draw their
  own frame around their buttons.

  The status bar is as wide as the editor when a side panel is open, the React editor has its bottom border with the status
  bar on, and the web component shows its counts from the start, not only after the first click.

  If your CSS relied on the boxes around toolbar buttons, look at your editor before you ship.

- Updated dependencies [70c09a9]
- Updated dependencies [70c09a9]
- Updated dependencies [0d8960d]
- Updated dependencies [ac45762]
- Updated dependencies [1b99c32]
- Updated dependencies [cedf4da]
  - @editora/core@1.8.0
  - @editora/toast@2.2.3

## 1.2.2

### Patch Changes

- 00b2fb1: The accessibility checker is rebuilt on the checks of `@editora/content-a11y`.

  - It now finds low contrast, bold paragraphs used as headings, file names used as alt text, fake lists and more. The old checker gave such content 100/100 and said it "meets WCAG 2.1 AA standards"; the score and that claim are gone, because no automatic check can know it.
  - Link text is no longer reported only because it contains a word such as "here" or "link" ("LinkedIn page").
  - Every fix is one undo step and reaches `onChange` straight away. Before, a fix could not be undone and was only saved with the next keystroke.
  - Making a table's first row its header keeps merged cells.
  - The panel sits beside the text instead of on top of it, and is a sheet at the bottom of narrow editors. The frame around a problem is no longer written into the document.
  - `A11yCheckerPlugin()` takes options: rules to turn off, the highest heading level, your own messages and more. With the web component, pass them in `pluginConfig.a11yChecker`.
  - Opening the comments panel closes the checker and the other way round, as both sit in the same place.

- 31d41de: Comments: the plugin no longer throws "document is not defined" when its delayed search for editors runs after the page is gone, which could fail a test run in which every test had passed.
- 9132f80: The document manager reads and writes real Word and PDF files.

  - **PDF export** writes text that can be selected, searched and read aloud, with headings, links and bookmarks. It used to be a picture of the page.
  - **Word import and export** keep links, pictures, merged cells, colours, sizes, fonts, alignment and comments. Many of these were lost before.
  - An import is one step that Undo takes back, and the button works on its own editor when there are several on the page. The import used to skip the undo history.
  - A card says what could not be kept, and gives the reason when a file cannot be read or made. A server that fails is no longer hidden.
  - A PDF with text its fonts cannot show is not saved without asking: the browser's print dialog is offered instead.
  - Files are named after the first heading instead of always `document`. New options: `fileName`, `word`, `pdf`, `wordImport`, `onImport`, `onExport` and `labels`, for one editor or for all.
  - mammoth, docx, jsPDF and html2canvas are no longer installed.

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

## 1.2.1

### Patch Changes

- f52a378: Comments: posting or editing a comment no longer runs the submit handler of a `<form>` the editor sits in. The comment box is a small form of its own inside the editor, and its submit event bubbled up to the page's form, so a page that saves on submit saved (or navigated) every time someone posted a comment. The event now stops at the comment form.
- Updated dependencies [fdbf047]
- Updated dependencies [763bebe]
- Updated dependencies [e26aff5]
- Updated dependencies [54c6de4]
- Updated dependencies [8f12f31]
- Updated dependencies [ea114fc]
- Updated dependencies [db9e51e]
- Updated dependencies [abb4ee5]
- Updated dependencies [aeec84b]
- Updated dependencies [7657fd5]
- Updated dependencies [2e88000]
- Updated dependencies [516df24]
- Updated dependencies [2948914]
- Updated dependencies [5e75585]
- Updated dependencies [2ff683f]
  - @editora/core@1.6.0

## 1.2.0

### Minor Changes

- 13bda35: Comments: `shareCommentThreads(editor, doc)` shares the comment threads through a Yjs document, so people editing together with the collaboration plugin see each other's comments, replies, edits and Resolve as they happen. Pass the `Y.Doc` you give `CollaborationPlugin({ doc })`; it returns a function that stops sharing.

  - Each thread and each reply is its own entry in a `Y.Map` (`editora-comments`, or `{ mapName }`), so two people replying to the same thread at the same moment both keep their reply.
  - On start, threads in the shared document win over local copies with the same id; threads only this editor has are added.
  - A thread leaves the shared document only when someone deletes it (and comes back on Undo). Deleting the text it is on does not remove it, so an Undo of that text brings it back for everyone.
  - No runtime dependency on Yjs: it uses the `Y.Doc` it is given. What comes from other browsers is checked like any thread passed in.

### Patch Changes

- 891713e: Comments: the text a new comment is on stays marked while you write it. Once the comment field had the focus the selection was gone, and nothing in the document showed which passage the comment was for. The composer's range is now painted with the CSS Custom Highlight API (in the comment colour, `Mark` in forced colours) until the comment is posted, cancelled, switched to a note, or the panel is closed. Nothing is added to the document's HTML or undo history; browsers without the API show the quote in the form, as before.
- Updated dependencies [a657a45]
  - @editora/core@1.5.3

## 1.1.3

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
  - @editora/toast@2.2.1

## 1.1.2

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/core@1.2.1

## 1.1.1

### Patch Changes

- 15992a1: AltGr+M types its character again on Windows and Linux (`µ` on a German keyboard). AltGr is reported as Ctrl+Alt, so it started a comment (Ctrl+Alt+M) instead.
- Updated dependencies [e807319]
- Updated dependencies [44438ee]
  - @editora/core@1.2.0

## 1.1.0

### Minor Changes

- 4ed01e4: Comments: save and load comments, and name the user.

  - **`CommentsPlugin(options)`** now takes `currentUser` (`{ id?, name, avatar? }` or a name), `initialThreads`, `onChange(threads, { reason, threadId })` and `canModify(author, user)`. New comments, replies and resolutions are signed with the current user, whose picture is shown (the initials stay if it does not load). The comments are plain data (`CommentThread`) you can store, so they survive a reload: the highlight in the document's HTML finds its thread again.
  - **`storageKey`** keeps the comments in `localStorage` with no backend: saved after every change (before `onChange` is called), loaded when the editor starts, and preferred over `initialThreads` when something is stored. A browser that refuses to store (private mode, quota) does not stop commenting; a warning is logged once.
  - **`getCommentThreads(editor)`, `setCommentThreads(editor, threads)` and `configureComments(editor, options)`** read, replace and configure an editor's comments from your own code, and every change is also dispatched as an `editora:comments-change` event on the editor. Types: `CommentThread`, `CommentUser`, `CommentsOptions`, `CommentsChange`.
  - **Who may change a comment.** With ids on the user and the comment's author, only the author sees Edit and Delete; `canModify` replaces that rule. Replying and resolving stay open to everyone.
  - **A highlight with no thread behind it** (the document was saved with its comments but they were not loaded) loses its colour and its pointer cursor, instead of looking clickable and doing nothing. This is a stylesheet rule, so the document is not touched.
  - Data that comes in is checked: entries that cannot be shown are dropped, and ids or picture addresses that could do harm (`javascript:` URLs, ids with quotes in them) are rejected.
  - Threads follow the document: a Resolve that the editor's Undo took back, or a deleted thread whose text came back, is picked up and reported with `reason: "document"`.
  - The plugin finds its editor by itself in React (the oldest `CommentsPlugin(...)` call still waiting, as editors appear), is told by the web component, and is bound by whichever of its commands runs first; `configureComments` says it explicitly.

- 2ca0001: Comments: apply other people's changes live.

  - **`upsertCommentThread(editor, thread)` and `removeCommentThread(editor, id)`** add, replace or take away a single thread while the editor is open, for shared comments (a WebSocket, polling, a push). Unlike `setCommentThreads`, which replaces everything, they leave what the person here is doing alone: a half-written comment or reply, an edit in progress, the thread they are on, the list's scroll position and the focus. A replaced thread keeps its place; a thread marked resolved elsewhere moves to the Resolved tab and its highlight follows; an edit of a reply that was deleted elsewhere is cancelled. Neither calls `onChange` or writes `storageKey`, so a change you apply cannot bounce back to your server. Both return `false` when there was nothing to do.
  - **Fix:** the panel was redrawn after every change to the document, including the class change of the highlight that a Resolve itself makes, which could close a menu that had just been opened. It is now redrawn only when what it shows changes (a thread appears or goes, or is resolved or reopened).

- f9ff8ba: Comments: starting, working on and undoing comments.

  - **A bubble over selected text.** Select text and a small "Comment" button appears under it (it waits for the mouse to come up, so it does not chase a drag, and follows the text when the page scrolls). It is offered only in editors that have comments and are editable. **Cmd/Ctrl+Alt+M** does the same from the keyboard, as in Google Docs; it works by key code, so it also works on a Mac where Alt changes the character.
  - **The thread and its text point at each other.** Pointing at (or tabbing into) a card lights its text, and clicking a card marks it as the active thread and scrolls its text into view. Clicking the text still opens the card. The lighting is a stylesheet rule on the anchor's id, not a class on the anchor, so a highlight is never saved with the document or put in undo history.
  - **Edit.** The more menu of a comment, and of every reply, has Edit: the text becomes a field (Enter saves, Shift+Enter starts a line, Escape or Cancel puts it back) and an edited comment says "edited".
  - **Delete can be taken back.** Deleting a thread, a note or a reply shows "Deleted · Undo" at the foot of the panel for a few seconds. Undo puts the highlight back in the text too; if the document has changed too much for that, it says so and points at the editor's own Undo.
  - **On a phone** (under 640px) the panel is a bottom sheet with a grip, larger touch targets and 16px fields (so iOS does not zoom), and "go to this text" keeps the text above the sheet instead of under it.
  - Fixes: the New button's hover was below 4.5:1 contrast in the dark theme; an editor removed from the page no longer keeps its highlights in the stylesheet.

- fa37e17: Comments: a redesigned comments panel.

  - **A new comment says what it is about.** The form that sat open at the top of the panel, anchoring to whatever had been selected earlier without saying so, is gone. Add Comment (or New in the panel) opens a form that quotes the selected text; with nothing selected it is labelled a note for the whole document, and the quote has an x to turn a comment into a note. Enter posts, Shift+Enter starts a new line, Escape cancels.
  - **Threads read like a conversation.** Each one has an avatar, the author's name, a relative time ("5 min. ago", the exact time on hover), a one-line quote of the commented text (click it to go there), the comment, its replies and a one-line Reply field that opens when used. Long threads show the latest two replies and "Show N earlier replies". Resolve is a check button, and Delete is in a more menu. Nothing important is hidden behind a chevron any more.
  - **Open / Resolved / All tabs** with counts, and an empty state that says why the list is empty. Threads are listed in the order of the document, with notes about the whole document last (`getAllComments()` returns that order, it used to be newest first).
  - **Clicking commented text** opens the panel on that thread, on the right tab, and scrolls to it.
  - **Fixes.** The text field was cut off at the right edge of the panel. Redrawing the panel no longer resets the list's scroll position or loses a half-written reply. Selecting text inside the panel no longer replaces the remembered document selection, and clicking back into the text forgets it, so New no longer anchors to a selection that is long gone. A highlight in the text no longer stays lit after its card is rebuilt. The panel is quieter (no heavy shadow beside the text), has visible keyboard focus, respects reduced motion, and its behaviour was checked in Chromium, Firefox and WebKit (axe reports no violations in light and dark).

## 1.0.6

### Patch Changes

- f1326f5: Ship TypeScript declarations. These packages declare `"types": "dist/index.d.ts"` in their `package.json`, but their build only produced JavaScript, so that file never existed in any published version and TypeScript users got no typings from them (TS7016, or an implicit `any`). Each package now includes a generated `dist/index.d.ts` (plus the declaration files it re-exports under `dist/_types/`), and the release workflow refuses to publish a package whose declared typings are missing.
- Updated dependencies [f1326f5]
  - @editora/core@1.0.19

## 1.0.5

### Patch Changes

- 84dc7ed: Re-release with the build output that was missing from the published packages. The CI publish workflow only built a handful of packages (`verify:release`), and `changeset publish` packs whatever is on disk, so these packages went to npm without their `dist/` folder: the latest published version of each installs but cannot be imported (`main` / `module` / `exports` point at files that are not in the tarball). `@editora/core`, `@editora/react`, `@editora/plugins`, `@editora/themes`, `@editora/ui-core`, `@editora/ui-react`, `@editora/light-code-editor` and `@editora/markdown-editor` were built and are unaffected.

  If you use one of the individual plugin packages, upgrade to this release; `@editora/plugins` (which bundles all of them) was never affected. The release workflow now builds every workspace and refuses to publish a package whose entry points are not in its tarball.

  Also: `@editora/code` and `@editora/plugins` import `@editora/light-code-editor` at runtime but did not declare it; it is now a dependency. `@editora/cli` writes its programmatic entry points (`dist/index.cjs`, `dist/index.mjs`) during `build` instead of relying on gitignored files that only existed on one machine.

## 1.0.4

### Patch Changes

- bb57fc7: Make edits that bypassed the undo stack undoable, and make them notify `onChange`. Lists, font size, font family, text and background colour and clear-formatting never reached the history plugin; link, emoji, table, code-sample and comment edits additionally never fired an `input` event, so controlled editors did not see them. Each now records exactly one undo step through a shared helper, and the history plugin ignores an identical consecutive snapshot. Emoji insertion refuses read-only editors. Comments keep the panel in step with the document on undo, redo and anchor click.
- bb57fc7: Close several script-injection paths found in a hardening pass. The comments panel interpolated the selected document text (`range.toString()`) into `innerHTML`, so a document containing `<img onerror=…>` executed when a comment was added (stored XSS); it is now built with `textContent`. The media-manager, code-sample, math, link, emojis, template and a11y-checker dialogs interpolated alt text, link URL/title, code, formulas and search text into markup unescaped; they now escape through a shared helper, and MathML is reduced to a whitelist in an inert `DOMParser` document. The link URL field is validated in code (`javascript:`/`data:` blocked, `#anchor`, relative paths, `mailto:` and bare domains accepted). The markdown-editor preview rendered raw `marked` output unsanitised and now goes through core's DOMPurify wrapper (`@editora/core` is now a dependency of `@editora/markdown-editor`). embed-iframe validates the URL properly and shows inline errors instead of `alert()`.
- b9b30aa: Fix toolbar icons rendering as solid black squares instead of their actual glyph when many plugins are loaded together. Both icons' upstream SVGRepo export used a class-based `<defs><style>.cls-1{fill:none}</style></defs>` block for a transparent bounding rect - fine when an icon is shadow-DOM-scoped, but this markup is inserted via raw `innerHTML` into plain light-DOM toolbar content alongside every other plugin's icon, so the `<style>` tag applied document-wide: any other icon reusing the same auto-generated class name would collide with it. Inlined the one declaration it held (`fill="none"`) directly on the rect instead, so there's nothing left to leak.
- Updated dependencies [202a5eb]
- Updated dependencies [a1640aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [c26b303]
- Updated dependencies [c913780]
- Updated dependencies [b9b30aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [e74d395]
  - @editora/core@1.0.16
