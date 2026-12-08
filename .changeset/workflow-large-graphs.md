---
"@editora/workflow": patch
---

Large workflows stay fast: with 500 steps, typing in a setting went from about 260 ms to one frame per key, and moving a step from about 370 ms to one frame. The checks no longer copy the workflow once per step, cards and lines are only redrawn when they change, and the minimap no longer forces a layout on each move.
