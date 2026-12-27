---
title: "React Flow alternatives for workflow builders (2026)"
sidebar_label: React Flow alternatives
sidebar_position: 10
description: "React Flow, JointJS, Rete.js, X6, bpmn-js, Drawflow and Editora Workflow compared: toolkit or finished builder, frameworks, licenses and prices."
keywords: [react flow alternative, react flow alternatives, workflow builder javascript, workflow editor react, open source workflow builder, jointjs alternative, rete js alternative, n8n like workflow ui, node based editor vue]
---

# React Flow alternatives for workflow builders

React Flow is a very good library, and for a free-form node editor in React it is often the right answer. People look further for three reasons: they **don't use React**, they want a **finished builder** instead of a toolkit, or they need a **standard** such as BPMN.

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## The short answer

- **Any kind of node editor, in React or Svelte**: stay with [React Flow](#react-flow).
- **A workflow builder like the ones in automation tools, without building the panels**: [`@editora/workflow`](#editora-workflow).
- **BPMN 2.0 files**: [bpmn-js](#bpmn-js).
- **Large diagramming product, with a budget**: [JointJS](#jointjs).
- **Graphs that calculate (dataflow)**: [Rete.js](#retejs).

## At a glance

| | React Flow | Editora Workflow | JointJS | Rete.js | AntV X6 | bpmn-js | Drawflow |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Package | `@xyflow/react` | `@editora/workflow` | `@joint/core` | `rete` | `@antv/x6` | `bpmn-js` | `drawflow` |
| Version | 13.1.0 | 0.3.2 | 4.3.5 | 2.0.6 | 3.1.8 | 18.33.1 | 0.0.60 |
| Released | December 2026 | December 2026 | December 2026 | June 2025 | August 2026 | November 2026 | September 2024 |
| Downloads a week | 23.9 million | 26 | 73,000 | 76,000 | 114,000 | 505,000 | 21,000 |
| License | MIT | MIT | MPL-2.0; JointJS+ is commercial | MIT | MIT | bpmn.io license, with a watermark | MIT |
| Frameworks | React; Svelte Flow for Svelte | Any; React component and web element | Any; React support | React, Vue, Angular, Svelte | Any; several bindings | Any | Any |
| Step palette | You build it | Included | In JointJS+ | You build it | Extension | Included, for BPMN | You build it |
| Settings panel for a step | You build it | Included, from your field list | In JointJS+ | You build it | You build it | Separate package | You build it |
| Checks while editing | You build it | Included, plus your rules | You build it | You build it | You build it | Separate package | You build it |
| View of a finished run | You build it | Included | You build it | You build it | You build it | You build it | You build it |
| Free-form nodes with many ports | Yes | No | Yes | Yes | Yes | BPMN shapes | Yes |

## React Flow

[React Flow](https://reactflow.dev/) gives you a canvas, nodes that are your own React components, edges, a minimap and hooks. It has 40,000 GitHub stars, great docs and a big community. Everything is MIT; the Pro subscription (from $169 a month) pays for advanced examples and support, not for features.

**When to look elsewhere**: the palette, the settings form, validation, copy and paste, undo and the run history are all yours to write. That is usually more work than the canvas.

## Editora Workflow

[`@editora/workflow`](../workflow/index.md) is the other way round: a finished builder that you configure with your own step types.

```js
import { WorkflowBuilder, editorialStepTypes } from '@editora/workflow';

new WorkflowBuilder(document.getElementById('flow'), {
  stepTypes: editorialStepTypes,
  value: {
    nodes: [
      { id: 'submitted', type: 'document-submitted', x: 148, y: 48 },
      { id: 'publish', type: 'publish-cms', x: 148, y: 160 },
    ],
    edges: [{ id: 'e1', from: 'submitted', to: 'publish' }],
  },
  onChange: (graph) => save(graph),
});
```

**Better at**: getting to a usable screen. Palette, branches, loops, settings panel, checks, retries, values from earlier steps, undo, minimap and a run view with timings are there. It has no dependencies, works in any framework, and every step can be reached with the keyboard.

**Worse at**: anything that is not a workflow. Steps are cards with one way in and named ways out. For a shader editor, a mind map or a data model, use React Flow. It is a young package with few users.

## JointJS

[JointJS](https://www.jointjs.com/) is a mature diagramming library for any framework. The core is open source (MPL-2.0). The palette, the inspector and more than 40 UI parts are in JointJS+, a perpetual license at $3,490 per developer.

## Rete.js

[Rete.js](https://retejs.org/) is a framework for visual programming: it draws the nodes in your framework and can also run the graph, as dataflow or control flow. The learning curve is steeper, and the last release was in June 2025.

## AntV X6

[X6](https://github.com/antvis/x6) comes from the AntV team and has built-in extensions such as alignment lines, selection and a minimap. It is strong for DAGs and ER diagrams.

## bpmn-js

[bpmn-js](https://github.com/bpmn-io/bpmn-js) by Camunda edits real BPMN 2.0 files. If a process engine reads your diagrams, this is the one. It is free, but its license says the bpmn.io watermark must stay visible.

## Drawflow

[Drawflow](https://github.com/jerosoler/Drawflow) is a small library in plain JavaScript, quick to try. Its last release was in September 2024, with 274 open issues.

## How to choose

- Count the screens around the canvas. If you need a palette, a form and a run history, a finished builder saves weeks.
- If your nodes are unusual, take a toolkit. Bending a finished builder is harder than building on a canvas.

## Sources

- Prices and licenses: [reactflow.dev/pro](https://reactflow.dev/pro), [jointjs.com/pricing](https://www.jointjs.com/pricing), [bpmn.io/license](https://bpmn.io/license/), read on 27 December 2026
- npm: [@xyflow/react](https://www.npmjs.com/package/@xyflow/react), [@editora/workflow](https://www.npmjs.com/package/@editora/workflow), [@joint/core](https://www.npmjs.com/package/@joint/core), [rete](https://www.npmjs.com/package/rete), [@antv/x6](https://www.npmjs.com/package/@antv/x6), [bpmn-js](https://www.npmjs.com/package/bpmn-js), [drawflow](https://www.npmjs.com/package/drawflow)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
