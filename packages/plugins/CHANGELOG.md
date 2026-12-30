# Change Log

## 1.12.2

### Patch Changes

- 8b37627: Joining two blocks no longer loses text in Firefox. With Backspace at the start of a paragraph below a heading (or Delete at the end of the heading), Firefox kept the text up to the first bold word, link or other inline element and deleted the rest of the line. The same happened between a list and a paragraph, and when a selection over two kinds of blocks was deleted, cut, dragged away, typed over or replaced by a paste, with the smart paste plugin and `insertBlockSnippet` of the blocks library too. The editor now makes these joins itself in Firefox, as one undo step with the caret at the join. Other browsers are not affected. For editors built on the core package: `keepTextInFirefoxJoin` and `joinSelectedBlocks` are exported.
- fbeb3ca: Smart paste keeps the space beside a formatted word. Chrome and Safari copy it in a `<span>` of its own, which was removed as empty: "a **word** b" arrived as "a**word**b".
- Updated dependencies [8b37627]
- Updated dependencies [fe1c8b8]
- Updated dependencies [b642cb1]
  - @editora/core@1.11.0

## 1.12.1

### Patch Changes

- 077a8d0: Lists, checklists and quotes in Arabic, Hebrew and other text from right to left have their bullets, boxes and bar on the right. On an iPhone the bullets were not shown at all. The placeholder and the caret of an empty document are on that side too, and the document's HTML stays as it is. In an app from right to left, the first button of the toolbar stays in sight when the keyboard opens on Android.

## 1.12.0

### Minor Changes

- 8257055: A plugin's `destroy` hook now runs, once for every `init`.

  - `destroy` runs when an editor is removed, before `<editora-editor>` is built again (`setConfig()`, or a move in the page), when the React editor unmounts, and when a plugin leaves its list. It used to be never called.
  - `destroy` gets `{ editorElement }`, the editor that is going away. The same plugin object can serve several editors, so undo only what was done for that one. The object can be started again afterwards.
  - `<editora-editor>` runs `init` once per build, with `{ editorElement }`. It used to run a second time without it.
  - The React editor runs `init` when the editor is on the page instead of while rendering. A plugin object that stays in the list is no longer started again when other props change.
  - The built-in plugins clean up only the editor that goes away. The others on the page keep their open panels, menus, tracking, approval lock and live connection.
  - With two editors on a page, slash commands work only in the editors that have the plugin, each with its own commands.
  - AI review, agent, authorship and paste cleaner listen from `init` on instead of from the moment they are created. A page that uses these plugins without an Editora editor has to call `init()` itself.

### Patch Changes

- Updated dependencies [8257055]
  - @editora/core@1.10.0

## 1.11.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1
  - @editora/light-code-editor@1.2.6

## 1.11.0

### Minor Changes

- 727fdec: New: a link checker. `LinkCheckerPlugin` (toolbar item `linkChecker`) opens a panel that lists links that do not work, marks them in the text and helps fix them. With an endpoint on your server, which `@editora/link-checker/server` provides, it also finds pages that are gone or have moved.
- 1a809ce: New: a table of contents. `TocPlugin` (toolbar item `toc`) inserts a list of links to the headings, which keeps up with them as they are edited. Choose its title, how deep it goes and whether it is numbered. While changes are tracked, adding the list is one suggestion and its updates are none.
- 46077ae: Track changes follows touch keyboards, which compose every word and pick up the word before the caret. A word that was only picked up is left alone, and in one that was changed only the changed letters are marked. On a computer, text composed over a selection (Japanese or Chinese input, for example) is now tracked whole: in Chromium its end was lost, and rejecting the change did not bring the original back. New option `editableSuggestions` leaves inserted and deleted text editable in the document, which these keyboards need to type on inside a suggestion. Every new paragraph is marked when the keyboard sends a word and Enter together: every second one was missed, and rejecting all changes left the paragraph behind. The new line no longer begins with an empty suggestion, which left a blank line above its text.

### Patch Changes

- 7a0a8ce: Turning a line into a checklist item, or back, with the caret at its start keeps the caret there. What was typed next went to the end of the line above.
- 71f05d5: Turning a checklist off keeps the lists inside its items. Their text was deleted. Enter at the start of a ticked item leaves the tick with the text, not with the empty line above it.
- 03a0207: Return at the end of a checklist item that ends in a suggestion, a link, a comment or bold text makes an item to type in. The next word was written at the end of the item before, and the new one stayed empty.
- 5642008: The caret of someone else on an empty line is shown on that line. It was in the top left corner of the window.
- 8b132a8: Comments stay on the text they were put on. Commenting on text in several paragraphs, list items or table cells no longer splits them and puts one highlight around the pieces: each gets a highlight of its own, for the same comment, and links and suggestions are not cut in two. Text typed or pasted right behind a comment is not added to it any more, with track changes on as well, and Enter at the end of a comment no longer carries the highlight into the next paragraph. In Chrome and Safari, text typed after deleting all of a comment's text is not yellow any more.
- e40e451: In Firefox, making text bold, italic, underlined or struck through no longer moves an uneditable piece in the middle of it (a formula, a mention, a merge tag) to the end of the text.
- 98fa9be: Return on an iPhone or iPad works on an empty line. The on-screen keyboard turns capitals on there and reports Shift with the key, so Return did not leave a list or checklist, and with track changes on it added a line break instead of a paragraph. Shift+Return on a keyboard with a Shift key still adds a line break.
- 685c45c: Text typed after making a checkbox, bullet or number on an empty line goes beside it. After a checkbox it started one line lower, and with track changes on the list could end up below an empty paragraph, or not be made at all under a suggested deletion. A line between two lists of the same kind joins them.
- 84e661d: A picture, video or table added in bold or linked text of a list item, a cell or a quote goes between the text, where it became part of the bold text or the link. At the end of one there is a line to type on after it.
- 8bd136b: Writing together with suggestions on: what someone else changes while a word is composed (every word on an Android keyboard, and Chinese, Japanese or Korean input) stays theirs. All text between the two was struck out and suggested again. A word composed in a line that someone else is writing in keeps its suggestion mark.
- d44d573: After a list is pasted with its formatting, typing goes on at the end of the list; after a table, on the line below it. The text could end up outside every paragraph. One paragraph pasted into an empty web component is a paragraph.

  Track changes: rejecting text that was typed or pasted on an empty line leaves the line. A table, or a list or heading in the place of an empty line, is tracked as a block and goes away whole when it is rejected; parts of it stayed behind.

- 5fe2678: PDFs hold Arabic, Hebrew, Hindi, Thai and other scripts as they should be read. Right-to-left text runs from the right, with lists, quotes and tables mirrored; the new `dir` option sets the direction when the first letter of a paragraph does not tell it. With the `harfbuzzjs` package passed as `fonts.shaper`, letters join and combine by the rules of the font. Thai, Lao, Burmese and Khmer lines break between words. Letters the code font lacks are written in the body font instead of "?".
- 7953676: Redo and cut-and-paste no longer lose text when others have the document open. Text that came back in a later step than the one that removed it was taken for text someone else had deleted, and was deleted again for everyone.
- f9bcc22: A photo that is still uploading is no longer shared with the other people in the document. They saw an empty stand-in for it, which stayed if the upload never finished. It now appears for them once it is stored, in its place.
- 43e023c: Track changes: words written on a new line keep their order on phone keyboards, and Return inside a word you have just suggested divides it instead of starting an empty line. With track changes off and editable suggestions, what is written behind a suggested deletion is no longer part of the deletion. A word that a phone keyboard shortens and ends with Return in one go starts a new line, where the line end was put in as a character. A list is no longer shown as changed when a new line leaves it.
- 0578d30: Track changes: Backspace and Delete strike out an emoji as a whole. They cut it in half, which left two broken characters in the saved document.
- c309962: Track changes no longer joins the wrong paragraphs. Rejecting paragraphs that were pasted or typed at the start of a paragraph joined that paragraph to the one before, and so did accepting a deletion that ran from the start of one paragraph into the next. A heading that paragraphs were added in front of also stays a heading when they are rejected.
- e3fd473: Track changes: deleting a mention strikes out the whole of it. Backspace took a letter out of the name instead, or marked the name inside the mention, which left an empty one behind when the deletion was accepted. Taking back the last letter typed after a mention, or after bold text, no longer takes the rest of that insertion with it.
- b2fbb35: Track changes: text typed over part of your own suggestion stays in its place. When the suggestion began with something else, such as a picture, a line break or a word in bold, the new text went in front of it.
- d0b2bee: Track changes: "Reject all" takes back every suggestion. When one was made over another, such as leaving a list from an item that was itself a suggestion, the earlier one stayed. A list that was made a checklist becomes the list it was.

  A change of several blocks is also taken back whole when a later command replaced the first of them. The others were left in the document twice.

