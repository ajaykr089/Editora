---
"@editora/find-replace": minor
"@editora/track-changes": patch
"@editora/plugins": minor
---

Find and replace works with track changes, and can preserve case.

- While track changes is on, Replace and Replace all used to rewrite the text with no trace, so a reviewer could neither see nor reject them. Each replacement is now recorded as a deletion of the match and an insertion of the new text, by the tracking author, and Accept all / Reject all give the new or the old text. Replace all is still one undo step.
- Text inserted by a pending tracked change is now searched and edited in place; text a tracked change deleted is not searched.
- New **Preserve case** toggle in the Replace field (`preserveCase` option on the commands and on `replaceAllInElement`): replacing "cat" with "dog" turns "Cat" into "Dog" and "CAT" into "DOG". New label `preserveCase`.
- The track-changes plugin now writes `data-track-author` (and `data-track-timestamps="false"` when timestamps are off) on the content while tracking, so other plugins can record changes by the same author.
