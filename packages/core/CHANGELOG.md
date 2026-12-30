# Change Log

## 1.11.0

### Minor Changes

- 8b37627: Joining two blocks no longer loses text in Firefox. With Backspace at the start of a paragraph below a heading (or Delete at the end of the heading), Firefox kept the text up to the first bold word, link or other inline element and deleted the rest of the line. The same happened between a list and a paragraph, and when a selection over two kinds of blocks was deleted, cut, dragged away, typed over or replaced by a paste, with the smart paste plugin and `insertBlockSnippet` of the blocks library too. The editor now makes these joins itself in Firefox, as one undo step with the caret at the join. Other browsers are not affected. For editors built on the core package: `keepTextInFirefoxJoin` and `joinSelectedBlocks` are exported.

### Patch Changes

- fe1c8b8: Joining two blocks gives the moved text the look of the block it joins. Backspace at the start of a paragraph below a heading (or Delete at the end of the heading, or deleting a selection over both) left `<span style="font-size: 16px; color: rgb(51, 51, 51)">` around the text: small text in a heading, in a color that was wrong in the other color mode. Styles set on the text itself stay, also on bold text and links, and so does a color or size just chosen for typing. `rememberInlineStyles` takes the `inputType` of the event as an optional second argument.
- b642cb1: Undo puts dragged text back in Safari. Only the drop was recorded there, so after dragging a selection to another place no number of undos returned it to where it was.

## 1.10.0

### Minor Changes

- 8257055: A plugin's `destroy` hook now runs, once for every `init`.

  - `destroy` runs when an editor is removed, before `<editora-editor>` is built again (`setConfig()`, or a move in the page), when the React editor unmounts, and when a plugin leaves its list. It used to be never called.
  - `destroy` gets `{ editorElement }`, the editor that is going away. The same plugin object can serve several editors, so undo only what was done for that one. The object can be started again afterwards.
  - `<editora-editor>` runs `init` once per build, with `{ editorElement }`. It used to run a second time without it.
  - The React editor runs `init` when the editor is on the page instead of while rendering. A plugin object that stays in the list is no longer started again when other props change.
  - The built-in plugins clean up only the editor that goes away. The others on the page keep their open panels, menus, tracking, approval lock and live connection.
  - With two editors on a page, slash commands work only in the editors that have the plugin, each with its own commands.
  - AI review, agent, authorship and paste cleaner listen from `init` on instead of from the moment they are created. A page that uses these plugins without an Editora editor has to call `init()` itself.

## 1.9.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 1.9.0

### Minor Changes

- 727fdec: New: a link checker. `LinkCheckerPlugin` (toolbar item `linkChecker`) opens a panel that lists links that do not work, marks them in the text and helps fix them. With an endpoint on your server, which `@editora/link-checker/server` provides, it also finds pages that are gone or have moved.
- f59805a: React: paragraphs, headings, lists and tables pasted with their formatting go between the paragraphs of the document, as in the web component. They went inside the paragraph or heading the caret was in, and left empty paragraphs around them. Rejecting such a paste with track changes on brings the text back as it was. Core exports `insertHTMLAtCaret`, which both editors now use.
- 1a809ce: New: a table of contents. `TocPlugin` (toolbar item `toc`) inserts a list of links to the headings, which keeps up with them as they are edited. Choose its title, how deep it goes and whether it is numbered. While changes are tracked, adding the list is one suggestion and its updates are none.

### Patch Changes

- b202bfd: A heading, list or bold chosen on an empty line stays there. In an empty document the heading was taken away again at once, and in Safari, with track changes on, Bold locked the document. On an empty line below other text, the caret jumped to the text above.
- ae9c9fc: A document that is only a table, a picture or a horizontal line opens as it is. It was put in a paragraph, which left an empty line above it and one below, and they were saved.
- f91df28: Paragraphs pasted in front of a heading, with their formatting, leave it a heading. It turned into a paragraph, and so did not come back as a heading when a tracked paste was rejected. A paragraph with an alignment keeps it, and a heading keeps its `id`.
- d44d573: After a list is pasted with its formatting, typing goes on at the end of the list; after a table, on the line below it. The text could end up outside every paragraph. One paragraph pasted into an empty web component is a paragraph.

  Track changes: rejecting text that was typed or pasted on an empty line leaves the line. A table, or a list or heading in the place of an empty line, is tracked as a block and goes away whole when it is rejected; parts of it stayed behind.

- 2900b6a: Screen readers say that a read-only text is read-only: it was called disabled. An editor that started read-only and was unlocked is no longer called disabled, and is not locked again when `disabled` is taken away.
- d91d5cf: Safari: the first text typed into an empty editor goes into a paragraph. It was put in front of an empty one ("Hi<p><br></p>"), and Enter then put a paragraph inside a paragraph. Text composed with an input method, such as Japanese, starts in a paragraph too.

## 1.8.0

### Minor Changes

- ac45762: The status bar counts words and lines correctly. The last word of a paragraph and the first of the next were counted as
  one word, the caret was always on "Ln 1", and nested blocks counted as extra lines. Chinese and Japanese text is counted
  by character. New `getContentText()` returns a document's text with a line end between its blocks.
- cedf4da: The editor toolbar is flat: buttons have no box of their own, a thin line separates the groups, and the button that is on
  has a tint of the theme's main colour. This is the default look of the React editor and of the web component, in the
  light, dark and acme themes. The comments icons are drawn as outlines like the others, and plugins no longer draw their
  own frame around their buttons.

  The status bar is as wide as the editor when a side panel is open, the React editor has its bottom border with the status
  bar on, and the web component shows its counts from the start, not only after the first click.

  If your CSS relied on the boxes around toolbar buttons, look at your editor before you ship.

### Patch Changes

- 70c09a9: The `<editora-editor>` element is defined as soon as the package is imported. Calling `editor.setConfig()` right after the import, as the READMEs show, threw "setConfig is not a function".
- 70c09a9: An editor created from script keeps its content when `setConfig()` is called right after it is added to the page. The content was lost.
- 0d8960d: Links are readable in the dark theme, also those not made with the editor. A page's own margin on `button` no longer pushes the toolbar's buttons out of line.

## 1.7.0

### Minor Changes

- 00b2fb1: The accessibility checker is rebuilt on the checks of `@editora/content-a11y`.

  - It now finds low contrast, bold paragraphs used as headings, file names used as alt text, fake lists and more. The old checker gave such content 100/100 and said it "meets WCAG 2.1 AA standards"; the score and that claim are gone, because no automatic check can know it.
  - Link text is no longer reported only because it contains a word such as "here" or "link" ("LinkedIn page").
  - Every fix is one undo step and reaches `onChange` straight away. Before, a fix could not be undone and was only saved with the next keystroke.
  - Making a table's first row its header keeps merged cells.
  - The panel sits beside the text instead of on top of it, and is a sheet at the bottom of narrow editors. The frame around a problem is no longer written into the document.
  - `A11yCheckerPlugin()` takes options: rules to turn off, the highest heading level, your own messages and more. With the web component, pass them in `pluginConfig.a11yChecker`.
  - Opening the comments panel closes the checker and the other way round, as both sit in the same place.

- 3686e0b: Approval workflow: an approval has a name, belongs to one exact text, and can be saved.

  - An approval used to stand after the text was changed. Now it is withdrawn and the document goes back to review. Each sign-off has the SHA-256 of the approved HTML (`contentHash`), so your server can check it.
  - Nobody can approve without a name any more; it was recorded as "system". New options: `user`, `canApprove` and `requiredApprovals` (that many different people).
  - The state can be saved and restored: `onStateChange`, `state` and the command `setApprovalWorkflowState`. It was lost with the page before.
  - An approved text is locked for toolbar buttons, shortcuts and commands too, in React and in the web component. Only typing was blocked before.
  - The approval buttons work in a read-only editor, for reviewers who may not edit. In React, so do the others that change nothing, such as print and export.
  - The panel sits beside the text, asks for "Your name" instead of an "Actor", and shows withdrawn sign-offs.

  **Behaviour to know about:** the Approve button and `Ctrl/Cmd+Alt+Shift+P` now open the form to sign off instead of approving at once. `approveDocument` returns `false` when there is no `user`, `defaultActor` or `author`. A comment given with an approval is on the sign-off only, not also in `comments`.

- 9132f80: The document manager reads and writes real Word and PDF files.

  - **PDF export** writes text that can be selected, searched and read aloud, with headings, links and bookmarks. It used to be a picture of the page.
  - **Word import and export** keep links, pictures, merged cells, colours, sizes, fonts, alignment and comments. Many of these were lost before.
  - An import is one step that Undo takes back, and the button works on its own editor when there are several on the page. The import used to skip the undo history.
  - A card says what could not be kept, and gives the reason when a file cannot be read or made. A server that fails is no longer hidden.
  - A PDF with text its fonts cannot show is not saved without asking: the browser's print dialog is offered instead.
  - Files are named after the first heading instead of always `document`. New options: `fileName`, `word`, `pdf`, `wordImport`, `onImport`, `onExport` and `labels`, for one editor or for all.
  - mammoth, docx, jsPDF and html2canvas are no longer installed.

### Patch Changes

