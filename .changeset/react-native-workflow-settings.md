---
"@editora/react-native-workflow": minor
---

Settings of a step. `WorkflowEditor` opens them in a sheet, with every kind of field that `@editora/workflow` has: texts, numbers, choices (also from your server, with `dependsOn` and a button to try again), switches, references, and `{{ values }}` of earlier steps with suggestions. `component` for a setting of your own, `renderField` to draw any of them in your way, and what to do when a step fails. `WorkflowSettings` is the form by itself; `useWorkflow` has `setConfig`, `setErrorHandling`, `valuesFor`, `optionsFor`, `loadOptions` and `reloadOptions`. A tap on a selected step now opens these settings unless you give `onOpenStep`. On a phone on its side, the field, its suggestions and Done stay above the keyboard, and texts follow when the text size is changed while the app runs.
