---
"@editora/collaboration": minor
"@editora/plugins": minor
"@editora/core": patch
---

Two people adding formatting to the same paragraph while out of sync no longer repeat text. "The fox ran." with "The" bolded on one side and "ran" italicised on the other merged as "The fox ran.ran."; it now merges as "**The** fox *ran*.". The same goes for tracked-change suggestions made at the same time. Formatting inside a paragraph, heading, list item or table cell is now stored as formatting on that block's text instead of as separate nodes, so adding it no longer deletes and re-inserts the text around it. Remote cursors and your own caret stay on the same character when a collaborator's change re-renders the paragraph you are in.

Documents saved by earlier versions load as before and switch a paragraph to the new shape the first time its formatting changes; no migration is needed. Everyone in a room should update: an older client shows a paragraph saved in the new shape as plain text.
