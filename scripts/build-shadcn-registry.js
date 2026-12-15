#!/usr/bin/env node
/* Writes the shadcn registry of Editora UI (packages/cli/lib/shadcn.js) into the docs site's static folder, so the
 * site serves https://editora-ecosystem.netlify.app/r/registry.json and /r/<name>.json:
 *
 *   npx shadcn@latest add https://editora-ecosystem.netlify.app/r/button.json
 *
 * The docs build runs it (prebuild); the output is not committed. Usage: node scripts/build-shadcn-registry.js [outDir]
 */
const path = require("path");
const { writeShadcnRegistry } = require("../packages/cli/lib/shadcn");

const root = path.resolve(__dirname, "..");
const outDir = path.resolve(process.argv[2] || path.join(root, "examples/editora-docs/static/r"));

writeShadcnRegistry(outDir, { source: root }).then(
  ({ names, skipped }) => {
    console.log(`shadcn registry: ${names.length} items in ${path.relative(root, outDir)}`);
    if (skipped.length) console.log(`  not included (they import the whole @editora/ui-core catalogue, as with --copy): ${skipped.join(", ")}`);
  },
  (error) => {
    console.error(error);
    process.exitCode = 1;
  }
);
