# Change Log

## 1.2.6

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 1.2.5

### Patch Changes

- ff8829a: Typing in a long file is faster: the editor no longer looks through every line for the one the caret is in (at 5,000 lines, about 4 ms less script a key).

## 1.2.4

### Patch Changes

- abb4ee5: The editor's CSS no longer styles elements of the page it is on. Rules for generic class names reached any element on the page with that class: an element with `class="resize-handle"` became invisible, `.floating-toolbar` was restyled, and `.editor-container` turned into a dark monospace box. The same went for `.table-toolbar`, `.toolbar-section`, `.toolbar-divider`, `.toolbar-icon-btn`, `.search-match`, `.fold-indicator`, `.unsaved-changes`, `.new-comment-textarea` and the character dialog's `.char-*` classes. Generic animation names (`fadeIn`, `fadeInUp`, `slideUp`, `slideDown`, `spin`) could also replace, or be replaced by, the page's own animations with the same name.

  - Editora's own elements keep their old classes, so your CSS that targets them still applies. Each also gets a prefixed class (`rte-table-toolbar`, `rte-table-toolbar-btn`, `rte-table-col-resize-handle`, `rte-floating-toolbar`, `rte-comment-new-textarea`, ...), and the shipped CSS now uses only the prefixed classes.
  - Light code editor rules that matched none of its own elements (`.editor-container`, `.editor-line`, `.search-match`, `.fold-indicator`, `.bracket-match`, `.syntax-html-*`) are removed.
  - The animation names are prefixed.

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

## 1.2.3

### Patch Changes

- ee5f3d4: Typing no longer opens every fold. Folds above and below the edit stay folded (those below move with the text); only a fold the edit reaches into opens.
- 4297d26: Formatting HTML no longer changes what the page shows. Text and inline elements (`<b>`, `<a>`, `<code>`, `<img>`, `<button>`...) stay together on one line, with exactly the spaces they had: `<p>Hello <b>there</b>!</p>` used to come out over five lines and render as "Hello there !", and `Price:<strong>$5</strong>` as "Price: $5". Line breaks you typed in text are kept and re-indented. Short `<option>`, `<dt>`, `<dd>`, `<caption>`, `<figcaption>`, `<legend>` and `<summary>` elements now stay on one line.
- 02d5ea7: Formatting HTML no longer adds a space before or after a `<select>` or `<textarea>` that touches the text or elements around it. Options still go on lines of their own, and a textarea's text is kept exactly.
- 1656308: The diagnostics and formatting status boxes stay in the corner of the editor when the code scrolls, instead of scrolling away with it.

## 1.2.2

### Patch Changes

- f292fdb: Plain Node can now import every package, on any Node version from 16 to the newest release. Until now the ES build
  was published only as `.js` in packages that also ship CommonJS, so Node read it as CommonJS: `import` failed on
  Node 16, 18 and 20.0-20.18, and newer Nodes only managed by guessing from the syntax. Each ES file now also ships as
  an `.mjs` copy, and the `import` condition points Node at it.

  Nothing changes for apps that use a bundler: a new `module` condition, ahead of `import`, keeps webpack (4 and 5),
  Vite, esbuild, Rollup and Next.js on exactly the `.js` files they used before. The `module` and `main` fields,
  `require`, and every existing file path (CDN links and import maps included) are unchanged.

## 1.2.1

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.

## 1.2.0

### Minor Changes

