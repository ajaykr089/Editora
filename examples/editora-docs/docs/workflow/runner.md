---
title: Running workflows
sidebar_label: Runner
sidebar_position: 6
description: "Run the workflows @editora/workflow builds with @editora/workflow/runner: one handler per step type, values filled in, retries and error lines, turned-off steps, loops, waiting for approval, and a run the run view can show. No DOM, no dependencies."
keywords: [editora, workflow runner, workflow engine, run workflow, approval workflow, retries, node.js workflow]
---

# Running workflows

The builder stores what a workflow does. `@editora/workflow/runner` runs it: you write one handler per step type, and
the runner walks the lines from the trigger, fills in `{{ values }}`, retries failing steps, follows error lines,
passes over turned-off steps and returns a run the [run view](./run-view.md) can show.

It has no DOM and no dependencies (5 KB gzipped), so it runs on your server, in a worker or in the browser. The
builder is not loaded with it.

```js
import { runWorkflow } from "@editora/workflow/runner";
import { editorialStepTypes } from "@editora/workflow"; // only for the step types' kinds, see below

const result = await runWorkflow(workflow, {
  stepTypes: editorialStepTypes,
  values: { "trigger.document.html": html, "trigger.author": author, secrets: { cms: process.env.CMS_TOKEN } },
  steps: {
    "document-submitted": () => {},
    "ai-review": async ({ value }) => {
      const review = await reviewText(value("trigger.document.html"));
      return { values: { "review.score": review.score }, summary: `Score ${review.score}` };
    },
    condition: ({ config, value }) => ({ branch: value("review.score") < Number(config.threshold ?? 80) }),
    "publish-cms": async ({ config, signal }) => {
      const res = await fetch(config.url, { method: "POST", body: config.body, signal });
      if (!res.ok) throw new Error(`The CMS answered ${res.status}`);
      return { values: { "cms.url": (await res.json()).url } };
    },
    "send-email": ({ config }) => sendMail(config.to, config.subject, config.body),
  },
});

result.outcome; // "succeeded", "failed", "waiting" or "cancelled"
builder.setOptions({ mode: "run", run: result.run });
```

To show a run in the builder on a page that runs on your server, send `result.run` to the page as JSON.

Importing the step types from `@editora/workflow` works on a server too (the element is only defined where there is a
DOM), but it loads the builder's code with them. The runner needs nothing but each step type's `type` and `kind`, so
you can also pass a short list of your own: `[{ type: "document-submitted", kind: "trigger" }, { type: "condition", kind: "condition" }]`.

## Step handlers

A handler gets the step and returns what it made. Throw, or return a rejected promise, when the step fails.

| It gets | |
| --- | --- |
| `config` | The step's settings, with every `{{ name }}` filled in |
| `value(name)` | One value by name: `value("review.score")`, `value("secrets.cms")` |
| `values` | Every value so far: yours, then what earlier steps returned |
| `node` | A copy of the step |
| `attempt` | 1, then 2 on the first retry, and so on |
| `signal` | Aborted when the run is cancelled: pass it to `fetch` |
| `log(message)` | Adds a line to the step's logs |
| `sleep(ms)` | Waits, unless the run is cancelled first |

