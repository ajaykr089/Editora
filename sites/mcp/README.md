# mcp.editorakit.dev: the hosted Editora MCP server

A Cloudflare Worker that serves the tools of `npx @editora/cli mcp` over the MCP
streamable HTTP transport, for clients that can't run `npx` (claude.ai, web assistants) or
would rather not install anything. Endpoint: `https://mcp.editorakit.dev/mcp`.

User docs: [AI usage → MCP server](https://docs.editorakit.dev/docs/ai-usage#mcp-server).

## How it works

| Piece | File | Notes |
| --- | --- | --- |
| Tools | `packages/cli/lib/mcp-core.js`, `mcp-editor.js` | Shared with the local server. Remote mode swaps `copy_components` for `get_copy_files` and adds `search_docs` and `get_doc_page`. The editor tools answer from the `editor` part of the copy index (`packages/cli/lib/editor-index.js`: the plugins README catalog table, each plugin's options type, the React editor's props). |
| Resources | `packages/cli/lib/mcp-core.js` | `editora://components` (catalog), `editora://components/{name}/api` (template), `editora://editor/plugins`, `editora://editor/plugins/{name}` (template), `editora://editor/props`, and every docs page by its URL, 100 per `resources/list` page. |
| Prompts | `packages/cli/lib/mcp-editor.js` | `add-rich-text-editor`, `build-ui-with-editora`, `editora-theming`. |
| Transport | `src/worker.js` | Stateless: one JSON-RPC message per POST, answered with JSON. No sessions; GET and DELETE on `/mcp` answer 405. |
| Data | `scripts/build.mjs` → `dist/data`, `dist/assets` | The copy index, the docs search index and `meta.json` are bundled into the Worker and parsed once when an isolate starts. The 615 copyable sources and the docs pages are static assets, read through the `ASSETS` binding (`run_worker_first`) when a tool needs them. Nothing is fetched from GitHub. |
| Search | `src/docs-build.js`, `src/docs.js` | A tf-idf index built at deploy time; prefix matches count half. |

Everything served comes from the commit the Worker was built from. `GET /health` reports that
commit, the CLI version the tools come from, and the build time.

## Develop

```bash
cd sites/mcp
npm ci
npm run build                # dist/assets from this checkout
npm test                     # calls the Worker's fetch handler in Node
npm run dev                  # wrangler dev on http://localhost:8787 (Workers runtime)
npm run check:bundle         # bundle size: about 230 KB gzipped (with both indexes) plus the assets
```

CI runs `node sites/mcp/scripts/build.mjs && node --test sites/mcp/test/*.test.js` with no install.
The core's own tests are in `packages/cli/test/mcp-core.test.js`. One of them checks that
`get_copy_files` returns byte for byte what `copy_components` writes.

Try a client against `npm run dev`:

```bash
npx @modelcontextprotocol/inspector     # Transport: Streamable HTTP, URL: http://localhost:8787/mcp
claude mcp add --transport http editora-dev http://localhost:8787/mcp
```

## Deploy

A Cloudflare Workers project connected to the GitHub repository, the same way as the main site:

| Setting | Value |
| --- | --- |
| Worker name | `editorakit-mcp` |
| Root (path) | `sites/mcp` |
| Build command | `npm ci && npm run build` |
| Deploy command | `npx wrangler deploy` |
| Production branch | `main` |
| Preview builds | Off |
| Build watch paths | `sites/mcp/*`, `packages/cli/*`, `packages/ui-core/src/*`, `packages/ui-react/*`, `examples/editora-docs/docs/*` |
| Custom domain | `mcp.editorakit.dev` |

The watch paths matter. The Worker serves sources and docs from its last build, so a
change to a component or a docs page only reaches it when one of these paths changes.
Workers Builds sets `WORKERS_CI_COMMIT_SHA`, which the build records as the commit.

After a deploy, check it:

```bash
curl -s https://mcp.editorakit.dev/health
curl -s -X POST https://mcp.editorakit.dev/mcp -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Limits

| Limit | Value | Where |
| --- | --- | --- |
| Requests per address | 120 a minute, then `429` with `Retry-After: 60` | `ratelimits` in `wrangler.jsonc`, `src/limiter.js`, `RATE_LIMIT` in `src/constants.js` |
| Message size | 64 KB, also when the body is streamed without `Content-Length` (`413`) | `MAX_BODY` |
| Source files read per call | 40, the rest listed for a follow-up call | `MAX_FILES_PER_CALL` in `src/env.js` |
| Answer size | About 180,000 characters; longer copies come in parts | `OUTPUT_LIMIT` in `mcp-core.js` |
| Names per call | 30; strings 100 to 500 characters depending on the field | `mcp-core.js` |

Two limits apply, and a request must pass both:

- **Per isolate** (`src/limiter.js`): an exact count for the requests one Worker isolate
  serves, kept in memory. It costs no I/O.
- **The binding**: Cloudflare's rate limiter, shared across a location. It counts per machine
  and syncs in the background, so on its own it lets bursts through. At launch, 450 pings
  from one address in under a minute were all allowed against a limit of 120.

Together they stop scraping and runaway agents. They're still not an exact global quota:
traffic spread over many isolates or locations can pass more than 120. A strict limit would
need a Durable Object, which adds a round trip and a billed request to every call.

`/health` reports `rateLimit.binding`: `false` means the binding isn't attached, and the log
warns once per isolate. Every refused request logs `{"outcome":"rate limited","by":"isolate"}`
or `"by":"binding"`, so Workers Logs show which limit is doing the work.

The 40-file cap keeps a call under the free plan's 50 subrequests, in case reads through the
`ASSETS` binding count toward that limit. Files read once stay in memory for the life of the isolate.

On the free plan (100,000 requests a day, 10 ms CPU per request), a request uses about 1 to 3 ms of CPU
(measured in Node). Parsing the indexes and compiling the search code, which takes about 25 ms, happens
once at isolate startup (`src/env.js` runs one warm-up search). Startup has its own, larger limit.

## Usage

Each answered request writes one data point to Workers Analytics Engine (the `USAGE` binding,
dataset `editorakit_mcp`): the method, the tool, the outcome and the time taken. For a
`search_docs` call that found nothing, it also writes the search's words (`src/usage.js`),
so missing pages can be written and [synonyms](src/docs.js) added. It writes no address.
Without the binding nothing is written, and a failed write never fails a request.
`/health` reports `usage: true` when the binding is attached.

To read the counts for the last 7 days (or another number of days, up to 90):

```bash
CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... node scripts/usage.mjs 7
```

The token needs the **Account Analytics: Read** permission. The dataset appears after the
first request to the deployed server. On the free plan, Analytics Engine takes up to 100,000
data points a day, the same as the request limit.

## Security

- The server reads public data only: Editora's own sources and docs. It has no secrets,
  no sign-in and no cookies, so it allows requests from any origin. The MCP spec's Origin check
  protects local servers from DNS rebinding, which doesn't apply here.
- Names and paths from clients only select entries in the build's own indexes. A lookup never reaches
  `Object.prototype`, and a `dir` must be a relative folder, never an absolute, home or `..` path.
- Logs record the method, the tool name, the outcome and the time, never arguments or answers.
  A fault inside a tool is logged with its stack and answered with a generic message.
- Usage counts (below) add one argument: the words of a `search_docs` call that found nothing.
  Emails and long numbers are replaced before they're written. The landing page says so.
- `/` is a static page with a `default-src 'none'` content security policy. `/robots.txt` keeps
  crawlers off `/mcp`.
