// Copies what the home page and the docs share to the docs site: the design tokens (src/styles/tokens.css),
// so the home page, the docs and Storybook's chrome use one palette, and the analytics consent script
// (public/consent.js). Run on every build; `--check` fails when a docs copy is stale (for CI).
// The Storybook manager theme takes plain values, so .storybook/manager.ts lists them by hand with a
// pointer back here.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const repo = new URL("../../../", import.meta.url);
const copies = [
  {
    from: "sites/web/src/styles/tokens.css",
    to: "examples/editora-docs/src/css/editora-tokens.css",
    header:
      "/* Copied from sites/web/src/styles/tokens.css by sites/web/scripts/sync-shared-tokens.mjs.\n   Edit the original and run `npm run build:tokens` in sites/web. */\n",
  },
  {
    from: "sites/web/public/consent.js",
    to: "examples/editora-docs/static/consent.js",
    header: "",
  },
];
const path = (file) => fileURLToPath(new URL(file, repo));

let stale = false;
for (const { from, to, header } of copies) {
  const expected = header + readFileSync(path(from), "utf8");
  if (!process.argv.includes("--check")) {
    writeFileSync(path(to), expected);
    console.log(`${from} copied to the docs`);
    continue;
  }
  let current = "";
  try {
    current = readFileSync(path(to), "utf8");
  } catch {}
  if (current !== expected) {
    console.error(
      `${to} is out of date: run npm run build:tokens in sites/web`,
    );
    stale = true;
  }
}
if (stale) process.exit(1);
if (process.argv.includes("--check")) console.log("shared files in sync");
