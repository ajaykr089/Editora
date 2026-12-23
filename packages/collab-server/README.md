# @editora/collab-server

The sync server for [`@editora/collaboration`](../plugins/collaboration), with permissions the server enforces.

Each person connects with a short-lived token from your backend. The token names their room and their role. The server checks every change against that role before anyone else sees it:

| Role | Can do |
| --- | --- |
| `editor` | Anything. |
| `reviewer` | Suggest: tracked insertions, deletions, formatting and paragraph changes in their own name, and comments in their own name. They can withdraw their own suggestions. Anything else is refused: typing straight into the text, accepting or rejecting someone else's suggestion, changing or removing someone else's comment, or writing under another person's name. |
| `viewer` | Read, and show their presence. |

A refused change goes no further than the server. The client that sent it drops its unsent changes and reloads the shared copy. The other people in the room never see it.

The server runs on Node (one command, or inside your own HTTP server) and on Cloudflare Workers with a Durable Object per room. The Cloudflare build adds projects, per-project secrets and limits, and an admin API.

## Install

```bash
npm install @editora/collab-server
```

Node 18 or newer. Browsers need `@editora/collaboration` 0.3 or newer, with `@editora/track-changes` for reviewers.

## 1. Sign a token on your backend

Generate a secret of at least 32 characters, for example with `openssl rand -hex 32`, and keep it on the server. Sign a token for each person when they open a document:

