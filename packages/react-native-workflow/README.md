# @editora/react-native-workflow

A workflow builder for React Native and Expo: a canvas with steps and lines that people move, connect and change with a finger. It reads and writes the same workflows as the builder for the web, [`@editora/workflow`](https://github.com/ajaykr089/Editora/tree/main/packages/workflow).

- **Canvas**: pan, pinch and fling; hold a step to move it; pull a line from its dot to another step
- **Add steps** from a list with a search, after a step, into a line, or where you let go of a line
- **Conditions** with Yes and No, **lines for errors**, dashed and colored lines with text, **notes**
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

`onOpenStep(step)` is called when a selected step is tapped again, and adds a Settings button: show your own form and change the step with `updateStep`. A ready-made form is not part of this version.

```tsx
import { useRef } from 'react';
import { WorkflowEditor, type Workflow, type WorkflowStepType } from '@editora/react-native-workflow';

export function WithSettings({ steps, askName }: { steps: WorkflowStepType[]; askName: (now: string) => Promise<string> }) {
  const editor = useRef<Workflow>(null);
  return <WorkflowEditor ref={editor} stepTypes={steps} onOpenStep={async ({ id, label = '' }) => editor.current?.updateStep(id, { label: await askName(label) })} />;
}
```

## What a finger does

| | |
| --- | --- |
| Drag | Moves the canvas, also when it starts on a step |
| Two fingers | Zoom |
| Tap | Selects a step, a line or a note; a second tap opens it |
| Hold, then drag | Moves a step or note. One that is selected moves at once |
| Drag from the dot of a step | Draws a line. On empty canvas, it asks for a new step |
| Tap the plus of a selected line | Adds a step there |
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
| `updateStep`, `updateLine`, `updateNote` | Changes in quick succession, such as typing, are one step of undo |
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
| `issues`, `minimap`, `readOnly`, `snap`, `nodeSize`, `minZoom`, `maxZoom` | Defaults: a grid of 4 points, steps of 224 × 64, from 10% to 200% |
| `renderNode`, `renderIcon`, `theme`, `labels` | See below |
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

A workflow is `{ nodes, edges, notes }`, the same as in `@editora/workflow`. Fields this package does not know, of steps, lines and notes, stay as they are. `readWorkflow(json)` takes text or an object from outside, and leaves out what cannot be drawn. To run a workflow, use `@editora/workflow/runner`, on a server or in the app.

Settings of steps (`fields` of a step type) are checked as on the web. `validation={false}` turns the checks off, and `issues` adds your own: `{ nodeId, message, severity }`.

## Good to know

- Text in steps grows up to 1.3 times with the text size of the phone, as steps have a fixed size; zoom in for more. Buttons and lists grow further.
- Zoomed in to 200%, text on an iPhone looks slightly soft: the finished picture is enlarged.
- The canvas reaches 20,000 points from its middle to each side.
- Hold on to `stepTypes`, `issues`, `renderNode` and `renderIcon` between renders: a new one draws all steps again.
- To pull lines, a screen reader has the actions "Connect from here" and "Connect to this step".
- The web is not supported here: use `@editora/workflow`.

## License

MIT
