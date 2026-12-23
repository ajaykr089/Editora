---
'@editora/ui-core': patch
'@editora/icons': patch
'@editora/ui-editor': patch
'@editora/ui-react': patch
'@editora/react-icons': patch
'@editora/cli': patch
---

The examples in the READMEs work as written again. The CDN import map lacked `@editora/icons/renderer`, so a page made
from it registered no component at all: add that line if you copied the map. Links in the `@editora/ui-react` README
pointed at a placeholder.
