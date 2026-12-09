# @editora/workflow

## 0.1.0

### Minor Changes

- 5600652: New package: a workflow builder for any framework. A step palette, a canvas with branching lines you can pan and zoom (with a minimap, notes, tidy layout, undo and redo), a settings panel for the selected step, and a run view that shows the path a run took, each step's status and time, a timing waterfall and the step's output, data and logs. As a class, a `<editora-workflow>` element and a React component (`@editora/workflow/react`); no dependencies, light and dark themes, keyboard access. Step types can load select options from your API, add their own controls and rules; the builder checks the workflow as it is edited and marks steps with problems; `httpRequestStepType` is a ready-made API call step.
