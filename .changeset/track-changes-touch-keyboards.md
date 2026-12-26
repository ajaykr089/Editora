---
'@editora/plugins': minor
---

Track changes follows touch keyboards, which compose every word and pick up the word before the caret. A word that was only picked up is left alone, and in one that was changed only the changed letters are marked. On a computer, text composed over a selection (Japanese or Chinese input, for example) is now tracked whole: in Chromium its end was lost, and rejecting the change did not bring the original back. New option `editableSuggestions` leaves inserted and deleted text editable in the document, which these keyboards need to type on inside a suggestion. Every new paragraph is marked when the keyboard sends a word and Enter together: every second one was missed, and rejecting all changes left the paragraph behind. The new line no longer begins with an empty suggestion, which left a blank line above its text.
