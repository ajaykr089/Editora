---
"@editora/core": patch
"@editora/react": patch
---

Joining two paragraphs no longer leaves a `font-family` style in the content.

In Chromium (and WebKit), pressing Backspace at the start of a paragraph, or Delete at the end of one, wrapped the moved text in `<span style="font-family: -apple-system, BlinkMacSystemFont, …">` and wrote the same style onto any bold or link in it. Nothing changed on screen, but the saved HTML pinned the editor's font on that text, so a later theme or font change skipped it. The browser compares the font list as written with the computed one, and `BlinkMacSystemFont` computes as `system-ui`, so it thought the font differed.

The editor now notes the inline styles of the blocks around the caret before such an edit and, after it, removes each style the edit wrote that computes the same as on its parent (unwrapping a span left with no attributes). Styles you set yourself, and spans with a class or other attributes, are kept; the caret stays where it was. Core also exports `JOIN_INPUT_TYPE`, `rememberInlineStyles` and `removeJoinStyles` for custom editors built on it.
