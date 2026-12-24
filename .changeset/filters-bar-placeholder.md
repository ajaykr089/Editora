---
'@editora/ui-react': patch
---

The date presets of `FiltersBar` stay in place while the date range field loads. They moved to the next row when it
arrived, so an early click on a preset could miss.
