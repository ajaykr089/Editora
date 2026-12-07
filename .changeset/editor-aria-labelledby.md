---
"@editora/core": patch
---

`<editora-editor aria-labelledby="…">` now names the editing area after that label. The attribute stayed on the element, which has no role, so screen readers announced the editor by its placeholder ("Write your post…") instead of the label above it ("Post"). An `aria-label` on the element still wins.
