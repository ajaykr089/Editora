---
"@editora/cli": minor
---

`editora upgrade` moves every @editora package in package.json to its latest release in one install, so packages that
are released together (core, plugins, react, themes...) stay in step. It asks the registry npm is configured with,
keeps each range's style (^, ~ or an exact version, with --save-exact or --exact for the package manager), leaves
workspace:, file: and git ranges alone, and flags moves to a new major or a new 0.x minor as breaking. `upgrade core
react` limits it to some packages; --dry-run prints the plan and --json the report.