- 3f706b0: Page breaks, footnotes, code samples and indents go where they should.

  - **Backspace at the end of a word after a page break, a footnote or a citation deleted the page break, the note or the citation instead of the last letter.** Fixed, and Backspace right after one now deletes it.
  - In Chrome and Safari, a triple click on a paragraph followed by a heading, quote, checklist, alignment, indent, line height, direction or Clear Formatting changed the next paragraph too. Fixed.
  - A page break or code sample goes after the whole list or quote with the caret, not between its items.
  - Deleting text that holds a footnote reference deletes its note too, in the same undo step.
  - Footnotes are saved without `contenteditable`, so readers of a published page cannot type in them. They can be edited again when the document is loaded.
  - `insertFootnote` takes the text of the note.
  - Indent, line height and alignment change each paragraph once (a paragraph in a quote moved twice), indent works from the right in right-to-left text, and taking an indent back leaves clean markup.
  - How a formula, embed or footnote looks while it is selected is no longer saved.
  - The source view no longer opens the first editor on the page when it cannot tell which one is meant.

- 3f706b0: Merge tags, data tokens and conditional blocks can be published.

  - **New:** `resolveDataBindings(html, data)` fills in the values and `resolveConditionalContent(html, reader)` keeps the branches for one reader, on your server or in the browser, by the same rules as the previews.
  - **A preview was saved as the document**: one reader's values took the place of the tokens. Previews are never saved now.
  - Conditions with `&&`, `||`, `!` and brackets are read properly, and the dialog says why one cannot be read.
  - **There are no sample merge tags any more.** Without `tags` or `categories` the dialog says that none have been set up. They used to offer "First Name" and others that nothing would replace.
  - Enter inserts one merge tag, not two.

- a58e878: The READMEs match the plugins again: the shortcuts, the bundle sizes, the options, and what each plugin cannot do. A test
  compares the shortcuts in the READMEs with the code. In the media manager typings, each key of `apiEndpoints` is
  optional, as it always was at run time.
- cdbd90c: Spell check has a real dictionary, and no longer touches the document while it checks.

  - The built-in English dictionary has about 92,000 words instead of 10,000, in American and British spelling, so ordinary words such as "onboarding", "workflows" and "colour" are not flagged any more. It is loaded when spell check is first opened. It is derived from SCOWL; the notices are in `DICTIONARY-LICENSE`.
  - Suggestions no longer come from a list of common web search words, which had explicit terms in it.
  - Checking used to wrap each word in a `<span>` inside the document, which could be saved with it. Words are now underlined without changing the HTML.
  - Replacing a word is one undo step, keeps the formatting, and can be done for every occurrence at once.
  - Addresses, file names, merge tags, mentions and names are left alone; the parts of hyphenated words and a misspelled first word of a sentence are now checked.
  - New options: `words`, `dictionary` (another language or your own engine), `language`, `storageKey` and `onAddWord`.
  - The panel sits beside the text instead of over it, is a sheet on phones, and both it and the right-click menu work from the keyboard.

  Escape pressed in the text no longer closes spell check; press it in the panel, or use `F7`.

- 5125421: Templates are safe to load from a server, and keep their formatting.

  - **Security:** the preview showed a template's HTML, name and description without sanitizing them, so a template written by someone else could run a script when it was selected. The preview is now sanitized like the inserted template, and names are only shown as text.
  - Images, rules, h5 and h6, code, alignment and other styles are no longer lost on insertion. `sanitizeTemplate()` keeps them too; scripts, event handlers, script URLs, style sheets and form controls are still removed.
  - A template inserted from a list goes after the list, and from a table cell into the cell; before, it could break either. It replaces an empty paragraph, and the caret ends up in its last line.
  - The template goes into the editor whose toolbar was used, whatever is selected in another one.
  - New dialog: list and preview side by side, usable from the keyboard, and a full-width sheet on phones. Its styles no longer change other dialogs.

- 4443a5c: Delayed work in the plugins no longer throws when the page is gone by the time it runs. A test run in which every test
  passed could fail with "document is not defined" after its test environment was removed.
- 20e54fd: Version diff no longer misses changes.

  - It compared only the text, so new formatting, another link address, a heading level, a replaced picture or its alternative text were reported as "no changes". All of these are now found and described, and so are changes to lists, tables, alignment and other attributes.
  - Changes are shown in the formatted document, in one text or side by side, with buttons to step through them and a view of only what changed. An earlier version is never drawn as HTML.
  - A `getBaselineHtml` that fails is reported in the dialog, with a button to try again, instead of comparing with something else.
  - The comparison is loaded when it is first opened.
  - **Web component:** toolbar items can be named by the id the plugins document. `versionDiff` in `toolbar.items` was left out without a word before.

## 1.6.3

### Patch Changes

- 47a3956: Text typed just before a save or a re-render is no longer lost.

  `onChange` and the `content-change` event wait 100 ms for a pause in the typing (`performance.debounceInputMs`).

  - **React:** a waiting change was thrown away when the editor's parent re-rendered, and stayed missing until the next edit. It is now kept and goes to the newest `onChange`. It is also reported at once when the editor loses focus, so a click on Save sees everything typed before it.
  - **React and the web component:** a waiting change is reported before a Cmd, Ctrl or Escape key press is handled, so a Cmd+S handler saves the text as it is on screen.
  - **React and the web component:** when the app puts other content in the editor (`value`, `setContent()`), a change typed into the old content is no longer reported after it.

  An editor that is removed from the page still reports nothing after that.

## 1.6.2

### Patch Changes

- edf81d3: Collaboration takes a `token` option (a string, or a function that returns one) for servers that check permissions, such as `@editora/collab-server`. The plugin reads the person's role from the token:

  - The token travels in the WebSocket handshake's `Sec-WebSocket-Protocol` header, so it stays out of URLs and access logs. `tokenTransport: 'query'` sends it as a `token` query parameter instead, for a server of your own.
  - A viewer's editor is read-only.
  - Reviewers and viewers never write starting content into an empty room.
  - When the token runs out, the plugin asks for a new one and reconnects.
  - When the server refuses a change, the editor drops it and reloads the shared copy.
  - `editora:collaboration-refused` and `editora:collaboration-error` events report what happened.

  A formatting suggestion made by one collaborator now reaches the others wrapped around the formatting it changed. Before, rejecting a collaborator's "bold this" suggestion on another screen kept the bold.

  A collaborator who joins no longer shows up briefly as running an older version, which logged a needless "update every client" warning.

## 1.6.1

### Patch Changes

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

- 7725d90: The sanitizer keeps `value` on `<li>`, the number a list item shows. Without it, a list pasted from Word whose numbering skips an item that only holds a deeper list was renumbered.
- cbcbd02: Pasting several paragraphs (`paste.keepFormatting`) into the middle of a paragraph put them inside it; the browser then left the rest of the line outside any paragraph, with an empty one after it. The paragraph is now split at the caret, the first pasted paragraph joins the text before it and the last the text after it. A single pasted paragraph goes inline, and paragraphs pasted into a list item or table cell become lines.
- d6b8442: Edits a plugin makes and records itself are no longer rewritten or recorded twice.

  - A plugin that cancels a keystroke (track changes) and makes the edit itself left the keystroke's undo snapshot pending: the next unrelated edit was recorded with the wrong starting point.
  - An input event a plugin marks `editoraRecorded` is not sanitized again. Sanitizing only reordered attributes, but the rewrite replaced every node and put the caret back by character count, which could not tell the end of one paragraph from the start of the next: after a tracked Enter, typing went into the paragraph above.

- 9e3ad18: Joining two paragraphs no longer leaves a `font-family` style in the content.

  In Chromium (and WebKit), pressing Backspace at the start of a paragraph, or Delete at the end of one, wrapped the moved text in `<span style="font-family: -apple-system, BlinkMacSystemFont, …">` and wrote the same style onto any bold or link in it. Nothing changed on screen, but the saved HTML pinned the editor's font on that text, so a later theme or font change skipped it. The browser compares the font list as written with the computed one, and `BlinkMacSystemFont` computes as `system-ui`, so it thought the font differed.

  The editor now notes the inline styles of the blocks around the caret before such an edit and, after it, removes each style the edit wrote that computes the same as on its parent (unwrapping a span left with no attributes). Styles you set yourself, and spans with a class or other attributes, are kept; the caret stays where it was. Core also exports `JOIN_INPUT_TYPE`, `rememberInlineStyles` and `removeJoinStyles` for custom editors built on it.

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

## 1.6.0

### Minor Changes

- 7657fd5: The editor now works on pages with a strict Content-Security-Policy, and inside shadow roots.

  - **CSP nonce.** On a page whose policy has no `'unsafe-inline'` for styles, every `<style>` the editor and its plugins added was blocked, so dialogs and panels showed unstyled. They now carry the policy's nonce. Pass it in any of these ways:
    - `<editora-editor nonce="...">`;
    - the React `nonce` prop;
    - `setStyleNonce()` from `@editora/core`;
    - a `<meta property="csp-nonce" nonce="...">` tag, which Vite also reads.

    Styles added before the nonce was known are added again with it.

  - **Inline style attributes.** Such a policy also blocks `style="..."` attributes, which the editor's own dialogs use (an element meant to be hidden showed, for example). While a nonce is in use, or once the browser reports a blocked attribute, the editor applies the declarations of its own interface through the CSSOM, which the policy allows. Style attributes in the text being edited are left to the page's policy.
  - **Shadow roots.** Styles added to the page's `<head>` did not reach an editor inside a web component, so panels such as comments showed unstyled there. An editor in a shadow root now gets a copy of them, including ones plugins add later. `shareStylesWithRootOf()` from `@editora/core` does the same for your own elements.
  - The character, math and emoji dialogs in core no longer put a `<style>` inside their markup.

### Patch Changes

