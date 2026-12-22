---
"@editora/react": patch
"@editora/core": patch
---

Text typed just before a save or a re-render is no longer lost.

`onChange` and the `content-change` event wait 100 ms for a pause in the typing (`performance.debounceInputMs`).

- **React:** a waiting change was thrown away when the editor's parent re-rendered, and stayed missing until the next edit. It is now kept and goes to the newest `onChange`. It is also reported at once when the editor loses focus, so a click on Save sees everything typed before it.
- **React and the web component:** a waiting change is reported before a Cmd, Ctrl or Escape key press is handled, so a Cmd+S handler saves the text as it is on screen.
- **React and the web component:** when the app puts other content in the editor (`value`, `setContent()`), a change typed into the old content is no longer reported after it.

An editor that is removed from the page still reports nothing after that.
