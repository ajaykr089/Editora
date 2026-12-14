---
"@editora/find-replace": patch
"@editora/plugins": patch
---

Find & replace in browsers without the CSS Custom Highlight API (Firefox before 140): pressing Enter in Find could replace the match. The current match was shown by selecting it, and Firefox moves the focus into the text when its selection is set, so the Enter meant for "next match" went into the document and replaced the selected word. The matches are now drawn as boxes in a layer over the editor (the current one stronger, outlines in forced-colors mode), which follows scrolling and edits, leaves the focus in Find and the document untouched. Closing the panel still selects the current match.
