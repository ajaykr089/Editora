---
title: Workflow step types
sidebar_label: Step types
sidebar_position: 2
description: "Describe the steps of an @editora/workflow builder: triggers, conditions and actions, their settings fields, select options loaded from your API, your own controls, and the ready-made HTTP request step."
keywords: [editora, workflow builder, step types, custom nodes, workflow fields, async select options, custom field, http request step]
---

# Step types

A step type says what a step is called, where it sits in the palette, how its card looks, which settings it has and
what it produces for later steps. The builder offers only the types you give it in `stepTypes`.

```js
const stepTypes = [
  { type: "form-submitted", label: "Form submitted", group: "Triggers", kind: "trigger", icon: "bolt", tone: "amber",
    description: "Trigger · on submit",
    outputs: [{ name: "form.email", type: "text" }] },
  { type: "check-score", label: "Score above?", group: "Logic", kind: "condition", icon: "branch", tone: "purple",
    fields: [{ kind: "number", key: "min", label: "Minimum score", default: 80 }] },
  { type: "send-mail", label: "Send email", group: "Actions", icon: "mail", tone: "green",
    fields: [
      { kind: "reference", key: "to", label: "To", default: "form.email" },
      { kind: "select", key: "template", label: "Template", options: ["Welcome", "Reminder"] },
      { kind: "switches", label: "Options", items: [{ key: "track", label: "Track opens", default: true }] },
    ] },
];
```

- `group` places it in the palette. `kind: "trigger"` marks a step that starts the workflow; `kind: "condition"` draws
  the rounded decision card and labels its first two lines Yes and No.
- `icon` is a built-in name (`WORKFLOW_ICON_NAMES`) or `{ svg: '<path d="…"/>' }`, the inner markup of a 24×24
  stroke icon. Only shapes are kept from it; still, never build it from text a user typed.
- `tone` is `amber`, `blue`, `purple`, `green`, `red` or `gray`.
- `hidden: true` keeps a type out of the palette and still draws steps that use it.

## Fields

Values are stored in the step's `config`, under each field's `key`.

| Kind | |
| --- | --- |
| `select` | A list of `options` (strings, or `{ value, label }`), or options from your server |
| `text`, `textarea` | Text, with an optional `placeholder` |
| `number` | A number, with `min`, `max` and `step` |
| `switch` | On or off |
| `reference` | A value an earlier step produces (from its `outputs`), shown as a chip |
| `switches` | A titled group of switches, each with its own `key` |
| `custom` | Your own control, see below |

Every field but `switches` takes `required`, `help` (a line under it) and `validate`; see [Checks](./checks.md).

## Options from your server

A `select` can fetch its options, for example the channels of the workspace picked above it:

```js
{ kind: "select", key: "channel", label: "Channel", required: true,
  dependsOn: ["workspace"],
  loadOptions: async ({ config }) => {
    const res = await fetch(`/api/slack/channels?workspace=${encodeURIComponent(config.workspace)}`);
    return (await res.json()).map((c) => ({ value: c.id, label: `#${c.name}` }));
  } }
```

- It loads when the step is opened, keeps the answer for that step, and loads again when a setting named in
  `dependsOn` changes.
- While it loads, the stored value stays shown. If the load fails, the field says so and offers **Try again**.
- `options` given as well are listed first.
- Once the options are in, a stored value that is not among them is flagged, so a channel left over from another
  workspace does not go unnoticed.
- `builder.reloadOptions()` forgets every answer, for when your data changed.

`loadOptions` gets the step (`node`), its settings (`config`) and the whole `graph`.

## Your own controls

`kind: "custom"` puts any control in the settings panel: a code editor, a colour picker, a person picker.

```js
{ kind: "custom", key: "script", label: "Script", default: "",
  render: ({ container, value, setValue, readOnly, labelId, describedById }) => {
    const editor = createCodeEditor(container, { value, readOnly });   // yours
    editor.textarea.setAttribute("aria-labelledby", labelId);
    editor.textarea.setAttribute("aria-describedby", describedById);
    editor.onChange((text) => setValue(text));                        // records undo, sends change
    return () => editor.destroy();                                    // called when the step closes
  } }
```

- `setValue` stores the value, records an undo step and sends `change`, like any other field.
- Point your control at `labelId` and `describedById` so screen readers read its label and its help or error line.
- The container is inside the builder's shadow root, so page CSS does not reach it: use a custom element, inline
  styles, or the builder's own `ewf-control` class for a plain input that matches.

## HTTP request

`httpRequestStepType` is a ready-made step for calling an API:

```js
import { httpRequestStepType } from "@editora/workflow";

const builder = new WorkflowBuilder(host, { stepTypes: [...myStepTypes, httpRequestStepType] });
```

Its settings are the method, the URL (checked), headers (one `Name: value` per line), the body, a timeout and whether
a 4xx or 5xx answer fails the step. Later steps can use `http.status`, `http.body` and `http.headers`. A GET with a
body is flagged.

Like every step, it only describes the call: your server makes it when the workflow runs.

## Ready-made sets

`editorialStepTypes` is a set for a publishing flow: document submitted, AI review, accessibility check, condition,
approval, publish, email and more. Mix it with your own:

```js
import { editorialStepTypes, httpRequestStepType } from "@editora/workflow";

const stepTypes = [...editorialStepTypes, httpRequestStepType, ...myStepTypes];
```
