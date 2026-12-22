---
"@editora/collaboration": minor
"@editora/plugins": minor
"@editora/core": patch
---

Collaboration takes a `token` option (a string, or a function that returns one) for servers that check permissions, such as `@editora/collab-server`. The plugin reads the person's role from the token:

- The token travels in the WebSocket handshake's `Sec-WebSocket-Protocol` header, so it stays out of URLs and access logs. `tokenTransport: 'query'` sends it as a `token` query parameter instead, for a server of your own.
- A viewer's editor is read-only.
- Reviewers and viewers never write starting content into an empty room.
- When the token runs out, the plugin asks for a new one and reconnects.
- When the server refuses a change, the editor drops it and reloads the shared copy.
- `editora:collaboration-refused` and `editora:collaboration-error` events report what happened.

A formatting suggestion made by one collaborator now reaches the others wrapped around the formatting it changed. Before, rejecting a collaborator's "bold this" suggestion on another screen kept the bold.

A collaborator who joins no longer shows up briefly as running an older version, which logged a needless "update every client" warning.
