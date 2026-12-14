---
"@editora/comments": minor
"@editora/plugins": minor
---

Comments: `shareCommentThreads(editor, doc)` shares the comment threads through a Yjs document, so people editing together with the collaboration plugin see each other's comments, replies, edits and Resolve as they happen. Pass the `Y.Doc` you give `CollaborationPlugin({ doc })`; it returns a function that stops sharing.

- Each thread and each reply is its own entry in a `Y.Map` (`editora-comments`, or `{ mapName }`), so two people replying to the same thread at the same moment both keep their reply.
- On start, threads in the shared document win over local copies with the same id; threads only this editor has are added.
- A thread leaves the shared document only when someone deletes it (and comes back on Undo). Deleting the text it is on does not remove it, so an Undo of that text brings it back for everyone.
- No runtime dependency on Yjs: it uses the `Y.Doc` it is given. What comes from other browsers is checked like any thread passed in.
