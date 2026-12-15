---
"@editora/cli": patch
---

The help text groups its options by what they apply to (copying source, theme, registry build), with `--json`,
`--package-manager`, `--help` and `--version` under Options instead of under the block list, and says which commands
take `--json` (list, doctor, diff, upgrade, update, theme). The package now ships TypeScript declarations for its
programmatic API (`run`, `resolveTarget`, `listTargets`, `findPackageManager`, `installCommand` and the rest), for
`require` and `import` under NodeNext as well as bundler resolution.
