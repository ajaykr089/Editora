# @editora/approval-workflow

[![Version](https://img.shields.io/npm/v/@editora/approval-workflow)](https://www.npmjs.com/package/@editora/approval-workflow)
[![License](https://img.shields.io/npm/l/@editora/approval-workflow)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/approval-workflow)](https://bundlephobia.com/package/@editora/approval-workflow)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/

Draft, review and approval for a document, with sign-offs that belong to one exact text.

- **Sign-offs have a name.** Nobody can approve without one. Give the plugin your signed-in user and it records that person.
- **An approval is of one text.** When the text changes afterwards, the approval is withdrawn and the document goes back to
  review. Each sign-off keeps the SHA-256 of the HTML that was approved.
- **As many approvers as you need.** `requiredApprovals: 2` waits for two different people to approve the same text.
- **Approved text is locked** for typing, toolbar buttons and commands until somebody reopens it.
- **Yours to save.** `onStateChange` hands you every change, and `state` continues from it after a reload.
- Points out suggested changes (track changes) that are still open.

> **Your server has to enforce the approval.** This plugin runs in the browser, where anybody can change what it says. Before
> you publish or send a document, check on the server who approved it and that its text is the text they approved, as shown below.

## Installation

```bash
npm install @editora/approval-workflow
```

It is also part of `@editora/plugins`.

## Usage

```ts
import { ApprovalWorkflowPlugin } from '@editora/approval-workflow';

const plugins = [
  ApprovalWorkflowPlugin({
    user: { id: currentUser.id, name: currentUser.name },
    canApprove: currentUser.role === 'approver',
    requiredApprovals: 2,
    state: savedState, // what onStateChange gave you last time, or null
    onStateChange: (state, { html }) => {
      void fetch(`/api/documents/${id}/approval`, { method: 'PUT', body: JSON.stringify({ state, html }) });
    },
  }),
];
```

With the web component:

```js
editor.setConfig({
  plugins: 'history approvalWorkflow',
  toolbar: { items: 'undo redo | approvalWorkflow' },
  pluginConfig: { approvalWorkflow: { user: { name: 'Dana' }, state: savedState, onStateChange: save } },
});
```

`approvalWorkflow` adds four buttons: the panel, request review, approve and reopen. "Approve" opens the panel with the form
to sign off; it does not approve by itself.

Save `state` and `html` together: while there are sign-offs, `html` is the exact text they were given for, and their hash is made from it. If the state arrives after the editor, pass it
to the `setApprovalWorkflowState` command. If the text is not the one that was approved, the panel says so.

## Checking an approval on the server

```js
import { createHash } from 'node:crypto';

function isApproved(document, requiredApprovals = 1) {
  const hash = createHash('sha256').update(document.html, 'utf8').digest('hex');
  const approvers = new Set(
    document.signoffs.filter((signoff) => signoff.authorId && !signoff.withdrawnAt && signoff.contentHash === hash).map((signoff) => signoff.authorId),
  );
  return approvers.size >= requiredApprovals;
}
```

This is only worth something if the server knows who signed. When a sign-off comes in, take the person from their session, not
from the request, and check that they may approve.


## Options

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `user` | `{ id?, name }` or a function | none | Who is signed in. Everything is recorded under this name, whatever name a command passes. |
| `canApprove` | `boolean` or `(user) => boolean` | `true` | Whether this person may approve. Others can still comment and request changes. |
| `requiredApprovals` | `number` | `1` | How many different people have to approve the same text. |
| `state` | `ApprovalWorkflowState` | none | A saved state to continue from. |
| `onStateChange` | `(state, { html, editor }) => void` | none | Called with every change made in the editor. Not called for a state you pass in. |
| `lockOnApproval` | `boolean` | `true` | Make the text read-only while it is approved. |
| `requireCommentOnApprove` | `boolean` | `false` | Ask for a comment with every approval. |
| `defaultActor` | `string` | none | A name to use when there is no `user`. Without either, the panel asks for one. |
| `defaultStatus` | `'draft' \| 'review' \| 'approved'` | `'draft'` | The status of a document without a saved state. |
| `maxHistoryEntries` | `number` | `120` | How many comments and how many sign-offs to keep (10 to 500). |
| `labels` | `object` | English | The texts in the panel. |
| `normalizeText` | `(text) => string` | tidies spaces | Applied to names and comments. |

## Commands

| Command | Value | What it does |
| --- | --- | --- |
| `toggleApprovalWorkflowPanel` | optional `boolean` | Opens or closes the panel (`Ctrl/Cmd+Alt+Shift+W`). |
| `openApprovalForm` | | Opens the panel at the form to sign off (`Ctrl/Cmd+Alt+Shift+P`). |
| `requestApprovalReview` | optional `{ author, comment }` | Draft to review. |
| `approveDocument` | `{ author, comment }` or a comment | Signs off. Returns `false` without a name, twice by the same person, or when it is not allowed. |
| `reopenDraft` | optional `{ author, comment }` | Back to draft; withdraws the sign-offs. |
| `addApprovalComment` | `{ author, message }` or a text | Adds a comment. |
| `setApprovalStatus` | `'draft'`, `'review'`, `'approved'` | The same steps by status; `'approved'` signs off like `approveDocument`. |
| `setApprovalWorkflowState` | a saved state | Continues from it. |
| `getApprovalWorkflowState` | a callback | Gives the current state, also as the event `editora:approval-state`. |
| `setApprovalWorkflowOptions` | some options | Changes options for this editor. |

The text element fires `editora:approval-state-changed` with `event.detail.state` whenever the state changes.

## What counts as a change

Anything in the saved HTML: words, formatting, links, pictures, tables. Selecting something, adding a comment thread and the
wrapper the table plugin puts around a table do not withdraw an approval. The last two do change the editor's HTML, so check the
approval against the `html` from `onStateChange`, and publish that one.

## License

MIT
