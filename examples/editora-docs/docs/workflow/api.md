---
title: Workflow builder API
sidebar_label: API
sidebar_position: 7
description: "Every option, method, event and theme variable of the @editora/workflow builder, for the class, the editora-workflow element and the React component."
keywords: [editora, workflow builder, api reference, workflow options, workflow methods, css variables]
---

# API

## Options

| Option | Default | |
| --- | --- | --- |
| `value` | empty | `{ nodes, edges, notes? }` |
| `stepTypes` | `[]` | What the palette offers, see [Step types](./step-types.md) |
| `mode` | `"edit"` | `"edit"` or `"run"` |
| `run` | `null` | The run to show in run mode, see [Run view](./run-view.md) |
| `theme` | `"light"` | `"light"` or `"dark"` |
| `header` | shown | `{ breadcrumb, title, status, actions, logo }`, or `false` to leave the bar out |
| `palette`, `inspector`, `minimap` | `true` | Show or hide each part |
| `readOnly` | `false` | Nothing can be added, moved or removed |
| `snap` | `4` | Grid cards snap to when dragged, in px |
| `nodeSize` | `224 × 64` | Size of new cards |
| `selected` | none | Step selected at start |
| `labels` | English | Every word it shows, for translation |
| `validation` | `true` | Run the built-in [checks](./checks.md) and mark steps with problems |
| `issues` | `[]` | Problems you found yourself (your server's checks), shown with the builder's own |
| `errorHandling` | `false` | Give each step a **When this step fails** section, see [Editing](./editing.md#when-a-step-fails) |
| `expressions` | `false` | Offer `{{ values }}` in every text field, see [Editing](./editing.md#values-from-earlier-steps) |
| `values` | `[]` | `{ name, type?, description? }` your runner provides to every step; `secrets.*` accepts anything under it |
| `nonce` | none | For the fallback `<style>` under a strict CSP |
| `onChange(graph, change)` | | After each edit; `change.kind` is `add`, `remove`, `move`, `connect`, `disconnect`, `update`, `layout`, `undo`, `redo` |
| `onSelect(id)` | | When the selection changes (the `select` event also gives every selected id in `ids`) |
| `onAction({ action, nodeId, issues })` | | Header and panel buttons: `versions`, `test-run`, `activate`, `test-step`, `rerun`, `run-from`, `edit`, `output-action`, `breadcrumb`; `issues` comes with `activate` and `test-run` |
| `onIssues(issues)` | | When the problems change, and once at the start |

## The graph

```ts
interface WorkflowGraph {
  nodes: Array<{
    id: string; type: string; x: number; y: number; label?: string; description?: string; config?: Record<string, unknown>;
    disabled?: boolean; // turned off: runs pass over it
    onError?: { retries?: number; retryDelay?: number; then?: "stop" | "continue" | "branch" };
  }>;
  edges: Array<{ id: string; from: string; to: string; label?: string; tone?: "neutral" | "success" | "danger"; dashed?: boolean; onError?: boolean }>;
  notes?: Array<{ id: string; x: number; y: number; width?: number; height?: number; text: string }>;
}
```

It is plain JSON: store it as it is, and give it back as `value`.

## Methods

```js
builder.getValue();                       // a copy of the graph
builder.setValue(graph);                  // replace it (no change event, clears undo)
builder.setOptions({ theme: "dark" });    // any options
builder.setMode("run"); builder.setRun(run); builder.setTheme("dark"); builder.setStepTypes(types);

builder.addStep("send-email", { after: "review" }); // or { x, y }; returns the new id
builder.removeStep("review");             // joins the line around it
builder.connect("changes", "submitted", { label: "Resubmit", dashed: true });
builder.disconnect(edgeId);
builder.select("review"); builder.getSelection();
builder.selectSteps(["review", "publish"]); builder.getSelectedSteps();
builder.removeSteps(ids); builder.setStepsDisabled(ids, true);
const json = builder.copySteps();         // the selected steps as clipboard JSON, or pass ids
builder.pasteSteps(json, { x, y });      // returns the new ids
builder.undo(); builder.redo(); builder.canUndo; builder.canRedo;
builder.zoomIn(); builder.zoomOut(); builder.setZoom(1.5); builder.fitView(); builder.tidy();
builder.getIssues();                      // the problems found now
builder.reloadOptions();                  // fetch loadOptions again

const off = builder.on("change", ({ graph, change }) => {}); // also "select", "action" and "issues"; returns an unsubscribe
builder.destroy();
```

## Theming

The builder sets `data-ewf-theme` on its host and reads CSS variables from it, so page CSS can change any of them:

```css
editora-workflow,
#flow {
  --ewf-font: "Inter", system-ui, sans-serif;
  --ewf-mono: "JetBrains Mono", ui-monospace, monospace;
  --ewf-accent: #3e63dd;         /* selection, ports, the Activate button */
  --ewf-accent-text: #3451b2;
  --ewf-accent-contrast: #fff;
  --ewf-canvas: #f7f8fa;
}

#flow[data-ewf-theme="dark"] {
  --ewf-canvas: #0e0f12;
}
```

Other variables include `--ewf-bg`, `--ewf-text`, `--ewf-muted`, `--ewf-border`, `--ewf-panel`, `--ewf-edge`,
`--ewf-node-bg`, `--ewf-node-border`, `--ewf-taken`, `--ewf-not-taken` and `--ewf-run-panel-height`.

![The workflow editor in the dark theme](/img/workflow/editor-dark.png)

Under 900 px wide the palette folds into an **Add step** button on the canvas; under 640 px the settings panel opens
over the canvas.
