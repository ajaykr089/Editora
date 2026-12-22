---
"@editora/collab-server": minor
---

Fixes found by load testing, and load metrics.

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
