---
"@editora/ui-core": patch
---

A calendar or date picker with a date chosen and no `month`/`year` set opened on today's month, so a picker set to 8 November opened on December once December came, with the chosen day out of view (and focus moved to today instead). It now opens on the chosen date's month (a range's start); with nothing chosen it still opens on today's.

Days inside a chosen range (between its first and last day) kept the selected days' white text on the pale range background, too faint to read (WCAG contrast); they now use the calendar's text colour. It went unnoticed because those days were rarely on screen while calendars opened on today's month.
