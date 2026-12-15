---
"@editora/ui-core": patch
---

The rest of the components use the theme's font: the date, date range, date-time and date range-time pickers, calendar, chart, menus (menu items, menubar, context menu, dropdown, navigation menu), drawer, combobox and collapsible still had an unquoted Inter stack and ignored `typography.family`.
