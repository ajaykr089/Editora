---
"@editora/collaboration": minor
"@editora/plugins": minor
"@editora/core": patch
---

Edits two people make to the same place while out of sync now merge instead of repeating or losing text.

- **Formatting.** "The fox ran." with "The" bolded on one side and "ran" italicised on the other merged as "The fox ran.ran."; it now merges as "**The** fox *ran*.". Tracked-change suggestions made at the same time merge the same way. Formatting inside a block is now stored as formatting on that block's text instead of as separate nodes.
- **Structure.** Adding or removing a paragraph or list item while someone edits the next one no longer rewrites that next one and drops their edit: blocks are matched by content. Indenting or outdenting a list item, or turning a paragraph into a heading, while someone types into it keeps their words. Nested lists are stored as one flat list of items with depths, and a block's type change is recorded on the same element.
- **Caret.** Your caret and remote cursors stay on the same character when a collaborator's change re-renders the paragraph you are in, and follow a list item that moves to another level.
- **Input methods.** Remote changes to the paragraph you are composing in (Japanese, Chinese, Korean input) wait until the composition ends and are then merged, instead of breaking the composition.
- **Opening a room.** Two people opening the same empty room at the same moment with the same starting content no longer get it twice. The starting content is no longer undoable.

Documents saved by earlier versions load as before. A paragraph or list switches to the new shape the first time its formatting or structure changes; no migration is needed. Everyone in a room should update: an older client shows a paragraph saved in the new shape as its markup and a nested list as a flat list, and logs no warning. Newer clients warn once when they see one.

Moving text between blocks (splitting with Enter, joining paragraphs, drag and drop) still re-creates it, so a collaborator's concurrent edit inside the moved text stays behind or is lost; the README lists this under Limitations. Two places changed in one go (autocorrect, replace all) no longer re-type the text between them.
