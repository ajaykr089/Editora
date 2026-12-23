---
"@editora/approval-workflow": minor
"@editora/plugins": minor
"@editora/core": minor
"@editora/react": minor
---

Approval workflow: an approval has a name, belongs to one exact text, and can be saved.

- An approval used to stand after the text was changed. Now it is withdrawn and the document goes back to review. Each sign-off has the SHA-256 of the approved HTML (`contentHash`), so your server can check it.
- Nobody can approve without a name any more; it was recorded as "system". New options: `user`, `canApprove` and `requiredApprovals` (that many different people).
- The state can be saved and restored: `onStateChange`, `state` and the command `setApprovalWorkflowState`. It was lost with the page before.
- An approved text is locked for toolbar buttons, shortcuts and commands too, in React and in the web component. Only typing was blocked before.
- The approval buttons work in a read-only editor, for reviewers who may not edit. In React, so do the others that change nothing, such as print and export.
- The panel sits beside the text, asks for "Your name" instead of an "Actor", and shows withdrawn sign-offs.

**Behaviour to know about:** the Approve button and `Ctrl/Cmd+Alt+Shift+P` now open the form to sign off instead of approving at once. `approveDocument` returns `false` when there is no `user`, `defaultActor` or `author`. A comment given with an approval is on the sign-off only, not also in `comments`.