```ts
import { createToken } from '@editora/collab-server';

// Your route, after your own sign-in and access checks.
app.get('/api/collab-token', async (req, res) => {
  const doc = await documents.get(req.query.doc);
  const role = doc.ownerId === req.user.id ? 'editor' : doc.canComment(req.user) ? 'reviewer' : 'viewer';
  const token = await createToken(process.env.EDITORA_COLLAB_SECRET, {
    sub: req.user.id,        // stable user id: who owns their suggestions and comments
    name: req.user.name,     // shown to others; also the author name on their suggestions
    room: `doc-${doc.id}`,   // the room this token opens; `team-42/*` opens every room starting with `team-42/`
    role                     // 'editor' | 'reviewer' | 'viewer'
  }, { expiresIn: 600 });    // seconds; the editor asks for a new one when it runs out
  res.type('text/plain').send(token);
});
```

The token is a standard HS256 JWT, so any JWT library can sign it in any language. It must carry the claims `sub`, `name`, `room`, `role` and `exp`.

## 2. Run the server

### Command line

```bash
EDITORA_COLLAB_SECRET=... DATA_DIR=./collab-data npx editora-collab-server --port 1234
```

| Setting | Flag | Meaning |
| --- | --- | --- |
| `EDITORA_COLLAB_SECRET` | | Signing secret. To rotate, give two separated by a comma: new, then old. |
| `PORT` | `--port` | Default 1234. |
| `HOST` | `--host` | Default: all addresses. |
| `DATA_DIR` | `--data` | Folder for documents. Without it (or `DATABASE_URL`), documents live in memory and are lost on restart. |
| `DATABASE_URL` | `--database` | Keep documents in Postgres instead, for example `postgres://user:pass@db:5432/app`. Needs the `pg` package beside the server (`npm install @editora/collab-server pg`, or `npx -p @editora/collab-server -p pg editora-collab-server`). The table `editora_rooms` is created on first use. |
| `ALLOWED_ORIGINS` | `--origins` | Comma-separated browser origins allowed to connect, for example `https://app.example.com`. |
| `METRICS_TOKEN` | | Serve Prometheus metrics at `/metrics` to requests with `Authorization: Bearer <token>`. |
| `METRICS` | | `on` serves `/metrics` to anyone who can reach the port. Only on a private network. |
| `EDITORA_COLLAB_API_KEY` | | Turns on the [document API](#reading-and-changing-documents-from-your-backend) for `Authorization: Bearer <key>`. 32+ characters. Two, comma-separated, while rotating. |
| `WEBHOOK_URL`, `WEBHOOK_SECRET` | | Send [webhooks](#webhooks) to this URL, signed with this secret (16+ characters). `WEBHOOK_EVENTS` picks events (comma-separated; default all). |

`GET /health` answers `ok`. Put it behind TLS (`wss://`) in production. The server stops cleanly on SIGINT and SIGTERM and saves every open room first.

### Docker

[`docker/Dockerfile`](docker/Dockerfile) builds an image from npm. [`docker/compose.yaml`](docker/compose.yaml) runs it with Postgres:

```bash
cd docker
printf 'EDITORA_COLLAB_SECRET=%s\nPOSTGRES_PASSWORD=%s\n' $(openssl rand -hex 32) $(openssl rand -hex 16) > .env
docker compose up -d
```

Without compose, keep documents on a volume:

```bash
docker build -t editora-collab docker/
docker run -d -p 1234:1234 -e EDITORA_COLLAB_SECRET=... -v editora-data:/data editora-collab
```

The image runs as a non-root user, has a health check on `/health`, and saves every open room when `docker stop` sends SIGTERM.

### In your own Node server

```ts
import { createCollabServer, fileStorage } from '@editora/collab-server/node';

const collab = createCollabServer({
  secret: process.env.EDITORA_COLLAB_SECRET,
  storage: fileStorage('./collab-data'),           // or your own { load(room), store(room, state) }
  allowedOrigins: ['https://app.example.com'],
  path: '/collab/',                                 // rooms at wss://host/collab/<room>
  limits: { maxConnections: 50 },
  onRefused: (room, user, reason) => console.warn(room, user.sub, reason)
});
await collab.listen(1234);
```

Pass `server: yourHttpServer` to share a port with your app. Pass `authenticate(token, room, request)` in place of `secret` to check tokens yourself, for example sessions or another signing scheme. It returns the claims or throws. `token` is read from the handshake header (or the `token` query parameter) for you.

### Where documents are kept

| Storage | Use it for | A crash loses | More than one server |
| --- | --- | --- | --- |
| `fileStorage(dir)` | One server with a disk that survives restarts (a VM, a Docker volume). | Nothing | No |
| `postgresStorage(pool)` | Postgres through a [`pg`](https://www.npmjs.com/package/pg) `Pool` (or a driver with the same `query`). | Nothing | Yes |
| `keyValueStorage(store)` | Redis, S3, R2, Upstash or any key-value store: you pass `get(key)` and `set(key, bytes)`. | The last 2–10 s | Not well (see below) |
| `memoryStorage()` | Tests and demos. | Everything | No |

"A crash loses nothing": file and Postgres storage keep each change the moment the server accepts it, and the server sends it on to everyone else only once it is kept. A server that dies (a crash, `kill -9`, an out-of-memory kill) therefore never held a change anyone else had seen without it being stored, and its clients reconnect to a new one without losing anything or being refused. Writing each change costs a few milliseconds before others see it (about 1.5–2 ms on a local disk with 100 busy rooms). If storage stops answering, changes go on after 2 seconds anyway, and at once after that until storage answers again; they are then saved with the document, as with key-value storage. File storage writes without `fsync`: it survives the server process dying, not the machine losing power mid-write.

```ts
import pg from 'pg';
import { createCollabServer, postgresStorage } from '@editora/collab-server/node';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
createCollabServer({ secret, storage: postgresStorage(pool) });
// Tables editora_rooms and editora_rooms_changes, created on first use. Pass { table: 'collab.rooms' } for another
// name, { createTable: false } to create them in your migrations.
```

The tables, if you create them yourself (a table made by version 0.1 gets its `version` column on first use, or add it as below):

```sql
CREATE TABLE editora_rooms (name text PRIMARY KEY, doc bytea NOT NULL, owners jsonb NOT NULL DEFAULT '[]',
  version bigint NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now());
-- From 0.1: ALTER TABLE editora_rooms ADD COLUMN version bigint NOT NULL DEFAULT 0;
CREATE TABLE editora_rooms_changes (id bigserial PRIMARY KEY, name text NOT NULL, server text NOT NULL,
  doc bytea NOT NULL, owners jsonb NOT NULL DEFAULT '[]', at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX editora_rooms_changes_at ON editora_rooms_changes (at);
```

`editora_rooms_changes` holds changes until the room they belong to is saved, and then a minute more, so it stays small.

```ts
// Redis, with ioredis
import Redis from 'ioredis';
import { keyValueStorage } from '@editora/collab-server/node';

const redis = new Redis(process.env.REDIS_URL);
const storage = keyValueStorage({ get: (key) => redis.getBuffer(key), set: (key, value) => redis.set(key, Buffer.from(value)) });
```

```ts
// S3 (or R2, MinIO: anything the AWS SDK talks to)
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { keyValueStorage } from '@editora/collab-server/node';

const s3 = new S3Client({});
const storage = keyValueStorage(
  {
    async get(key) {
      try {
        const object = await s3.send(new GetObjectCommand({ Bucket: 'my-docs', Key: key }));
        return object.Body!.transformToByteArray();
      } catch (error) {
        if ((error as { name?: string }).name === 'NoSuchKey') return null;
        throw error;
      }
    },
    set: (key, value) => s3.send(new PutObjectCommand({ Bucket: 'my-docs', Key: key, Body: value })),
  },
  { prefix: 'rooms/' }
);
```

Each room is written as one value, so a store writes it whole or not at all. For stores that keep only strings, pass `{ encoding: 'base64' }`. A save that finds a value another server wrote merges with it instead of writing over it, but two saves at the same moment can still miss each other, and changes are not kept one by one: for more than one server, use Postgres.

Your own storage is two calls, and two more if you want changes kept as they happen:

- `load(room)` returns `{ update, owners }` or `null`: `update` is the Yjs document as one update, and `owners` records which user wrote under which Yjs client id. Keep both: the server needs `owners` to tell whose suggestion is whose after a restart.
- `store(room, { update, owners })` saves both. If another server may have saved the room meanwhile, merge with what it saved and return the merged room (`mergeRooms` does the merging).
- `append(room, change)`, optional: keep one change (`{ update, owners }`) and resolve once it is safe. `load` must then return the stored room merged with every change appended since; `store` may drop the changes appended before it was called.
- `poll(rooms)`, optional, for storage several servers share: return `[{ room, change }]`, the changes other servers appended to those rooms since the last call. The server asks once a second.

The server saves a room about two seconds after its last change (at most ten seconds after the first unsaved one), when it closes an empty room and when the server stops.

## 3. Connect the editor

```js
const editor = document.querySelector('editora-editor');
await editor.setConfig({
  pluginConfig: {
    collaboration: {
      websocketUrl: 'wss://collab.example.com',
      roomName: 'doc-123',
      token: () => fetch('/api/collab-token?doc=123').then((r) => r.text()), // or a string
      userName: 'Rita'
    },
    // Reviewers suggest: track changes on, in their own name (the token's `name`).
    trackChanges: { role: 'reviewer', author: 'Rita' }
  }
});
```

With a token, the plugin:

- reads the role from the token. Viewers get a read-only editor. Reviewers and viewers never write a starting document into an empty room and never repair other people's edits. Only an editor does.
- asks for a new token when the server says the old one has run out, then reconnects.
- reloads the shared copy when the server refuses a change, at most three times a minute, then stops with an error.
- fires `editora:collaboration-refused` (`detail.reason`) for each refused change, and `editora:collaboration-error` (`detail.code`, `detail.reason`) when it stops for good.

## Reading and changing documents from your backend

A backend can read a document, replace its content, or suggest changes to it without joining the room as a client: for search indexing, previews, email digests, imports, and edits by AI or other automation that a person should approve. The server reads and writes the document with the editor's own code, so the HTML you get is what an editor shows, and a change you make reaches everyone connected as an ordinary edit.

Turn on the HTTP API with an API key (never one of the token secrets):

```ts
createCollabServer({ secret, storage, apiKey: process.env.EDITORA_COLLAB_API_KEY });
```

Every call needs `Authorization: Bearer <key>`. `<room>` is the room name with `encodeURIComponent`, so a name with `/` in it is one path segment.

| Call | Does |
| --- | --- |
| `GET /api/rooms/<room>` | `{ html, text, version }`, or 404. `text` is one line per block, with suggested insertions left out and suggested deletions kept: what the document says until someone accepts. |
| `PUT /api/rooms/<room>` | `{ html, author?, version? }`: makes the document hold `html`. Only what differs is rewritten, so text that stays keeps its comments, and people's cursors stay where they were. `author` (`{ id, name }`, default `{ id: 'api', name: 'API' }`) is who the change is recorded as. Answers `{ changed, version }`. |
| `POST /api/rooms/<room>/suggest` | `{ html, author, version? }`: the same change as tracked suggestions in `author`'s name (insertions, deletions, formatting and paragraph changes), for an editor to accept or reject. Start from the `html` a `GET` returned: suggestions already in the document are kept. The server checks it as it checks a reviewer, so a suggestion that drops or changes someone else's is refused (422). |
| `DELETE /api/rooms/<room>` | Removes the document from storage, and closes its connections with code 4403 so the editors stop instead of uploading it again. 204. |
| `GET /api/rooms?prefix=&after=&limit=` | `{ rooms, next? }`: stored rooms by name, in order, `limit` (1-1000, default 100) at a time. Pass `next` as `after` for the next page. |

Pass the `version` from a read to change the document only if nobody changed it since: otherwise the answer is 409 with the current `version`, and nothing changes. HTML you send is cleaned the way the editor cleans what other clients send (no scripts, event handlers or `javascript:` links), and loose text at the top level goes into paragraphs. HTML nested more than 256 levels deep is refused with 400. The body can be up to `limits.maxMessageBytes` (10 MB).

The same calls are on the server object, with no API key needed:

```ts
const server = createCollabServer({ secret, storage });
const { html, text, version } = (await server.documents.get('doc-123'))!;
await server.documents.set('doc-123', '<h1>Imported</h1><p>…</p>', { author: { id: 'import-job', name: 'Importer' } });
await server.documents.suggest('doc-123', newHtml, { id: 'assistant', name: 'Writing assistant' }, { version });
await server.documents.delete('doc-123');
const { rooms, next } = await server.documents.list({ prefix: 'team-7/' });
```

A document nobody has open is loaded for the call and saved at once afterwards. Listing and deleting need storage that can do them: all the built-in ones can (key-value storage when your store passes `list(prefix)` and `delete(key)`). With more than one server, a room deleted on one server stays open on the others until its people leave.

With your own HTTP server (the `server` option, or Express), pass requests to `server.handleRequest(request, response)`: it answers `/health`, `/metrics` and the API, and returns false for anything else.

## Webhooks

The server can tell your backend what happens in rooms with a signed `POST`:

```ts
createCollabServer({
  secret,
  storage,
  webhooks: [{ url: 'https://app.example.com/hooks/editora', secret: process.env.WEBHOOK_SECRET, events: ['document.changed'] }]
});
```

| Event | Sent when | Fields |
| --- | --- | --- |
| `document.changed` | Someone changed the document. At most once per room every 5 seconds (`webhookOptions.changedInterval`), naming everyone since the last one. | `users: [{ id, name, role }]` |
| `document.saved` | The document was saved to storage. | |
| `change.refused` | A change was refused for the sender's role. | `users`, `reason` |
| `room.empty` | The last person left the room. | |

Every event also has `id` (the same on every retry: drop repeats), `type`, `room` and `at`. The body is JSON, and the headers are `Editora-Event`, `Editora-Delivery` (the id) and `Editora-Signature`. Check the signature on the raw body before you trust it:

```ts
import { verifyWebhook } from '@editora/collab-server';

app.post('/hooks/editora', express.text({ type: 'application/json' }), async (req, res) => {
  if (!(await verifyWebhook(req.body, req.get('editora-signature'), process.env.WEBHOOK_SECRET))) return res.sendStatus(401);
  const event = JSON.parse(req.body);
  // ...
  res.sendStatus(204);
});
```

`Editora-Signature` is `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">`. `verifyWebhook` refuses deliveries more than 5 minutes old (`{ tolerance }` in seconds), and takes a list of secrets while you rotate. Any 2xx answer counts as delivered. Other answers, and network errors, are retried 5 more times over about 6 minutes (after 1 s, 5 s, 25 s, then about 2 and 3 minutes). A 4xx other than 408, 409, 425 and 429 is not retried. Delivery never holds up a room: events queue (1,000 at most) and go out in the background. Failures that give up reach `webhookOptions.onError`, and the `log`.

## Close codes

| Code | Meaning | What the plugin does |
| --- | --- | --- |
| 4401 | No token, a bad one, or it expired | Gets a new token (when `token` is a function) and reconnects. Stops with an error if the server refuses the new token too, or if `token` is a string |
| 4403 | The token does not open this room, or the document was deleted (on Cloudflare also: no such project, or the project is disabled) | Stops with an error |
| 4409 | A change this role may not make | Reloads the shared copy |
| 4413 | Message or document over the size limit | Stops with an error |
| 4429 | Room is full | Stops with an error |
| 4430 | Too many messages too fast | Reconnects |
| 1001 | Server shutting down | Reconnects |

## Running it in production

### TLS

Browsers on an `https://` page only connect to `wss://`. Put the server behind a proxy that holds the certificate.

Caddy gets a certificate on its own and passes WebSockets through as they are:

```
collab.example.com {
	reverse_proxy 127.0.0.1:1234
}
```

nginx needs the upgrade headers, and timeouts longer than the server's 30-second ping:

```nginx
map $http_upgrade $connection_upgrade { default upgrade; '' close; }

server {
  listen 443 ssl;
  server_name collab.example.com;
  # ssl_certificate ... ssl_certificate_key ...

  location / {
    proxy_pass http://127.0.0.1:1234;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_set_header Host $host;
    proxy_read_timeout 1h;
    proxy_send_timeout 1h;
  }
}
```

Then point the editor at `wss://collab.example.com`. Set `ALLOWED_ORIGINS` to your app's origin, so other sites cannot open connections from their visitors' browsers.

### Keeping tokens out of logs

The plugin sends the token in the `Sec-WebSocket-Protocol` header, not the URL, so ordinary access logs (which record the URL) never contain it. If your proxy logs request headers, leave that one out. Tokens should still be short-lived (`expiresIn`, default 1 hour). When the plugin's `token` option is a function, it fetches a new one when the server says the old one has run out.

### Running more than one server

A room lives in the memory of one server: everyone editing a document must reach the same one. Send each room to the same server by its URL. The room is the URL's path and the token is not in the URL, so the path alone picks the server:

```nginx
upstream collab {
  hash $request_uri consistent;
  server 10.0.0.11:1234;
  server 10.0.0.12:1234;
}
```

Use `proxy_pass http://collab;` in the location above. All servers need the same secret and the same storage (Postgres or a key-value store, not each its own disk). On Kubernetes, put the same hashing in your ingress (ingress-nginx: `nginx.ingress.kubernetes.io/upstream-hash-by: "$request_uri"`).

When a server stops, its rooms move to the others: their clients reconnect there, the room is loaded from storage, and nothing typed is lost. When a server is added or comes back, the hash sends some rooms to it while the clients already connected elsewhere stay where they are: the room is open on two servers for a while. With Postgres that is safe. Each server reads the changes the other keeps, about once a second, and passes them on, so everyone still sees everyone's typing (up to a second later across the two). Saves merge instead of writing over each other. A client that moves from one to the other is not refused for what it brings along. Measured: two servers behind nginx, 20 busy rooms with people dropping their connection, one server stopped and brought back: nothing lost, nothing refused. With key-value storage, saves merge but changes are not passed between servers: avoid having a room on two servers (bring servers back when their rooms are quiet).

With `tokenTransport: 'query'` the token is part of the URL, and every person in a room would be sent to a different server. Hash on the path instead (`hash $uri consistent;`).

### Shutting down and backups

On SIGTERM the server closes every connection and saves every open room before it exits, which takes moments. Give it a few seconds (Kubernetes `terminationGracePeriodSeconds` of 15 or more). Clients reconnect on their own, and nothing is lost.

A server that dies without that (a crash, `kill -9`) loses nothing with file or Postgres storage: every change was kept before anyone else was sent it (measured: `kill -9` in the middle of typing, 20 busy rooms, nothing lost, nothing refused). With key-value storage it loses the changes not saved yet, from the last 2 to 10 seconds; the clients still have them, but the server cannot tell them from someone writing in another person's name, so every client of such a room is disconnected once (close code 4409) and loads the saved document again.

Back up the storage: `pg_dump -t editora_rooms`, or a copy of `DATA_DIR`. To rotate the signing secret, set `EDITORA_COLLAB_SECRET=new,old`, move your backend to the new secret, and drop the old one once the last tokens it signed have run out.

## Monitoring

`collab.stats()` returns what the server is doing: rooms in memory, open connections by role, and since start the connections signed in, sign-ins refused, messages, changes refused, saves, failed saves and time spent saving. With `metrics: true` (or `metrics: { token }`) the server also serves them at `GET <path>metrics` in the Prometheus format, for example `editora_collab_connections{role="reviewer"} 3`. Metrics name no rooms or people.

Watch `editora_collab_save_errors_total` (storage is failing; changes are kept in memory and saved again with the next change) and `editora_collab_changes_refused_total` (a jump usually means a client is out of date).

## Limits

`limits` defaults: messages up to 10 MB, documents up to 50 MB, 200 connections a room, 600 messages a connection every 10 seconds (presence messages: 600 more than the connection was sent, because y-websocket clients pass on every cursor move they hear).

## Capacity

Measured with the [load test](load/README.md) on one machine (Intel Core i7-9750H, 6 cores, Node 24), the clients and the server sharing it. Editors type 5 characters a second, reviewers suggest twice a second, and everyone's cursor moves with each change. Latency is from a change to another client seeing it.

| Load | Changes a second | Latency p50 / p99 | Server CPU | Server memory |
| --- | --- | --- | --- | --- |
| 100 documents, 5 people each (2 editors, 1 reviewer, 2 viewers) | 1,200 | 1–2 ms / 10–50 ms | 75% of one core | 0.7 GB |
| One document of 3,000 paragraphs, 2 editors, 10 reviewers, 5 viewers | 30 | 2–8 ms / 25 ms | 17% | 0.3 GB |
| One document with 200 people (40 editors, 10 reviewers, 150 viewers) | 60–80 | 0.5 s / 2 s | 55% | 0.2 GB |

- **The server runs on one core.** 1,200 changes a second, the most measured here, used three-quarters of it; plan on about that much per server, and beyond it add servers (rooms spread across them, see [Running more than one server](#running-more-than-one-server)). Memory is about 2 MB per open document of 100 paragraphs, held until 30 seconds after its last person leaves.
- **Big rooms cost more per change**: each change goes to everyone in the room. In the 200-person room the clients, on the same machine, could not keep up; the server was at about half a core, so the latency above is the clients', not the server's limit.
- **Reviewers cost more than editors**: each suggestion is checked against the document, about 1 to 3 ms in a long document (the slowest check is in the metrics, `editora_collab_check_max_seconds`).
- **Presence**: plain y-websocket clients send back every cursor move they hear, which multiplies the traffic of a busy room by its size. The Editora plugin sends only its user's own. With plain y-websocket clients, the 100-document load above had a p99 latency of 2 to 3 seconds instead of 50 ms.
- **In Docker with Postgres** (Docker Desktop on the same Mac, 2 CPUs for the server), about 480 changes a second stayed under 100 ms p99. A Linux host without the Docker Desktop VM does better.

What was checked to lose nothing, in Docker with Postgres: a restart in the middle of typing (`docker restart`), `kill -9` in the middle of typing, Postgres paused for 40 seconds (editing goes on, 3 ms p50; saves wait and retry), people dropping their connection and typing offline, and two servers behind nginx with one stopping and coming back. The figures above are without storage; keeping each change adds a write per change (see [Where documents are kept](#where-documents-are-kept)).

## Cloudflare

`@editora/collab-server/cloudflare` is a complete Worker:

- Each room is one Durable Object (`CollabRoom`). Documents are stored in it.
- Projects are kept in KV. Each project has its own signing secrets, limits, allowed origins and on/off switch.
- Clients connect to `wss://<host>/v1/<projectId>/<room>`. The plugin adds the room and token itself, so set `websocketUrl: 'wss://<host>/v1/<projectId>'`. The Worker passes the room the token's claims, never the token.
- The admin API lives at `/admin/projects`. Calls need the `ADMIN_TOKEN` secret as a Bearer token. It creates a project (and returns its secret and API key once), reads and updates projects, rotates and retires secrets and API keys, sets webhooks, deletes projects and reports room stats.
- The document API is at `https://<host>/api/<projectId>/rooms/...`, with the same calls as above and one of the project's API keys. Rooms are listed from an index in KV, which can lag by up to a minute. Webhooks are set per project, must be `https`, and are sent from the room's Durable Object: a delivery that keeps failing is retried for as long as the room stays loaded.

The ready-to-deploy service, with its `wrangler.toml` and steps, is in [`services/collab-cloud`](../../services/collab-cloud).

## What the server checks, and what it does not

- Every change from a reviewer is applied to a copy of the document first. The server then compares the copy with the current document. The text with every suggestion rejected must be unchanged. So must other people's suggestions and other people's comment anchors.
- A reviewer may only write under Yjs client ids that belong to them. The server records the owner of each client id the first time it is used.
- The comments map only takes threads and replies whose author is the token's user.
- Other top-level shared types are refused for reviewers unless `allowReviewerType` allows them.
- Presence (cursors, names) cannot be faked: the server rewrites each person's name and role from their token.
- The server cannot stop an editor from doing anything. Editor is the role for people you trust with the document.
- A reviewer's change that arrives while someone else restructures the same paragraph can, rarely, be refused. Their editor then reloads and they lose about a second of typing.
- The plugin sends the token in the WebSocket handshake's `Sec-WebSocket-Protocol` header, not the URL, so access logs that record URLs do not record tokens. It offers `editora-collab` and `editora-token.<token>`; the server answers `editora-collab`. A `token` query parameter is still accepted, for clients of your own. Keep tokens short-lived either way: a proxy set to log request headers would record them.
