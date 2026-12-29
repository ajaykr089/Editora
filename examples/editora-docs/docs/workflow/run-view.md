---
title: Workflow run view
sidebar_label: Run view
sidebar_position: 5
description: "Show how a workflow run went with @editora/workflow: each step's status and time, the path it took, a timing waterfall, output and logs."
keywords: [editora, workflow builder, workflow run, execution view, run history, step logs, timing waterfall]
---

# Run view

Show a run with `mode: "run"` and a `run`, keyed by step id. The same graph is drawn with each step's status and time
on its card, the path the run took solid and the rest dashed, a waterfall of step timings, and the selected step's
output, data and logs.

![The run view in the dark theme: each card shows a status icon and a time, the accessibility check is highlighted in amber with 3 issues, the skipped branch is dashed, and below a table of steps with timeline bars next to the step's output](/img/workflow/run.png)

```js
builder.setOptions({
  mode: "run",
  run: {
    id: "482",
    label: "Run #482",
    status: { label: "Changes requested", tone: "warning" },
    meta: "Today 14:02 · 4.8 s · by Priya N.",
    steps: {
      submitted: { status: "success", startedAt: 0, duration: 12, summary: "Trigger" },
      review: { status: "success", startedAt: 12, duration: 2310, summary: "Score 72", statusLabel: "Ran · score 72" },
      a11y: {
        status: "warning",
        startedAt: 2322,
        duration: 640,
        summary: "3 issues",
        output: {
          action: "Open in editor",
          items: [{ title: "Image has no alt text", detail: "img.hero · paragraph 2" }],
          note: "2 of 3 can be fixed automatically.",
        },
        logs: ["Checked 14 rules"],
      },
      approval: { status: "skipped" },
    },
  },
});
```

- A step's status is `success`, `warning`, `error`, `running`, `skipped` or `pending`. A step with no entry counts as
  skipped.
- A line is drawn as taken when both of its ends ran. A line back to a step that started earlier (a loop) counts as
  not taken.
- The view opens on the first step that needs attention.

## Buttons

| Button | Action |
| --- | --- |
| **Edit workflow** | `edit` (the element switches back to edit mode itself) |
| **Test run** | `test-run` |
| **Re-run** | `rerun` |
| **Run from this step** | `run-from`, with `nodeId` |
| The output's action, such as **Open in editor** | `output-action`, with `nodeId` |

Run the workflow on your server, then call `builder.setRun(run)` with the result. To show a run as it goes, call
`setRun` again as each step finishes, with the steps still to come as `pending` and the current one as `running`.

Without more, a line counts as taken when both of its ends ran. When two ways meet again in one step, say which one it was
with `edges`: `{ "e2": "taken", "e3": "dead" }`, by the `id` of the line. A run from `runWorkflow` has it.
