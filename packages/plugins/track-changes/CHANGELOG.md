# @editora/track-changes

## 1.1.6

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

## 1.1.5

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1

## 1.1.4

### Patch Changes

- 8bd136b: Writing together with suggestions on: what someone else changes while a word is composed (every word on an Android keyboard, and Chinese, Japanese or Korean input) stays theirs. All text between the two was struck out and suggested again. A word composed in a line that someone else is writing in keeps its suggestion mark.
- 1a809ce: New: a table of contents. `TocPlugin` (toolbar item `toc`) inserts a list of links to the headings, which keeps up with them as they are edited. Choose its title, how deep it goes and whether it is numbered. While changes are tracked, adding the list is one suggestion and its updates are none.
- 17704f7: With track changes on, Enter in the middle of a comment no longer leaves the same id on both halves of the highlight.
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

## 1.1.3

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
- Updated dependencies [cedf4da]
  - @editora/core@1.8.0

## 1.1.2

### Patch Changes

- 33bb92b: Turning content changes into suggestions also works with server-side DOMs (linkedom), which `@editora/collab-server` uses to suggest changes made through its document API.
- 415d570: A change made without an `author` option is recorded as "Unknown author" instead of "system".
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

## 1.1.1

### Patch Changes

- 9745a7f: The README explains how to make the reviewer role enforced, by syncing through `@editora/collab-server` with `author` set to the name in the user's token.
- Updated dependencies [edf81d3]
  - @editora/core@1.6.2

## 1.1.0

### Minor Changes

- 49958a9: Track changes now tracks what toolbar commands and shortcuts change, not only typing. Before, these edits went into the document untracked:

  - Formatting (bold, italic, underline, links, colours, clear formatting) shows as a dotted underline that names the change in the review card, for example "Formatting: added bold".
  - Changes to paragraphs and other blocks (headings, lists, alignment, quotes, code blocks, table rows and columns, inserted tables, images and horizontal lines) show as a bar beside the block.
  - Commands that change the text itself (a case change, an inserted symbol or emoji) show as a deletion and an insertion.

  Each change can be accepted or rejected like a text change. Rejecting puts the earlier markup back and keeps the suggestions made in the same text since. All the changes from one command, such as a list made from three paragraphs, are decided together. Formatting that is put back as it was leaves no change. A command's change is undone in one step.

  Enter in a table cell, a code block, a caption or a definition list now adds a tracked line break. It used to run untracked.

  The history plugin gives other plugins a hook, run before it records a change, that may adjust that change. Track changes uses it to mark command changes.

- fcc70f3: Track changes: suggestions now hold up when the text around them is edited, and each one can be decided on its own.

  Fixed:
  - Text typed in the middle of a word went into the nearest suggestion in the paragraph instead of at the caret, and text typed right after another reviewer's suggestion was added to theirs. It now goes at the caret, as a change by whoever typed it.
  - Deleting across two paragraphs wrapped both paragraphs in one deletion span, which rejecting then nested inside the first paragraph. Deletions are now marked in place, inside each paragraph and its formatting, and rejecting restores the original markup.
  - A deletion that covered another reviewer's deletion, or sat next to it, took it over under the new author. Each reviewer's deletions now keep their author.
  - Deleting your own pending insertion marked it deleted instead of removing it; Backspace next to another reviewer's insertion removed their text untracked.
  - A paste was tracked as plain text only, skipping the editor's paste cleaning; formatting was lost. It now goes through the editor's paste handling and what it added is marked, in one Undo step.
  - IME composition (Chinese, Japanese, Korean, dictation) inserted the composed text twice; autocorrect and spelling replacements, and drag and drop, were not tracked.
  - Enter and Backspace across paragraphs were not tracked: the paragraph split or join happened untracked.
  - In WebKit, Enter re-entered the plugin hundreds of times, and Shift+Enter made a new paragraph.
  - Undo took typed suggestions back one character at a time.

  Added:
  - A review card: click a change, or use the new Previous Change / Next Change buttons, to see who made it and when, and accept or reject that change alone.
  - `acceptTrackChange`, `rejectTrackChange`, `nextTrackChange` and `previousTrackChange` commands.
  - A `role` option: `'reviewer'` always tracks edits and can only withdraw their own suggestions. This shapes the UI; the server storing the document still has to enforce permissions.
  - An `editora:track-change-resolved` event for each decided change.
  - Paragraph breaks are tracked: an added or removed break shows as a ¶ at the start of the second paragraph, and is accepted or rejected like any other change.
  - In a read-only editor, the review card shows who changed what, without buttons.

