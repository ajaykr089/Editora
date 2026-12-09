---
"@editora/workflow": minor
---

Steps can be turned off (from the right-click menu, the panel's More menu or `setStepsDisabled`): they are drawn faded, their settings are not checked, and `node.disabled` tells your runner to pass over them. With `errorHandling` (on the builder, the `error-handling` attribute, or per step type) a step gets a "When this step fails" section: retries, the wait between them, and then stop, carry on, or follow an error line drawn from the step's red port. These are stored as `node.onError` and `edge.onError`.
