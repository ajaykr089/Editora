---
'@editora/core': minor
'@editora/react': minor
'@editora/themes': minor
'@editora/plugins': minor
'@editora/comments': patch
'@editora/approval-workflow': patch
'@editora/blocks-library': patch
'@editora/citations': patch
'@editora/conditional-content': patch
'@editora/content-rules': patch
'@editora/data-binding': patch
'@editora/doc-schema': patch
'@editora/pii-redaction': patch
'@editora/smart-paste': patch
'@editora/track-changes': patch
'@editora/translation-workflow': patch
---

The editor toolbar is flat: buttons have no box of their own, a thin line separates the groups, and the button that is on
has a tint of the theme's main colour. This is the default look of the React editor and of the web component, in the
light, dark and acme themes. The comments icons are drawn as outlines like the others, and plugins no longer draw their
own frame around their buttons.

The status bar is as wide as the editor when a side panel is open, the React editor has its bottom border with the status
bar on, and the web component shows its counts from the start, not only after the first click.

If your CSS relied on the boxes around toolbar buttons, look at your editor before you ship.
