---
"@editora/workflow": minor
---

Work on several steps at once. Shift- or ⌘-click adds a step to the selection, Shift-drag on the canvas draws a selection box and ⌘A selects every step. Dragging, the arrow keys, Delete and ⌘D act on all of them, and the panel lists them. ⌘C, ⌘X and ⌘V copy, cut and paste steps with the lines between them, also into another builder. A right-click menu (or Shift+F10) offers the same commands on a step, a line or the canvas. New methods: `getSelectedSteps`, `selectSteps`, `removeSteps`, `copySteps` and `pasteSteps`; the `select` event lists every selected step in `ids`.
