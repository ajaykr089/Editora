---
"@editora/workflow": minor
---

Text fields can take `{{ values }}` from earlier steps: with `expressions: true` on a field (or the builder's `expressions` option), typing `{{` lists the outputs of the steps before it, nearest first, to pick with the arrow keys and Enter, and a name no earlier step makes is flagged. The list shows the first 8 matches; typing narrows it. The `values` option adds names your runner provides everywhere, such as `{ name: 'workflow.id' }`, and a name ending in `.*` (`secrets.*`) accepts anything under it. The built-in Send email, Request changes and HTTP request fields take values. `expressionNames(text)` and `WORKFLOW_EXPRESSION` help a runner fill them in.
