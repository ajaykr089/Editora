---
"@editora/core": patch
---

Toolbar menus in `<editora-editor>` (the Text style menu, font menus, inline menus) could open without being seen: the toolbar row and the editor clip their content, and the menu was placed inside them. An open menu now shows in the top layer, under its button, and follows it when the page scrolls.

A dark editor on a dark Editora UI page (`<html data-theme="dark">`, `.dark` or `[data-ui-mode="dark"]`) now takes the page's colours for its toolbar, buttons, menus, borders and writing area instead of its own blue-grey palette. A dark editor on a light page keeps its own colours.