- 902b606: Track changes: rejecting a change that split a paragraph, such as a picture put in the middle of it, takes all of it back when something else was added between the halves since. The second half stayed behind, so its text was there twice. Return in a list that was turned into paragraphs, or in any other changed block, no longer makes a rejected change come back once for each line.
- 17704f7: With track changes on, Enter in the middle of a comment no longer leaves the same id on both halves of the highlight.
- 882a30d: Undo and Redo put the caret back on an empty line. It jumped to the end of the text above, because the position was worked out from the text alone. Among several empty lines, or after a line break, it returns to the right one, and undoing a formatting change leaves the caret where it was instead of moving it to the end of the document.
- 1ca2eb0: Undo back to an empty document puts the caret inside the empty paragraph. It was in front of it, and Firefox then typed outside the paragraph ("A<p><br></p>").
- 74ce1f3: Undo takes back text composed with an input method, such as Japanese or Chinese, in one step, however long the user took to choose the characters. It went back through every step of the composition.
- 911bc62: Undo takes back a word from a phone keyboard, or from Japanese or Chinese input, in one step. It took back one letter at a time, and with track changes on it took the word away and then brought it back without its last letters.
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

## 1.10.0

### Minor Changes

- 1b5c12c: The text colour and highlight pickers offer 32 named colours in four tones instead of 12 plain ones, the colours used
  last, and a field for any hex colour. "Automatic" and "No highlight" take a colour off again, also from part of a coloured
  run. The grid works with the arrow keys and says which colour the text has.
- cedf4da: The editor toolbar is flat: buttons have no box of their own, a thin line separates the groups, and the button that is on
  has a tint of the theme's main colour. This is the default look of the React editor and of the web component, in the
  light, dark and acme themes. The comments icons are drawn as outlines like the others, and plugins no longer draw their
  own frame around their buttons.

  The status bar is as wide as the editor when a side panel is open, the React editor has its bottom border with the status
  bar on, and the web component shows its counts from the start, not only after the first click.

  If your CSS relied on the boxes around toolbar buttons, look at your editor before you ship.

### Patch Changes

- b0a88ba: Badges are flat, as the rest of the library: in the dark theme they had a white sheen. Their text now reads at 4.5:1 or better in every theme: amber and warning badges had 4.1:1, solid neutral ones 2.1:1. The markdown editor's heading menu has the same arrow as the other toolbars. A selected picture keeps its colours; the browser laid its blue selection over it.
- Updated dependencies [70c09a9]
- Updated dependencies [70c09a9]
- Updated dependencies [0d8960d]
- Updated dependencies [ff8829a]
- Updated dependencies [ac45762]
- Updated dependencies [cedf4da]
  - @editora/core@1.8.0
  - @editora/light-code-editor@1.2.5

## 1.9.0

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

- 3f706b0: Blocks library: a block goes in after the paragraph, list or table with the caret, or in place of an empty line, and a snippet of plain text goes in at the caret. Its HTML is cleaned once more when it is inserted. An editor without blocks says so (`notSetUpText`), and the panel is readable in dark mode.
- 3f706b0: Citations follow APA, MLA and Chicago author-date.

  - Authors are read from `Family, Given; Family, Given`, with the right order, initials, `&` or `and`, and `et al.` for each style. Works without a date and two works of one author in one year are told apart, and the list is sorted.
  - Changes of style, inserting and deleting are undo steps and reach the app at once. The style is read back from a saved document.
  - A citation from the panel goes to where the caret was.
  - Nothing changes in a read-only editor.

- 3f706b0: Content rules and document schema report what is really wrong.

  - Banned words match whole words, in any alphabet. Sentences end with their paragraph, so a list is no longer one long sentence.
  - The readability score is for English only; other languages are not scored.
  - A custom rule that fails is logged instead of hidden. The checks can be run in a read-only editor.
  - Missing sections are inserted between blocks, never inside a list or table. The title and subheadings are not reported as unknown.
  - The list of schema issues can be used with the keyboard.

- 9132f80: The document manager reads and writes real Word and PDF files.

  - **PDF export** writes text that can be selected, searched and read aloud, with headings, links and bookmarks. It used to be a picture of the page.
  - **Word import and export** keep links, pictures, merged cells, colours, sizes, fonts, alignment and comments. Many of these were lost before.
  - An import is one step that Undo takes back, and the button works on its own editor when there are several on the page. The import used to skip the undo history.
  - A card says what could not be kept, and gives the reason when a file cannot be read or made. A server that fails is no longer hidden.
  - A PDF with text its fonts cannot show is not saved without asking: the browser's print dialog is offered instead.
  - Files are named after the first heading instead of always `document`. New options: `fileName`, `word`, `pdf`, `wordImport`, `onImport`, `onExport` and `labels`, for one editor or for all.
  - mammoth, docx, jsPDF and html2canvas are no longer installed.

- 3f706b0: Mentions show only your people.

  - **There are no sample people any more** (John Doe and others appeared when nothing was configured). Without `items`, `search` or `api`, typing `@` opens nothing.
  - An answer that comes late no longer replaces a newer one. When the search fails, the list says so (`errorText`).
  - Enter, Tab and the arrow keys work as usual while nothing matches, and the lists leave text being composed (Japanese, Chinese, Korean) alone.

- 3f706b0: Merge tags, data tokens and conditional blocks can be published.

  - **New:** `resolveDataBindings(html, data)` fills in the values and `resolveConditionalContent(html, reader)` keeps the branches for one reader, on your server or in the browser, by the same rules as the previews.
  - **A preview was saved as the document**: one reader's values took the place of the tokens. Previews are never saved now.
  - Conditions with `&&`, `||`, `!` and brackets are read properly, and the dialog says why one cannot be read.
  - **There are no sample merge tags any more.** Without `tags` or `categories` the dialog says that none have been set up. They used to offer "First Name" and others that nothing would replace.
  - Enter inserts one merge tag, not two.

- 3f706b0: PII redaction finds values that it missed, and says what it cannot find.

  - It reads values split by formatting (`jane<b>@acme.com</b>`), links and their addresses, image descriptions and tooltips.
  - It finds IBANs.
  - **Code is searched by default.** Pasted code is where API keys are. Turn it off with `skipInCodeBlocks: true`.
  - The panel and the README say that it finds patterns only: names, addresses and other personal details have none, so a person still has to read the text.

- 415d570: Every plugin panel and dialog shares one design.

  - One accent, taken from the theme's `--rte-color-primary`, one header, one close button and one set of icons, in light and dark.
  - Side panels sit beside the text, as comments does, and become a sheet at the bottom of a phone. They no longer cover the toolbar or the text.
  - Dialogs become a sheet on a phone too.
  - Internal names and shortcut lists are gone from the panels. Labels that nothing shows any more are marked `@deprecated`.
  - Emoji and special characters can be picked with the arrow keys, and Enter in the search inserts the first match.

- 3f706b0: Smart paste cleans Word and Google Docs with `@editora/paste-cleaner`.

  - Lists, headings and tables come in as real ones, and the pictures Word puts on the clipboard come along. A picture that cannot be read is reported.
  - Fidelity keeps colours, fonts and sizes. For this, `cleanPaste` has a new option, `keepFonts`.
  - Spaces between formatted words and the line breaks of code are kept.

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

- 3f706b0: Translation workflow: `sourceHtml` gives the original to compare with, for a translation that was started before. A segment that was emptied is reported. Locking is an undo step that reaches the app at once, and typing, pasting or cutting over a selection that holds a locked segment is stopped.
- 20e54fd: Version diff no longer misses changes.

  - It compared only the text, so new formatting, another link address, a heading level, a replaced picture or its alternative text were reported as "no changes". All of these are now found and described, and so are changes to lists, tables, alignment and other attributes.
  - Changes are shown in the formatted document, in one text or side by side, with buttons to step through them and a view of only what changed. An earlier version is never drawn as HTML.
  - A `getBaselineHtml` that fails is reported in the dialog, with a button to try again, instead of comparing with something else.
  - The comparison is loaded when it is first opened.
  - **Web component:** toolbar items can be named by the id the plugins document. `versionDiff` in `toolbar.items` was left out without a word before.

