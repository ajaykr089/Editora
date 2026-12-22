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
- The README has a Capacity section with measured numbers, and what a crash or a returning server loses.
