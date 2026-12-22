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

The answer holds the project's `secret` and its `websocketUrl`. The secret is shown only here, so store it in the app's backend. The backend signs tokens with it (`createToken` from `@editora/collab-server`, or any HS256 JWT library). The editor connects with:

```js
collaboration: { websocketUrl: '<websocketUrl>', roomName: 'doc-123', token: () => fetch('/api/collab-token?doc=123').then((r) => r.text()) }
```

## Admin API

Every call needs `authorization: Bearer <ADMIN_TOKEN>`.

| Call | Does |
| --- | --- |
| `POST /admin/projects` | Create a project: `name`, `limits`, `allowedOrigins`. Returns its secret once. |
| `GET /admin/projects/<id>` | Read a project (without secrets). |
| `PATCH /admin/projects/<id>` | Change `name`, `limits`, `allowedOrigins`, or `disabled` (true refuses every new connection). |
| `DELETE /admin/projects/<id>` | Delete a project. Its rooms stop accepting connections. |
| `POST /admin/projects/<id>/secrets` | Rotate: returns a new secret. Tokens signed with the previous one keep working until you retire it. |
| `DELETE /admin/projects/<id>/secrets/previous` | Retire the previous secret. |
| `GET /admin/projects/<id>/rooms/<room>` | Room stats: whether it is open, and its connection count. |

`GET /health` answers `ok`.

## Run it locally

```bash
cp .dev.vars.example .dev.vars   # sets ADMIN_TOKEN for local use
npx wrangler@4 dev
```

The admin API is then at `http://localhost:8787/admin/projects` and rooms are at `ws://localhost:8787/v1/<projectId>/<room>`. Local KV and Durable Object data stay in `.wrangler/`.
