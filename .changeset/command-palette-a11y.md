---
"@editora/ui-core": minor
"@editora/ui-react": minor
---

Command palette fixes:

- Items that have a label now also match their keywords. Before, `CommandPalette.Item`'s `keywords` prop did nothing whenever `label` was set.
- The palette returns focus to whatever opened it when it closes, unless the page has already moved focus elsewhere.
- New `label` attribute (React: `label` prop) names the dialog for screen readers. The default name is still "Command palette".
- In any list built on `ui-listbox`, the active option now stays scrolled into view when its items are slotted in from outside (the palette's commands, for one). Before, the arrow keys moved the highlight out of sight, and the scroll code could move an unrelated scrolling area on the page.
- Screen readers are now told which option is active even when the options sit outside the input's shadow root (through `ariaActiveDescendantElement`). `syncActiveDescendant` accepts the option element as well as an id.
- Quotes and angle brackets in a command palette's `placeholder` or `empty-text` are now kept as text. Before, they were written into the component's HTML unescaped and could break it.
