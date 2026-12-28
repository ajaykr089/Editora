---
title: "Plugin Overview"
description: Functional grouping and engineering guidelines for the Editora plugin ecosystem.
keywords: [editora, plugins, overview, architecture, integration]
---

# Plugin Overview

Functional grouping and engineering guidelines for the Editora plugin ecosystem.

## Main Plugin Groups

### Formatting and structure

- Bold, italic, underline, strikethrough
- Heading, lists, checklist
- Indent, direction, alignment
- Font and color controls
- Markdown shortcuts as you type

### Content insertion

- Link and anchor
- Image/media
- Table
- Math
- Code sample
- Special characters and emojis

### Workflow and output

- Find and replace
- History
- Preview
- Print
- Fullscreen
- Document manager

### Review and working together

- [Track changes](./track-changes.md) and [version diff](./version-diff.md)
- [Comments](./comments.md) and [mentions](./mentions.md)
- [Approval workflow](./approval-workflow.md)
- [Real-time collaboration](./collaboration.md)

### Checks on the content

- [Accessibility checker](./a11y-checker.md)
- [Spell check](./spell-check.md)
- Content rules, document structure, personal data, translations

### Structured content

- Conditional content, data binding, merge tags
- [Templates](./template.md), reusable blocks, citations

Every plugin, and where it stops, is in the [plugin directory](./plugin-directory.md).

Not there? [Build a custom plugin](../guide/custom-plugins.md): a step-by-step tutorial for React and JavaScript.

## Engineering Guidelines

- Preserve selection before command execution.
- Keep dialogs and sidebars scoped to active editor instances.
- Ensure undo/redo snapshots include structural DOM mutations.
- Validate plugin UI in both light and dark themes.
