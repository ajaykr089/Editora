---
"@editora/plugins": minor
"@editora/track-changes": minor
"@editora/core": patch
---

Track changes: suggestions now hold up when the text around them is edited, and each one can be decided on its own.

Fixed:
- Text typed in the middle of a word went into the nearest suggestion in the paragraph instead of at the caret, and text typed right after another reviewer's suggestion was added to theirs. It now goes at the caret, as a change by whoever typed it.
- Deleting across two paragraphs wrapped both paragraphs in one deletion span, which rejecting then nested inside the first paragraph. Deletions are now marked in place, inside each paragraph and its formatting, and rejecting restores the original markup.
- A deletion that covered another reviewer's deletion, or sat next to it, took it over under the new author. Each reviewer's deletions now keep their author.
- Deleting your own pending insertion marked it deleted instead of removing it; Backspace next to another reviewer's insertion removed their text untracked.

Added:
- A review card: click a change, or use the new Previous Change / Next Change buttons, to see who made it and when, and accept or reject that change alone.
- `acceptTrackChange`, `rejectTrackChange`, `nextTrackChange` and `previousTrackChange` commands.
- A `role` option: `'reviewer'` always tracks edits and can only withdraw their own suggestions. This shapes the UI; the server storing the document still has to enforce permissions.
- An `editora:track-change-resolved` event for each decided change.