- fdbf047: Dialogs and popups now close when their editor is removed from the page (a React unmount, a removed `<editora-editor>`). Before, a dialog left open covered the page until Escape was pressed. Some plugins also kept a listener that ate every Escape on the page, so the page's own Escape handling (closing its modal, for example) stopped working.

  An open popup is closed the way a person would close it: with its own close or Cancel button, or with Escape, so its plugin tidies up after itself. The page's own handlers never see that click or key. A dialog nothing closes is removed. A reused popup, such as the table toolbar, is hidden until it is next opened.

- 763bebe: Every button core draws now has `type="button"`. The exported `ColorPicker`'s preset swatches, the dialog close button, and the buttons of the math, emoji and special character dialogs had no `type`, and a button without one submits the `<form>` it sits in. That bit apps that place a `ColorPicker` inside a form: picking a colour submitted it. The dialogs open on the page body, outside any form, so they now simply match. The link, image and table dialogs keep their Insert buttons as `type="submit"`, which submits only the dialog's own form.
- e26aff5: `<editora-editor>` now builds each plugin with its `pluginConfig` entry as the plugin's options. Before, the web component created every built-in plugin with no options and only stored the entry on the instance, which only ten plugins (collaboration, citations, smart paste and a few more) read. So `pluginConfig: { mentions: { items } }`, the example in the docs, still showed the demo people John Doe and Sarah Lee; comments were signed "User" whatever `currentUser` said; and the settings of merge tags, track changes, find & replace, slash commands, format painter, markdown shortcuts, the image manager and the others were ignored. When `setConfig()` changes a plugin's entry, that plugin is built again with the new options; an entry with the same values keeps the existing instance.
- 54c6de4: A read-only `<editora-editor>` can no longer be changed from its toolbar. `readonly` stopped typing, but every toolbar button stayed enabled, and the commands plugins run (lists, blockquote, tables, clear formatting, undo and redo, page breaks, footnotes, and the inserts of the link, image, emoji and other dialogs) still changed the content. Read-only now disables the toolbar buttons that edit and refuses those commands from `execCommand()` too; print, preview, fullscreen and export keep working. `disabled` is unchanged.
- 8f12f31: Editor dialogs and popups now work when the editor is inside a modal. They used to be added to `document.body`, so:

  - in a native `<dialog>` opened with `showModal()` they were behind the dialog and could not be clicked or focused;
  - in a modal that keeps the focus inside itself (Bootstrap, MUI, Headless UI, Radix and shadcn, `ui-drawer`, `ui-alert-dialog`) you could not type in them, because the modal took the focus back.

  When the editor is inside a modal (`<dialog>` opened as modal, `aria-modal="true"`, or `role="dialog"`), its dialogs, menus, suggestion lists and toolbars now open inside that modal. They show in the top layer, so a modal panel that clips its content does not cut them off. Outside a modal nothing changes. Escape in an editor dialog closes that dialog and leaves the modal open.

- ea114fc: Popups use the editor's font. Side panels (document schema, translation, content rules, citations, approvals, PII, smart paste, blocks library), the mention list and the slash menu took the host page's font, which on a page without its own body font meant Times. A popup now takes the font of the editor it was opened from, unless it sets one of its own.
- db9e51e: Math formulas no longer lose their content on the next edit. The editor's default sanitizer, which runs on every input, had no MathML or SVG on its allowlist:
  - a formula entered as MathML went blank as soon as anything else was typed;
  - a LaTeX formula lost the MathML copy KaTeX writes for screen readers, and the SVG it uses for root signs, arrows and braces.

  While the editor uses the default allowlist, its input sanitizing now keeps presentation MathML and the three SVG shapes KaTeX uses (`svg`, `path`, `line`). Scripts, event handlers, `foreignObject` and `use` are still removed. `sanitizeHTML()` and paste are unchanged: they still remove MathML and SVG.

- abb4ee5: The editor's CSS no longer styles elements of the page it is on. Rules for generic class names reached any element on the page with that class: an element with `class="resize-handle"` became invisible, `.floating-toolbar` was restyled, and `.editor-container` turned into a dark monospace box. The same went for `.table-toolbar`, `.toolbar-section`, `.toolbar-divider`, `.toolbar-icon-btn`, `.search-match`, `.fold-indicator`, `.unsaved-changes`, `.new-comment-textarea` and the character dialog's `.char-*` classes. Generic animation names (`fadeIn`, `fadeInUp`, `slideUp`, `slideDown`, `spin`) could also replace, or be replaced by, the page's own animations with the same name.

  - Editora's own elements keep their old classes, so your CSS that targets them still applies. Each also gets a prefixed class (`rte-table-toolbar`, `rte-table-toolbar-btn`, `rte-table-col-resize-handle`, `rte-floating-toolbar`, `rte-comment-new-textarea`, ...), and the shipped CSS now uses only the prefixed classes.
  - Light code editor rules that matched none of its own elements (`.editor-container`, `.editor-line`, `.search-match`, `.fold-indicator`, `.bracket-match`, `.syntax-html-*`) are removed.
  - The animation names are prefixed.

- aeec84b: Editors inside a shadow root (a web component) now see their own selection in Chrome. `window.getSelection()` reports only the shadow host there, so commands that read the selection acted as if nothing was selected. Mentions never opened its list, and a comment on selected text became a comment on the whole document. Editora now reads the shadow root's selection when the focus is in an editor inside one. On a page without shadow roots nothing changes. Mentions also notices focus inside a shadow root, so it works there.

  In Safari the selection inside a shadow root is still not seen.

- 2e88000: The editor keeps its spacing and colours inside a shadow root. The theme's custom properties were declared on `:root` only, which matches nothing in a stylesheet linked inside a web component, so every rule built on them lost its value there (the content area had no padding, for one). They are declared on `:host` as well now.
- 516df24: Toolbar rows line up. Button groups were 2px taller than single buttons and stuck out above and below their row; they now match, and a group's last button no longer doubles the group's right border. Web component text buttons ("P", "{{ }}") are as wide as icon buttons.
- 2948914: Toolbar icons are no longer cut off. 33 built-in icons had a width and height but no viewBox, so the 20px toolbar style cropped them instead of scaling them: the Word and PDF export arrows lost their bottom edge, and Bold, Undo, Link and the rest sat off-centre. They now carry a viewBox, and both toolbars add one to any plugin icon that leaves it out.
- 5e75585: Saved HTML no longer carries `data-translation-segment-id` on every paragraph. The translation workflow plugin numbers paragraphs as soon as it is loaded, so this happened with `plugins="all"` even when nobody used translation. The numbers only mean something while the page is open. A locked segment keeps its lock in saved HTML through `data-translation-locked`.
- 2ff683f: Two editors on one page no longer use each other's plugins. With two `<EditoraEditor>`s, a toolbar command ran the plugin instance of whichever editor registered that command last, so a comment added in the first editor was signed with the second editor's `currentUser` and reached its `onChange`, and the merge tag dialog listed the second editor's tags. Commands now run with the plugin instance of the editor they were clicked in, and keyboard shortcuts with the editor they were pressed in.

  Plugins that listen to the whole page now tell editors apart too. Each editor root lists its plugins (React and `<editora-editor>` both do), and:

  - mentions suggests each editor's own `items`, stays out of editors that don't use it, and destroying one editor's plugin no longer switches mentions off in the others;
  - track changes records each editor's own `author`, turns on `enabledByDefault` only in the editors that use it, and destroying one editor's plugin no longer stops tracking in the others;
  - comments pairs each editor with its own plugin instance (user, callbacks, storage key) instead of guessing by order.

## 1.5.3

### Patch Changes

- a657a45: On an Editora UI page in dark mode (`applySystemTheme`, which sets `data-ui-mode="dark"`), the editor's shared `--rte-color-*` tokens follow the page's colours. The default theme's toolbar and content already went dark there, but the markdown editor's frame, preview and source pane, and plugin panels that read those tokens, stayed white. Editors with the dark or acme theme keep their own palette.

## 1.5.2

### Patch Changes

- 17f7c54: Importing `@editora/plugins` (and `/enterprise`, `/collaboration`, and `@editora/markdown-editor`, which loads it)
  no longer throws "crypto is not defined" on Node 16 and 18. The Yjs helper library bundled for collaboration read
  the global Web Crypto object as soon as it loaded, which Node only provides from version 19. It now uses Web
  Crypto when present (every browser, Node 19+) and falls back otherwise.
- f292fdb: Plain Node can now import every package, on any Node version from 16 to the newest release. Until now the ES build
  was published only as `.js` in packages that also ship CommonJS, so Node read it as CommonJS: `import` failed on
  Node 16, 18 and 20.0-20.18, and newer Nodes only managed by guessing from the syntax. Each ES file now also ships as
  an `.mjs` copy, and the `import` condition points Node at it.

  Nothing changes for apps that use a bundler: a new `module` condition, ahead of `import`, keeps webpack (4 and 5),
  Vite, esbuild, Rollup and Next.js on exactly the `.js` files they used before. The `module` and `main` fields,
  `require`, and every existing file path (CDN links and import maps included) are unchanged.

## 1.5.1

### Patch Changes

- b54bd0a: `<editora-editor aria-labelledby="…">` now names the editing area after that label. The attribute stayed on the element, which has no role, so screen readers announced the editor by its placeholder ("Write your post…") instead of the label above it ("Post"). An `aria-label` on the element still wins.

## 1.5.0

### Minor Changes

- f25c67b: `<editora-editor>` is now a form field. Give it a `name` and it sends its HTML with the form it is in, like a textarea; `required` stops an empty editor from being sent, a form reset puts the starting content back, and a disabled fieldset disables it. It has `value`, `form`, `validity`, `checkValidity()` and `reportValidity()`.

  `aria-describedby` and `aria-invalid` on the element now reach the editable area, so a screen reader reads a field error. Typing into an empty editor now starts a paragraph instead of a bare text line. Toolbar items can set `ariaLabel` for a name that differs from their text (the heading menu is now named "Text style"), and an overflowing toolbar no longer leaves a separator beside an empty group.

