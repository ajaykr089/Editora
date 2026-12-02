// Copies the shared design tokens (src/styles/tokens.css) to the docs site, so the home page, the docs and
// Storybook's chrome use one palette. Run on every build; `--check` fails when the docs copy is stale
// (for CI). The Storybook manager theme takes plain values, so .storybook/manager.ts lists them by hand
// with a pointer back here.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(
  new URL("../src/styles/tokens.css", import.meta.url),
);
const target = fileURLToPath(
  new URL(
    "../../../examples/editora-docs/src/css/editora-tokens.css",
    import.meta.url,
  ),
);
const header =
  "/* Copied from sites/web/src/styles/tokens.css by sites/web/scripts/sync-shared-tokens.mjs.\n   Edit the original and run `npm run build:tokens` in sites/web. */\n";
const expected = header + readFileSync(source, "utf8");

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(target, "utf8");
  } catch {}
  if (current !== expected) {
    console.error(
      "examples/editora-docs/src/css/editora-tokens.css is out of date: run npm run build:tokens in sites/web",
    );
    process.exit(1);
  }
  console.log("shared tokens in sync");
} else {
  writeFileSync(target, expected);
  console.log("shared tokens copied to the docs");
}
