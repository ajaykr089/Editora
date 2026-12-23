---
"@editora/collab-server": minor
---

Reading and changing documents from a backend, and webhooks.

- A document API, turned on with `apiKey` (or `EDITORA_COLLAB_API_KEY` for the command-line server): `GET /api/rooms/<room>` returns `{ html, text, version }`; `PUT` replaces the content as one ordinary edit that everyone connected sees arrive (only what differs is rewritten, so comments on text that stays are kept); `POST /api/rooms/<room>/suggest` makes the same change as tracked suggestions in an author's name, checked as a reviewer's would be; `DELETE` removes a document and closes its connections; `GET /api/rooms?prefix=` lists rooms a page at a time. Pass a `version` from a read to change a document only if nobody else did meanwhile (409 otherwise).
- The same calls in code: `server.documents.get/set/suggest/delete/list`, and `Room.read`/`Room.change` for your own integrations. `server.handleRequest(request, response)` serves health, metrics and the API from your own HTTP server.
- Webhooks: `webhooks: [{ url, secret, events }]` (or `WEBHOOK_URL`/`WEBHOOK_SECRET`) for `document.changed` (at most once per room every 5 s, naming who), `document.saved`, `change.refused` and `room.empty`. Signed with HMAC-SHA256 in `Editora-Signature`; check it with `verifyWebhook`. Retried with backoff, and never hold up a room.
- Storage can implement optional `list` and `delete`: memory, file and Postgres storage do, and key-value storage does when your store passes `list(prefix)` and `delete(key)`.
- The Cloudflare build: each project gets a document API key (rotated like its secrets) and webhooks, at `/api/<projectId>/rooms/...`.