### Patch Changes

- Updated dependencies [6a65dc9]
- Updated dependencies [7725d90]
- Updated dependencies [cbcbd02]
- Updated dependencies [d6b8442]
- Updated dependencies [9e3ad18]
- Updated dependencies [fcc70f3]
  - @editora/core@1.6.1

## 1.0.7

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 1.0.6

### Patch Changes

- ed28e3b: Find and replace works with track changes, and can preserve case.

  - While track changes is on, Replace and Replace all used to rewrite the text with no trace, so a reviewer could neither see nor reject them. Each replacement is now recorded as a deletion of the match and an insertion of the new text, by the tracking author, and Accept all / Reject all give the new or the old text. Replace all is still one undo step.
  - Text inserted by a pending tracked change is now searched and edited in place; text a tracked change deleted is not searched.
  - New **Preserve case** toggle in the Replace field (`preserveCase` option on the commands and on `replaceAllInElement`): replacing "cat" with "dog" turns "Cat" into "Dog" and "CAT" into "DOG". New label `preserveCase`.
  - The track-changes plugin now writes `data-track-author` (and `data-track-timestamps="false"` when timestamps are off) on the content while tracking, so other plugins can record changes by the same author.

- Updated dependencies [a657a45]
  - @editora/core@1.5.3

## 1.0.5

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

## 1.0.4

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/core@1.2.1

## 1.0.3

### Patch Changes

- 8978921: Keyboard shortcuts no longer clash. With two plugins on one key, one silently won or both ran (Mod+Alt+Shift+C opened the citations panel and the conditional-content dialog together), and some keys belong to the browser or the system and never reach the page. `Mod` is Cmd on a Mac and Ctrl elsewhere.

  Moved:
  - Blockquote: Mod+Shift+9 → **Mod+Shift+.** (Mod+Shift+9 is the checklist's, as in Google Docs)
  - Emoji: Mod+Shift+J → **Mod+Shift+;** (Mod+Shift+J is Justify)
  - Insert image: Mod+Shift+I → **Mod+Shift+G** (Mod+Shift+I opens the developer tools on Windows and Linux)
  - Text direction: Mod+Shift+L / R → **Mod+Alt+Shift+← / →** (Mod+Shift+L / R are Align Left / Right)
  - Track changes: Mod+Shift+T → **Mod+Alt+Shift+X**, as Google Docs' suggesting mode (Mod+Shift+T reopens the last closed tab)
  - Preview: Mod+Shift+P → **Mod+Alt+P** (a private window in Firefox)
  - Full screen: F11 → **Mod+Alt+Shift+F** (the browser's own full screen on Windows and Linux, Show Desktop on a Mac); Escape still leaves it
  - Version diff: Mod+Alt+D → **Mod+Alt+Shift+H**, F8 still works (Mod+Alt+D shows and hides the Dock on a Mac)
  - Approval workflow panel: Mod+Alt+Shift+A → **Mod+Alt+Shift+W** (A is the accessibility checker's)
  - Conditional content dialog: Mod+Alt+Shift+C → **Mod+Alt+Shift+N**, F9 still works (C is the citations panel's)
  - Smart paste panel: Mod+Alt+Shift+S → **Mod+Alt+Shift+V** (S is Insert Special Character)

  No longer on a key, still on the toolbar or in the plugin's panel (their keys were another plugin's or the browser's): Lower Case and Title Case (capitalization), Request Review and Reopen Draft (approval), Conditional Preview's Mod+Alt+Shift+P (F10 still works), Refresh and Cycle Style (citations), Insert Last Block, Run Audit and Realtime (content rules), Data Binding Preview and its F7/F8, Cycle Profile and On/Off (smart paste), Validate (translation workflow), and the slash menu's second key Mod+Shift+7 (Mod+/ still opens it).

- Updated dependencies [e807319]
- Updated dependencies [44438ee]
  - @editora/core@1.2.0

## 1.0.2

### Patch Changes

- f1326f5: Ship TypeScript declarations. These packages declare `"types": "dist/index.d.ts"` in their `package.json`, but their build only produced JavaScript, so that file never existed in any published version and TypeScript users got no typings from them (TS7016, or an implicit `any`). Each package now includes a generated `dist/index.d.ts` (plus the declaration files it re-exports under `dist/_types/`), and the release workflow refuses to publish a package whose declared typings are missing.
- Updated dependencies [f1326f5]
  - @editora/core@1.0.19
