export type Template = {
  id: string;
  label: string;
  hint: string;
  /** A function, because some carry today's date. */
  text: () => string;
};

const today = () => {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

const tour = `# Markdown tour

Edit this page on the left and watch it render on the right. When you are done, press **Download .md** (or Cmd/Ctrl+S) and you have the file.

## Text

Write **bold**, *italic*, ~~struck out~~ and \`inline code\`. Select some words and use the toolbar, or the shortcuts: Cmd/Ctrl+B, I, K and E.

> A quote can hold *formatting*
> and more than one line.

## Lists

1. Press Enter to continue a list.
2. Press Enter on an empty item to end it.
   - Indent an item to nest it.

- [x] Open or drop a .md file
- [ ] Pick a template from **New**
- [ ] Download the result

## Tables

| Shortcut | Does | Works in |
| --- | --- | :---: |
| Cmd/Ctrl+S | Downloads the .md file | Everywhere |
| Cmd/Ctrl+F | Finds and replaces | Source |
| Escape, then Tab | Leaves the editor by keyboard | Source |

## Code

\`\`\`ts
import { MarkdownEditor } from "@editora/markdown-editor";

export function greet(name: string) {
  return \`Hello, \${name}\`; // highlighted by language
}
\`\`\`

## Math

Inline, as in $e^{i\\pi} + 1 = 0$, or on its own line:

$$
\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}
$$

## Links and footnotes

Link to [another site](https://commonmark.org) or to [a heading on this page](#tables). Footnotes[^1] collect at the end.

[^1]: This is one. The arrow goes back to where it was mentioned.
`;

const readme = `# Project name

One sentence that says what this does and who it is for.

## Contents

- [Install](#install)
- [Usage](#usage)
- [Options](#options)
- [Contributing](#contributing)
- [License](#license)

## Install

\`\`\`bash
npm install project-name
\`\`\`

## Usage

\`\`\`js
import { start } from "project-name";

start({ port: 3000 });
\`\`\`

## Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| \`port\` | \`number\` | \`3000\` | The port to listen on. |
| \`verbose\` | \`boolean\` | \`false\` | Prints every request. |

## Contributing

1. Fork the repository and create a branch.
2. Run \`npm test\` before you open a pull request.
3. Describe what changed and why.

## License

MIT
`;

const post = () => `---
title: "A title that says what the reader gets"
description: "One or two sentences for search results and link previews."
date: ${today()}
tags: [example, writing]
draft: true
---

# A title that says what the reader gets

Open with the problem, in the reader's words. Say what they will be able to do by the end.

## The short answer

Give the answer first. Readers who need the reasoning will stay for it.

## How it works

Explain one idea per section, with an example for each.

> Quote a source here when it says it better than you can.[^source]

## What to do next

- One thing to try today
- One thing to read

[^source]: Author, *Title*, year.
`;

const api = `# Orders API

Base URL: \`https://api.example.com/v1\`

Send your key in the \`Authorization\` header with every request.

## Create an order

\`POST /orders\`

| Field | Type | Required | Description |
| --- | --- | :---: | --- |
| \`customer_id\` | string | yes | The customer who is ordering. |
| \`items\` | array | yes | At least one item. |
| \`note\` | string | no | Shown on the packing slip. |

### Request

\`\`\`bash
curl https://api.example.com/v1/orders \\
  -H "Authorization: Bearer $API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "customer_id": "cus_123", "items": [{ "sku": "A-1", "quantity": 2 }] }'
\`\`\`

### Response

\`\`\`json
{
  "id": "ord_456",
  "status": "pending",
  "total": 4200
}
\`\`\`

## Errors

| Status | Meaning | What to do |
| ---: | --- | --- |
| 400 | A field is missing or wrong | Read \`message\` in the body |
| 401 | The key is missing or not valid | Check the header |
| 429 | Too many requests | Wait, then try again |
`;

const meeting = () => `# Meeting notes

**Date:** ${today()}
**Attendees:** Name, Name, Name

## Agenda

1. First topic
2. Second topic

## Decisions

- What was decided, and why.

## Actions

| Action | Owner | Due |
| --- | --- | --- |
| Write the summary | Name | Friday |

- [ ] Share these notes
- [ ] Book the next meeting

## Open questions

- What still needs an answer?
`;

const changelog = () => `# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com) and versions follow [Semantic Versioning](https://semver.org).

## Unreleased

### Added

- A feature, described by what people can now do.

## 1.0.0 - ${today()}

### Added

- First stable release.

### Changed

- **Breaking:** \`oldName\` is now \`newName\`.

### Fixed

- What went wrong before, in one line.
`;

export const templates: Template[] = [
  {
    id: "tour",
    label: "Markdown tour",
    hint: "Everything the editor can show",
    text: () => tour,
  },
  {
    id: "readme",
    label: "README",
    hint: "Install, usage, options, license",
    text: () => readme,
  },
  {
    id: "post",
    label: "Blog post",
    hint: "With front matter and a source note",
    text: post,
  },
  {
    id: "api",
    label: "API reference",
    hint: "Endpoint, fields, errors",
    text: () => api,
  },
  {
    id: "meeting",
    label: "Meeting notes",
    hint: "Agenda, decisions, actions",
    text: meeting,
  },
  {
    id: "changelog",
    label: "Changelog",
    hint: "Versions and what changed",
    text: changelog,
  },
];
