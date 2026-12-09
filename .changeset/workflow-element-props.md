---
"@editora/workflow": patch
---

`<editora-workflow>` takes `values`, `errorHandling` and `expressions` as properties (the last two set their attribute). An attribute change now sets only its own option, so a theme change no longer turns off error handling or `{{ values }}` set on the builder.
