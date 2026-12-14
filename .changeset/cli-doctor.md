---
"@editora/cli": minor
---

`editora doctor` checks a project's Editora setup and prints the command that fixes each problem: @editora packages in
package.json but not installed, installed versions that miss package.json or a package's peers (@editora/react and
@editora/core, for example), a package that defines custom elements loaded in two versions (following what the app
really loads, through nested node_modules and pnpm's store), react and react-dom of different versions, stylesheets no
source file imports (fixed with `editora add <name> --write`), and Next.js app/ files that import the editor without
'use client'. It only reads, exits with status 1 when a check fails, and `--json` prints the report.
