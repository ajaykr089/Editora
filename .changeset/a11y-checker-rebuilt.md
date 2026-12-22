---
"@editora/a11y-checker": minor
"@editora/plugins": minor
"@editora/core": minor
"@editora/comments": patch
---

The accessibility checker is rebuilt on the checks of `@editora/content-a11y`.

- It now finds low contrast, bold paragraphs used as headings, file names used as alt text, fake lists and more. The old checker gave such content 100/100 and said it "meets WCAG 2.1 AA standards"; the score and that claim are gone, because no automatic check can know it.
- Link text is no longer reported only because it contains a word such as "here" or "link" ("LinkedIn page").
- Every fix is one undo step and reaches `onChange` straight away. Before, a fix could not be undone and was only saved with the next keystroke.
- Making a table's first row its header keeps merged cells.
- The panel sits beside the text instead of on top of it, and is a sheet at the bottom of narrow editors. The frame around a problem is no longer written into the document.
- `A11yCheckerPlugin()` takes options: rules to turn off, the highest heading level, your own messages and more. With the web component, pass them in `pluginConfig.a11yChecker`.
- Opening the comments panel closes the checker and the other way round, as both sit in the same place.
