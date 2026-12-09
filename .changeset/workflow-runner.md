---
"@editora/workflow": minor
---

Add `@editora/workflow/runner`, which runs the workflows the builder makes: on a server, in a worker or in the page,
with no DOM and no dependencies. Write one handler per step type. `runWorkflow` follows the lines from the trigger,
fills in `{{ values }}`, retries failing steps and follows error lines as `onError` says, passes over turned-off
steps, runs branches side by side (`concurrency` limits how many steps at once), runs a step that two branches lead
into once, and stops loops at `maxSteps`. It returns a run the run view
shows as it is. A step can return `{ wait: true }` to pause the run (for an approval) and `resumeWorkflow` finishes it
later from the saved state. `signal` cancels a run and `onUpdate` reports each step for a live run view.
