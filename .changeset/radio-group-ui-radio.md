---
"@editora/ui-core": patch
---

`ui-radio-group` renders `ui-radio` children. `<ui-radio-group><ui-radio value="a">A</ui-radio></ui-radio-group>` showed an empty group; `ui-radio` options are now read like the other option elements, and their `disabled` is honoured.
