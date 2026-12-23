# Editora hosted sync service

[`@editora/collab-server`](../../packages/collab-server) on Cloudflare Workers. It runs real-time collaboration for any number of apps ("projects"). Each project has its own signing secrets, limits and allowed origins. The server checks every change against the user's role (editor, reviewer, viewer) before anyone else sees it.

- One Durable Object per room. Every connection to a document meets in one place, and the document is stored there.
- Projects live in a KV namespace and are managed through an admin API.
- The Worker is the package's `cloudflare` entry, unchanged. `src/worker.ts` only points wrangler at it.

Billing is not included. Limits are per project (connections per room, message and document size, message rate).

Not on Cloudflare? The same server runs anywhere Node does, alone or in Docker with Postgres: see [Running it in production](../../packages/collab-server/README.md#running-it-in-production).

## Deploy

You need a Cloudflare account with Workers (Durable Objects with SQLite storage are on the free plan).

```bash
cd services/collab-cloud
npx wrangler@4 login
./scripts/deploy.sh
```

The first run:

1. creates the `PROJECTS` KV namespace and writes its ids into `wrangler.toml`;
2. asks for `ADMIN_TOKEN`, the secret for the admin API (32+ characters, for example from `openssl rand -hex 32`);
3. deploys.

Later runs only deploy. To serve it on your own domain, for example `collab.example.com`, add a route or custom domain to `wrangler.toml` or in the Cloudflare dashboard.

## Create a project

```bash
curl -X POST https://<worker-host>/admin/projects \
  -H "authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' \
  -d '{"name": "Acme docs", "allowedOrigins": ["https://app.acme.com"], "limits": {"maxConnections": 50}}'
```

The answer holds the project's `secret`, its `apiKey`, its `websocketUrl` and its `apiUrl`. The secret and the API key are shown only here, so store them in the app's backend. The backend signs tokens with it (`createToken` from `@editora/collab-server`, or any HS256 JWT library). The editor connects with:

```js
collaboration: { websocketUrl: '<websocketUrl>', roomName: 'doc-123', token: () => fetch('/api/collab-token?doc=123').then((r) => r.text()) }
```

## Admin API

Every call needs `authorization: Bearer <ADMIN_TOKEN>`.

| Call | Does |
| --- | --- |
| `POST /admin/projects` | Create a project: `name`, `limits`, `allowedOrigins`, `webhooks`. Returns its secret and API key once. |
| `GET /admin/projects/<id>` | Read a project (without secrets, API keys or webhook secrets). |
| `PATCH /admin/projects/<id>` | Change `name`, `limits`, `allowedOrigins`, `webhooks` (`[{ url, secret, events? }]`, https only, at most 10), or `disabled` (true refuses every new connection and API call). |
| `DELETE /admin/projects/<id>` | Delete a project. Its rooms stop accepting connections. |
| `POST /admin/projects/<id>/secrets` | Rotate: returns a new secret. Tokens signed with the previous one keep working until you retire it. |
| `DELETE /admin/projects/<id>/secrets/previous` | Retire the previous secret. |
| `POST /admin/projects/<id>/api-keys` | Rotate: returns a new document API key. The previous one keeps working until you retire it. |
| `DELETE /admin/projects/<id>/api-keys/previous` | Retire the previous API key. |
| `GET /admin/projects/<id>/rooms/<room>` | Room stats: whether it is open, and its connection count. |

`GET /health` answers `ok`.

## Document API

A backend reads and changes documents at `<apiUrl>/rooms/<room>` with `Authorization: Bearer <apiKey>`: `GET` (`{ html, text, version }`), `PUT` (`{ html, author?, version? }`), `POST .../suggest` (`{ html, author }`, as tracked suggestions), `DELETE`, and `GET <apiUrl>/rooms?prefix=` to list. The calls, and the webhooks a project can send, are described in the [package README](../../packages/collab-server/README.md#reading-and-changing-documents-from-your-backend). Projects created before the API have no API key: create one with `POST /admin/projects/<id>/api-keys`.

## Going live

A checklist for the first deploy to a real domain:

1. **Deploy** with `./scripts/deploy.sh` (above), and keep `ADMIN_TOKEN` in a password manager: it is the only way into the admin API.
2. **Domain.** Add a custom domain for the Worker, for example `collab.example.com`, so the editor connects to `wss://collab.example.com/v1/<projectId>`. `curl https://collab.example.com/health` should answer `ok`.
3. **One project per app**, with `allowedOrigins` set to the app's own origins. Without it, any web page that gets hold of a token can use it.
4. **Store the project's secret only in the app's backend**, and sign short-lived tokens there (`expiresIn` of 10 to 60 minutes; the editor asks for a new one when it runs out). Give each person the role they should have: `viewer` and `reviewer` are enforced by the server, not by the editor.
5. **Limits.** Set `limits.maxConnections` to the most people you expect in one document. The other defaults (10 MB messages, 50 MB documents, 600 messages a connection every 10 seconds) suit most apps.
6. **Try it** with two browsers on one document: an editor's change appears for a viewer, the viewer's editor is read-only, and a reviewer's typing shows as suggestions. Then run the load test against it for a minute, from this repository:

   ```bash
   cd packages/collab-server && npm run build
   EDITORA_COLLAB_SECRET=<project secret> npm run load -- --url wss://collab.example.com/v1/<projectId> --rooms 5 --duration 60
   ```

   It should end with `OK`. Use a test project for this and delete it afterwards: its rooms keep the test documents.
7. **Watch** the Worker and its Durable Objects in the Cloudflare dashboard (requests, errors, CPU time). There is no `/metrics` endpoint on Cloudflare; `GET /admin/projects/<id>/rooms/<room>` shows a room's connections.
8. **Rotating a secret:** `POST /admin/projects/<id>/secrets`, deploy the new secret to the app's backend, and once tokens signed with the old one have expired, `DELETE /admin/projects/<id>/secrets/previous`.

## Run it locally

```bash
cp .dev.vars.example .dev.vars   # sets ADMIN_TOKEN for local use
npx wrangler@4 dev
```

The admin API is then at `http://localhost:8787/admin/projects` and rooms are at `ws://localhost:8787/v1/<projectId>/<room>`. Local KV and Durable Object data stay in `.wrangler/`.
