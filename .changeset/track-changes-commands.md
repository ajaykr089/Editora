---
"@editora/plugins": minor
"@editora/track-changes": minor
---

Track changes now tracks what toolbar commands and shortcuts change, not only typing. Before, these edits went into the document untracked:

- Formatting (bold, italic, underline, links, colours, clear formatting) shows as a dotted underline that names the change in the review card, for example "Formatting: added bold".
- Changes to paragraphs and other blocks (headings, lists, alignment, quotes, code blocks, table rows and columns, inserted tables, images and horizontal lines) show as a bar beside the block.
- Commands that change the text itself (a case change, an inserted symbol or emoji) show as a deletion and an insertion.

Each change can be accepted or rejected like a text change. Rejecting puts the earlier markup back and keeps the suggestions made in the same text since. All the changes from one command, such as a list made from three paragraphs, are decided together. Formatting that is put back as it was leaves no change. A command's change is undone in one step.

Enter in a table cell, a code block, a caption or a definition list now adds a tracked line break. It used to run untracked.

The history plugin gives other plugins a hook, run before it records a change, that may adjust that change. Track changes uses it to mark command changes.
