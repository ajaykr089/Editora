<h1 align="center">@editora/workflow</h1>

<p align="center">
  A workflow builder for any framework: a step palette, a canvas with branching lines you can pan and zoom, a settings
  panel for the selected step, and a run view that shows which path a run took and how long each step took. No
  dependencies, light and dark, keyboard access.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@editora/workflow"><img src="https://img.shields.io/npm/v/@editora/workflow.svg" alt="npm version"></a>
  <a href="https://github.com/ajaykr089/Editora/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@editora/workflow.svg" alt="license"></a>
  <a href="https://www.npmjs.com/package/@editora/workflow"><img src="https://img.shields.io/npm/types/@editora/workflow.svg" alt="TypeScript types included"></a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/workflow/docs/images/hero.png" alt="The workflow builder inside a sample publishing app. In front, a dark run view of Run #1284: the path the run took is drawn in green, the Accessibility check step is highlighted in amber with 3 issues, and below it a table of steps with times and timeline bars next to the three issues it found. Behind it, the light editor: a list of workflows and recent runs, a palette of steps, the Publish article flow on a dotted canvas, and the settings of the selected AI review step" width="880">
</p>

## Features

- **Build by clicking, dragging or dropping on a line.** Click a step in the palette to add it after the selected one
  (into its line, when it has one), drag it anywhere on the canvas, or drop it on a line to insert it there. Steps
  below move down to make room.
- **Branches and loops.** Lines route themselves at right angles, around the cards. A decision step gets Yes and No
  lines; a line back up is drawn as a loop. Lines take a label, a colour (neutral, success, danger) and a dashed style.
- **A settings panel for each step.** Step types describe their fields (select, text, number, switch, a group of
  switches, a value an earlier step produces, or your own control), their outputs and where they go next. Select
  options can come from your API.
- **Checks as you edit.** A missing trigger, steps nothing leads to, conditions without both answers, empty required
  fields and your own rules mark the step and say what is wrong; your server's findings show the same way.
- **An HTTP request step** ready to add, for calling an API from a workflow.
- **Several steps at once.** Shift-click or Shift-drag a box to select steps, then move, duplicate, delete, copy or
  cut them together. Copy and paste go through the system clipboard, so steps move between tabs and builders. A
  right-click menu (or Shift F10) has the same actions.
- **Turning steps off, retries and error lines.** A turned-off step stays in the workflow but runs pass over it. With
  `errorHandling`, each step sets its retries and what happens after the last one: stop, carry on, or follow its
  red **On error** line.
- **`{{ values }}` from earlier steps.** Typing `{{` in a text field lists what the steps before it make, and a name
  no earlier step makes is flagged.
- **A run view.** The same graph, with each step's status and time on its card, the path the run took drawn solid and
  the rest dashed, a waterfall of step timings, and the selected step's output, data and logs.
- **Canvas tools**: pan, zoom (Ctrl or ⌘ and the wheel, or the zoom bar), fit to screen, a minimap, notes, tidy layout,
  undo and redo.
- **Keyboard access.** Every step is a button; arrows move it, Alt and an arrow move between steps, Delete removes it,
  ⌘/Ctrl+D duplicates, ⌘/Ctrl+Z undoes, `/` searches the palette, and `?` lists every shortcut.
- **No dependencies, any framework.** A class, a `<editora-workflow>` element, and a React component. It renders in a
  shadow root, so its styles and yours stay apart; theme it with CSS variables.

## Try the demo

`demo/showcase` is the builder inside a small publishing app: four sample workflows, their recent runs, test runs that
play step by step, activation with version history, and edits kept in the browser. Run it with:

```bash
npm run showcase
```

and open http://localhost:5173/showcase/. Its sample data and the step simulator are in `demo/showcase/index.html`.

## Install

```bash
npm install @editora/workflow
```

## Use it

Give the builder a host with a height, the step types people can add, and a graph:

```html
<div id="flow" style="height: 640px"></div>
```