### Patch Changes

- 31d41de: Comments: the plugin no longer throws "document is not defined" when its delayed search for editors runs after the page is gone, which could fail a test run in which every test had passed.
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

- 3f706b0: Fonts, sizes, colours and formatting change the selected words, the same in every browser.

  - Changing the font, size or colour of part of some words that had one before no longer changes the words around them.
  - Font size works in Firefox, where it did nothing.
  - Strikethrough can be turned on before typing in Safari.
  - Clear Formatting clears only the selected words, not everything in the tag around them.
  - The words stay selected after a quote, checklist or colour, so the next command works on them.
  - The spans from earlier changes no longer pile up inside each other.

- 3f706b0: The text on the drop area of the media dialog is readable while the pointer is over it.
- 3f706b0: With several editors on a page, each plugin uses the options of its own editor, and a command that cannot tell which editor is meant does nothing instead of changing the first one.
- a58e878: The READMEs match the plugins again: the shortcuts, the bundle sizes, the options, and what each plugin cannot do. A test
  compares the shortcuts in the READMEs with the code. In the media manager typings, each key of `apiEndpoints` is
  optional, as it always was at run time.
- 74b7ee8: The typings were missing things the package has: `CollaborationPlugin` and its options, the `role` option of
  `TrackChangesPlugin`, the `fonts` option of `MathPlugin` and `preserveCase` in find and replace. TypeScript refused code
  that works. A test now compares the typings with the source.
- 3f706b0: Print, Preview and Fullscreen act on the editor they were started from, work in a read-only editor, and keep the styles of the content. Scripts in the content are left out. Escape leaves full screen after an open dialog has had it, and an editor that is removed does not leave the page locked.
- 415d570: - The source view opens in the editor's light or dark theme, and puts blocks on lines of their own also when there is text or an image beside them.
  - Embed: a width in percent no longer changes the height to a few pixels.
- 4443a5c: Delayed work in the plugins no longer throws when the page is gone by the time it runs. A test run in which every test
  passed could fail with "document is not defined" after its test environment was removed.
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

## 1.8.1

### Patch Changes

- bcd0557: Comments: a comment whose text runs over several paragraphs, as in an imported Word file, is now lit, resolved and deleted in all of them, not only in the first.

## 1.8.0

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

## 1.7.0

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

## 1.6.0

### Minor Changes

- ca2cc6d: The math plugin no longer links KaTeX's stylesheet from jsDelivr. The whole stylesheet already ships with the plugin and now goes into the page as a `<style>` that carries your CSP nonce. A strict `style-src` used to block the CDN stylesheet.

  Only KaTeX's font files are fetched now, when a formula is shown. A new `fonts` option says where they come from: the URL of a folder you serve them from, or `false` for none (formulas are then laid out in the page's serif font). The default is still jsDelivr, for the installed KaTeX version. With `<editora-editor>`, use `pluginConfig: { math: { fonts: false } }`.

### Patch Changes

- fdbf047: Dialogs and popups now close when their editor is removed from the page (a React unmount, a removed `<editora-editor>`). Before, a dialog left open covered the page until Escape was pressed. Some plugins also kept a listener that ate every Escape on the page, so the page's own Escape handling (closing its modal, for example) stopped working.

  An open popup is closed the way a person would close it: with its own close or Cancel button, or with Escape, so its plugin tidies up after itself. The page's own handlers never see that click or key. A dialog nothing closes is removed. A reused popup, such as the table toolbar, is hidden until it is next opened.

- f52a378: Comments: posting or editing a comment no longer runs the submit handler of a `<form>` the editor sits in. The comment box is a small form of its own inside the editor, and its submit event bubbled up to the page's form, so a page that saves on submit saved (or navigated) every time someone posted a comment. The event now stops at the comment form.
- 8f12f31: Editor dialogs and popups now work when the editor is inside a modal. They used to be added to `document.body`, so:

  - in a native `<dialog>` opened with `showModal()` they were behind the dialog and could not be clicked or focused;
  - in a modal that keeps the focus inside itself (Bootstrap, MUI, Headless UI, Radix and shadcn, `ui-drawer`, `ui-alert-dialog`) you could not type in them, because the modal took the focus back.

  When the editor is inside a modal (`<dialog>` opened as modal, `aria-modal="true"`, or `role="dialog"`), its dialogs, menus, suggestion lists and toolbars now open inside that modal. They show in the top layer, so a modal panel that clips its content does not cut them off. Outside a modal nothing changes. Escape in an editor dialog closes that dialog and leaves the modal open.

- 9dea205: The link dialog focuses the URL field when the link text is already filled in (from the selection or an existing link), so select a word, press Cmd/Ctrl+K and type the address. The text field still gets the focus when it is empty.
- 1ed88a1: Typing after inserting a formula continues after it. The caret ended up at the start of the editor, so the next word went there.
- 4b47fa8: Math dialog fixes:
  - **Switching between LaTeX and MathML no longer keeps the other format's text.** MathML left in the LaTeX field was rendered as a string of tag names and could be inserted that way. Each format now keeps its own formula.
  - **Text in the wrong format is caught.** MathML typed in LaTeX mode, or LaTeX typed in MathML mode, shows "This looks like MathML" (or LaTeX) with a button to switch, and Insert stays disabled.
  - **Insert looks disabled when it is.**
  - **Parentheses show in Chrome.** The MathML "Parentheses" template used `<mfenced>`, which Chrome and Edge draw without its fences. The template now writes a row with `<mo>` fences. Existing `<mfenced>` formulas are converted the same way when they are previewed or inserted.
- a9f1cbc: The math dialog no longer jumps when it changes height. It was centred, so switching to MathML (fewer templates) or typing a long formula moved everything in it, and a second click on the format options landed on something else.
- 69920b4: The math dialog's "Switch to LaTeX/MathML" button no longer touches the sentence before it.
- 191a80b: The MathML template cards in the math dialog show their code. The code was inserted as HTML, so the browser parsed the tags and the cards showed a lone "a" or "x".
- e235361: The emoji and special character category tabs no longer run into each other on narrow screens. The tab row scrolls sideways there, and tabs shrunk to their minimum let a longer label spill into the next tab.
- 775c564: Every button in the plugins' panels and dialogs now has a `type`. The accessibility checker, anchor, source code, code sample, embed, emoji, math, merge tag, preview, special characters, spell check, template and text colour plugins drew some buttons without one, and a button without a `type` submits the `<form>` it sits in. These dialogs open on the page body and the spell check panel's close button already stopped its own click, so no form was submitted in practice; the change keeps it that way wherever a panel is drawn.
- ea114fc: Popups use the editor's font. Side panels (document schema, translation, content rules, citations, approvals, PII, smart paste, blocks library), the mention list and the slash menu took the host page's font, which on a page without its own body font meant Times. A popup now takes the font of the editor it was opened from, unless it sets one of its own.
- abb4ee5: The editor's CSS no longer styles elements of the page it is on. Rules for generic class names reached any element on the page with that class: an element with `class="resize-handle"` became invisible, `.floating-toolbar` was restyled, and `.editor-container` turned into a dark monospace box. The same went for `.table-toolbar`, `.toolbar-section`, `.toolbar-divider`, `.toolbar-icon-btn`, `.search-match`, `.fold-indicator`, `.unsaved-changes`, `.new-comment-textarea` and the character dialog's `.char-*` classes. Generic animation names (`fadeIn`, `fadeInUp`, `slideUp`, `slideDown`, `spin`) could also replace, or be replaced by, the page's own animations with the same name.

  - Editora's own elements keep their old classes, so your CSS that targets them still applies. Each also gets a prefixed class (`rte-table-toolbar`, `rte-table-toolbar-btn`, `rte-table-col-resize-handle`, `rte-floating-toolbar`, `rte-comment-new-textarea`, ...), and the shipped CSS now uses only the prefixed classes.
  - Light code editor rules that matched none of its own elements (`.editor-container`, `.editor-line`, `.search-match`, `.fold-indicator`, `.bracket-match`, `.syntax-html-*`) are removed.
  - The animation names are prefixed.

