# @editora/workflow

## 0.3.3

### Patch Changes

- 7bce13f: The run view no longer marks a line as taken when the run went another way to the same step, such as "No" after "Yes, then approve". A run now says which lines it took in `edges`.

## 0.3.2

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 0.3.1

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 0.3.0

### Minor Changes

- 5137f33: Every entry now imports in plain Node, on Node 16 and later: the build files end in `.mjs` (ES modules) and `.cjs`
  (CommonJS) instead of `.esm.js` and `.cjs.js`. Before, `import '@editora/workflow'` failed on Node before 22.7 with
  "Cannot use import statement outside a module", because the package has no `"type"` and Node read `.js` as CommonJS.
  Imports through the package name (`@editora/workflow`, `/react`, `/runner`) are unchanged; only a path straight into
  `dist/` changes.
- 52bcd14: Add `@editora/workflow/runner`, which runs the workflows the builder makes: on a server, in a worker or in the page,
  with no DOM and no dependencies. Write one handler per step type. `runWorkflow` follows the lines from the trigger,
  fills in `{{ values }}`, retries failing steps and follows error lines as `onError` says, passes over turned-off
  steps, runs branches side by side (`concurrency` limits how many steps at once), runs a step that two branches lead
  into once, and stops loops at `maxSteps`. It returns a run the run view
  shows as it is. A step can return `{ wait: true }` to pause the run (for an approval) and `resumeWorkflow` finishes it
  later from the saved state. `signal` cancels a run and `onUpdate` reports each step for a live run view.

## 0.2.1

### Patch Changes

- 1771789: `<editora-workflow>` takes `values`, `errorHandling` and `expressions` as properties (the last two set their attribute). An attribute change now sets only its own option, so a theme change no longer turns off error handling or `{{ values }}` set on the builder.
- ccf2b44: Error lines leave from the step's red port on the right, run down beside the cards, and enter the step they lead to from above, instead of leaving from the bottom like the step's ordinary line. Their label sits on a level stretch of the line, so it stays on the canvas.
- 73a5e4b: A redraw (new `labels`, header buttons or options) keeps focus and the caret in the field being typed in, or on the focused step, instead of dropping focus to the page.

## 0.2.0

### Minor Changes

- 9f1ef8b: Steps can be turned off (from the right-click menu, the panel's More menu or `setStepsDisabled`): they are drawn faded, their settings are not checked, and `node.disabled` tells your runner to pass over them. With `errorHandling` (on the builder, the `error-handling` attribute, or per step type) a step gets a "When this step fails" section: retries, the wait between them, and then stop, carry on, or follow an error line drawn from the step's red port. These are stored as `node.onError` and `edge.onError`.
- 03b78d2: Text fields can take `{{ values }}` from earlier steps: with `expressions: true` on a field (or the builder's `expressions` option), typing `{{` lists the outputs of the steps before it, nearest first, to pick with the arrow keys and Enter, and a name no earlier step makes is flagged. The list shows the first 8 matches; typing narrows it. The `values` option adds names your runner provides everywhere, such as `{ name: 'workflow.id' }`, and a name ending in `.*` (`secrets.*`) accepts anything under it. The built-in Send email, Request changes and HTTP request fields take values. `expressionNames(text)` and `WORKFLOW_EXPRESSION` help a runner fill them in.
- 11d70cc: Work on several steps at once. Shift- or ⌘-click adds a step to the selection, Shift-drag on the canvas draws a selection box and ⌘A selects every step. Dragging, the arrow keys, Delete and ⌘D act on all of them, and the panel lists them. ⌘C, ⌘X and ⌘V copy, cut and paste steps with the lines between them, also into another builder. A right-click menu (or Shift+F10) offers the same commands on a step, a line or the canvas. New methods: `getSelectedSteps`, `selectSteps`, `removeSteps`, `copySteps` and `pasteSteps`; the `select` event lists every selected step in `ids`.
- 4275e02: Press `?` on the canvas (or pick Keyboard shortcuts in its right-click menu) for a list of every keyboard shortcut.

### Patch Changes

- 658c74d: Large workflows stay fast: with 500 steps, typing in a setting went from about 260 ms to one frame per key, and moving a step from about 370 ms to one frame. The checks no longer copy the workflow once per step, cards and lines are only redrawn when they change, and the minimap no longer forces a layout on each move.

## 0.1.0

### Minor Changes

- 5600652: New package: a workflow builder for any framework. A step palette, a canvas with branching lines you can pan and zoom (with a minimap, notes, tidy layout, undo and redo), a settings panel for the selected step, and a run view that shows the path a run took, each step's status and time, a timing waterfall and the step's output, data and logs. As a class, a `<editora-workflow>` element and a React component (`@editora/workflow/react`); no dependencies, light and dark themes, keyboard access. Step types can load select options from your API, add their own controls and rules; the builder checks the workflow as it is edited and marks steps with problems; `httpRequestStepType` is a ready-made API call step.
