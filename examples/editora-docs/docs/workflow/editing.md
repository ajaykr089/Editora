---
title: Editing workflows
sidebar_label: Editing
sidebar_position: 4
description: "Working on a workflow in @editora/workflow: selecting several steps, copy and paste, the right-click menu, turning steps off, retries and error lines, {{ values }} from earlier steps, and keyboard shortcuts."
keywords: [editora, workflow builder, multi-select, copy paste steps, error handling, retries, workflow expressions, keyboard shortcuts]
---

# Editing

## Several steps at once

**Shift-click** steps to add them to the selection, or **Shift-drag** on the canvas to draw a box around them. **⌘A**
selects every step. The settings panel then lists the selected steps. Drag any of them to move them all, and
**Delete**, **⌘D**, copy and cut act on all of them.

![Three steps selected: the settings panel lists them, and the right-click menu offers Duplicate, Turn off, Copy, Cut and Delete for all three. Accessibility check is turned off: dashed, struck through, with "Turned off" under its name.](/img/workflow/selection.png)

**Right-click** a step, or press **Shift F10** or the menu key, for the step menu. Right-click the canvas for Paste,
Select all and Tidy layout.

**⌘C**, **⌘X** and **⌘V** use the system clipboard. You can paste steps into another tab or another builder, and lines
between copied steps come along. The clipboard holds plain JSON, with the type
`application/x-editora-workflow+json` next to the text. Text fields keep their own copy and paste.

```js
builder.selectSteps(["review", "publish"]);
builder.getSelectedSteps();               // ["review", "publish"]
const json = builder.copySteps();         // the selected steps, or pass ids
builder.pasteSteps(json, { x: 600, y: 120 }); // returns the new ids; without a point, next to the originals
builder.removeSteps(["review", "publish"]);
```

The `select` event gives every selected id in `ids`, with `id` as the step the panel follows.

## Turning steps off

**Turn off** in the step menu keeps a step in the workflow while runs pass over it, which helps while you test or for
a step that is only needed some of the time. The step is drawn dashed and struck through, its settings are not checked,
and the panel says so with a **Turn on** link. In the graph this is `disabled: true` on the step, and [the runner](./runner.md)
passes over it.

```js
builder.setStepsDisabled(["a11y"], true);
```

## When a step fails

With `errorHandling: true` (on the builder, or on a step type), each step's settings end with **When this step fails**:

- **Retries**, and the **seconds between tries**
- **Then**: stop the workflow, carry on with the next step, or follow the step's error line

A step with retries shows a small badge with the count. Following the error line adds a red port to the right of the
card. Drag from it to the step that should run on failure. The line is labelled **On error** and is stored with
`onError: true`. It leaves from the red port and runs down beside the cards into the step below, so it never shares the
step's ordinary line. The checks warn about a step set to follow an error line that has none.

![Publish to CMS retries twice, with a badge showing 2, then follows its error line: a line leaves the red port on the right of the card, runs down beside Send newsletter and, labelled On error, enters Tell the desk it failed from above. The settings panel shows Retries 2, Seconds between tries 30, Then: Follow the error line.](/img/workflow/errors.png)

```json
{
  "nodes": [{ "id": "publish", "type": "publish-cms", "x": 0, "y": 0, "onError": { "retries": 2, "retryDelay": 30, "then": "branch" } }],
  "edges": [{ "id": "e9", "from": "publish", "to": "alert", "onError": true, "tone": "danger", "label": "On error" }]
}
```

The builder only stores what to do. [The runner](./runner.md#when-a-step-fails) does it: it retries, then stops,
carries on or follows the error line.

## Values from earlier steps

A text field with `expressions: true`, or every text field when the builder has `expressions: true`, takes
`{{ values }}` from earlier steps. Type `{{` to list what the steps before this one make (their `outputs`), nearest
first. Type more to narrow the list, and press **↑** **↓** and **Enter** to pick a value. The checks flag a name that
no earlier step makes.

![Typing two opening braces and rev in the Collection field of Publish to CMS lists review.score and review.suggestions from the AI review step](/img/workflow/values.png)

The built-in Send email, Request changes and HTTP request fields take values. Add the names your runner provides
everywhere with `values`. A name ending in `.*` accepts anything under it:

```js
createWorkflowBuilder(el, {
  stepTypes: editorialStepTypes,
  expressions: true,
  values: [
    { name: "workflow.id", type: "text", description: "This workflow" },
    { name: "secrets.*", description: "Your server" },
  ],
});
```

On `<editora-workflow>`, set the same as properties. `errorHandling` and `expressions` also work as the
`error-handling` and `expressions` attributes:

```js
const flow = document.querySelector("editora-workflow");
flow.errorHandling = true;
flow.expressions = true;
flow.values = [{ name: "secrets.*", description: "Your server" }];
```

To fill the values in when the workflow runs, `expressionNames(text)` lists the names a text uses, and
`WORKFLOW_EXPRESSION` is the pattern that finds them:

```js
import { WORKFLOW_EXPRESSION } from "@editora/workflow";

const fill = (text, data) => text.replace(WORKFLOW_EXPRESSION, (_, name) => String(data[name] ?? ""));
fill("Published: {{ cms.url }}", { "cms.url": "https://example.com/spring" });
```

## Keyboard

Press **?** on the canvas for the full list.

| | |
| --- | --- |
| Arrow keys | Move the step (**Shift**: further) |
| **⌥ ↓** / **⌥ ↑** | Go to the next or previous step |
| **Enter** | Open its settings |
| **Shift**-click, **Shift**-drag, **⌘A** | Select several steps, or all |
| **⌘C** **⌘X** **⌘V**, **⌘D**, **Delete** | Copy, cut, paste, duplicate, delete |
| **⌘Z**, **⌘ Shift Z** | Undo, redo |
| **+** / **−** | Zoom |
| **/** | Search steps |
| **Shift F10** | Open the menu |

On Windows and Linux, **Ctrl** stands in for **⌘**.