### Patch Changes

- 5f7ddd3: In a dark `<editora-editor>`, content and panels that use the shared `--rte-color-*` tokens kept their light values, because core bundles only the light theme. A blockquote was near white with pale text, and the comments panel stayed white. The dark editor now sets those tokens to dark values, the same as `@editora/themes` dark.css, following the page's colours when the page is dark.
- 3e0ec36: Toolbar menus in `<editora-editor>` (the Text style menu, font menus, inline menus) could open without being seen: the toolbar row and the editor clip their content, and the menu was placed inside them. An open menu now shows in the top layer, under its button, and follows it when the page scrolls.

  A dark editor on a dark Editora UI page (`<html data-theme="dark">`, `.dark` or `[data-ui-mode="dark"]`) now takes the page's colours for its toolbar, buttons, menus, borders and writing area instead of its own blue-grey palette. A dark editor on a light page keeps its own colours.

## 1.4.0

### Minor Changes

- d498a8d: Pasting Markdown: with the Markdown shortcuts plugin, plain text that clearly is Markdown (a chat assistant's Copy button, a README, notes from a code editor) comes in formatted: headings, bold and italic, links and images, nested lists, task lists as checklist items, quotes, code blocks and tables. Like a typed shortcut it is two undo steps, so Undo gives back the text as pasted; Cmd/Ctrl+Shift+V pastes plain text, nothing converts inside code, and formatted HTML on the clipboard is left to the editor's usual paste. Turn it off with `rules: { paste: false }`. Uses `@editora/paste-cleaner`'s converter, bundled in.

## 1.3.0

### Minor Changes

- 18f5509: New find and replace plugin. Cmd/Ctrl+F in the editor opens a search panel that highlights every match as you type (with the CSS Custom Highlight API, so the HTML and the undo history are untouched), with match case, whole words and regular expressions (`$1` and `$<name>` in the replacement). Replace one match or all of them, each as one undo step; matches can cross formatting but never touch mentions, math or embeds. Import `FindReplacePlugin` from `@editora/plugins` (also in `/lite`) or `@editora/plugins/find-replace`; the web component loads it for a `findReplace` toolbar item. `findInElement` and `replaceAllInElement` search and replace any element from your own code.
- 35d03b8: New Markdown shortcuts plugin: format as you type. At the start of a paragraph, `# ` to `###### ` make headings, `- ` and `1. ` lists (continuing a list above), `[ ] ` checklist items and `> ` quotes; `---` and Enter makes a horizontal rule and ` ``` ` opens the code sample dialog. `**bold**`, `*italic*`, `` `code` `` and `~~struck~~` format as you type the closing characters, and the caret stays outside the formatting. Each shortcut is two undo steps, so Undo (or Backspace straight after) leaves what you typed. `snake_case`, `2*3*4` and code are left alone. Optional typography (em dash, ellipsis, arrows, ©). Import `MarkdownShortcutsPlugin` from `@editora/plugins` (also in `/lite`) or `@editora/plugins/markdown-shortcuts`; `<editora-editor plugins="... markdownShortcuts">` loads it in the web component.

## 1.2.1

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.

## 1.2.0

### Minor Changes

- 44438ee: `<editora-editor>` now runs the keyboard shortcuts in each loaded plugin's `keymap`. Before, it ran only a fixed list, so most plugins' shortcuts did nothing (Mod+Shift+X strikethrough, Mod+Enter page break, Mod+Shift+S source view, the enterprise plugins' keys and more), and the list ran its own command on keys a plugin had claimed (Mod+Shift+M opened emoji instead of math).

  A key now does something only when a loaded plugin handles it; otherwise it is left to the browser. The fixed list blocked its keys even with no plugin for them, so Cmd/Ctrl+P did not print, Cmd/Ctrl+D did not bookmark and Cmd+[ / Cmd+] did not go back or forward. Mod+B, Mod+I and Mod+U stay blocked without the bold, italic or underline plugin, so the browser does not format the text itself.

  The plugins that relied on the fixed list now declare their keys: headings 4–6 (Mod+Alt+4–6), text alignment (Mod+Shift+L / R / J, Mod+Shift+Alt+E), code block (Mod+Alt+E), insert table (Mod+Shift+Alt+T), preview, special characters, footnote (Mod+Alt+F) and full screen. Mod+Alt+7 no longer makes a paragraph: Mod+Alt+0 does, as in Google Docs. The indent plugin no longer binds Tab, which is how keyboard users leave the editor.

  New in the core: `KeyboardShortcutManager` takes `defaults: false`, `registerKeymap(keymap)` and a `canRun` check, and a keymap value can be `{ command, params }` (for example `{ command: 'setTextAlignment', params: 'left' }`). A keymap function that returns `false` leaves the key to the browser.

### Patch Changes

- e807319: AltGr types its characters again on Windows and Linux. Since 1.1.2 a shortcut could match the key cap instead of the character, so on a German keyboard AltGr+7 (`{`) ran the paragraph shortcut (Ctrl+Alt+7) and AltGr+E (`€`) the code block one, and the character was never typed.

## 1.1.2

### Patch Changes

- 58e80e3: Source view (`code` plugin) fixes:

  - **Saving without an edit no longer changes the document.** The formatter put every tag on its own line and trimmed the text between tags, so opening the source view and pressing Save turned `foo<b>bar</b>baz` into "foo bar baz" and `<i>x</i>.` into "x .", and a `<pre>` lost its leading spaces. Line breaks now go only between block elements, inline content and `<pre>` are shown exactly as they are, and Save leaves the document alone when the source was not edited.
  - **Undo takes back a source edit.** Save replaced the content without telling the history, so Undo could not reverse it; it is now one undo step.
  - **Edits are not thrown away without asking.** Escape, the close button and the backdrop closed the dialog at once (only Cancel asked about unsaved changes), and Escape in the find box closed the whole dialog. They now ask first, and an Escape the find box uses only closes the find box.
  - **The dialog can be saved from the keyboard.** Escape in the code also closed the dialog, but in the code editor Escape is the way out of the Tab key (Tab indents; Escape then Tab moves on), so a keyboard user could never reach Save. Escape in the code is now left to the code editor.

- 58e80e3: `<editora-editor>` keeps the selection when it sanitizes an edit. When an edit reported without `beforeinput` (a plugin's own change, or Chromium's list commands) changed on sanitizing, the content was replaced and the selection fell to the start of the document. In Chromium this meant that after turning two paragraphs into a bullet list, pressing Numbered list changed only the first item and wrapped it in an inline `font-family` span.
- 0c23c09: Cmd/Ctrl+Shift+8 (bullet list) and Cmd/Ctrl+Shift+7 (numbered list) work. Shortcuts were matched on the character a key types, and with Shift held the digit keys type `*` and `&`, so neither shortcut ever ran, in `<editora-editor>` or in the React editor. With a modifier held, a shortcut now also matches the key itself; the character is still tried first, so other keyboard layouts keep theirs.
- 58e80e3: A paste is an undo step of its own, in `<editora-editor>` and in the React editor. A plain-text paste (the default) was recorded as typing in Safari and not at all in Chrome, so one Undo after a paste also took back the words typed just before it. With `paste.keepFormatting`, pasted HTML was never recorded, and no `input` event (React: no `onChange`) said the content had changed.

## 1.1.1

### Patch Changes

- c7e7c68: A light-themed `<editora-editor>` stays readable on a dark page. On a site with `color-scheme: dark` (most dark modes), its toolbar buttons kept their white background but took the browser's dark-scheme text colour, so every icon was white on white. The light theme now declares `color-scheme: light`.
- 3d3a779: The theme stylesheets and the web component stylesheet build cleanly in webpack apps (Create React App, Docusaurus and the like). They used CSS nesting, which cssnano and clean-css do not understand: they turned a nested `.rte-toolbar-button` rule into a top-level one and merged the real one away, so every toolbar button lost its layout. And they used case-insensitive attribute selectors (`[fill="black" i]`), which postcss-preset-env polyfills by writing out every upper/lower-case form of the value: `dark.css` never finished building, and the web component CSS grew to about 1 MB. The rules are now written out flat, `:is()` groups whose parts have equal specificity are written as plain selector lists, and the attribute selectors list their lower-case, UPPER-CASE and Capitalized forms (a mixed-case value such as `#0F0f0F` no longer matches). In browsers the result is the same: no computed style changed on the editor, in the light, dark and acme themes.

## 1.1.0

### Minor Changes

- 1de9192: A bare `<editora-editor>` now loads a small default set of plugins instead of all of them. Without a `plugins` attribute the editor loaded every plugin in the bundle (81 registered names): roughly 437 KB of gzipped JavaScript in a Vite production build, and 145 toolbar buttons. It now loads `bold`, `italic`, `underline`, `strikethrough`, `clearFormatting`, `heading`, `blockquote`, `list`, `link`, `table` and `history`, about 68 KB gzipped.

  The editor also loads any other plugin the page asks for: one a `toolbar` item needs (`toolbar="bold | fontSize textColor"` loads `fontSize` and `textColor`), one with an entry under `pluginConfig`, `a11yChecker` when `accessibility.checker` is on, a plugin the page registered itself, and one already loaded with `EditoraPlugins.loadPlugins()`. Pages that set `plugins` load exactly what they list, as before.

  To keep the old behaviour, set `plugins="all"`. It loads every plugin in the bundle except `collaboration`, which still loads only when you name it or configure it, and it can be combined with other names (`plugins="all collaboration"`).

  What a bare tag no longer loads unless asked for: the other toolbar plugins (colours, fonts, alignment, indent, code view, media, math, emojis and the rest), and plugins that act without a toolbar button, such as slash commands, smart paste, mentions and the spell checker.

  Also fixed: loading every plugin created the 14 plugins that are registered under several names (such as `formatPainter`, `format-painter` and `formatpainter`) once per name, so 34 commands had two or three identical toolbar buttons. Each plugin now loads once.

### Patch Changes

- a0c41bb: `toolbar="image"` now draws the image button. The `image` toolbar name pointed at an `openImageDialog` command that no plugin has, so it drew nothing; it now means `insertImage`, like the `insertImage` name.

## 1.0.33

### Patch Changes

- 314a959: Document what the `contextMenu` option does. It was easy to read as "show an editor context menu", which is why `contextMenu={{ enabled: true }}` looked like it did nothing. It is a switch for the browser's own right-click menu: `enabled: false` stops that menu from opening inside the editor, and the default (`true`) leaves it alone. The editor does not draw a context menu of its own. The behaviour is unchanged; the typings and the docs now say this, and the web component's handling is covered by tests.
- 920db42: Make `<editora-editor disabled>` (and `disabled="true"`, or `setConfig({ disabled: true })`) disable the editor. The attribute was accepted and ignored: the surface stayed editable and every toolbar button stayed enabled. A disabled editor is now read-only, its toolbar buttons are disabled, the surface leaves the tab order and reports `aria-disabled="true"`, and toolbar and keyboard commands do nothing. Removing the attribute restores exactly what it disabled (a button a plugin had already disabled stays disabled). `disabled="false"` no longer greys the editor out either: the style now follows the real state instead of the mere presence of the attribute.
- 5e5795e: Fix two options of `<editora-editor>.setConfig()` that were accepted and then ignored.

  - `setConfig({ content })` now replaces the content, for an editor that is already running and for one that is not in the page yet (it outranks the element's own markup). The editor was rebuilt from the content it already held, so the new content was dropped. The value is used once: a later rebuild, such as a `plugins` attribute change, resumes from what the user typed, not from the value passed here. It is sanitised like any other content that comes from outside.
  - `setConfig({ theme: 'dark' })` now swaps the theme class. It added `editora-theme-dark` next to the existing `editora-theme-light`, so the editor carried both. Changing the `theme` attribute had the same problem whenever more than one theme class was present, because the old classes were removed while the class list was being walked, which skips every other one.

- 9707d98: Build `<editora-editor>` once, and report each change once.

  - An editor written with a `plugins` or `toolbar` attribute was torn down and rebuilt once per attribute while the element was being upgraded (the usual page: the markup first, the script after it), so `editor-ready` fired three times for an editor with both attributes, plugins were initialised repeatedly, and `editor-destroy` fired for an editor that had not been destroyed. The editor is now built once from all the attributes. An attribute changed later still rebuilds it, once for however many are changed together. An editor taken out of the page while its plugins are still loading no longer builds itself in the detached element.
  - `content-change` fired a second time on every blur, repeating the HTML that the debounced event had just reported, and it fired on a blur with no change at all, such as clicking a toolbar button, so one toolbar edit produced two events. Blur now reports only HTML that differs from what the last event said. An edit still waiting for the debounce, or one made without an input event, is still reported on blur.

- acd32a4: Deprecate the `menubar` option, which has never done anything. The React prop (`menubar={{ enabled: true, items: [...] }}`) and the `<editora-editor menubar>` attribute were accepted, passed along and ignored: no menu bar is rendered, and a menu bar is not planned for the editor.

  It is not removed, so code that passes it keeps compiling and running, but it is marked `@deprecated` in the typings, logs one console warning per page when a page actually asks for a menu bar, and will be removed in a future major release. `getConfig().menubar` on the web component now reports `false` by default instead of claiming a menu bar that does not exist.

## 1.0.32

### Patch Changes

- 212b0b3: Collaboration keeps one connection per editor when `<editora-editor>` rebuilds itself, and closes it when the editor leaves the page.

  **What was wrong.** `<editora-editor>` rebuilds its contents when a rebuilding attribute changes (`plugins`, `toolbar`, `toolbar-items`, `statusbar` and the like), when `setConfig()` is called on a connected editor, and when the element is moved in the DOM. The rebuild empties the element without telling the collaboration plugin, so the old provider stayed bound to the detached content element with its WebSocket still open. What happened next depended on which plugin instance the rebuild got back:

  - a new instance (two plugin loads in flight at once, for example setting `plugins` right after appending the element) connected again, so the editor held **two open sockets to the same room**;
  - the same instance refused to start again, so the rebuilt editor **stopped collaborating** (no presence bar, no sync) while the old socket stayed open.

  Removing an editor from the page also left its socket open.

  **Now** the plugin closes the connection of any editor whose content element has left the document, and a plugin instance whose editor was rebuilt connects the new content element once. One socket per editor, and none after it is removed.

- 12f29b0: Each `<editora-editor>` on a page now gets its own plugin instances. The web component used to share one instance per plugin name across every editor on the page, configured by whichever editor loaded it first, so a second editor added once the first was ready ran on the first editor's `pluginConfig`. With collaboration this meant only the first editor connected: the second got no socket and no presence bar. An editor still keeps its instances when it rebuilds itself, and now picks up a changed `pluginConfig` when it does. `PluginLoader` gains `create()` (a new, uncached instance) and `configure()`; `load()` is unchanged.

## 1.0.31

### Patch Changes

- 24c6fe4: Make `@editora/core`, `@editora/plugins` and `@editora/react` importable on the server, and `<EditoraEditor />` renderable there.

  Before, importing any of them in Node threw (`HTMLElement is not defined`, then `document is not defined`), so a Next.js page whose `'use client'` file imported `@editora/react` returned HTTP 500: client components are rendered on the server first, and the only way to use the editor was `next/dynamic(..., { ssr: false })`. Now:

  - `@editora/core`: `RichTextEditorElement extends HTMLElement` was evaluated when the module loaded. It extends a stand-in class when there is no `HTMLElement`; the custom element is still only ever defined in a browser.
  - `@editora/plugins` and `@editora/text-color`: the text-color plugin read `document.readyState` at module scope, which broke `@editora/plugins`, `@editora/plugins/lite` and `@editora/plugins/text-color`. It now checks that a document exists first.
  - `@editora/react`: while rendering, the editor ran every plugin's `init` hook, also on the server. They build DOM and add listeners (`collaboration` queued an editor claim on every render, which nothing on the server ever takes), and 15 of the 17 in the enterprise set threw and logged `document is not defined` per render. On the server the plugins are now only listed, which is all the toolbar needs. The same goes for the client render that hydrates server HTML: `init` runs right after hydration instead (a client-only render is unchanged), because `collaboration`'s init takes hold of the editor already in the page and inserted its presence bar into the unhydrated HTML, which made React report a hydration mismatch. The inline menu's raw `useLayoutEffect`, which React 18 warns about on every server render, uses the same server-safe wrapper as the toolbar.

  The server renders the editor shell (toolbar and an empty content area) and the content appears on hydration. Checked with Next.js 15 and React 19, `next dev` and a production build: HTTP 200, no hydration messages, typing and the toolbar work.

## 1.0.30

### Patch Changes

- 91163fa: Stop sending documents to a public server by default. Collaboration now does nothing until you give it a server, and `<editora-editor>` no longer loads it unless you ask.

  **What was wrong.** `<editora-editor>` with no `plugins` attribute (the documented basic usage) loads every plugin of the full bundle, and that included `collaboration`. Without a `websocketUrl` the plugin connected to Yjs's public demo server (`wss://demos.yjs.dev`) and synced the editor's content there, in the room named after the editable element's `id`, which the web component does not set, so `editora-default-room`. Every such page, on every site, shared that one room. Anyone who knew the room name could read the document and edit it, and a page that joined the room replaced its own starting content with whatever the room held. `CollaborationPlugin()` with no options behaved the same way in React and in any other host.

  **Behaviour change (load time).**

  - **`@editora/collaboration` (and the copies in `@editora/plugins` and `@editora/core`):** the plugin connects only if you pass a `websocketUrl` (your own y-websocket server) or a `provider`. With neither it stays off, claims no editor, shows no presence bar and logs one warning that names the options. An empty or blank `websocketUrl` counts as none.
  - **New option `allowPublicDemoServer: true`** keeps the old "just try it" behaviour for demos: it syncs through the public demo server and logs a warning. Give such a demo a long, unguessable `roomName`.
  - **`@editora/core`:** the default plugin set of `<editora-editor>` (no `plugins` given) no longer includes `collaboration`. It still loads when you name it in `plugins` (attribute or array) or configure it under `pluginConfig.collaboration`. A page that used the default editor therefore stops opening a connection, stops showing the collaboration presence bar, and downloads one 216 kB (51 kB gzipped) chunk less.
  - **Not affected:** anyone who already passes a `websocketUrl` or a `provider`, and anyone who never used collaboration (they only lose the unwanted connection).
  - **If you relied on the old default** (editors on a page syncing with each other through the public server), add `allowPublicDemoServer: true` and a `roomName`, or better, run `npx y-websocket` and pass its URL as `websocketUrl`.

## 1.0.29

### Patch Changes

- e3468d8: `<editora-editor>` shows that it is loading while its plugins load on demand: the element gets `data-loading` and `aria-busy="true"`, drawn as a toolbar-shaped shimmer and a "Loading editor…" line (no animation under reduced motion), and both are removed when `editor-ready` fires. It used to be an empty box for a second or two.
- 63b4054: The web component's toolbar no longer cuts its last visible button in half. Working out which buttons fit, it added up their widths but left out the space between `|` groups, so on a toolbar with several groups the last button it kept ran under the "more" button. It now measures where each button really ends, and shows every button with no "more" button when they all fit.

## 1.0.28

### Patch Changes

- 990e734: `setConfig()` called while the editor is still building (for example right after loading the web component, with the element already in the page) no longer gets undone. Builds are async and several things start one (connecting, the attributes reported during an upgrade, `setConfig()`, attribute changes); they could overlap, and the last one to finish loading plugins won, so a configured plugin and its toolbar button could vanish. Now the latest build wins and the others stop before touching the page, `editor-ready` fires once per build that finishes, and an editor removed while loading is no longer built.

## 1.0.27

### Patch Changes

- 5a63464: The table plugin no longer acts on tables outside Editora editors. Its page-wide selection and keyboard handlers treated a table in any contenteditable on the page as its own, so another editor or comment box next to Editora got resize handles and a wrapper (which the browser's undo left behind), the table toolbar, and Tab moving between its cells.

## 1.0.26

### Patch Changes

- 9fe059a: Clearer npm listing: a plain description and a focused keyword list (editor terms only; the unrelated UI-library and marketing keywords are gone), so the packages match the searches people actually make, such as "rich text editor", "wysiwyg" and "tinymce alternative". No code changes.

## 1.0.25

### Patch Changes

- fe65119: Media manager: paste and drop, captions, alignment and size, and the keyboard.

  - **Paste and drop to upload.** Pasting an image (a screenshot, a copied picture) or dropping image and video files on the editor puts a placeholder where they go, with its own progress and a cancel button, and swaps in the media when it is stored, as one undo step. Failures and refused files (too large, wrong type) say why. Text pasted together with a picture (spreadsheet cells, a copied page) stays text. `uploadOnPaste: false` turns it off.
  - **Figures and captions.** Inserted media is now `<figure class="rte-media" data-align>` with an optional `<figcaption>`; it can be aligned left, centre or right, captioned, and sized from a Size menu (small, medium, large, full width, original; relative to the visible width of the text). Alignment is plain margins and the figure shrinks to the picture (`display: table`), so saved HTML renders the same without the editor's CSS. Media from earlier versions is wrapped when it is aligned or captioned. `wrapInFigure: false` keeps the bare `<img>` / `<video>`. Enter in a caption goes on below, Backspace in an empty one removes it, and pasting into one is a line of plain text.
  - **Inserting at a caret splits the block.** A figure cannot live inside a paragraph (the HTML parser tears it out), so inserting splits the paragraph or heading around the caret instead of putting the figure inside it; at the end of the editor an empty paragraph is left to type in.
  - **Keyboard.** An arrow key at the edge of the paragraph beside media selects it (browsers skip over it), Alt+F10 moves into its toolbar (arrow keys, Enter or Space, Escape or Tab back to the text) and the toolbar keeps the focus on the button used. The corner handles use pointer events, so touch and pen drag them too, and show the size while dragging; they are larger on touch screens.
  - `mediaSlashItems` for `SlashCommandsPlugin({ items })` adds `/image` and `/video`. `getCleanEditorHTML` (core) now drops unfinished uploads, the editing-only `contenteditable` of figures, and captions nobody wrote in, so none of it reaches `onChange` or saved content.
  - **React:** `EditorContent` set `resize: both; overflow: auto; display: inline-block` on every image or video that was clicked, which put a second native resize grip on it, changed the saved content, and overrode block alignment. It no longer does.
  - Selecting by clicking a video's control bar no longer takes the click away from the video's own controls.

- 3e2a3a7: Media manager: uploads that upload, and a selection that does not leak into the document.

  **Uploads and configuration:**
  - The upload progress bar was a random-number timer, and the plugin never read `setMediaManagerConfig`, so the documented API-backed upload did nothing: every file became a data URL. Files now go where you point them, in this order: a `provider`, an `uploadHandler` function, a REST backend (`apiUrl` and `apiEndpoints`), or, with nothing configured, a data URL as before. Settings can be given to one plugin (`MediaManagerPlugin({ uploadHandler })`) and win over the global ones.
  - The progress is real (bytes sent for a server, bytes read for a data URL), an upload can be cancelled with a button or by closing the dialog, and a failure says what happened: the server's own message, or that the file is too large or of a type that is not allowed. A file over `maxFileSize` or outside `allowedTypes` is refused before anything is sent.
  - The drop zone states the real size limit (it said 50 MB whatever the setting). The default limit is 10 MB, and the default types now include WebP and AVIF; `image/*` wildcards work in `allowedTypes`.
  - New exports: `createRestProvider`, `createCallbackProvider`, `createBase64Provider`, `MediaUploadError` and the `MediaProvider`, `MediaItem`, `UploadContext` types. `apiEndpoints` is merged one key at a time, so setting only `upload` keeps the other defaults.
  - `fallbackToBase64` (new, off by default) inserts a data URL when an upload fails. The `offline.*`, `upload.*`, `storage`, `library` and `manipulation` options of the exported `MediaManagerConfig` type were never implemented and are removed from it.

  **Selecting media:**
  - The floating toolbar was inserted into the editor's own content while an image was selected, so it could end up in a saved document; it, and the resize handles, are now drawn outside the editor.
  - Selecting an image no longer edits it (it used to force `display: block`), and aligning, editing alt text, linking, replacing, removing and resizing now tell the editor the content changed and can be undone.
  - Every initialisation of the plugin added another set of document listeners and four more resize handles; there is now one of each however many editors are on the page, and the plugin's `destroy` removes them. The toolbar's scroll listeners were leaked on every selection.
  - Removing a linked image removes the link around it too, when the link held only the image.

  **Core:** `<figure>` and `<figcaption>` are kept by the default sanitizer, in preparation for captioned media.

- 7e14517: Media manager: audio, embedded videos, galleries, stock photos and suggested alt text.

  - **Audio.** `insertAudio` and a picker for audio files; the result is a figure with an `<audio controls>` player that can be aligned and captioned, and is selected without taking the click from its controls. The Audio toolbar button is opt-in (`audio: true`) so that existing toolbars do not change; `audio` is a name for toolbar item lists in both toolbars, and `mediaSlashItems` has `/audio`. The default allowed types include MP3, WAV, Ogg, MP4/M4A, AAC and WebM audio. The repository's API server accepts and types audio (databases made before need `ALTER TABLE media MODIFY type ENUM('image', 'video', 'audio') NOT NULL`).
  - **Embedded videos.** The Insert Video dialog has an Embed tab for YouTube and Vimeo links, or the iframe snippet a site offers. Only the video's id is read; the iframe's address is built from it, so a pasted link cannot bring in another host, a script URL or extra parameters (YouTube's privacy-enhanced host, Vimeo's do-not-track setting). The player is a block figure that keeps its shape, loads lazily, can be aligned, captioned and sized, takes no mouse while editing (clicking it selects its figure) and survives the editor's sanitizer through the existing trusted-embed mark. `embedProviders` adds more services.
  - **Galleries.** Choosing two or more pictures offers Insert as gallery: one figure with a grid of equal-shaped pictures in 2 to 5 columns (a Columns menu in the toolbar) and one caption; each picture still has its own alt text, link, edit and replace, and can be removed alone. A gallery of stock photos carries their credits as its caption.
  - **Stock photos.** `stockProvider` adds a tab to the Insert Image dialog: you write `search` (calling your own backend, where the API key lives) and get a searchable, paged grid. Photos are inserted by address with their description as alt text and, by default, "Photo by <author> on <service>" as the caption. The editor calls no service itself.
  - **Suggested alt text.** `generateAltText` adds a Suggest button next to the alt text field in the picker and in the Edit alt text dialog. What comes back is tidied and put in the field for the person to read and change, never inserted on its own; failures are said next to the button.
  - An upload's type is now taken from the file that was sent rather than from the server's reply, so a server that files audio under another type cannot make it insert as something else.

## 1.0.24

### Patch Changes

- ce68b95: Undo, dialogs, menus and a few plugins that did not do their job.

  **Undo and redo** (editor, web component and code editor):
  - Undo took back one character at a time and kept only the last 100 steps; typing is now grouped into words (a pause, a click, a caret key or Tab, undo and redo end a run; typing over a selection and deleting a selection are steps of their own) and 200 steps are kept.
  - After undo or redo the caret was left at the start of the document; it now goes back to the text that changed.
  - `<editora-editor>` never recorded typing, so Undo (the button and Cmd/Ctrl+Z) did nothing for typed text.
  - In the code editor, Ctrl/Cmd+Shift+Z undid again instead of redoing.

  **Keyboard and screen readers:**
  - Modal dialogs (Image, Video, Template, Preview, Math, Anchor, Code Sample, Emoji, Special Characters and the rest) now get a role and a name, take focus, keep Tab inside, and give the focus and the caret back when they close without changing the text.
  - The toolbar's block-type, font, alignment, line-height and capitalisation menus work with the keyboard in both `@editora/react` and `<editora-editor>`: they announce that they open a menu, take focus, move with the arrow keys, Home and End, choose with Enter or Space, and close with Escape.
  - The Spell Check panel is a named region; the Math dialog's controls are labelled; the media dialog's labels are tied to their fields, its tabs say which is selected, and its upload zone works with the keyboard.
  - In a table, Tab and Shift+Tab move between cells, and Tab in the last cell adds a row.
  - The Comments, Spell Check and Approval Workflow side panels take focus when they open, keep it when they redraw, and give it back to the editor when they close.
  - The Text Color and Background Color pickers could not be used from the keyboard: they opened without taking the focus and sat at the end of the page. They are now named dialogs that take the focus, keep Tab inside, and give the focus and the selection back to the text when they close.
  - Dialogs keep Tab inside in Safari, which does not Tab to buttons by default (the trap used to move the focus only at the first and last control).
  - The slash menu and the mention list tell a screen reader which suggestion is active, and the media dialog's hidden file input has a name.

  **Behaviour fixes:**
  - A URL can be typed in the Image and Video dialogs (the dialog was rebuilt on every keystroke, so only pasting worked), what is pasted there is escaped, and inserting media tells the editor, records Undo and puts the caret after it.
  - The slash menu ran a block command on the previous or next paragraph when the line was otherwise empty; it also now asks every command bridge before the browser's own command, so lists made from it match the toolbar.
  - Dialogs and panels pass an axe-core sweep in the light and dark themes: names for the code sample language select and the background colour input, tabs inside a tablist, text contrast of at least 4.5:1, and no `main` landmark inside the version diff dialog.
  - The floating toolbar of an image inside a link no longer lands on top of the editor toolbar.
  - Cycling the citation style (toolbar button or shortcut) now updates the Style dropdown in the Citations panel; it kept showing the old style.
  - Making a paragraph a list no longer leaves an empty paragraph before and after it, or moves the caret to the start of the line.
  - Choosing a heading keeps the selection.
  - The Math dialog opens with no network (KaTeX comes from the `katex` package, not a script from a CDN) and renders formulas with its layout rules embedded; its template grid no longer hides its last row.
  - Export Word no longer sends a request to `http://localhost:3001` on every click: there is no default API server any more, and with none configured the file is built in the browser. To use a backend, set `apiUrl` (`setGlobalApiConfig` or `setDocumentManagerConfig`). An empty `apiUrl` on a plugin now means "no API".
  - Spell-check suggestions rank the word that was meant first ("tset" gives "test", "wrods" gives "words").
  - The Comments panel no longer lies under the editor toolbar (a CSS variable was defined on the wrong element and the sticky toolbar sat above the panel).
  - Format Painter no longer writes styles the target already shows, so painting leaves no redundant inline styles.
  - Plugins no longer use the browser's `confirm()` and `prompt()`: removing media or a link, resizing, and discarding Source Editor changes use an in-page dialog with a named role, focus trap and Escape.
  - Undo history is capped by size as well as by count (about 40 million characters), and steps that start where the last one ended share a string, so a very large document no longer holds hundreds of copies.
  - Messages such as "Please select text first" appear in a live region instead of a blocking `alert()`.

## 1.0.23

### Patch Changes

- e0c6fb4: Rewrite the READMEs of `@editora/core`, `@editora/react` and `@editora/plugins`, which are the npm pages of the three packages.

  The old READMEs documented APIs that do not exist (`createEditor({ content, onChange })` with `mount()` and `getJSON()` in core; `useEditor`, `useEditorState`, `ToolbarButton` and `ParagraphPlugin` in react; a catalog with subscript, superscript, audio and horizontal-rule plugins in plugins), and their images used relative paths that npm cannot show. The new ones describe what the packages do, with screenshots and examples:

  - every example is a file that is type-checked in strict mode and run in Chromium, and the README quotes it word for word (`npm run check:readme-examples`);
  - the screenshots are taken from the same examples (`npm run readme:screenshots`);
  - core: the `<editora-editor>` element, its attributes, methods and events, the two bundles, and the sanitising rules;
  - react: the props, the toolbar item names, the editor API, themes, and how to use the editor with Next.js (it cannot be imported on the server, so load it with `next/dynamic` and `ssr: false`);
  - plugins: all 56 plugins with their toolbar item, entry point and import path, plus measured bundle sizes: importing one plugin from the root entry bundles the whole catalog (125 KB gzipped), `lite` costs 24 KB and a subpath import 1 KB.

## 1.0.22

### Patch Changes

- 1c0c064: Keep the `start` and `reversed` attributes of an ordered list when sanitising. They were not on the default attribute allowlist, so a list that continues from 5 (`<ol start="5">`) came back as `1.`, `2.` after any sanitised edit, paste or load, silently renumbering the document.

  Found while checking that the markdown editor's lists survive a round trip: `5. five` / `6. six` loaded into the editor as `1.` / `2.`.

- 2e4b6c2: Add `language` and `custom` to the `StatusInfo` typing. `StatusBar` has always accepted and rendered both (a language label after the cursor position, and extra `name: value` items after the counts), but the hand-written `index.d.ts` did not declare them, so passing either was a type error.

## 1.0.21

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

## 1.0.20

### Patch Changes

- da5bebd: Fixes from a real-browser audit of the UI packages.

  **ui-react / ui-sortable:** `className` was rendered as a literal `classname` attribute on custom-element hosts under React 16-18, so it never applied (about 115 wrappers); it is now mapped to `class`. Alert, Badge, Container, ContextMenu, DataTable, EmptyState, Field, Flex, Grid, Skeleton, Table, NavigationMenu and FloatingOverlay now forward refs. `Sortable` no longer crashes while `lists`/`items` are still undefined.

  **ui-core:** invalid selectors in `item-selector`, `direct-item-selector`, portal `target` and positioner `anchor`, and negative or oversized textarea `minlength`/`maxlength`, no longer throw. The transfer list, sortable lists, tab panels, multi-select, date-time picker and colour picker expose accessible names. `<ui-sortable>`: horizontal lanes now actually lay out horizontally; dropping on an empty list or below the last card works and a release no longer commits a stale target; keys typed into controls inside a card are no longer swallowed; keyboard dragging no longer stalls with `allow-nesting="false"`; a cancelled drag no longer leaves a card faded; right-to-left lanes navigate and drop in reading order; dragging near the page edge auto-scrolls.

  **collaboration:** content received from peers can no longer execute (scripts, event handlers, `javascript:` URLs and embeds are filtered), a destroyed binding fully detaches, a caller-supplied doc is no longer destroyed, a supplied provider's own doc is used, editors without an id no longer share the empty room, and a warning is logged when the public demo server is used by default.

  **plugins:** 39 duplicate/generic ids (e.g. `id="icon"`) removed from toolbar icon SVGs.

  **core / react:** the editing surface always has an accessible name (host `aria-label`, then the placeholder, then "Rich text editor").

## 1.0.19

### Patch Changes

- f1326f5: Fix several editor behaviours found while testing the web component and the React wrapper.

  - Table resize handles no longer leak into saved HTML. While the caret was in a table the table plugin put its drag handles (and a `position: relative` anchor style on the header cells) inside the document, and they appeared in every `onChange`, `content-change`, `getContent()`/`getHTML()` and autosave value. They are now stripped from everything the editor emits (new `stripEditorUiArtifacts` / `getCleanEditorHTML` helpers in `@editora/core`), and the table plugin removes the anchor style when the handles go. React's controlled-value comparison uses the cleaned DOM so typing inside a table does not rewrite the content.
  - `@editora/react`: the editor no longer steals focus from other fields. It called `focus()` inside the effect that depends on `onChange` and the config props, so any parent re-render that produced a new `onChange` (an inline arrow function) pulled focus back into the editor: typing in a title field next to a controlled editor lost focus after one character, and a controlled editor could put later characters at the start of the paragraph. It now focuses only on mount and when it becomes editable.
  - `<editora-editor>` keeps its edited content when it is moved in the DOM or reconfigured with `setConfig()`; it used to reset to the original `data-initial-content`.
  - `createPluginManager()`, declared in the typings but never implemented, now exists.

## 1.0.18

### Patch Changes

- ea3a6e3: Deprecate `SpellcheckPlugin` and `MediaPlugin`. Both are inert scaffolds: every command only logs and returns `null`, yet registering one added toolbar buttons ("Spellcheck", "Image", "Media Library") that look like a working feature, and the docs called them "enterprise plugin bridges". They stay exported so existing imports keep resolving, but they are now marked `@deprecated`, log a single `[Editora] … deprecated, non-functional scaffold` warning per page when constructed, and will be removed in a future major release. Use `SpellCheckPlugin` from `@editora/spell-check` and `MediaManagerPlugin` from `@editora/media-manager` instead. (The published typings never declared these exports, so TypeScript users were not affected.)

## 1.0.17

### Patch Changes

- 4bf4290: Sanitise content handed to the editor before it is parsed, not only on the first edit. React's `value`, `defaultValue`, restored autosave and `setHTML`, and the web component's `data-initial-content`, restored autosave and `setContent` all assigned HTML to `innerHTML` unsanitised, so stored content such as `<img src=x onerror=…>` ran on load (and in read-only editors, which never fire an input event). These paths now use the same allowlist and opt-outs as typed input (`content.sanitize: false` or `security.sanitizeOnInput: false` keep the old behaviour). Editor-inserted embeds (`data-editora-embed`, http(s) `src`) survive a reload; other iframes are removed.

  Also fixes the trusted-embed exemption in `sanitizeInputHTML`: a single trusted embed used to unlock every later `<iframe>` in the same document (including an unmarked one or one with a `javascript:` src). The decision is now made per iframe.

  Note for web-component users: children placed inside `<editora-editor>` in your page's HTML are parsed by the browser before the element upgrades, so pass untrusted HTML through `data-initial-content` or `setContent()`.

## 1.0.16

### Patch Changes

- 202a5eb: Replace the hand-rolled HTML sanitizer with DOMPurify. A security audit found real gaps in the previous from-scratch allowlist walker: `<iframe>` was allowed by default with an unrestricted `src`, the `style` attribute was allowed globally with zero content validation, and href/src URL-scheme checks used a naive `value.startsWith('javascript:')` comparison vulnerable to the well-known embedded-whitespace bypass (`href="jav&#9;ascript:alert(1)"`), since browsers strip embedded tab/newline characters from a URL's scheme before evaluating it. DOMPurify's `ALLOWED_URI_REGEXP` is hardened against that bypass class, and `<iframe>` is now excluded from the default allowlist (the embed-iframe plugin inserts iframes through its own explicit, user-initiated dialog and never calls through this sanitizer, so this doesn't affect that feature). `sanitizeHTML`, `sanitizePastedHTML`, and `sanitizeInputHTML` keep their existing signatures and config shape, so no consumer changes are required. Also removed an unused, dead-code duplicate sanitizer (`security/Sanitizer.ts`) that had zero real callers anywhere in the codebase.
- a1640aa: Fix the embed-iframe plugin being completely non-functional: every inserted `<iframe>` was silently stripped back out within moments of insertion. `iframe` is deliberately excluded from the editor's default `sanitizeOnInput` allowlist - a real security boundary, since arbitrary pasted or typed content shouldn't be able to silently embed one - with a comment claiming "the embed-iframe plugin inserts iframes through its own explicit, user-initiated dialog, a different trust boundary that never calls through this sanitizer." That claim didn't hold: the plugin dispatched a plain `input` event after inserting, exactly like every other plugin's change notification, and `EditorContent`'s `handleInput` sanitizes on every `input` event unconditionally - there was no actual mechanism distinguishing the plugin's trusted insertion from arbitrary content, so the sanitizer stripped the iframe regardless.

  Found via live testing: inserting an embed through the dialog showed it for a moment, then it vanished, leaving an empty paragraph behind, with no error anywhere.

  Fixed by giving `sanitizeInputHTML` (never `sanitizePastedHTML`, so the paste boundary is unaffected) an `additionalAllowedTags` parameter, and having `EditorContent`'s `handleInput` read it from `event.detail.allowedTags` when the triggering event is a `CustomEvent` - letting one specific, already-in-the-trusted-DOM mutation keep a tag the default allowlist excludes, without reopening that tag to arbitrary input. The embed-iframe plugin now dispatches its post-insert event as `new CustomEvent('input', { detail: { allowedTags: ['iframe'] } })` instead of a plain `Event`, and `iframe` gets a dedicated entry in the attribute allowlist (src, sizing, fullscreen, scrolling/border) so the inserted embed keeps its full intended functionality rather than just surviving as a bare, unstyled frame.

  Verified live: an inserted iframe now survives with all its attributes intact, while both a simulated paste and a plain `input` event carrying a raw `<iframe>` tag are still correctly stripped - the security boundary the original design intended is now actually enforced, for arbitrary content, while the one trusted path works.

- bb57fc7: Close several script-injection paths found in a hardening pass. The comments panel interpolated the selected document text (`range.toString()`) into `innerHTML`, so a document containing `<img onerror=…>` executed when a comment was added (stored XSS); it is now built with `textContent`. The media-manager, code-sample, math, link, emojis, template and a11y-checker dialogs interpolated alt text, link URL/title, code, formulas and search text into markup unescaped; they now escape through a shared helper, and MathML is reduced to a whitelist in an inert `DOMParser` document. The link URL field is validated in code (`javascript:`/`data:` blocked, `#anchor`, relative paths, `mailto:` and bare domains accepted). The markdown-editor preview rendered raw `marked` output unsanitised and now goes through core's DOMPurify wrapper (`@editora/core` is now a dependency of `@editora/markdown-editor`). embed-iframe validates the URL properly and shows inline errors instead of `alert()`.
- c26b303: Fix `@editora/react` pasting/typing content through an entirely separate, unpatched, hand-rolled HTML sanitizer instead of `@editora/core`'s DOMPurify-based one. `packages/react/src/utils/sanitizeHTML.ts` was a near-exact duplicate of the sanitizer `@editora/core` replaced with DOMPurify in an earlier release - same weak `value.startsWith('javascript:')` URL-scheme check (vulnerable to the well-known embedded-whitespace bypass, `href="jav&#9;ascript:alert(1)"`), and, found via live-browser paste testing, a live-DOM-parsing execution issue: it assigned untrusted pasted HTML directly to a real `<div>`'s `innerHTML` to walk and clean it, which lets the browser fire an `<img onerror=...>` (or `onload`, etc.) the instant the markup is parsed - before the cleanup pass ever ran - even though the final stored HTML came out clean. `@editora/core`'s sanitizer already avoided this by using DOMPurify's own safe internal parsing.

  `@editora/core` now exports `sanitizeHTML`/`sanitizePastedHTML`/`sanitizeInputHTML` (plus their config types) from its public entry point; `@editora/react`'s `EditorContent.tsx` imports these instead of its own copy, and the duplicate file is deleted.

- c913780: Fix toolbar icons rendering as solid, unrecognizable blobs (found by the user, who diagnosed it precisely via devtools), and fix a second, related contrast bug found while auditing the rest of the codebase for the same pattern.

  **Root cause 1 - outline icons turned solid.** Several stylesheets forced `fill: currentColor` on every toolbar icon's `<svg>` (or every descendant, via a `svg *` selector on active/pressed buttons) - `.editora-toolbar-button svg`/`.editora-toolbar-icon svg` in the web component's own styles, and the `@editora/themes` package's `index.css`, `default.css` and `dark.css` (base rules, active-state rules, and dark-theme rules alike). Many icons are authored as outlines - root `<svg fill="none">`, with child shapes carrying their own `stroke="currentColor"` and no fill of their own - relying on that root `fill="none"` to stay hollow. Since `fill` is CSS-inherited and a presentation attribute loses to a matching CSS rule, the blanket rule overrode `fill="none"` to `currentColor` on the root (or directly on every descendant), which every fill-less child then inherited too, turning ~40 outline icons (confirmed by grepping every plugin's icon markup for `fill="none"` roots) solid. `@editora/themes`'s `dark.css` had also grown five narrow, per-`data-command` `fill: none !important` workarounds (direction, anchor, spell-check, fullscreen) patching this same root cause one icon at a time; these are now redundant and removed.

  **Root cause 2 - solid-glyph icons losing contrast.** The first-pass fix (scoped to elements with an _explicit_ `fill="#000"`/`"black"` attribute) missed icons like Bold/Italic that declare no `fill` attribute at all and rely on SVG's implicit black default. Left unconverted, these icons stayed literally black even against a dark theme's toolbar background (near-invisible) or a colored active/pressed background (poor contrast) - a real, live-browser-verified regression from the first-pass fix, not present in the original bug report. Fixed by also converting the `<svg>` root to `currentColor` whenever it does _not_ declare `fill="none"` (`svg:not([fill="none" i])`), so fill-less solid icons inherit the button's intended text color while outline icons remain untouched.

  Verified live across both the web component and React (`@editora/react`, via `@editora/themes`), in light and dark themes, in both default and active/pressed button states.

- b9b30aa: Port the toolbar's "more options" overflow menu to the web component - `@editora/react`'s `Toolbar.tsx` has had a `ResizeObserver`-driven overflow menu for a while (items that don't fit collapse into a "☰" button revealing an expanded row); `ToolbarRenderer.ts` had no counterpart at all, so items that didn't fit in the web component's toolbar just silently clipped with no way to reach them. Ported the same measure-and-collapse algorithm onto plain DOM: hidden items are moved (not cloned) into a collapsible row, which keeps their existing click handlers intact.

  Found via side-by-side QA comparing the same plugin configuration rendered through both integrations.

- bb57fc7: Fix three `<editora-editor>` web-component bugs. Embedded iframes were stripped on the next edit because the input sanitiser removed them; embeds are now marked `data-editora-embed` and kept only on the input path after a URL check (`sanitizeHTML` and paste still strip them). A bare `readonly` attribute (`<editora-editor readonly>`) was ignored because only the literal `"true"` was recognised, leaving the editor and its commands live; boolean attributes are now on by presence, and `readonly="false"` or removing the attribute unlocks it. Editors created with `document.createElement` and given children afterwards came up empty because initial content was only captured in the constructor.
- e74d395: Register the new `@editora/collaboration` plugin in both plugin registries (`webcomponent/plugin-loader.ts` and `webcomponent/standalone.native.ts`), so `plugins: ['collaboration']` resolves like any other built-in plugin name.

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [1.0.15](https://github.com/ajaykr089/Editora/compare/@editora/core@1.0.9...@editora/core@1.0.15) (2026-09-05)

### Bug Fixes

- **core:** alias @editora/light-code-editor to source in standalone bundles ([310674f](https://github.com/ajaykr089/Editora/commit/310674fa23371efe6cd47ae677bc70eaedd98719))

## 1.0.9 (2026-03-08)

**Note:** Version bump only for package @editora/core

## 1.0.8 (2026-03-05)

**Note:** Version bump only for package @editora/core

## 1.0.4 (2026-02-28)

### Changed

- Updated package publish metadata for stable npm consumption.
- Aligned type entrypoints to shipped declaration files (`index.d.ts`) for all core export paths.

### Packaging

- Included top-level declaration entry in published files.

## 1.0.2 (2026-02-13)

**Note:** Version bump only for package @editora/core

## 1.0.1 (2026-02-12)

**Note:** Version bump only for package @editora/core
