---
"@editora/page-break": patch
"@editora/footnote": patch
"@editora/citations": patch
"@editora/code-sample": patch
"@editora/indent": patch
"@editora/line-height": patch
"@editora/text-alignment": patch
"@editora/anchor": patch
"@editora/code": patch
"@editora/plugin-heading": patch
"@editora/direction": patch
"@editora/plugins": patch
"@editora/core": patch
---

Page breaks, footnotes, code samples and indents go where they should.

- **Backspace at the end of a word after a page break, a footnote or a citation deleted the page break, the note or the citation instead of the last letter.** Fixed, and Backspace right after one now deletes it.
- In Chrome and Safari, a triple click on a paragraph followed by a heading, quote, checklist, alignment, indent, line height, direction or Clear Formatting changed the next paragraph too. Fixed.
- A page break or code sample goes after the whole list or quote with the caret, not between its items.
- Deleting text that holds a footnote reference deletes its note too, in the same undo step.
- Footnotes are saved without `contenteditable`, so readers of a published page cannot type in them. They can be edited again when the document is loaded.
- `insertFootnote` takes the text of the note.
- Indent, line height and alignment change each paragraph once (a paragraph in a quote moved twice), indent works from the right in right-to-left text, and taking an indent back leaves clean markup.
- How a formula, embed or footnote looks while it is selected is no longer saved.
- The source view no longer opens the first editor on the page when it cannot tell which one is meant.
