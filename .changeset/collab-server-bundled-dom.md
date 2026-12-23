---
'@editora/collab-server': minor
---

Installing the server no longer brings in packages with known denial-of-service advisories (GHSA-42h4-gpjh-8xhf,
GHSA-qx47-vpjg-465w). The HTML parser it uses is built in, in a patched version, and `linkedom` is no longer a
dependency. HTML nested more than 256 levels deep is refused with 400 instead of failing with 500. New exports:
`ContentError`, `MAX_CONTENT_DEPTH`.
