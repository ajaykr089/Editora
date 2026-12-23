---
'@editora/collab-server': patch
---

While the database cannot be reached, the server waits a few seconds before it closes the connections of a document it could not load. Clients came back several times a second each.

A document that could not be loaded is loaded again for the next connection. Before, it stayed locked for as long as anyone kept trying, even after the database was back.
