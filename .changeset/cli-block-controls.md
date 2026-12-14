---
"@editora/cli": patch
---

`editora add block-controls` works again. Every name starting with `block-` was taken for a page block, so the BlockControls component said "Unknown name: block-controls. Did you mean block-controls?" with `--copy`, and was copied instead of installed without it.