```js
import { WorkflowBuilder, editorialStepTypes } from '@editora/workflow';

const builder = new WorkflowBuilder(document.getElementById('flow'), {
  stepTypes: editorialStepTypes,
  header: { breadcrumb: [{ label: 'Workflows', href: '/workflows' }], title: 'Publish article' },
  value: {
    nodes: [
      { id: 'submitted', type: 'document-submitted', x: 148, y: 48 },
      { id: 'review', type: 'ai-review', x: 148, y: 160 },
      { id: 'publish', type: 'publish-cms', x: 148, y: 272 },
    ],
    edges: [
      { id: 'e1', from: 'submitted', to: 'review' },
      { id: 'e2', from: 'review', to: 'publish' },
    ],
  },
  onChange: (graph, change) => save(graph),
});
```

`editorialStepTypes` is a ready set for a publishing flow (document submitted, AI review, accessibility check,
condition, approval, publish, email and more). Bring your own types for anything else; see
[Step types](#step-types).

### As an element

Importing the package registers `<editora-workflow>`. Set the data as properties:

```html
<editora-workflow id="flow" theme="dark" style="height: 640px"></editora-workflow>

<script type="module">
  import { editorialStepTypes } from '@editora/workflow';

  const flow = document.getElementById('flow');
  flow.stepTypes = editorialStepTypes;
  flow.value = { nodes: [{ id: 'start', type: 'document-submitted', x: 148, y: 48 }], edges: [] };
  flow.addEventListener('change', (event) => console.log(event.detail.graph));
</script>
```

Attributes: `theme` (`light`, `dark`), `mode` (`edit`, `run`), `readonly`, `no-palette`, `no-inspector`,
`no-minimap`, `no-validation`, `error-handling`, `expressions`. Properties: `value`, `stepTypes`, `run`, `header`,
`labels`, `nodeSize`, `selected`, `issues`, `values`, `mode`, `theme`, `errorHandling` and `expressions` (these two
set their attribute), and `builder` (the `WorkflowBuilder` behind it). Events: `change`, `select`, `action` and
`issues`, with the same `detail` as the builder's events below. Giving `value` back the graph a `change` event reported keeps undo history, so a framework
can bind it both ways. The element fills the height you give it.

### In React

```jsx
import { useRef, useState } from 'react';
import { WorkflowBuilder } from '@editora/workflow/react';
import { editorialStepTypes } from '@editora/workflow';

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

The component takes every option below as a prop, plus `defaultValue` (uncontrolled), `className`, `style` and `id`.
Its ref is the `WorkflowBuilder`. It fills its parent's height, so give the parent one.

## The run view

Show a run with `mode: 'run'` and a `run`, keyed by step id:

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/workflow/docs/images/run.png" alt="The run view in the dark theme: a left-to-right flow where each card shows a status icon and a time (Document submitted 12 ms, AI review Score 72 2.31 s, Accessibility check 3 issues 0.64 s highlighted in amber, Any issues? Took path A), the No branch to a skipped Editor approval dashed, and below a table of steps with status, time and a timeline bar, next to the accessibility check's output: three issues" width="880">
</p>

```js
builder.setOptions({
  mode: 'run',
  run: {
    id: '482',
    label: 'Run #482',
    status: { label: 'Changes requested', tone: 'warning' },
    meta: 'Today 14:02 · 4.8 s · by Priya N.',
    steps: {
      submitted: { status: 'success', startedAt: 0, duration: 12, summary: 'Trigger' },
      review: { status: 'success', startedAt: 12, duration: 2310, summary: 'Score 72', statusLabel: 'Ran · score 72' },
      a11y: {
        status: 'warning',
        startedAt: 2322,
        duration: 640,
        summary: '3 issues',
        output: {
          action: 'Open in editor',
          items: [{ title: 'Image has no alt text', detail: 'img.hero · paragraph 2' }],
          note: '2 of 3 can be fixed automatically.',
        },
        logs: ['Checked 14 rules'],
      },
      approval: { status: 'skipped' },
    },
  },
});
```

A step's status is `success`, `warning`, `error`, `running`, `skipped` or `pending`; a step with no entry counts as
skipped. A line is drawn as taken when both of its ends ran. The view opens on the first step that needs attention.
**Edit workflow** sends the `edit` action (the element switches back to edit mode itself); **Test run**, **Re-run** and
**Run from this step** send `test-run`, `rerun` and `run-from`: run the workflow, then call `setRun()`.

## Run a workflow

`@editora/workflow/runner` runs the workflows the builder makes: on your server, in a worker or in the page. It has no
DOM and no dependencies (5 KB gzipped). Write one handler per step type; the runner follows the lines from the
trigger, fills in `{{ values }}`, retries, follows error lines, passes over turned-off steps, and returns a run the
run view shows as it is.

```js
import { runWorkflow } from '@editora/workflow/runner';

const result = await runWorkflow(workflow, {
  stepTypes: editorialStepTypes,
  values: { 'trigger.document.html': html, secrets: { cms: process.env.CMS_TOKEN } },
  steps: {
    'document-submitted': () => {},
    'ai-review': async ({ value }) => ({ values: { 'review.score': await score(value('trigger.document.html')) } }),
    condition: ({ value }) => ({ branch: value('review.score') < 80 }), // true: the Yes line
    'publish-cms': async ({ config, signal }) => {
      const res = await fetch(config.url, { method: 'POST', body: config.body, signal });
      if (!res.ok) throw new Error(`The CMS answered ${res.status}`); // retried, then onError decides
    },
  },
});

result.outcome; // 'succeeded' | 'failed' | 'waiting' | 'cancelled'
builder.setOptions({ mode: 'run', run: result.run });
```

A step that waits for someone, such as an approval, returns `{ wait: true }`: the run returns with outcome `waiting`
and a `state` that is plain JSON. Keep it, and finish the step when the answer comes with
`resumeWorkflow(workflow, state, stepId, { branch: 'Approved' }, options)`. `signal` cancels a run, and `onUpdate(run)`
reports each step as it starts and ends, for a live run view. Steps on different branches run at the same time
(`concurrency` limits how many); a step that two branches lead into runs once; `maxSteps` (default 500) stops a loop that never ends. See
[Running workflows](https://editora-ecosystem.netlify.app/docs/workflow/runner).

## Step types

```js
const stepTypes = [
  { type: 'form-submitted', label: 'Form submitted', group: 'Triggers', kind: 'trigger', icon: 'bolt', tone: 'amber',
    description: 'Trigger · on submit',
    outputs: [{ name: 'form.email', type: 'text' }] },
  { type: 'check-score', label: 'Score above?', group: 'Logic', kind: 'condition', icon: 'branch', tone: 'purple',
    fields: [{ kind: 'number', key: 'min', label: 'Minimum score', default: 80 }] },
  { type: 'send-mail', label: 'Send email', group: 'Actions', icon: 'mail', tone: 'green',
    fields: [
      { kind: 'reference', key: 'to', label: 'To', default: 'form.email' },
      { kind: 'select', key: 'template', label: 'Template', options: ['Welcome', 'Reminder'] },
      { kind: 'switches', label: 'Options', items: [{ key: 'track', label: 'Track opens', default: true }] },
    ] },
];
```

- `group` places it in the palette; `kind: 'condition'` draws the rounded decision card and labels its first two lines
  Yes and No.
- `icon` is a built-in name (`WORKFLOW_ICON_NAMES`) or `{ svg: '<path d="…"/>' }`, the inner markup of a 24×24 stroke
  icon. Only shapes are kept from it; still, never build it from text a user typed.
- `tone` is `amber`, `blue`, `purple`, `green`, `red` or `gray`.
- Field kinds: `select`, `text`, `textarea`, `number`, `switch`, `reference` (a value from an earlier step's
  `outputs`, shown as a chip), `switches` (a titled group) and `custom` (your own control, below). Values are stored in
  the step's `config`. Every field but `switches` takes `required`, `help` (a line under it) and `validate`.
- `hidden: true` keeps a type out of the palette and still draws steps that use it.

### Options from your server

A `select` can fetch its options, for example the channels of the workspace picked above it:

```js
{ kind: 'select', key: 'channel', label: 'Channel', required: true,
  dependsOn: ['workspace'],
  loadOptions: async ({ config }) => {
    const res = await fetch(`/api/slack/channels?workspace=${encodeURIComponent(config.workspace)}`);
    return (await res.json()).map((c) => ({ value: c.id, label: `#${c.name}` }));
  } }
```

It loads when the step is opened and keeps the answer for that step, and loads again when a setting named in
`dependsOn` changes. While it loads, the stored value stays shown; if it fails, the field offers **Try again**.
`options` given as well are listed first. `builder.reloadOptions()` forgets every answer after your data changed.

### Your own controls

`kind: 'custom'` puts any control in the settings panel: a code editor, a colour picker, a person picker.

```js
{ kind: 'custom', key: 'script', label: 'Script', default: '',
  render: ({ container, value, setValue, readOnly, labelId, describedById }) => {
    const editor = createCodeEditor(container, { value, readOnly });   // yours
    editor.textarea.setAttribute('aria-labelledby', labelId);
    editor.textarea.setAttribute('aria-describedby', describedById);
    editor.onChange((text) => setValue(text));                        // records undo, sends change
    return () => editor.destroy();                                    // called when the step closes
  } }
```

The container is inside the builder's shadow root, so page CSS does not reach it: use a custom element, inline styles,
or the builder's own `ewf-control` class for a plain input that matches.

### Checks

The builder checks the workflow as it is edited. A step with a problem gets a red (error) or amber (warning) marker,
the field says what is wrong under it, and the header shows a **Problems** button that lists them all and opens the
step on a click.

Built in: the workflow has a trigger; every step can be reached from one (warning); a condition has a line for each
answer (warning); `required` fields are filled; `number` fields keep to `min` and `max`. Add your own:

```js
{ type: 'publish', label: 'Publish', fields: [
    { kind: 'text', key: 'slug', label: 'Address', required: true, help: 'Lowercase words and dashes',
      validate: (value) => (/^[a-z0-9-]*$/.test(value ?? '') ? null : 'Use lowercase words and dashes') },
  ],
  // the whole step: one message, several, or { key, message } to show it under a field
  validate: ({ config, graph }) => (config.slug === 'home' ? { key: 'slug', message: 'That address is taken' } : null) }
```

`builder.getIssues()` returns them all as `{ nodeId?, key?, message, severity? }`, `onIssues` reports every change,
and the `activate` and `test-run` actions carry them as `issues`, so you can refuse to activate while there are errors:

```js
onAction: ({ action, issues }) => {
  if (action === 'activate' && issues.some((i) => i.severity !== 'warning')) return toast('Fix the problems first');
}
```

Your server's own findings go in `issues` and show the same way: `builder.setOptions({ issues: await check(graph) })`.
`validation: false` turns the built-in checks off and keeps yours.

### HTTP request

`httpRequestStepType` is a ready-made step that calls an API: method, URL (checked), headers (one `Name: value` per
line), body, timeout and whether a 4xx or 5xx answer fails the step, with `http.status`, `http.body` and
`http.headers` as outputs. Add it to your list: `stepTypes: [...myStepTypes, httpRequestStepType]`. Like every step,
it only describes the call; your server makes it when the workflow runs.

### Error handling

With `errorHandling: true` (on the builder or a step type), each step's settings end with **When this step fails**:
retries, seconds between tries, then stop, carry on or follow the error line. It is stored on the step as
`onError: { retries, retryDelay, then: 'stop' | 'continue' | 'branch' }`. Follow the error line, and the card grows a
red port: drag from it to make an `{ onError: true }` line. A step with `disabled: true` is turned off. [The runner](#run-a-workflow) does all of
this when the workflow runs.

### Values from earlier steps

Give a text field `expressions: true`, or the builder `expressions: true` for all of them. Typing `{{` then lists
the outputs of the steps before it. The built-in Send email, Request changes and HTTP request fields take values.
Add what your runner provides everywhere with `values`:

```js
createWorkflowBuilder(el, {
  stepTypes: editorialStepTypes,
  values: [{ name: 'workflow.id', description: 'This workflow' }, { name: 'secrets.*', description: 'Your server' }],
});
```

A name ending in `.*` accepts anything under it. When the workflow runs, `expressionNames(text)` lists the names a
text uses, and `text.replace(WORKFLOW_EXPRESSION, (_, name) => data[name])` fills them in.

## Options

| Option | Default | |
| --- | --- | --- |
| `value` | empty | `{ nodes, edges, notes? }` |
| `stepTypes` | `[]` | What the palette offers |
| `mode` | `'edit'` | `'edit'` or `'run'` |
| `run` | `null` | The run to show in run mode |
| `theme` | `'light'` | `'light'` or `'dark'` |
| `header` | shown | `{ breadcrumb, title, status, actions, logo }`, or `false` to leave the bar out |
| `palette`, `inspector`, `minimap` | `true` | Show or hide each part |
| `readOnly` | `false` | Nothing can be added, moved or removed |
| `snap` | `4` | Grid cards snap to when dragged, in px |
| `nodeSize` | `224 × 64` | Size of new cards |
| `selected` | none | Step selected at start |
| `labels` | English | Every word it shows, for translation |
| `validation` | `true` | Run the built-in checks and mark steps with problems |
| `issues` | `[]` | Problems you found yourself (your server's checks), shown with the builder's own |
| `errorHandling` | `false` | Give each step a **When this step fails** section |
| `expressions` | `false` | Offer `{{ values }}` in every text field |
| `values` | `[]` | `{ name, type?, description? }` your runner provides to every step; `secrets.*` accepts anything under it |
| `nonce` | none | For the fallback `<style>` under a strict CSP |
| `onChange(graph, change)` | | After each edit; `change.kind` is `add`, `remove`, `move`, `connect`, `disconnect`, `update`, `layout`, `undo`, `redo` |
| `onSelect(id)` | | When the selection changes (the `select` event also gives every selected id in `ids`) |
| `onAction({ action, nodeId, issues })` | | Header and panel buttons: `versions`, `test-run`, `activate`, `test-step`, `rerun`, `run-from`, `edit`, `output-action`, `breadcrumb`; `issues` comes with `activate` and `test-run` |
| `onIssues(issues)` | | When the problems change, and once at the start |

## Methods

```js
builder.getValue();                       // a copy of the graph
builder.setValue(graph);                  // replace it (no change event, clears undo)
builder.setOptions({ theme: 'dark' });    // any options
builder.setMode('run'); builder.setRun(run); builder.setTheme('dark'); builder.setStepTypes(types);

builder.addStep('send-email', { after: 'review' }); // or { x, y }; returns the new id
builder.removeStep('review');             // joins the line around it
builder.connect('changes', 'submitted', { label: 'Resubmit', dashed: true });
builder.disconnect(edgeId);
builder.select('review'); builder.getSelection();
builder.selectSteps(['review', 'publish']); builder.getSelectedSteps();
builder.removeSteps(ids); builder.setStepsDisabled(ids, true);
const json = builder.copySteps();         // the selected steps as clipboard JSON, or pass ids
builder.pasteSteps(json, { x, y });      // returns the new ids
builder.undo(); builder.redo(); builder.canUndo; builder.canRedo;
builder.zoomIn(); builder.zoomOut(); builder.setZoom(1.5); builder.fitView(); builder.tidy();
builder.getIssues();                      // the problems found now
builder.reloadOptions();                  // fetch loadOptions again

const off = builder.on('change', ({ graph, change }) => {}); // also 'select', 'action' and 'issues'; returns an unsubscribe
builder.destroy();
```

## Theming

The builder sets `data-ewf-theme` on its host and reads CSS variables from it, so page CSS can change any of them:

```css
editora-workflow,
#flow {
  --ewf-font: 'Inter', system-ui, sans-serif;
  --ewf-mono: 'JetBrains Mono', ui-monospace, monospace;
  --ewf-accent: #3e63dd;         /* selection, ports, the Activate button */
  --ewf-accent-text: #3451b2;
  --ewf-accent-contrast: #fff;
  --ewf-canvas: #f7f8fa;
}

#flow[data-ewf-theme='dark'] {
  --ewf-canvas: #0e0f12;
}
```

Other variables include `--ewf-bg`, `--ewf-text`, `--ewf-muted`, `--ewf-border`, `--ewf-panel`, `--ewf-edge`,
`--ewf-node-bg`, `--ewf-node-border`, `--ewf-taken`, `--ewf-not-taken` and `--ewf-run-panel-height`.

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/workflow/docs/images/editor-dark.png" alt="The same editor in the dark theme" width="640">
</p>

Under 900 px wide the palette folds into an **Add step** button on the canvas; under 640 px the settings panel opens
over the canvas.

## License

MIT
