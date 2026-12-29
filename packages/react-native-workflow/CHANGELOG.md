# @editora/react-native-workflow

## 0.2.0

### Minor Changes

- 1f5adc2: Bigger diagrams. Steps can be put into groups with a title, which fold into one card; the web builder keeps them as notes. Lines can be round with `renderCurve={renderWorkflowCurve}`. `workflowToSvg` and `WorkflowPicture` make an SVG or a PNG of a workflow, also of a run. On a wide screen the editor shows the list of steps and the settings beside the canvas. A mouse wheel and a trackpad move the canvas, an Apple Pencil moves steps at once, and `quickDrag` does so for any finger. Turning the phone fits the workflow again when all of it was shown.

### Patch Changes

- cc49bc7: "Run again" repeats a run with the name and the values it was started with. They were lost, so that steps ran with empty values. The same goes for a run that was interrupted.
- 281cf40: The guide tells how to keep the swipe back of iOS 26 from taking a drag.
- 7bce13f: The run view no longer marks a line as taken when the run went another way to the same step, such as "No" after "Yes, then approve". A run now says which lines it took in `edges`.

## 0.1.0

### Minor Changes

- 3cf9936: First release: a workflow builder for React Native and Expo, for the same workflows as `@editora/workflow`. A canvas to pan, pinch, move steps and draw lines on, a list of steps with a search, conditions, lines for errors, notes, several selected steps, copy and paste, undo and redo, tidy up, a minimap, checks with problem markers, dark mode, right-to-left layouts, large text and screen reader support. `useWorkflow` for your own toolbar. No other dependencies and no native code.
- 9097ce4: Runs. `WorkflowRunView` shows how a run went or goes: the way it took on the canvas, the status, result and time of each step, its output, data and logs, a list of all steps with a timeline, and earlier runs. `createWorkflowRuns` and `useWorkflowRuns` run workflows on the phone with `@editora/workflow/runner`, keep the runs in the storage of the app, and go on with one that waits for an answer after the app was closed. The canvas takes `run` and `waiting`, and the editor has a Run button with `onRun`.
- 44a6a64: Settings of a step. `WorkflowEditor` opens them in a sheet, with every kind of field that `@editora/workflow` has: texts, numbers, choices (also from your server, with `dependsOn` and a button to try again), switches, references, and `{{ values }}` of earlier steps with suggestions. `component` for a setting of your own, `renderField` to draw any of them in your way, and what to do when a step fails. `WorkflowSettings` is the form by itself; `useWorkflow` has `setConfig`, `setErrorHandling`, `valuesFor`, `optionsFor`, `loadOptions` and `reloadOptions`. A tap on a selected step now opens these settings unless you give `onOpenStep`. On a phone on its side, the field, its suggestions and Done stay above the keyboard, and texts follow when the text size is changed while the app runs.
