---
"@editora/cli": minor
---

`editora update` brings copied components (from `add --copy`) up to date with the source the CLI copies from now and
keeps your edits: files only upstream changed are replaced, files only you changed are left alone, new upstream files
are added, and files you both changed are merged line by line. The merge base is the file as it was first copied,
rebuilt from the commit editora.json records and checked against the recorded hash; lines both sides changed get
git-style conflict markers and the run exits with status 1. Copies made with --source now record the checkout's
commit when its sources are committed, so they can be updated the same way.
