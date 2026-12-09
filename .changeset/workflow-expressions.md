---
"@editora/workflow": minor
---

Text fields can take `{{ values }}` from earlier steps: with `expressions: true` on a field (or the builder's `expressions` option), typing `{{` lists the outputs of the steps before it, nearest first, to pick with the arrow keys and Enter, and a name no earlier step makes is flagged. `expressionNames(text)` and `WORKFLOW_EXPRESSION` help a runner fill them in.
