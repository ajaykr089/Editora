# @editora/collab-server

## 0.1.0

### Minor Changes

- 8c4dec7: New package: a sync server for `@editora/collaboration` that enforces roles. Your backend signs a short-lived token for each person, naming their room and their role. The server checks every change against that role before anyone else sees it. Editors can change anything. Reviewers can only suggest (tracked changes in their own name) and comment in their own name. Viewers can only read. Run it with `npx editora-collab-server`, inside your own Node server with `createCollabServer`, or on Cloudflare Workers with a Durable Object per room, projects, per-project secrets and limits, and an admin API.

  Documents can be kept on disk (`fileStorage`), in Postgres (`postgresStorage(pool)`, or `DATABASE_URL` for the command line) or in any key-value store such as Redis, S3 or R2 (`keyValueStorage({ get, set })`), with no extra dependencies.

  `collab.stats()` and an optional Prometheus `/metrics` endpoint report rooms, connections by role, refusals and saves. A Dockerfile and a compose file with Postgres are included.
