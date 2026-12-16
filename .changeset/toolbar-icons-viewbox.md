---
"@editora/core": patch
"@editora/plugins": patch
"@editora/react": patch
---

Toolbar icons are no longer cut off. 33 built-in icons had a width and height but no viewBox, so the 20px toolbar style cropped them instead of scaling them: the Word and PDF export arrows lost their bottom edge, and Bold, Undo, Link and the rest sat off-centre. They now carry a viewBox, and both toolbars add one to any plugin icon that leaves it out.