| It returns | |
| --- | --- |
| `values` | Values later steps use, by the names in the step type's `outputs`: `{ "review.score": 72 }` |
| `branch` | Which lines to follow: `true` or `false` for a condition's Yes or No line, or the label of a line (or several) |
| `status` | `"warning"` shows the step as needing attention |
| `summary`, `statusLabel` | Text for the card and the Status column |
| `output` | What the Output tab shows. Its `data` is `values` when left out |
| `wait` | Pause the run here, see [Waiting](#waiting-for-approval) |

Returning nothing means the step ran and made no values. A step type with no handler fails, except the trigger the
run starts at.

## How a run goes

- It starts at the trigger: the step whose step type has `kind: "trigger"`. Pass `start` when several triggers could
  start the workflow, or without `stepTypes`, when the first step is not clear.
- After a step, its lines are followed: all of them, or the ones its `branch` names. A condition must answer
  `branch`; its Yes line is the line labelled Yes (or the first line, if the labels were renamed).
- Steps on different branches run at the same time, and each branch runs in order. `concurrency` limits how many
  steps run at once; `concurrency: 1` runs one at a time.
- A step that two branches lead into runs once, after every line into it has either been taken or ruled out.
- When a step stops the run, steps already running on other branches finish, and no new one starts.
- A line back to an earlier step is a loop: the steps after it run again. `maxSteps` (default 500) stops a workflow
  that would loop forever. A line back into the trigger is never followed: a new submission starts a new run.
- A turned-off step (`disabled: true`) is passed over: its handler is not called and its lines are followed. A
  turned-off condition has no answer, so the path stops there.

`{{ name }}` is filled from your `values` and what earlier steps returned. A name is looked up as it is first
(`review.score`), then into nested objects, so `{{ secrets.cms }}` reads `values.secrets.cms`. A setting that is only
`{{ name }}` keeps the value's type, so a number stays a number. A name with no value becomes empty text and a line in
the step's logs.

## When a step fails

The step's `onError` decides, as set in the builder's [When this step fails](./editing.md#when-a-step-fails):

- `retries` and `retryDelay` (seconds): the handler is called again, and each failed try is logged.
- `then: "stop"` (the default): the run ends with outcome `failed`, and `error` says which step and why.
- `then: "continue"`: the step shows as failed and the run carries on along its ordinary lines.
- `then: "branch"`: the run follows the step's error line instead.

A `branch` that names no line, and a condition with no answer, fail the step at once: retrying would not help.

## Waiting for approval

A step that takes hours, such as an approval, returns `wait: true`. The run carries on with any other branch, then
returns with outcome `waiting`, the waiting step ids in `waiting`, and a `state` that is plain JSON. Keep it, and when
the answer comes, finish the step:

```js
import { resumeWorkflow, runWorkflow } from "@editora/workflow/runner";

const steps = {
  // …
  "wait-approval": async ({ config, node, runId }) => {
    await askForApproval(config.approver, { runId, step: node.id });
    return { wait: true, summary: `Asked ${config.approver}` };
  },
};

const first = await runWorkflow(workflow, { steps, stepTypes });
await db.runs.save(first.state.runId, first.state); // outcome "waiting"

// Later, when the approver answers:
const state = await db.runs.load(runId);
const done = await resumeWorkflow(workflow, state, "approval", { branch: "Approved", values: { "approval.by": "Priya" } }, { steps, stepTypes });
```

Resume with the same workflow the run started with.

## Cancelling and watching a run

Pass an `AbortSignal` as `signal` to cancel. Every step running gets it too, and the run ends with outcome `cancelled`.

`onUpdate(run)` is called as each step starts and ends. In a page, pass it to the builder to watch the run as it goes:

```js
await runWorkflow(workflow, { steps, stepTypes, onUpdate: (run) => builder.setOptions({ mode: "run", run }) });
```

## Options and result

| Option | |
| --- | --- |
| `steps` | One handler per step type, by `type` |
| `values` | Values every step can use |
| `stepTypes` | The builder's step types, for which steps are triggers and conditions |
| `start` | The step to start at |
| `signal` | Cancels the run |
| `onUpdate(run)` | The run so far, as each step starts and ends |
| `concurrency` | How many steps may run at the same time. Default: no limit |
| `maxSteps` | Stops a loop that never ends. Default 500 |
| `runId`, `label` | The run's id, and the text after the workflow title ("Run #12") |
| `labels` | The runner's text: Yes and No line labels, run statuses, log lines |
| `now`, `sleep` | The clock and the wait between retries, for tests |

| Result | |
| --- | --- |
| `outcome` | `succeeded`, `failed`, `waiting` or `cancelled` |
| `run` | A `WorkflowRun` for the run view: each step's status, time, summary, output and logs |
| `values` | Every value at the end |
| `error` | `{ nodeId, message }` when the run failed or was cancelled |
| `waiting` | Ids of steps that returned `wait` |
| `state` | Plain JSON, for `resumeWorkflow` |

`fillExpressions(value, lookup)` and `lookupValue(values, name)` fill and read values the same way, if you run steps
yourself.