- 66cebb7: Fixes from an audit of the code editor:

  - Read-only mode can no longer be switched off with Ctrl+R (pressed twice it made a read-only editor editable, and it blocked the browser's reload key on Windows and Linux). `ReadOnlyExtension` keeps its `setReadOnly` and `toggleReadOnly` commands.
  - Copy and Cut across a folded block take the code, not the fold label (Cut used to lose the folded lines).
  - The lightweight formatter no longer changes strings, template literals, regular expressions, comments, `<pre>`, `<textarea>`, Python docstrings or Markdown line breaks, and returns the code unchanged if it would change anything but whitespace.
  - Shortcuts that need Shift or Option now work: fold/unfold (Ctrl/Cmd+Shift+[ and ]) never ran, and on a Mac neither did Option+Shift+F (format) or Option+Shift+A (block comment).
  - A regular-expression replace expands `$1`, `$<name>`, `$&` and `$$`. Regex search results now carry `groups` and `namedGroups`.
  - `setValue()` is one undo step; Undo after it used to skip what had been typed just before.
  - `createEditor` no longer adds its defaults to the caller's `extensions` array (two editors made from the same options shared one keymap, so Ctrl+Z in one undid in the other).
  - The diagnostics status box is hidden when there are no diagnostics, instead of showing a developer note to users.
  - New: Enter keeps the indentation of the current line, indents one level after `{`, `[` or `(`, and splits `{|}` over three lines. Set `autoIndent: false` for the old behaviour.
  - The ES build is now one file per module and the package declares `sideEffects`, so unused extensions are left out of an app's bundle (`createEditor` alone: 35 KB to 16 KB gzipped).

- 223b1a4: Typing stays fast in long documents. A keystroke used to re-render and re-highlight the whole document (about 50 ms per keystroke at 1,200 lines and 230-315 ms at 6,000 lines, all extensions on); it now updates only the lines it changed: about 4-5 ms at 1,200 lines and 12-16 ms at 6,000 lines in Chromium, Firefox and WebKit.

  - The editing surface holds one `<div data-lce-line>` per line instead of one text node, and the highlight overlay one block per line. Code that read the surface's DOM directly should use `getValue()` and the position APIs instead.
  - In documents over 20,000 characters, typing re-highlights only the changed lines and the whole document again 250 ms after the typing pauses. Custom highlighters (`registerMode`, language services) still get the whole document.
  - Fold regions and indent guides are worked out again when they can have changed, not on every keystroke.
  - While a block is folded, the gutter shows the document's line numbers (it used to renumber the lines below a fold) and the active line, indent guides and diagnostic markers sit on the right lines.

## 1.1.0

### Minor Changes

- 06763f8: A modern look and real accessibility for the code editor's overlays, and contrast preferences for the toast.

  **`@editora/light-code-editor`**
  - **Accessibility:** the editing surface is a named, multi-line `role="textbox"` (`aria-readonly` when read-only), with a new `ariaLabel` option. The completion popup is a combobox listbox, not an unnamed dialog: the editor carries `aria-activedescendant`, `aria-controls` and `aria-haspopup` while it is open, options have ids, the list is focusable for scrolling and the status line is a polite live region. Find is a named `search` landmark with named inputs and icon buttons, go to line is a named group (its "Go" button's name now contains its visible text), the hover card and the context menu are named, and the fold toggles are buttons with `aria-expanded`.
  - **Contrast:** muted text (gutter, meta, descriptions, shortcuts) was 3.6:1 on the active row in the dark theme; it is 4.5:1 or better in both themes, and the completion match highlight keeps 4.5:1 on the active row.
  - **Look and feel:** one overlay system for find, go to line, completions, the context menu and the hover card (a raised surface, a hairline, a soft shadow, a 120ms pop-in that respects reduced motion, one focus ring). Completions get a coloured kind badge, a highlighted match, an accent bar on the active row, one-line descriptions and a keyboard-hint footer. Find options are toggle chips with a check mark, buttons use icons, fold toggles are chevrons that appear when the gutter is hovered (folded regions always show theirs), and the editor scrolls with a thin scrollbar.
  - **Theme:** `setTheme()` also writes `--editor-surface`, `--editor-surface-hover`, `--editor-border-strong`, `--editor-accent`, `--editor-accent-soft`, `--editor-accent-contrast` and `--editor-shadow` (see the README); the dark gutter foreground is `#a6a6ab` (was `#858585`).

  **`@editora/toast`**
  - The toast honours `prefers-contrast: more` (a full-strength border, no shadow, full-strength description text, an always-visible close button) and Windows High Contrast / `forced-colors` (system colours for the card, text, actions, close button and progress bar).

## 1.0.19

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

## 1.0.18

### Patch Changes

- 16ae8ee: Rewrite the READMEs of `@editora/light-code-editor`, `@editora/themes`, `@editora/ui-core`, `@editora/ui-react`, `@editora/ui-sortable` and `@editora/toast`, which are the npm pages of these packages, with screenshots and examples.

  Their images and links were relative paths that npm cannot show, and several examples did not run. Every example is now a file that is type-checked in strict mode and run in Chromium (React ones under `StrictMode`, drag and drop with the pointer and the keyboard), and the README quotes it word for word (`npm run check:readme-examples`). The screenshots are taken from the same examples (`npm run readme:screenshots`).

  Things the READMEs now get right that they did not: the `@editora/themes` tokens only set text, border and shadow colours (backgrounds are set by rules), the helpers it exports are documented; `@editora/ui-core` and `@editora/ui-react` list measured bundle sizes (a Button imported from the `@editora/ui-react` root is 1 MB gzipped up front, from its own entry 54 KB up front plus the rest of `ui-core` loaded later); `@editora/toast` documents its defaults (bottom right, four seconds, three visible, theme `system`) and that it is safe to import on the server.

## 1.0.17

### Patch Changes

- 03bc707: Fix a keyboard trap: Tab indents in the editor, so a keyboard user who tabbed into it could never tab out again (every Tab press inserted indentation into the document instead), which fails WCAG 2.1.2.

  Escape now lets go of Tab, as in other code editors: after Escape, the next Tab (or Shift+Tab) is left to the browser, which moves the focus on, and the text is not touched. Any other key, or the editor losing the focus, takes the Tab key back, so nothing changes for someone who is writing. An Escape that something else handled (the find panel, a menu, a listener that prevented its default) does not count.

- 9164376: Fix line numbers with `lineWrapping`: they did not follow wrapped lines. Every line number was one row tall, but a line that wraps is several rows, so from the first wrapped line on the numbers drifted up against the text, and the gutter ended (at the last line number) while the text carried on below it; in a long document the last numbers sat beside text from far earlier in the file. A number now sits at the first row of its line, and is as tall as the line is.

  The editor finds how many rows each line wraps to by laying the same text out one block per line in a hidden copy of the content (one layout pass, once per task), and measures again when the text changes (even if the number of lines does not) and when the editor is resized or shown. After an edit only the lines it changed are laid out again, and a line keeps its height until its text, the width or the font changes, so typing in a long document stays cheap; the gutter keeps its rows too, adding or dropping them at the end instead of building them all again, and writes only the heights that changed. Line and gutter decorations (the active line, markers) and `scrollToPosition` are placed by those measured positions too, so they land on the right line when lines wrap. Without `lineWrapping`, nothing is measured and nothing changes. While folded blocks are on screen the lines cannot be matched to numbers and each stays one row, as before.

  The package now has a test suite (`npm test`).

## 1.0.16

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

## 1.0.15

### Patch Changes

- bb57fc7: Fix several ways of losing content. Table: Select All then Insert Table replaced the whole document. Checklist: converting loose root-level text deleted it. Link: a multi-block selection was flattened into a single plain-text `<a>`; it now links per block. code-sample: blocks decayed into a stray "Copy" text node with dead handlers after the first keystroke; they are now `<pre data-lang><code>` with delegated handlers. translation-workflow: unlocking made segments editable in read-only editors. light-code-editor: Backspace beside an emoji left a lone surrogate, Tab replaced a multi-line selection with spaces (it now indents/outdents lines), Replace All needed one Undo per match, and Alt/Cmd+Backspace deleted a single character. markdown-editor: the rich editor remounted on every keystroke and lost focus, and the toolbar inserted a literal `\n`.

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [1.0.14](https://github.com/ajaykr089/Editora/compare/@editora/light-code-editor@1.0.8...@editora/light-code-editor@1.0.14) (2026-09-05)

**Note:** Version bump only for package @editora/light-code-editor

## 1.0.8 (2026-03-08)

**Note:** Version bump only for package @editora/light-code-editor

## 1.0.7 (2026-03-05)

**Note:** Version bump only for package @editora/light-code-editor

## 1.0.2 (2026-02-13)

**Note:** Version bump only for package @editora/light-code-editor

## 1.0.1 (2026-02-12)

**Note:** Version bump only for package @editora/light-code-editor
