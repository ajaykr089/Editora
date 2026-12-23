# @editora/collab-server

## 0.2.0

### Minor Changes

- 10ffa6d: Reading and changing documents from a backend, and webhooks.

  - A document API, turned on with `apiKey` (or `EDITORA_COLLAB_API_KEY` for the command-line server): `GET /api/rooms/<room>` returns `{ html, text, version }`; `PUT` replaces the content as one ordinary edit that everyone connected sees arrive (only what differs is rewritten, so comments on text that stays are kept); `POST /api/rooms/<room>/suggest` makes the same change as tracked suggestions in an author's name, checked as a reviewer's would be; `DELETE` removes a document and closes its connections; `GET /api/rooms?prefix=` lists rooms a page at a time. Pass a `version` from a read to change a document only if nobody else did meanwhile (409 otherwise).
  - The same calls in code: `server.documents.get/set/suggest/delete/list`, and `Room.read`/`Room.change` for your own integrations. `server.handleRequest(request, response)` serves health, metrics and the API from your own HTTP server.
  - Webhooks: `webhooks: [{ url, secret, events }]` (or `WEBHOOK_URL`/`WEBHOOK_SECRET`) for `document.changed` (at most once per room every 5 s, naming who), `document.saved`, `change.refused` and `room.empty`. Signed with HMAC-SHA256 in `Editora-Signature`; check it with `verifyWebhook`. Retried with backoff, and never hold up a room.
  - Storage can implement optional `list` and `delete`: memory, file and Postgres storage do, and key-value storage does when your store passes `list(prefix)` and `delete(key)`.
  - The Cloudflare build: each project gets a document API key (rotated like its secrets) and webhooks, at `/api/<projectId>/rooms/...`.

- cdc88e9: Fixes found by load testing, and load metrics.

  - Viewers can reconnect to documents something was deleted from (they were refused and closed again and again).
  - A reviewer who types right after reconnecting keeps the suggestions they made offline (the new change arrived first and was refused).
  - Reviewers can suggest deleting the word before a trailing space, and two reviewers can suggest in the same spot at the same time.
  - Clients in busy rooms are no longer closed as rate limited for passing on the presence they were sent.
  - Joining a long document no longer stalls the server.
  - Stats and `/metrics` report how long changes take to check, memory, CPU time and event-loop delay.
  - A crash loses nothing with file or Postgres storage: each change is kept as it is accepted, before anyone else is sent it, so clients reconnecting to a restarted server are neither refused nor rolled back. Storage can implement the new optional `append` for this.
  - A room open on two servers (a server coming back behind a proxy) stays in step with Postgres: servers read each other's changes about once a second, saves merge instead of writing over each other, and a client moving between servers is not refused. Key-value saves merge too. Storage can implement the new optional `poll`; `store` may return the merged room. `mergeRooms` is exported for custom storage.
  - Postgres storage adds a `version` column to its table (added on first use) and an `editora_rooms_changes` table; with `createTable: false`, see the README for the SQL.
  - The README has a Capacity section with measured numbers.

## 0.1.0

### Minor Changes

- 8c4dec7: New package: a sync server for `@editora/collaboration` that enforces roles. Your backend signs a short-lived token for each person, naming their room and their role. The server checks every change against that role before anyone else sees it. Editors can change anything. Reviewers can only suggest (tracked changes in their own name) and comment in their own name. Viewers can only read. Run it with `npx editora-collab-server`, inside your own Node server with `createCollabServer`, or on Cloudflare Workers with a Durable Object per room, projects, per-project secrets and limits, and an admin API.

  Documents can be kept on disk (`fileStorage`), in Postgres (`postgresStorage(pool)`, or `DATABASE_URL` for the command line) or in any key-value store such as Redis, S3 or R2 (`keyValueStorage({ get, set })`), with no extra dependencies.

  `collab.stats()` and an optional Prometheus `/metrics` endpoint report rooms, connections by role, refusals and saves. A Dockerfile and a compose file with Postgres are included.