- aeec84b: Editors inside a shadow root (a web component) now see their own selection in Chrome. `window.getSelection()` reports only the shadow host there, so commands that read the selection acted as if nothing was selected. Mentions never opened its list, and a comment on selected text became a comment on the whole document. Editora now reads the shadow root's selection when the focus is in an editor inside one. On a page without shadow roots nothing changes. Mentions also notices focus inside a shadow root, so it works there.

  In Safari the selection inside a shadow root is still not seen.

- eeff88d: The source view shows the HTML as it is saved. It showed the live editing markup, such as the translation workflow's segment numbers and table resize handles, as if the author had written it.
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

- 2948914: Toolbar icons are no longer cut off. 33 built-in icons had a width and height but no viewBox, so the 20px toolbar style cropped them instead of scaling them: the Word and PDF export arrows lost their bottom edge, and Bold, Undo, Link and the rest sat off-centre. They now carry a viewBox, and both toolbars add one to any plugin icon that leaves it out.
- 2ff683f: Two editors on one page no longer use each other's plugins. With two `<EditoraEditor>`s, a toolbar command ran the plugin instance of whichever editor registered that command last, so a comment added in the first editor was signed with the second editor's `currentUser` and reached its `onChange`, and the merge tag dialog listed the second editor's tags. Commands now run with the plugin instance of the editor they were clicked in, and keyboard shortcuts with the editor they were pressed in.

  Plugins that listen to the whole page now tell editors apart too. Each editor root lists its plugins (React and `<editora-editor>` both do), and:

  - mentions suggests each editor's own `items`, stays out of editors that don't use it, and destroying one editor's plugin no longer switches mentions off in the others;
  - track changes records each editor's own `author`, turns on `enabledByDefault` only in the editors that use it, and destroying one editor's plugin no longer stops tracking in the others;
  - comments pairs each editor with its own plugin instance (user, callbacks, storage key) instead of guessing by order.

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
  - @editora/light-code-editor@1.2.4

## 1.5.0

### Minor Changes

- 13bda35: Comments: `shareCommentThreads(editor, doc)` shares the comment threads through a Yjs document, so people editing together with the collaboration plugin see each other's comments, replies, edits and Resolve as they happen. Pass the `Y.Doc` you give `CollaborationPlugin({ doc })`; it returns a function that stops sharing.

  - Each thread and each reply is its own entry in a `Y.Map` (`editora-comments`, or `{ mapName }`), so two people replying to the same thread at the same moment both keep their reply.
  - On start, threads in the shared document win over local copies with the same id; threads only this editor has are added.
  - A thread leaves the shared document only when someone deletes it (and comes back on Undo). Deleting the text it is on does not remove it, so an Undo of that text brings it back for everyone.
  - No runtime dependency on Yjs: it uses the `Y.Doc` it is given. What comes from other browsers is checked like any thread passed in.

- ed28e3b: Find and replace works with track changes, and can preserve case.

  - While track changes is on, Replace and Replace all used to rewrite the text with no trace, so a reviewer could neither see nor reject them. Each replacement is now recorded as a deletion of the match and an insertion of the new text, by the tracking author, and Accept all / Reject all give the new or the old text. Replace all is still one undo step.
  - Text inserted by a pending tracked change is now searched and edited in place; text a tracked change deleted is not searched.
  - New **Preserve case** toggle in the Replace field (`preserveCase` option on the commands and on `replaceAllInElement`): replacing "cat" with "dog" turns "Cat" into "Dog" and "CAT" into "DOG". New label `preserveCase`.
  - The track-changes plugin now writes `data-track-author` (and `data-track-timestamps="false"` when timestamps are off) on the content while tracking, so other plugins can record changes by the same author.

### Patch Changes

- 891713e: Comments: the text a new comment is on stays marked while you write it. Once the comment field had the focus the selection was gone, and nothing in the document showed which passage the comment was for. The composer's range is now painted with the CSS Custom Highlight API (in the comment colour, `Mark` in forced colours) until the comment is posted, cancelled, switched to a note, or the panel is closed. Nothing is added to the document's HTML or undo history; browsers without the API show the quote in the form, as before.
- c53e1b3: Inline code and table headers are readable on a dark page. Inline `code` was a fixed light-grey chip (light text on it was invisible); it is now mixed from the page's colours, and code blocks keep their own background. Table header cells and the row hover use `--rte-color-bg-secondary` instead of a fixed `#f8f9fa`, which left white header cells under light text. Light pages look the same.
- d88608c: Find and replace: pressing Enter in the Replace field right after typing in the Find field (within the 60 ms before the search runs) replaced a match of the previous search, so it could change the wrong text. It now runs the typed search first and replaces a match of that, as Enter in the Find field already did.
- aba2913: Find & replace in browsers without the CSS Custom Highlight API (Firefox before 140): pressing Enter in Find could replace the match. The current match was shown by selecting it, and Firefox moves the focus into the text when its selection is set, so the Enter meant for "next match" went into the document and replaced the selected word. The matches are now drawn as boxes in a layer over the editor (the current one stronger, outlines in forced-colors mode), which follows scrolling and edits, leaves the focus in Find and the document untouched. Closing the panel still selects the current match.
- 88d89d9: Lists: making a heading (or preformatted text) a list now gives valid HTML that keeps the heading. Chromium put the list inside the heading (`<h2><ul><li>…</li></ul></h2>`), which is not valid: loaded again, it left an empty heading and the items lost the heading's look. The list now comes out of the heading and each item keeps a heading of its own (`<ul><li><h2>…</h2></li></ul>`); two headings made one list become two items. Switching the list off gives the headings back, and a heading's `id` stays on the first block made from it.
- Updated dependencies [a657a45]
- Updated dependencies [ee5f3d4]
- Updated dependencies [4297d26]
- Updated dependencies [02d5ea7]
- Updated dependencies [1656308]
  - @editora/core@1.5.3
  - @editora/light-code-editor@1.2.3

## 1.4.3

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

- Updated dependencies [17f7c54]
- Updated dependencies [f292fdb]
  - @editora/core@1.5.2
  - @editora/light-code-editor@1.2.2

## 1.4.2

### Patch Changes

- 1f9892d: The heading menu's button is named "Text style" for screen readers instead of "P".
- a3e2cc9: Plugin dialogs, pickers and panels (link, table, anchor, math, code sample, emoji, special characters, embed, template, merge tag, media, colours, conditional content, data binding, version diff, source view, accessibility checker, comments and more) now take a dark page's colours instead of their own blue-grey palette, so they match a dark Editora UI page. On a light page, or with a dark editor on a light page, they look exactly as before.
- Updated dependencies [5f7ddd3]
- Updated dependencies [f25c67b]
- Updated dependencies [3e0ec36]
  - @editora/core@1.5.0

## 1.4.1

### Patch Changes

- 4124420: The find and replace panel stayed pinned to the top (or bottom) of the window after its editor had scrolled out of view, floating over the rest of the page, such as a sticky site header. It still sticks to the window while any of the editor is visible, and now leaves with the editor, in both directions.

## 1.4.0

### Minor Changes

