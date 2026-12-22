# Load test

Real y-websocket clients against a running sync server, then a check that nothing was lost. It is not published with the package: run it from this repository.

```bash
npm run build                    # the clients sign their tokens with dist/
EDITORA_COLLAB_SECRET=... node load/run.mjs --url ws://127.0.0.1:1234 --metrics http://127.0.0.1:1234/metrics
```

The secret must be the server's, so the clients can sign their own tokens. Run the clients on a different machine from the server when you can: on one machine they compete for the same cores.

## What the clients do

Each room gets editors, reviewers and viewers. The first editor writes the starting document (`--paragraphs` blocks of plain and bold text), then everyone works until `--duration` is up:

- editors type a character into plain text (`--rate` a second each);
- reviewers suggest an insertion, or a deletion of up to three characters (`--review-rate` a second each), marked as the track-changes plugin marks them;
- everyone moves their cursor with each change, and viewers every 2 seconds;
- with `--churn N`, each client drops its connection about N times a minute, keeps working offline for 2 to 10 seconds, and comes back.

Each client types its own character (from Unicode's private use area), so at the end the test can count every client's characters on the server. When the server refuses a change (close code 4409), the client does what the editor does: it drops its copy and loads the server's again.

## What it checks

When typing stops, every client reconnects and the test waits until all copies agree with the server's, or `--settle` milliseconds pass. Then:

- every client's copy matches the server's (a newcomer's copy);
- every character each client typed is on the server, and the document is exactly the starting text plus them;
- no change was refused, since every change the clients make is allowed for their role.

The exit code is 0 when all of that holds. While it runs it prints, every 5 seconds: clients synced and open, changes a second, how long edits and suggestions took to reach everyone else (p50 and p99), refusals, reconnects and close codes. With `--metrics` it also prints the server's CPU, memory, event-loop delay and slowest check.

## Options

| Option | Default | |
| --- | --- | --- |
| `--url` | `ws://127.0.0.1:1234` | The server. |
| `--secret` | `EDITORA_COLLAB_SECRET` | The server's signing secret. |
| `--rooms` | 10 | Rooms (documents). |
| `--editors`, `--reviewers`, `--viewers` | 2, 1, 2 | People in each room. |
| `--paragraphs` | 100 | Size of the starting document. |
| `--duration` | 60 | Seconds of typing. |
| `--ramp` | 10 | Seconds over which clients join. |
| `--rate`, `--review-rate` | 5, 2 | Changes a second, per editor and per reviewer. |
| `--churn` | 0 | Dropped connections a minute, per client. |
| `--own-presence` | 0 | 1: pass on only the client's own presence, as the Editora plugin does. 0: pass on every presence update heard, as a plain y-websocket client does. |
| `--workers` | cores − 2, at most 8 | Processes running the clients. |
| `--settle` | 60000 | Milliseconds to wait for copies to agree once typing stops. |
| `--metrics`, `--metrics-token` | | The server's `/metrics`, to print its load. |
| `--out` | | Write the results as JSON. |
| `--label` | | A name for the run. |

Latency is measured from the moment a change was made to the moment another client saw it, so with `--churn` it includes the time a client spent offline. Read latency from runs without churn.
