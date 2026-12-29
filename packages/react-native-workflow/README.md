# @editora/react-native-workflow

A workflow builder for React Native and Expo: a canvas with steps and lines that people move, connect and change with a finger. It reads and writes the same workflows as the builder for the web, [`@editora/workflow`](https://github.com/ajaykr089/Editora/tree/main/packages/workflow).

- **Canvas**: pan, pinch and fling; hold a step to move it; pull a line from its dot to another step
- **Add steps** from a list with a search, after a step, into a line, or where you let go of a line
- **Settings** of a step: texts, numbers, choices that your server gives, switches, `{{ values }}` of earlier steps, and your own components
- **Runs**: the way a run took, with the status, time, output and logs of each step, live while it goes on
- **Run on the phone**, wait for an answer, and go on after the app was closed
- **Groups**: a frame with a title around steps, or one card in their place
- **Pictures** of a workflow, as SVG or PNG, to print, mail or save
- **Tablets**: the list of steps and the settings beside the canvas; mouse wheel, trackpad and Apple Pencil
- **Conditions** with Yes and No, **lines for errors**, dashed and colored lines with text, straight or round, **notes**
- Select several with taps or a frame; copy, paste, duplicate, turn off, delete, **undo and redo**, tidy up, a small picture of all of it
- **Problems** are marked on the steps and listed: no trigger, not connected, a missing answer or setting
- Native views, no WebView. A finger moves the canvas without waiting for JavaScript, and only what is near is drawn, also with 2,000 steps
- Screen readers go from step to step along the lines, connect and move them
- Dark mode, right-to-left layouts, large text, your own colors, words and steps
- No other dependencies and no native code: works in Expo Go

## Install

```sh
npm install @editora/react-native-workflow
```

For the icons of the web builder, also `npx expo install react-native-svg`. Without them a step shows its first letter, or an icon you draw.

## An editor

```tsx
import { useState } from 'react';
import { WorkflowEditor, type WorkflowGraph, type WorkflowStepType } from '@editora/react-native-workflow';
import { renderWorkflowIcon } from '@editora/react-native-workflow/svg';

// Outside of the component: the same list in every render.
const STEPS: WorkflowStepType[] = [
  { type: 'sent', label: 'Form sent', kind: 'trigger', icon: 'bolt', tone: 'amber', group: 'Triggers' },
  { type: 'mail', label: 'Send mail', description: 'To one person', icon: 'mail', tone: 'blue', group: 'Actions' },
  { type: 'if', label: 'If', kind: 'condition', icon: 'branch', tone: 'purple', group: 'Flow' },
];

export function Screen() {
  const [workflow, setWorkflow] = useState<WorkflowGraph>({ nodes: [], edges: [] });
  return <WorkflowEditor value={workflow} onChange={setWorkflow} stepTypes={STEPS} renderIcon={renderWorkflowIcon} />;
}
```

It fills the view around it. Below the home bar of a phone it needs `insets={useSafeAreaInsets()}`, from `react-native-safe-area-context`. Leave out `value` and give `defaultValue` when the editor may keep the workflow itself.

## Settings of a step

Name the settings in `fields` of a step type, as for the web. The editor shows them in a sheet when a selected step is tapped again, or with its Settings button. New steps start with the defaults, and what is chosen is kept in `config` of the step.

```tsx
import { Pressable, Text } from 'react-native';
import { WorkflowEditor, type WorkflowFieldProps, type WorkflowStepType } from '@editora/react-native-workflow';

function Stars({ value = 0, setValue, readOnly, label, theme }: WorkflowFieldProps) {
  return (
    <Pressable disabled={readOnly} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={() => setValue((value % 5) + 1)}>
      <Text style={{ fontSize: 28, color: theme.accent }}>{'★'.repeat(value) || '☆'}</Text>
    </Pressable>
  );
}

const STEPS: WorkflowStepType[] = [
  { type: 'sent', label: 'Form sent', kind: 'trigger', outputs: [{ name: 'form.name', type: 'text' }, { name: 'form.mail', type: 'text' }] },
  {
    type: 'mail',
    label: 'Send mail',
    fields: [
      { kind: 'reference', key: 'to', label: 'To', required: true },
      { kind: 'text', key: 'subject', label: 'Subject', expressions: true, validate: (value) => (String(value ?? '').length > 80 ? 'Too long for a phone' : null) },
      { kind: 'select', key: 'team', label: 'Team', options: ['News', 'Sport'] },
      { kind: 'select', key: 'from', label: 'From', dependsOn: ['team'], loadOptions: async ({ config }) => (await fetch(`https://api.example.com/people?team=${config.team}`)).json() },
      { kind: 'custom', key: 'weight', label: 'Importance', component: Stars },
    ],
  },
];
export const Screen = () => <WorkflowEditor stepTypes={STEPS} errorHandling values={[{ name: 'secrets.*', description: 'Your secrets' }]} />;
```

| `kind` | |
| --- | --- |
| `text`, `textarea` | `placeholder`, `default`, `expressions` |
| `number` | `min`, `max`, `step`, `default`. With buttons for less and more; a comma is read too |
| `switch`, `switches` | One, or several under a heading: `items: [{ key, label, default }]` |
| `select` | `options`: texts or `{ value, label }`. More than 8 can be searched |
| `reference` | One value that an earlier step gives |
| `custom` | `component`: your own, with the props `value`, `setValue`, `config`, `node`, `graph`, `readOnly`, `label`, `problem`, `help`, `theme` |

All but `switches` take `label`, `help`, `required` and `validate(value, { node, config, graph })`, which gives a message when something is wrong. `validate` of a step type looks at the whole step, and can name the setting: `{ key, message }`. Problems are shown under their setting while people write.

**Values.** `{{ form.name }}` in a text stands for something an earlier step gives (its `outputs`) or your `values`; a name that ends in `.*` allows all below it. Fields with `expressions: true`, or all of them with `expressions` on the editor, list the names while `{{` is written, and have a button to insert one. A name that no earlier step gives is a problem.

**Choices from your server.** `loadOptions` is called when the settings are opened, and again when a setting in `dependsOn` has changed. Answers are kept until `reloadOptions()`. Until they come, and when they do not, what was chosen stays; there is a button to try again.

**When a step fails.** With `errorHandling`, on the editor or on a step type, people choose how often to try again, how long to wait, and whether to stop, carry on or follow the line for errors. It is kept in `onError` of the step.

**Your own look.** `renderField(props)` on the editor draws any setting in your way, with the same props as a `component`, for instance a date picker for all fields named `date`; give `undefined` for the others. With `onOpenStep(step)`, the sheet does not open, and you show a form of your own. `WorkflowSettings` is the form without the sheet, for a screen or a side of a tablet:

```tsx
import { View } from 'react-native';
import { useWorkflow, WorkflowCanvas, WorkflowSettings, type WorkflowStepType } from '@editora/react-native-workflow';

export function SideBySide({ steps }: { steps: WorkflowStepType[] }) {
  const workflow = useWorkflow({ stepTypes: steps });
  const chosen = workflow.selection?.kind === 'step' ? workflow.selection.ids[0] : undefined;
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <WorkflowCanvas {...workflow.canvasProps} style={{ flex: 1 }} />
      {chosen ? <View style={{ width: 320 }}><WorkflowSettings key={chosen} workflow={workflow} step={chosen} /></View> : null}
    </View>
  );
}
```

## Runs

`WorkflowRunView` shows how a run went: the way it took in green, and on each step a sign, the result and the time. Tap a step twice, or use Details, for its output, data and logs; Steps lists all of them in the order they ran. It takes the `run` that the run view of the web builder takes, for instance from your server:

```tsx
import { WorkflowRunView, type WorkflowGraph, type WorkflowRun } from '@editora/react-native-workflow';

const run: WorkflowRun = {
  id: '482',
  label: 'Run 482',
  status: { label: 'Changes requested', tone: 'warning' },
  steps: {
    sent: { status: 'success', startedAt: 0, duration: 12 },
    check: { status: 'warning', startedAt: 12, duration: 640, summary: '3 issues', output: { items: [{ title: 'Image has no text', detail: 'Paragraph 2' }] }, logs: ['Checked 14 rules'] },
  },
};
export const Result = ({ graph }: { graph: WorkflowGraph }) => <WorkflowRunView graph={graph} run={run} />;
```

A step is `success`, `warning`, `error`, `running`, `skipped` or `pending`; one that is not in `steps` was skipped. The runner also fills in `edges`, which says for each line whether the run went along it; without it, a line counts as taken when both of its ends ran. Give it a new `run` whenever there is news: only the steps that changed are drawn again, at most ten times a second and less often under a finger, and the canvas follows the step that runs until a finger moves it.

| Prop | |
| --- | --- |
| `graph`, `run`, `stepTypes` | `run` can be `null`: not run yet |
| `waiting`, `onResume(step, { branch })` | Steps that wait for an answer. Their buttons are the names of the lines that leave them |
| `onRerun`, `onRunFrom(step)`, `onCancel`, `onEdit` | Each has a button when you give it |
| `renderStep({ node, step, run, isWaiting, resume, theme })` | More about a step, or a form of your own for one that waits |
| `onOutputAction(step)` | The button named by `output.action` |
| `runs`, `onShowRun(id)`, `onRemoveRun(id)` | Other runs to choose from |
| `isRunning`, `error` | Left out, it runs while one of its steps does. `error` tells why it did not run at all |
| `renderIcon`, `renderNode`, `renderCurve`, `theme`, `labels`, `insets`, `minimap`, `nodeSize`, `minZoom`, `maxZoom`, `onViewportChange`, `style`, `testID` | As for the editor |

`WorkflowCanvas` takes `run` and `waiting` too, for the picture alone.

### Run on the phone

The runner is part of `@editora/workflow`; this package keeps its runs and shows them:

```sh
npm install @editora/workflow
npx expo install @react-native-async-storage/async-storage
```

```tsx
import { useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as runner from '@editora/workflow/runner';
import { createWorkflowRuns, useWorkflowRuns, WorkflowEditor, WorkflowRunView, type WorkflowGraph, type WorkflowStepType } from '@editora/react-native-workflow';

const STEPS: WorkflowStepType[] = [
  { type: 'sent', label: 'Form sent', kind: 'trigger' },
  { type: 'ask', label: 'Ask an editor' },
  { type: 'mail', label: 'Send mail', fields: [{ kind: 'text', key: 'subject', label: 'Subject', expressions: true }] },
];
// Once, outside of your components: a run goes on when its screen is closed.
const runs = createWorkflowRuns({
  runner,
  stepTypes: STEPS,
  storage: AsyncStorage,
  values: async () => ({ secrets: { token: 'from a safe place' } }),
  steps: {
    sent: () => ({ values: { 'form.name': 'Ana' } }),
    // Stops here, for days if need be, until somebody answers.
    ask: () => ({ wait: true }),
    mail: async ({ config, value, signal, log }) => {
      const answer = await fetch('https://api.example.com/mail', { method: 'POST', signal, headers: { authorization: `Bearer ${value('secrets.token')}` }, body: JSON.stringify(config) });
      log(`The server said ${answer.status}`);
      if (!answer.ok) throw new Error('The mail was not sent');
      return { summary: 'Sent' };
    },
  },
});

export function Screen() {
  const [workflow, setWorkflow] = useState<WorkflowGraph>({ nodes: [], edges: [] });
  const [isRun, setRun] = useState(false);
  const { start, viewProps } = useWorkflowRuns(runs, { graph: workflow });
  if (isRun) return <WorkflowRunView {...viewProps} stepTypes={STEPS} onEdit={() => setRun(false)} />;
  return <WorkflowEditor value={workflow} onChange={setWorkflow} stepTypes={STEPS} onRun={() => { start(workflow); setRun(true); }} />;
}
```

A handler gets the settings with their `{{ values }}` filled in, and gives `values` for later steps, a `branch` for a condition, a `summary`, an `output`, or `wait`. Retries and lines for errors work as people set them. [Running workflows](https://docs.editorakit.dev/docs/workflow/runner) has all about it.

| | |
| --- | --- |
| `start(graph, { label, from, after, values })` | Gives the id at once. `from` is the step to start at, needed when there are several triggers; `after` is an earlier run whose values it uses. *Run again* takes the same `label` and `values` |
| `resume(id, step, result)`, `cancel(id)`, `remove(id)` | |
| `get()`, `subscribe(listener)`, `flush()` | For use without React |
| `useWorkflowRuns(runs, { graph })` | `runs`, `current`, `isReady`, `start`, `show(id)`, and the `viewProps` |
| Options | `keep` (10 runs, besides those that go on or wait), `storageKey`, `concurrency`, `maxSteps`, `labels`, `onEnd(run)`, `onError(error)` of the storage |

- **After the app was closed**, a run that waits is there again and goes on with the workflow as it was when it started. A run that was in the middle of a step is `interrupted`: nobody can know whether that mail was sent, so a person chooses to run again from a step.
- **In the background** a phone stops apps after a short time. A run then stands still and goes on when the app is back; for work that must be done meanwhile, run the workflow on a server.
- **What is stored**: the workflow, and the results, values and logs of its steps, as plain text. The `values` of the options are not, and are asked for again; those you give to `start` are. A handler that puts a secret into its values, output or logs does store it.
- **Undo of the editor** goes when the editor does, as in the example above. To keep it, leave the editor on the screen in a view with `display: 'none'` while the run shows.
- **Cancelling** aborts `signal`. A handler that does not listen to it ends first.

## Groups

Select several steps and press Group: they get a frame with a title. Its button folds the group into one card, where the lines end that lead in and out; during a run, that card shows how it goes inside. The steps are moved by the title of their group, and a step added between two of them is in it too.

A group is a note with `steps`, and `folded: true` when it is one card:

```ts
import type { WorkflowNote } from '@editora/react-native-workflow';

export const checks: WorkflowNote = { id: 'g1', text: 'Checks', tone: 'purple', steps: ['spelling', 'links'], x: 0, y: 0 };
```

Its place follows from its steps. A step is in one group, and groups are not in each other. The builder for the web keeps groups and shows them as a note with their title. Where nothing can be changed, as in a run, folding is only for whoever looks.

**A workflow in a workflow.** Folding hides steps of the same workflow. For one that several workflows use, make a step type whose handler runs it:

```ts
import { runWorkflow } from '@editora/workflow/runner';
import type { WorkflowStepHandler } from '@editora/workflow/runner';

const load = async (id: unknown) => (await fetch(`https://api.example.com/workflows/${id}`)).json();
const steps: Record<string, WorkflowStepHandler> = {
  workflow: async ({ config, values, signal }) => {
    const { outcome, values: found, error } = await runWorkflow(await load(config.workflow), { steps, values: { ...values }, signal });
    if (outcome !== 'succeeded') throw new Error(error?.message ?? 'It did not end');
    return { values: { 'check.score': found.score } };
  },
};
```

A step in there cannot wait for an answer, as only the run outside is kept.

## Round lines

```tsx
import { WorkflowEditor } from '@editora/react-native-workflow';
import { renderWorkflowCurve } from '@editora/react-native-workflow/svg';

export const Screen = () => <WorkflowEditor renderCurve={renderWorkflowCurve} />;
```

The canvas and the run view take it too. It needs `react-native-svg`.

## A picture of it

`workflowToSvg(graph, options)` gives the text of an SVG file, for a print, a mail or a document. It needs no screen. `WorkflowPicture` shows the same, and makes a PNG of it:

```tsx
import { useRef } from 'react';
import { Button, View } from 'react-native';
import type { WorkflowGraph } from '@editora/react-native-workflow';
import { WorkflowPicture, type WorkflowPictureRef } from '@editora/react-native-workflow/svg';

export function Share({ graph, save }: { graph: WorkflowGraph; save: (base64: string) => void }) {
  const picture = useRef<WorkflowPictureRef>(null);
  return (
    <View>
      <WorkflowPicture ref={picture} graph={graph} width={320} accessibilityLabel="My workflow" />
      <Button title="Save" onPress={async () => save(await picture.current!.toPng(2000))} />
    </View>
  );
}
```

| Option | |
| --- | --- |
| `stepTypes`, `errorHandling`, `nodeSize`, `labels`, `theme` | As for the canvas. `theme` is light unless you say otherwise |
| `steps` | Only these, by their ids |
| `curves` | Round lines |
| `run`, `waiting` | How a run went |
| `padding`, `background`, `isRTL` | 24, the color of the canvas (`null` for none), and `false` |

`toPng(width)` gives Base64, at most 12 million pixels. Steps that you draw yourself with `renderNode` look like the usual ones in it, and an icon of your own is left out when it has more than plain shapes. Long texts are cut a little early, as nothing measures them.

## Tablets, mouse and pencil

From 960 points of width the editor has the list of steps and the settings beside the canvas. `sides` turns that on or off for good. With `onOpenStep`, the settings are yours, and that side is not there.

A wheel or a trackpad moves the canvas; on Android up and down only. An Apple Pencil on an iPad moves a step with the first pull. `quickDrag` does the same for a finger or a mouse; the canvas is then moved from an empty place.

## What a finger does

| | |
| --- | --- |
| Drag | Moves the canvas, also when it starts on a step |
| Two fingers | Zoom |
| Tap | Selects a step, a line or a note; a second tap opens it |
| Hold, then drag | Moves a step or note. One that is selected moves at once |
| Drag from the dot of a step | Draws a line. On empty canvas, it asks for a new step |
| Tap the plus of a selected line | Adds a step there |
| Drag the title of a selected group | Moves all of its steps |
| Tap the round button of a group | Folds or opens it |
| While selecting | Taps add and take away, a drag on empty canvas draws a frame |

Near the edge of the screen the canvas scrolls along. In a page that scrolls or a sheet, a drag on the canvas moves the canvas and not the page: leave room beside it to scroll the page.

## Your own toolbar

`useWorkflow` has all that the editor can do, for a screen of your own around the canvas:

```tsx
import { Button, View } from 'react-native';
import { useWorkflow, WorkflowCanvas, type WorkflowGraph, type WorkflowStepType } from '@editora/react-native-workflow';

export function Builder({ start, steps, save }: { start: WorkflowGraph; steps: WorkflowStepType[]; save: (graph: WorkflowGraph) => void }) {
  const workflow = useWorkflow({ defaultValue: start, stepTypes: steps, onChange: save });
  return (
    <View style={{ flex: 1 }}>
      <WorkflowCanvas {...workflow.canvasProps} minimap />
      <Button title="Undo" disabled={!workflow.canUndo} onPress={workflow.undo} />
      <Button title="Send mail" onPress={() => workflow.addStep('mail')} />
    </View>
  );
}
```

| | |
| --- | --- |
| `graph`, `selection`, `issues` | What there is, what is selected (`{ kind: 'step' \| 'line' \| 'note', ids }` or `null`), and the problems |
| `addStep(type, place)` | After the selected step or into the selected line; `place` is `{ after }`, `{ line }`, `{ at }` or `{ from, at }`. Gives the new id, or `null` when it may not be there |
| `addNote`, `connect`, `remove`, `duplicate`, `setDisabled`, `tidy` | Those that take steps use the selected ones when you name none |
| `group(title, steps)`, `leaveGroup(steps)`, `setFolded(id, isFolded)`, `groupOf(step)` | Groups. To take one away and keep its steps, `remove` its note |
| `updateStep`, `updateLine`, `updateNote` | Changes in quick succession, such as typing, are one step of undo |
| `setConfig(id, key, value)`, `setErrorHandling(id, change)` | One setting of a step, and what happens when it fails |
| `valuesFor(id)`, `optionsFor(id, key)`, `loadOptions(id, key)`, `reloadOptions()` | What `{{ }}` can stand for in a step, and the choices of a `select`: for a form of your own |
| `copy()`, `paste(text)` | Within the app without more; `copy` also gives a text for the clipboard of the phone, which the web builder reads too |
| `undo`, `redo`, `canUndo`, `canRedo`, `canPaste` | |
| `select`, `selectAll`, `isSelecting`, `setSelecting` | |
| `canvas`, `canvasProps` | The ref of the canvas, and the props for it |

The ref of `WorkflowEditor` has the same. `WorkflowPalette` is the list of steps by itself: `stepTypes`, `onPick`, `filter`, `renderIcon`, `theme`, `labels`.

## Only the canvas

`WorkflowCanvas` shows a workflow, and changes it when there is an `onChange`:

```tsx
import { WorkflowCanvas, type WorkflowGraph } from '@editora/react-native-workflow';

export const Preview = ({ graph }: { graph: WorkflowGraph }) => <WorkflowCanvas graph={graph} style={{ height: 320 }} />;
```

| Prop | |
| --- | --- |
| `graph`, `onChange` | `onChange(graph, change)` once for each finished gesture. `change.kind` is `add`, `remove`, `move`, `connect`, `disconnect`, `update`, `layout`, `undo` or `redo`. Not taking it over puts everything back |
| `stepTypes`, `errorHandling`, `canConnect` | What steps are, whether each can have a line for errors, and which may be connected |
| `selection`, `onSelect`, `isSelecting`, `onOpen` | |
| `onAddToLine`, `onDropLine` | The plus on the selected line, and a line that ends on empty canvas |
| `run`, `waiting` | Shows a run in place of the settings; nothing can be changed then |
| `issues`, `minimap`, `readOnly`, `snap`, `nodeSize`, `minZoom`, `maxZoom` | Defaults: a grid of 4 points, steps of 224 × 64, from 10% to 200% |
| `renderNode`, `renderIcon`, `renderCurve`, `quickDrag`, `theme`, `labels` | See below, [round lines](#round-lines) and [pencil](#tablets-mouse-and-pencil) |
| `onViewportChange`, `style`, `testID` | |

Its ref has `fit()`, `zoomTo(zoom)`, `centerOn(id, zoom)`, `reveal(id)`, `focus(id)` for screen readers, `getViewport()` and `getCenter()`.

## Your own steps, colors and words

```tsx
import { Text, View } from 'react-native';
import { darkWorkflowTheme, WorkflowEditor, type WorkflowNodeInfo, type WorkflowStepType } from '@editora/react-native-workflow';

const theme = { ...darkWorkflowTheme, accent: '#ffb86b' };
const renderNode = ({ title, detail, isSelected, theme: { card, accent, text } }: WorkflowNodeInfo) => (
  <View style={{ flex: 1, justifyContent: 'center', padding: 12, borderRadius: 4, backgroundColor: isSelected ? accent : card }}>
    {detail === 'full' ? <Text numberOfLines={1} style={{ color: text }}>{title}</Text> : null}
  </View>
);

export const Night = ({ steps }: { steps: WorkflowStepType[] }) => <WorkflowEditor stepTypes={steps} theme={theme} renderNode={renderNode} labels={{ addStep: 'New step' }} />;
```

`theme` is `light`, `dark` or your colors; left out, it follows the phone. When zoomed far out, `detail` is `low`: draw a plain box then, as text could not be read. Steps get no touches of their own; those belong to the canvas. `workflowLabels` has all words, to translate.

## Workflows from the web

A workflow is `{ nodes, edges, notes }`, the same as in `@editora/workflow`. Fields this package does not know, of steps, lines and notes, stay as they are. `readWorkflow(json)` takes text or an object from outside, and leaves out what cannot be drawn. To run a workflow, use `@editora/workflow/runner`, on a server or [in the app](#run-on-the-phone).

Step types for the web work here too. Only a `custom` setting needs a `component` in place of `render`, which draws on a web page; a step type can have both. Settings are checked as on the web. `validation={false}` turns the checks off, and `issues` adds your own: `{ nodeId, message, severity }`.

## Good to know

- On iOS 26, a swipe to the right anywhere on a page goes back, and it takes a drag to the right away from the canvas. In a stack of React Navigation or Expo Router, set `fullScreenGestureEnabled: false` in the `options` of that screen: only a swipe from the edge goes back then.
- Text in steps grows up to 1.3 times with the text size of the phone, as steps have a fixed size; zoom in for more. Buttons and lists grow further.
- On a phone on its side the keyboard leaves little room: the sheet then drops its title, Done moves to the side, and the suggestions are a row to swipe.
- Durations are written with `labels` such as `minutes: '{count} min'`.
- The texts here follow when the text size of the phone is changed while your app runs. On an iPhone, React Native cuts off other texts then, also those in your own `component`. `key={useWindowDimensions().fontScale}` on such a `Text` helps.
- On Android, React Native measures texts wrongly when the size of everything on the screen is changed while the app runs. They are right after the next start.
- Zoomed in to 200%, text on an iPhone looks slightly soft: the finished picture is enlarged.
- The canvas reaches 20,000 points from its middle to each side.
- When the phone is turned, all of the workflow is shown again if it was before; otherwise its middle stays.
- Hold on to `stepTypes`, `issues`, `renderNode`, `renderIcon` and `renderCurve` between renders: a new one draws all steps again.
- A setting is looked at again with each letter: keep `validate` quick.
- To pull lines, a screen reader has the actions "Connect from here" and "Connect to this step".
- The web is not supported here: use `@editora/workflow`.

## License

MIT