- d498a8d: Pasting Markdown: with the Markdown shortcuts plugin, plain text that clearly is Markdown (a chat assistant's Copy button, a README, notes from a code editor) comes in formatted: headings, bold and italic, links and images, nested lists, task lists as checklist items, quotes, code blocks and tables. Like a typed shortcut it is two undo steps, so Undo gives back the text as pasted; Cmd/Ctrl+Shift+V pastes plain text, nothing converts inside code, and formatted HTML on the clipboard is left to the editor's usual paste. Turn it off with `rules: { paste: false }`. Uses `@editora/paste-cleaner`'s converter, bundled in.

### Patch Changes

- Updated dependencies [d498a8d]
  - @editora/core@1.4.0

## 1.3.1

### Patch Changes

- bb028f7: `replaceAllInElement` replaced nothing in an element that is not on the page (built in code, or on a server with jsdom): it found the matches, then skipped each one as out of date. It now checks that a match is still inside the element instead. The find and replace panel was not affected.

## 1.3.0

### Minor Changes

- 18f5509: New find and replace plugin. Cmd/Ctrl+F in the editor opens a search panel that highlights every match as you type (with the CSS Custom Highlight API, so the HTML and the undo history are untouched), with match case, whole words and regular expressions (`$1` and `$<name>` in the replacement). Replace one match or all of them, each as one undo step; matches can cross formatting but never touch mentions, math or embeds. Import `FindReplacePlugin` from `@editora/plugins` (also in `/lite`) or `@editora/plugins/find-replace`; the web component loads it for a `findReplace` toolbar item. `findInElement` and `replaceAllInElement` search and replace any element from your own code.
- 35d03b8: New Markdown shortcuts plugin: format as you type. At the start of a paragraph, `# ` to `###### ` make headings, `- ` and `1. ` lists (continuing a list above), `[ ] ` checklist items and `> ` quotes; `---` and Enter makes a horizontal rule and ` ``` ` opens the code sample dialog. `**bold**`, `*italic*`, `` `code` `` and `~~struck~~` format as you type the closing characters, and the caret stays outside the formatting. Each shortcut is two undo steps, so Undo (or Backspace straight after) leaves what you typed. `snake_case`, `2*3*4` and code are left alone. Optional typography (em dash, ellipsis, arrows, ©). Import `MarkdownShortcutsPlugin` from `@editora/plugins` (also in `/lite`) or `@editora/plugins/markdown-shortcuts`; `<editora-editor plugins="... markdownShortcuts">` loads it in the web component.

### Patch Changes

- Updated dependencies [18f5509]
- Updated dependencies [35d03b8]
  - @editora/core@1.3.0

## 1.2.12

### Patch Changes

- 98a7447: Keys around pictures, videos and embeds no longer damage the text. With media selected, each browser mishandled them its own way: Backspace, Delete and Cut merged the paragraphs on either side (Chromium wrapping the second in a styled `<span>`, Firefox leaving a stray `<br>`), a typed letter glued them together or landed outside any paragraph, and Enter deleted the picture. Backspace at the start of the paragraph after a picture, or Delete at the end of the one before, deleted it and merged the paragraphs too.

  Now, with media selected, Backspace, Delete and Cut remove just it (one picture of a gallery, or a link that wraps only it) as one undo step, Enter starts a paragraph below it, and a typed character replaces it with a paragraph. Backspace or Delete next to media selects it first, and the next press removes it.

- ec26667: Media inserted at the end of a paragraph, or into an empty one, no longer leaves an empty paragraph below it when a paragraph already follows. The caret goes to the start of that paragraph. At the end of the document, or before something that is not text, an empty paragraph is still added to type in.
- 7019df7: Undo takes a pasted or dropped picture back in one step, with the paragraph it went into whole again. The paragraph was split for the upload's placeholder outside the undo history, so Undo removed the picture and left the paragraph in two, and nothing could join it. A failed or cancelled upload now joins it too. Text typed while the file uploads is still kept when the picture is undone.
- 70225ef: After the toolbar's Remove, the caret is in the paragraph after the media and typing goes there. It was left between paragraphs, so the next letters went outside any paragraph in Firefox and were glued onto the text before in WebKit; removing the only media left no paragraph at all.
- c625ec6: A resized picture keeps its shape on narrow screens. Resizing saved a fixed height (`style="width: 564px; height: 296px"`), so on a page whose stylesheet narrows pictures to the screen (`img { max-width: 100% }`) it was squashed, and with no such stylesheet it ran off a phone screen. It now saves `height: auto; max-width: 100%` with the `width` and `height` attributes, which still give the picture its shape while it loads.

## 1.2.11

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/core@1.2.1
  - @editora/light-code-editor@1.2.1

## 1.2.10

### Patch Changes

- 15992a1: AltGr+M types its character again on Windows and Linux (`µ` on a German keyboard). AltGr is reported as Ctrl+Alt, so it started a comment (Ctrl+Alt+M) instead.
- 44438ee: `<editora-editor>` now runs the keyboard shortcuts in each loaded plugin's `keymap`. Before, it ran only a fixed list, so most plugins' shortcuts did nothing (Mod+Shift+X strikethrough, Mod+Enter page break, Mod+Shift+S source view, the enterprise plugins' keys and more), and the list ran its own command on keys a plugin had claimed (Mod+Shift+M opened emoji instead of math).

  A key now does something only when a loaded plugin handles it; otherwise it is left to the browser. The fixed list blocked its keys even with no plugin for them, so Cmd/Ctrl+P did not print, Cmd/Ctrl+D did not bookmark and Cmd+[ / Cmd+] did not go back or forward. Mod+B, Mod+I and Mod+U stay blocked without the bold, italic or underline plugin, so the browser does not format the text itself.

  The plugins that relied on the fixed list now declare their keys: headings 4–6 (Mod+Alt+4–6), text alignment (Mod+Shift+L / R / J, Mod+Shift+Alt+E), code block (Mod+Alt+E), insert table (Mod+Shift+Alt+T), preview, special characters, footnote (Mod+Alt+F) and full screen. Mod+Alt+7 no longer makes a paragraph: Mod+Alt+0 does, as in Google Docs. The indent plugin no longer binds Tab, which is how keyboard users leave the editor.

  New in the core: `KeyboardShortcutManager` takes `defaults: false`, `registerKeymap(keymap)` and a `canRun` check, and a keymap value can be `{ command, params }` (for example `{ command: 'setTextAlignment', params: 'left' }`). A keymap function that returns `false` leaves the key to the browser.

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

## 1.2.9

### Patch Changes

- 58e80e3: Source view (`code` plugin) fixes:

  - **Saving without an edit no longer changes the document.** The formatter put every tag on its own line and trimmed the text between tags, so opening the source view and pressing Save turned `foo<b>bar</b>baz` into "foo bar baz" and `<i>x</i>.` into "x .", and a `<pre>` lost its leading spaces. Line breaks now go only between block elements, inline content and `<pre>` are shown exactly as they are, and Save leaves the document alone when the source was not edited.
  - **Undo takes back a source edit.** Save replaced the content without telling the history, so Undo could not reverse it; it is now one undo step.
  - **Edits are not thrown away without asking.** Escape, the close button and the backdrop closed the dialog at once (only Cancel asked about unsaved changes), and Escape in the find box closed the whole dialog. They now ask first, and an Escape the find box uses only closes the find box.
  - **The dialog can be saved from the keyboard.** Escape in the code also closed the dialog, but in the code editor Escape is the way out of the Tab key (Tab indents; Escape then Tab moves on), so a keyboard user could never reach Save. Escape in the code is now left to the code editor.

- 58e80e3: In Safari, Bullet list and Numbered list are one undo step again. WebKit reports these commands itself, and the list plugin then recorded its clean-up of the markup as a second step, so the first Undo only took back the clean-up. A second report of the same change, right after the first, now replaces it.
- 58e80e3: Links that open in the same tab no longer get `target="_self"`. The link dialog wrote it on every link it made or edited, which is noise in the saved HTML. Links that open in a new tab keep `target="_blank"` and `rel="noopener noreferrer"`, and unticking "Open in new window/tab" now removes both.
- b10d11c: Lists get the keys of a word processor. Tab nests an item under the one before it and Shift+Tab moves a nested item back out (Tab used to take the focus out of the editor; Shift+Tab on a top-level item still does, so the focus can always leave). Enter in an empty item moves it out one level, or makes it a paragraph at the top level (Firefox made a `<div>`). Backspace at the start of an item does the same (at the start of the first item it did nothing). Each is one undo step.
- 58e80e3: Switching a list off gives back one paragraph per item. The browsers' own command joined the items into one paragraph with line breaks (`<p>a<br>b</p>`) in Chromium, Firefox and Safari, and Chromium wrapped each in a span with the editor's font. Items before and after the selection now stay in their list, an ordered list keeps its numbering after the gap, and the selection stays on the same text.
- 50bb566: Switching a list between bullets and numbers switches the whole list. The browsers' own command converted item by item, splitting the list where the selection ended, and Chromium wrapped each converted item in a span carrying the editor's font. The list keeps its items, its attributes (a bullet list drops the numbering ones) and the selection.
- 58e80e3: Rows and columns added next to header cells are header cells. A column added to a table with a header row put a `<td>` into the header, and a row added above the header row was a row of `<td>`s inside `<thead>`. A new cell is now a `<th>` where it joins a header row or a header column; a row added below the header row is still a body row.
- 58e80e3: The table's row and column commands work on tables with merged cells. They counted cells instead of columns, so once a cell spanned two columns (which the toolbar's own Merge does) a new row came out a cell short, a new column went in at different places in different rows, and Delete Column deleted the merged cell with all its text. A merged cell now grows over a row or column added inside it, Delete Column makes it narrower instead of removing it, and deleting the first row of a cell that spans rows keeps its text in the next row.
- 78c2ce7: The table shortcuts are now Mod+Shift+Enter (add a row below) and Mod+Alt+Enter (add a column to the right). They were Mod+Shift+R and Mod+Shift+C, which belong to the browsers: hard reload in Chrome and Firefox, Reader in Safari, and the DevTools element picker. They also only worked once the table toolbar had been shown. The toolbar's tooltips name the new keys (Cmd on a Mac, Ctrl elsewhere); the "Add row above" button no longer claims the add-row-below shortcut. Tab in the last cell still adds a row.
- Updated dependencies [58e80e3]
- Updated dependencies [58e80e3]
- Updated dependencies [0c23c09]
- Updated dependencies [58e80e3]
  - @editora/core@1.1.2

## 1.2.8

### Patch Changes

- 1235dbf: Importing one plugin from the package root now bundles only that plugin. `import { BoldPlugin } from '@editora/plugins'` used to load 39.8 KB gzipped up front in a Vite production build (plus 79 KB of lazy KaTeX). It now loads 1.5 KB, the same as `import { BoldPlugin } from '@editora/plugins/bold'`. The `lite` and `enterprise` entries tree-shake the same way (`BoldPlugin` from `lite` went from 27.4 KB to 1.5 KB).

  **What was wrong.** The package declared no `sideEffects` field, so bundlers had to keep every module behind the root that runs code when it loads, whether or not its exports were used: eleven plugins (history, italic, list, link, indent, line height, text colour, fullscreen, table, math, code sample), the bundled DOMPurify and KaTeX, and the Yjs code inside the collaboration plugin. The package now declares `"sideEffects": ["*.css"]`. The built files are unchanged, and `import '@editora/plugins/styles.css'` is still kept.

  **What changes for you.** A plugin you import runs its load-time code as before. A plugin you do not import no longer runs it just because the root was imported. Code that relied on a plugin it never imported, or on a bare `import '@editora/plugins'` (or `import '@editora/plugins/<name>'`) for its side effects, loses these:

  - the history module installing `window.execEditorCommand` / `window.executeEditorCommand` and registering `undo`, `redo` and `recordDomTransaction` globally (`HistoryPlugin()` still does this when called);
  - the global command registrations of the italic, list, link, indent and line-height modules (the editor registers the commands of the plugins you pass it, so these were duplicates);
  - document-wide listeners of plugins you did not pass to the editor: fullscreen's Escape key, the table toolbar, math's double-click to edit, code-sample's copy button, and text colour's styles.

  To keep one of these, import that plugin and pass it to the editor.

- Updated dependencies [1de9192]
- Updated dependencies [a0c41bb]
  - @editora/core@1.1.0

## 1.2.7

### Patch Changes

- 9c297a2: Fix `VersionDiffPlugin({ baselineHtml })` having no effect. The plugin remembers the editor's starting content the first time the editor is focused or typed in, and that remembered copy was checked before the `baselineHtml` option, so the dialog compared the document with itself and always showed "No changes detected" (only `getBaselineHtml` worked). The option now outranks the remembered starting content; a baseline set at run time (`setVersionDiffBaseline` or "Set Current as Baseline") still outranks both.
- Updated dependencies [314a959]
- Updated dependencies [920db42]
- Updated dependencies [5e5795e]
- Updated dependencies [9707d98]
- Updated dependencies [acd32a4]
  - @editora/core@1.0.33

## 1.2.6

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

## 1.2.5

### Patch Changes

- 24c6fe4: Make `@editora/core`, `@editora/plugins` and `@editora/react` importable on the server, and `<EditoraEditor />` renderable there.

  Before, importing any of them in Node threw (`HTMLElement is not defined`, then `document is not defined`), so a Next.js page whose `'use client'` file imported `@editora/react` returned HTTP 500: client components are rendered on the server first, and the only way to use the editor was `next/dynamic(..., { ssr: false })`. Now:

  - `@editora/core`: `RichTextEditorElement extends HTMLElement` was evaluated when the module loaded. It extends a stand-in class when there is no `HTMLElement`; the custom element is still only ever defined in a browser.
  - `@editora/plugins` and `@editora/text-color`: the text-color plugin read `document.readyState` at module scope, which broke `@editora/plugins`, `@editora/plugins/lite` and `@editora/plugins/text-color`. It now checks that a document exists first.
  - `@editora/react`: while rendering, the editor ran every plugin's `init` hook, also on the server. They build DOM and add listeners (`collaboration` queued an editor claim on every render, which nothing on the server ever takes), and 15 of the 17 in the enterprise set threw and logged `document is not defined` per render. On the server the plugins are now only listed, which is all the toolbar needs. The same goes for the client render that hydrates server HTML: `init` runs right after hydration instead (a client-only render is unchanged), because `collaboration`'s init takes hold of the editor already in the page and inserted its presence bar into the unhydrated HTML, which made React report a hydration mismatch. The inline menu's raw `useLayoutEffect`, which React 18 warns about on every server render, uses the same server-safe wrapper as the toolbar.

  The server renders the editor shell (toolbar and an empty content area) and the content appears on hydration. Checked with Next.js 15 and React 19, `next dev` and a production build: HTTP 200, no hydration messages, typing and the toolbar work.

- Updated dependencies [24c6fe4]
  - @editora/core@1.0.31

## 1.2.4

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

## 1.2.3

### Patch Changes

- 9723e95: The table plugin's stylesheet (part of `@editora/plugins/styles.css`) only styles tables inside an Editora editor. Its bare `table`, `th` and `td` selectors restyled every table on the page: a data table next to the editor got a 16px margin, a second border, cell borders and an 80px minimum cell width, and in dark mode the editor's table background.
- Updated dependencies [e3468d8]
- Updated dependencies [63b4054]
  - @editora/core@1.0.29

## 1.2.2

### Patch Changes

- 5a63464: The table plugin no longer acts on tables outside Editora editors. Its page-wide selection and keyboard handlers treated a table in any contenteditable on the page as its own, so another editor or comment box next to Editora got resize handles and a wrapper (which the browser's undo left behind), the table toolbar, and Tab moving between its cells.
- Updated dependencies [5a63464]
  - @editora/core@1.0.27

## 1.2.1

### Patch Changes

- 946108f: Fix: clicking into a table cell and typing put the text in the wrong place. The first time a table was touched the plugin wrapped it, and moving the table dropped the caret to just after it, so typing landed in the next paragraph (or the heading in Firefox) instead of the cell. The selection is now kept across the wrap, and the table cells no longer set `user-select: none`, which stopped Firefox placing a caret in a cell at all. Verified in Chromium, Firefox and WebKit, together with column resizing.

## 1.2.0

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

## 1.1.0

### Minor Changes

- 798b8e1: Media manager: the picker is now the single "Media" window of the design.

  - **One window for all media.** Image, Video, Audio and Replace open the same window, with a sidebar of sources (Library, Upload, From URL, Stock photos, Embed) that are always there when they apply, and All / Images / Video / Audio pills over the library. The command decides which pill it opens on.
  - **Header.** One wide search box, a sort (Newest, Oldest, Name) and a grid / list switch. `MediaQuery` has a new `sort`, which the REST provider sends and the repository's API honours; a provider that cannot sort may ignore it.
  - **Uploads in the library.** Files dropped or pasted while the library is open appear in the grid as tiles with their own progress and a cancel button, and are put at the top when they are done. The window says files can be dropped anywhere.
  - **Details panel.** **Edit** opens the image editor on the chosen picture (the result is stored as a new file and chosen in its place); **Alt** suggests a description. Video and audio tiles show their length (read from the file when it is uploaded).
  - **Look.** Black primary buttons (light in the dark theme), rounder corners, a list layout, and a Library tab whose "nothing here" text names the filter. The image editor opened from the window is closed by Escape on its own, leaving the window open.

- 7f54946: Media manager: a new picker dialog, with a library.

  - Insert Image, Insert Video and Replace Image are now one picker with a **Library**, an **Upload** and a **URL** tab, replacing the plain two-field form. It follows the dark theme, works on a phone (a bottom sheet), and has no accessibility violations in axe in either theme.
  - **Library** (when the provider can `list`, as the REST backend does): a searchable grid that pages as you scroll, with loading placeholders, an empty state that invites an upload, and a failure message with "Try again". Choose several (click, Shift-click for a range, Ctrl/Cmd+A), and insert them in one step; the arrow keys, Space and Enter work in the grid. A details panel shows the item last touched with its alt text (prefilled from the library) and a "This image is decorative" switch that inserts an empty `alt`. Providers that can delete get a Delete button, with a confirmation.
  - **Upload** takes several files at once, by browsing, dropping anywhere on the dialog, or pasting an image. Every file is a tile with its own progress and a cancel button; a failure or refusal shows its reason on the tile, with Retry where trying again can help. A finished upload is chosen for you and the library refreshes.
  - Inserting several items puts them in at the caret, in the order chosen, as one undoable step.
  - API: `MediaProvider.update` now resolves with nothing (it used to return a `MediaItem`) and takes `{ name, alt }`; `MediaItem` gained `alt`. The repository's own API server (`api/server.ts`) now honours `q` and `type` on `GET /api/media/library` and returns `alt` and `mimeType`.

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

- b01c88f: Media manager: edit images, and make large uploads smaller.

  - **Edit image** (a new button in the toolbar over a selected image): rotate a quarter either way, flip, crop, scale to a maximum width, and choose how it is saved. The crop is free or to 1:1, 4:3, 3:2, 16:9 or the picture's own shape; drag the box and its handles (mouse, touch or pen) or use the keyboard (arrows move it, Shift and the arrows resize it, and what it covers is announced). The panel shows the size the file will come out at. Turning and flipping mean what you see, the crop turns with the picture, and a transparent picture saved as JPEG gets a white background rather than black.
  - The edit is stored as a **new file** through your upload settings, so the original is not touched, and the image records where it came from (`data-original-src`) so that **Restore original** can bring it back. Nothing changes in the document until Apply, and applying is one undo step. A picture from a server that does not send CORS headers cannot be edited (the canvas would be unreadable) and says so; a GIF is saved as a still picture.
  - **`optimizeImages`** scales down and re-encodes JPEG, PNG and WebP files before they are stored (`true` for wider than 2048px to 2048 at quality 0.85, or `{ maxWidth, quality, format }`). The size limit is applied to the result, so a 12 MB camera photo can pass a 10 MB limit. A file that cannot be made smaller, or that the browser cannot process, is stored as it is. Off by default.

- 7e14517: Media manager: audio, embedded videos, galleries, stock photos and suggested alt text.

  - **Audio.** `insertAudio` and a picker for audio files; the result is a figure with an `<audio controls>` player that can be aligned and captioned, and is selected without taking the click from its controls. The Audio toolbar button is opt-in (`audio: true`) so that existing toolbars do not change; `audio` is a name for toolbar item lists in both toolbars, and `mediaSlashItems` has `/audio`. The default allowed types include MP3, WAV, Ogg, MP4/M4A, AAC and WebM audio. The repository's API server accepts and types audio (databases made before need `ALTER TABLE media MODIFY type ENUM('image', 'video', 'audio') NOT NULL`).
  - **Embedded videos.** The Insert Video dialog has an Embed tab for YouTube and Vimeo links, or the iframe snippet a site offers. Only the video's id is read; the iframe's address is built from it, so a pasted link cannot bring in another host, a script URL or extra parameters (YouTube's privacy-enhanced host, Vimeo's do-not-track setting). The player is a block figure that keeps its shape, loads lazily, can be aligned, captioned and sized, takes no mouse while editing (clicking it selects its figure) and survives the editor's sanitizer through the existing trusted-embed mark. `embedProviders` adds more services.
  - **Galleries.** Choosing two or more pictures offers Insert as gallery: one figure with a grid of equal-shaped pictures in 2 to 5 columns (a Columns menu in the toolbar) and one caption; each picture still has its own alt text, link, edit and replace, and can be removed alone. A gallery of stock photos carries their credits as its caption.
  - **Stock photos.** `stockProvider` adds a tab to the Insert Image dialog: you write `search` (calling your own backend, where the API key lives) and get a searchable, paged grid. Photos are inserted by address with their description as alt text and, by default, "Photo by <author> on <service>" as the caption. The editor calls no service itself.
  - **Suggested alt text.** `generateAltText` adds a Suggest button next to the alt text field in the picker and in the Edit alt text dialog. What comes back is tidied and put in the field for the person to read and change, never inserted on its own; failures are said next to the button.
  - An upload's type is now taken from the file that was sent rather than from the server's reply, so a server that files audio under another type cannot make it insert as something else.

### Patch Changes

- 78aface: Media manager: TypeScript types that match the plugin, and fixes found by testing in Chromium, Firefox and WebKit.

  - **Types.** `@editora/plugins` publishes its types from a hand-written `index.d.ts`, which still said `MediaManagerPlugin(): Plugin` and `MediaManagerConfig = Record<string, unknown>`, so TypeScript users could not use `MediaManagerPlugin({ uploadHandler })`, the providers, `mediaSlashItems`, `parseEmbedUrl` or any of the new settings and types. It now declares all of them (the standalone `@editora/media-manager` already gets generated typings from its source). A test fails when something is exported from the source and not declared.
  - **Selecting.** Clicking an image in an editor that did not have the focus showed the toolbar and removed it at once: the browser focuses the editor after the click and puts a caret at the start of the text, which was read as leaving the image. A click now also selects the media as the browser does, and selection changes right after selecting are ignored.
  - **The toolbar** stays in view over a tall picture that reaches past the top or bottom of the window, where it used to be out of reach, and in a gallery it sits over the picture it is for. Clicking a gallery's second or third picture keeps that picture selected.
  - **Saved documents.** An upload placeholder that a saved document was left with (a tab closed or an autosave taken mid-upload) is removed the next time its editor is entered; placeholders now have ids that cannot collide across page loads.
  - A suggestion for alt text that is still being waited for is stopped when the dialog is closed.
  - `youtube` and `vimeo` are no longer exported (they were never declared or documented; `parseEmbedUrl` is the API).
  - The Storybook story for the media manager described `offline` options that never existed; it now shows what does (an upload handler, a library, stock photos and suggested alt text, audio, embeds and the slash menu, optimized uploads). The stale `IMPLEMENTATION.md` is replaced by `ARCHITECTURE.md`.
  - Pasting or dropping a picture into an Editora editor whose toolbar has no Image, Video or Audio button is left to that editor; the resize handles are 24px on touch screens.
  - **A library without a backend.** The dialog showed only Upload and URL unless the provider could list, which left the grid, search and details panel out of every demo and every `uploadHandler` setup. Providers that cannot list now get a library of what was uploaded from this browser (IndexedDB, in memory where that is unavailable; `localLibrary: false` turns it off). The dialog opens on it once it has something in it.
  - **Caption in the details panel.** The details panel has a Caption field (and stock photo credits fill it); it is inserted as the figure's `<figcaption>`.

- Updated dependencies [fe65119]
- Updated dependencies [3e2a3a7]
- Updated dependencies [7e14517]
  - @editora/core@1.0.25

## 1.0.23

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

- Updated dependencies [ce68b95]
  - @editora/core@1.0.24
  - @editora/light-code-editor@1.0.19

## 1.0.22

### Patch Changes

- e0c6fb4: Rewrite the READMEs of `@editora/core`, `@editora/react` and `@editora/plugins`, which are the npm pages of the three packages.

  The old READMEs documented APIs that do not exist (`createEditor({ content, onChange })` with `mount()` and `getJSON()` in core; `useEditor`, `useEditorState`, `ToolbarButton` and `ParagraphPlugin` in react; a catalog with subscript, superscript, audio and horizontal-rule plugins in plugins), and their images used relative paths that npm cannot show. The new ones describe what the packages do, with screenshots and examples:

  - every example is a file that is type-checked in strict mode and run in Chromium, and the README quotes it word for word (`npm run check:readme-examples`);
  - the screenshots are taken from the same examples (`npm run readme:screenshots`);
  - core: the `<editora-editor>` element, its attributes, methods and events, the two bundles, and the sanitising rules;
  - react: the props, the toolbar item names, the editor API, themes, and how to use the editor with Next.js (it cannot be imported on the server, so load it with `next/dynamic` and `ssr: false`);
  - plugins: all 56 plugins with their toolbar item, entry point and import path, plus measured bundle sizes: importing one plugin from the root entry bundles the whole catalog (125 KB gzipped), `lite` costs 24 KB and a subpath import 1 KB.

- Updated dependencies [e0c6fb4]
- Updated dependencies [16ae8ee]
  - @editora/core@1.0.23
  - @editora/light-code-editor@1.0.18

## 1.0.21

### Patch Changes

- da5bebd: Fixes from a real-browser audit of the UI packages.

  **ui-react / ui-sortable:** `className` was rendered as a literal `classname` attribute on custom-element hosts under React 16-18, so it never applied (about 115 wrappers); it is now mapped to `class`. Alert, Badge, Container, ContextMenu, DataTable, EmptyState, Field, Flex, Grid, Skeleton, Table, NavigationMenu and FloatingOverlay now forward refs. `Sortable` no longer crashes while `lists`/`items` are still undefined.

  **ui-core:** invalid selectors in `item-selector`, `direct-item-selector`, portal `target` and positioner `anchor`, and negative or oversized textarea `minlength`/`maxlength`, no longer throw. The transfer list, sortable lists, tab panels, multi-select, date-time picker and colour picker expose accessible names. `<ui-sortable>`: horizontal lanes now actually lay out horizontally; dropping on an empty list or below the last card works and a release no longer commits a stale target; keys typed into controls inside a card are no longer swallowed; keyboard dragging no longer stalls with `allow-nesting="false"`; a cancelled drag no longer leaves a card faded; right-to-left lanes navigate and drop in reading order; dragging near the page edge auto-scrolls.

  **collaboration:** content received from peers can no longer execute (scripts, event handlers, `javascript:` URLs and embeds are filtered), a destroyed binding fully detaches, a caller-supplied doc is no longer destroyed, a supplied provider's own doc is used, editors without an id no longer share the empty room, and a warning is logged when the public demo server is used by default.

  **plugins:** 39 duplicate/generic ids (e.g. `id="icon"`) removed from toolbar icon SVGs.

  **core / react:** the editing surface always has an accessible name (host `aria-label`, then the placeholder, then "Rich text editor").

- Updated dependencies [da5bebd]
  - @editora/core@1.0.20

## 1.0.20

### Patch Changes

- f1326f5: Sanitise HTML in three plugins that handled it with hand-rolled code. The preview dialog and the source-view "Save" used a blacklist on a live detached `<div>` (so `<img onerror>` ran during the cleanup, and `javascript:` links with leading whitespace, mixed case or an embedded newline kept their `href`); importing a `.docx` assigned Mammoth's unsanitised output straight into the editor, and the Word/PDF export parsed the document into a live `<div>`. They now use a shared DOMPurify-based helper (formatting, tables, links and images are kept; scripts, event handlers, `javascript:`/non-image `data:` URLs, `srcdoc`, `<style>`, forms, `<base>` and `<meta>` are removed) and an inert `DOMParser` for read-only traversal.
- Updated dependencies [f1326f5]
  - @editora/core@1.0.19

## 1.0.19

### Patch Changes

- 84dc7ed: Re-release with the build output that was missing from the published packages. The CI publish workflow only built a handful of packages (`verify:release`), and `changeset publish` packs whatever is on disk, so these packages went to npm without their `dist/` folder: the latest published version of each installs but cannot be imported (`main` / `module` / `exports` point at files that are not in the tarball). `@editora/core`, `@editora/react`, `@editora/plugins`, `@editora/themes`, `@editora/ui-core`, `@editora/ui-react`, `@editora/light-code-editor` and `@editora/markdown-editor` were built and are unaffected.

  If you use one of the individual plugin packages, upgrade to this release; `@editora/plugins` (which bundles all of them) was never affected. The release workflow now builds every workspace and refuses to publish a package whose entry points are not in its tarball.

  Also: `@editora/code` and `@editora/plugins` import `@editora/light-code-editor` at runtime but did not declare it; it is now a dependency. `@editora/cli` writes its programmatic entry points (`dist/index.cjs`, `dist/index.mjs`) during `build` instead of relying on gitignored files that only existed on one machine.

## 1.0.18

### Patch Changes

- bb57fc7: Fix several ways of losing content. Table: Select All then Insert Table replaced the whole document. Checklist: converting loose root-level text deleted it. Link: a multi-block selection was flattened into a single plain-text `<a>`; it now links per block. code-sample: blocks decayed into a stray "Copy" text node with dead handlers after the first keystroke; they are now `<pre data-lang><code>` with delegated handlers. translation-workflow: unlocking made segments editable in read-only editors. light-code-editor: Backspace beside an emoji left a lone surrogate, Tab replaced a multi-line selection with spaces (it now indents/outdents lines), Replace All needed one Undo per match, and Alt/Cmd+Backspace deleted a single character. markdown-editor: the rich editor remounted on every keystroke and lost focus, and the toolbar inserted a literal `\n`.
- bb57fc7: Dialog polish. Dragging out of a dialog input to select text no longer closes the dialog when the mouse is released over the backdrop (shared guard across the plugin dialogs). Dialogs use the editor's typeface instead of mixing serif and sans. Emoji and special-character category tabs are no longer clipped on phone-width viewports. The embed dialog has labelled fields and inline errors. Anchor IDs accept uppercase letters, and a11y-checker suggestions no longer swallow `<label>`/`<th>` elements.
- bb57fc7: Make edits that bypassed the undo stack undoable, and make them notify `onChange`. Lists, font size, font family, text and background colour and clear-formatting never reached the history plugin; link, emoji, table, code-sample and comment edits additionally never fired an `input` event, so controlled editors did not see them. Each now records exactly one undo step through a shared helper, and the history plugin ignores an identical consecutive snapshot. Emoji insertion refuses read-only editors. Comments keep the panel in step with the document on undo, redo and anchor click.
- bb57fc7: Close several script-injection paths found in a hardening pass. The comments panel interpolated the selected document text (`range.toString()`) into `innerHTML`, so a document containing `<img onerror=…>` executed when a comment was added (stored XSS); it is now built with `textContent`. The media-manager, code-sample, math, link, emojis, template and a11y-checker dialogs interpolated alt text, link URL/title, code, formulas and search text into markup unescaped; they now escape through a shared helper, and MathML is reduced to a whitelist in an inert `DOMParser` document. The link URL field is validated in code (`javascript:`/`data:` blocked, `#anchor`, relative paths, `mailto:` and bare domains accepted). The markdown-editor preview rendered raw `marked` output unsanitised and now goes through core's DOMPurify wrapper (`@editora/core` is now a dependency of `@editora/markdown-editor`). embed-iframe validates the URL properly and shows inline errors instead of `alert()`.
- e74d395: Add the new `@editora/collaboration` plugin to the bundle (`./collaboration` subpath export, plus `CollaborationPlugin` in the main and `enterprise` barrels), matching how every other plugin package is aggregated here.
- Updated dependencies [202a5eb]
- Updated dependencies [a1640aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [c26b303]
- Updated dependencies [c913780]
- Updated dependencies [b9b30aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [e74d395]
  - @editora/core@1.0.16

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [1.0.17](https://github.com/ajaykr089/Editora/compare/@editora/plugins@1.0.10...@editora/plugins@1.0.17) (2026-09-05)

### Bug Fixes

- **plugins:** externalize @editora/light-code-editor in aggregator build ([24d5194](https://github.com/ajaykr089/Editora/commit/24d5194cafa2f88e403bef5511cb245a0cb96ef1))
- **plugins:** fix broken/missing vite configs across 14 plugin packages ([47c3e79](https://github.com/ajaykr089/Editora/commit/47c3e79a17d0ccdc371fc0ef404de4851565c0ca))

## 1.0.10 (2026-03-08)

**Note:** Version bump only for package @editora/plugins

## 1.0.9 (2026-03-05)

**Note:** Version bump only for package @editora/plugins

## 1.0.4 (2026-02-28)

### Changed

- Updated package publish metadata and declaration entrypoint resolution.
- Standardized plugin subpath type mappings to use shipped root declarations.

### Packaging

- Included top-level declaration entry in published files.
- Updated `@editora/core` peer/dev range to `^1.0.4`.

## 1.0.2 (2026-02-13)

**Note:** Version bump only for package @editora/plugins

## 1.0.1 (2026-02-12)

**Note:** Version bump only for package @editora/plugins
