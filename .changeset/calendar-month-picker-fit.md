---
"@editora/ui-core": patch
---

The calendar's month and year picker fits its month names. It took the width of the narrow title area (129px), so its buttons were 32px wide and "May" or the British "Sept" ran past their edges; it now sizes to its content (at least 204px), keeps each name on one line, centred, and uses the theme font. The previous and next year buttons are chevrons like the month arrows, instead of a short "-" next to a wider "+".
