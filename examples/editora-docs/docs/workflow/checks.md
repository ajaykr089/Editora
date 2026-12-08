---
title: Workflow checks
sidebar_label: Checks
sidebar_position: 3
description: "How @editora/workflow checks a workflow as it is edited: built-in checks, required fields, your own rules on fields and steps, problems found by your server, and refusing to activate while there are errors."
keywords: [editora, workflow builder, workflow validation, form validation, required fields, workflow errors, validate workflow]
---

# Checks

The builder checks the workflow as it is edited. A step with a problem gets a red (error) or amber (warning) marker,
the field says what is wrong under it, and the header shows a **Problems** button that lists them all. Picking one
opens the step and puts the focus on the field.

## Built in

| Check | Severity |
| --- | --- |
| The workflow has a trigger (when some step type is a trigger) | error |
| Every step can be reached from a trigger | warning |
| A condition has a line for each answer | warning |
| A `required` field is filled | error |
| A `number` field keeps to its `min` and `max` | error |
| A `select` value is one of its options | error |

`validation: false` (or the `no-validation` attribute) turns the built-in checks off and keeps yours.

## Your own rules

A field's `validate` gets the value and returns a message, or nothing when it is fine. A step type's `validate` looks
at the whole step and returns one message, several, or `{ key, message }` to show it under a field:

```js
{ type: "publish", label: "Publish", fields: [
    { kind: "text", key: "slug", label: "Address", required: true, help: "Lowercase words and dashes",
      validate: (value) => (/^[a-z0-9-]*$/.test(value ?? "") ? null : "Use lowercase words and dashes") },
  ],
  validate: ({ config, graph }) => (config.slug === "home" ? { key: "slug", message: "That address is taken" } : null) }
```

Both also get the step (`node`), its `config` and the `graph`.

## Problems from your server

Some checks only your server can make: a channel the account cannot post to, a legal review that is still open. Put
what it finds in `issues` and it shows the same way:

```js
builder.setOptions({ issues: await check(graph) });
// [{ nodeId: "publish", key: "slug", message: "That address is taken", severity: "error" }]
```

An issue without `nodeId` is about the whole workflow; one without `key` shows on the step, not under a field.
`severity` is `"error"` (the default) or `"warning"`.

## Using the result

`builder.getIssues()` returns the problems found now, as `{ nodeId?, key?, message, severity? }`. `onIssues` (or the
`issues` event) reports every change, and once at the start. The `activate` and `test-run` actions carry them as
`issues`, so you can refuse to activate while there are errors:

```js
onAction: ({ action, issues }) => {
  if (action === "activate" && issues.some((i) => i.severity !== "warning")) {
    return toast.error("Fix the problems first");
  }
  if (action === "activate") activate(builder.getValue());
}
```
