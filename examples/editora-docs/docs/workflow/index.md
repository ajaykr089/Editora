---
title: "@editora/workflow"
sidebar_label: Overview
sidebar_position: 1
description: "A workflow builder for any framework: a step palette, a branching canvas you can pan and zoom, a settings panel for each step and a run view. No dependencies, light and dark, keyboard access."
keywords: [editora, workflow builder, workflow editor, flow builder, node editor, automation builder, approval workflow, react workflow builder, web component, no-code builder]
---

# @editora/workflow

A workflow builder for any framework. People build a flow from a palette of steps on a canvas with branching lines,
set up each step in a settings panel, and see how a run went in a run view: the path it took, each step's status and
time, and the selected step's output and logs.

![The workflow editor: a list of steps on the left, the Publish article flow on a dotted canvas in the middle, and the settings of the selected AI review step on the right](/img/workflow/editor.png)

- **Build by clicking, dragging or dropping on a line.** Click a step in the palette to add it after the selected one,
  drag it anywhere on the canvas, or drop it on a line to insert it there.
- **Branches and loops.** Lines route themselves at right angles, around the cards. A decision step gets Yes and No
  lines; a line back up is drawn as a loop.
- **A settings panel for each step**, made from the fields its step type describes. Select options can come from your
  API, and a field can be your own control. See [Step types](./step-types.md).
- **Checks as you edit.** A missing trigger, steps nothing leads to, empty required fields and your own rules mark the
  step and say what is wrong. See [Checks](./checks.md).
- **A run view** with the path a run took, a waterfall of step timings and each step's output. See
  [Run view](./run-view.md).
- **Canvas tools**: pan, zoom, fit to screen, a minimap, notes, tidy layout, undo and redo.
- **Keyboard access.** Every step is a button; arrows move it, Alt and an arrow move between steps, Delete removes it,
  ⌘/Ctrl+D duplicates, ⌘/Ctrl+Z undoes, `/` searches the palette.
- **No dependencies, any framework.** A class, a `<editora-workflow>` element and a React component. It renders in a
  shadow root, so its styles and yours stay apart.

The builder only edits and shows workflows. It never runs them and never calls a server itself: your app saves the
graph it reports, runs the workflow on your server, and hands the result back to show it.

## Install

```bash
npm install @editora/workflow
```

Or with the CLI, which also prints a first snippet:

```bash
npx @editora/cli add workflow
```

## Quick start

Give the builder a host with a height, the step types people can add, and a graph:

```html
<div id="flow" style="height: 640px"></div>
```

```js
import { WorkflowBuilder, editorialStepTypes } from "@editora/workflow";

const builder = new WorkflowBuilder(document.getElementById("flow"), {
  stepTypes: editorialStepTypes,
  header: { breadcrumb: [{ label: "Workflows", href: "/workflows" }], title: "Publish article" },
  value: {
    nodes: [
      { id: "submitted", type: "document-submitted", x: 148, y: 48 },
      { id: "review", type: "ai-review", x: 148, y: 160 },
      { id: "publish", type: "publish-cms", x: 148, y: 272 },
    ],
    edges: [
      { id: "e1", from: "submitted", to: "review" },
      { id: "e2", from: "review", to: "publish" },
    ],
  },
  onChange: (graph, change) => save(graph),
});
```

`editorialStepTypes` is a ready set for a publishing flow: document submitted, AI review, accessibility check,
condition, approval, publish, email and more. Bring your own types for anything else; see [Step types](./step-types.md).

## As an element

Importing the package registers `<editora-workflow>`. Set the data as properties:

```html
<editora-workflow id="flow" theme="dark" style="height: 640px"></editora-workflow>

<script type="module">
  import { editorialStepTypes } from "@editora/workflow";

  const flow = document.getElementById("flow");
  flow.stepTypes = editorialStepTypes;
  flow.value = { nodes: [{ id: "start", type: "document-submitted", x: 148, y: 48 }], edges: [] };
  flow.addEventListener("change", (event) => console.log(event.detail.graph));
</script>
```

| | |
| --- | --- |
| Attributes | `theme` (`light`, `dark`), `mode` (`edit`, `run`), `readonly`, `no-palette`, `no-inspector`, `no-minimap`, `no-validation`, `error-handling`, `expressions` |
| Properties | `value`, `stepTypes`, `run`, `header`, `labels`, `nodeSize`, `selected`, `issues`, `values`, `mode`, `theme`, `errorHandling` and `expressions` (these two set their attribute), and `builder` (the `WorkflowBuilder` behind it) |
| Events | `change`, `select`, `action` and `issues`, with the same `detail` as the builder's events |

Giving `value` back the graph a `change` event reported keeps the undo history, so Vue, Angular or Svelte can bind it
both ways. The element fills the height you give it.

## In React

```jsx
import { useRef, useState } from "react";
import { WorkflowBuilder } from "@editora/workflow/react";
import { editorialStepTypes } from "@editora/workflow";

export function Editor({ initial }) {
  const [graph, setGraph] = useState(initial);
  const builder = useRef(null);
  return (
    <div style={{ height: 640 }}>
      <WorkflowBuilder
        ref={builder}
        value={graph}
        onChange={setGraph}
        stepTypes={editorialStepTypes}
        theme="light"
      />
      <button onClick={() => builder.current.tidy()}>Tidy</button>
    </div>
  );
}
```

The component takes every [option](./api.md#options) as a prop, plus `defaultValue` (uncontrolled), `className`, `style`
and `id`. Its ref is the `WorkflowBuilder`. It fills its parent's height, so give the parent one.

## Next

- [Step types](./step-types.md): fields, options from your server, your own controls, the HTTP request step.
- [Checks](./checks.md): built-in checks, your own rules, problems from your server.
- [Editing](./editing.md): several steps at once, copy and paste, turning steps off, retries and error lines,
  `{{ values }}` from earlier steps, keyboard shortcuts.
- [Run view](./run-view.md): show how a run went.
- [Runner](./runner.md): run a workflow on your server, with one handler per step type.
- [API](./api.md): every option, method and theme variable.

## Compared with other libraries

[React Flow alternatives](../compare-libraries/react-flow-alternatives.md): what else there is, and when another one is the better choice.
