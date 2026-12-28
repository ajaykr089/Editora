---
"@editora/react-native-workflow": minor
---

Runs. `WorkflowRunView` shows how a run went or goes: the way it took on the canvas, the status, result and time of each step, its output, data and logs, a list of all steps with a timeline, and earlier runs. `createWorkflowRuns` and `useWorkflowRuns` run workflows on the phone with `@editora/workflow/runner`, keep the runs in the storage of the app, and go on with one that waits for an answer after the app was closed. The canvas takes `run` and `waiting`, and the editor has a Run button with `onRun`.
