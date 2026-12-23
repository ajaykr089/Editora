---
'@editora/pdf': minor
---

`fonts.load` is asked for a font only when a document has characters the others cannot show, so an app need not load a Chinese font for every export. The command line finds a font on the computer by itself (`--no-system-fonts` turns that off). `fontCovers()` says which characters a font file has.
