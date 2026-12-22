#!/usr/bin/env node
/* Builds the Worker's static assets (dist/assets, served only through the ASSETS binding):
 *
 *   sources/<file>    every file in the copy index, so copies never depend on GitHub
 *   docs/<path>       the current docs pages (examples/editora-docs/docs), as Markdown
 *
 * and the data bundled into the Worker itself (dist/data, parsed once per isolate at startup):
 *
 *   copy-index.json   the copy index of ui-core/ui-react at this checkout (packages/cli/lib/copy-index.js)
 *   docs-index.json   the search index for search_docs, and the URL of every page
 *   meta.json         the CLI version the tools come from, the commit, the build time
 *
 * Sources and docs come from the same checkout as the index, so they always match it.
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildDocsIndex } from "../src/docs-build.js";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..", "..", "..");
const packagesDir = path.join(repo, "packages");
const docsDir = path.join(repo, "examples", "editora-docs", "docs");
const out = path.resolve(here, "..", "dist", "assets");
const data = path.resolve(here, "..", "dist", "data");
const { buildIndex, sha256 } = require(path.join(packagesDir, "cli", "lib", "copy-index.js"));

const git = (args) => {
  try {
    return execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};
// Cloudflare Workers Builds sets WORKERS_CI_COMMIT_SHA; locally it is HEAD, marked when the sources differ from it.
let commit = process.env.WORKERS_CI_COMMIT_SHA || git(["rev-parse", "HEAD"]) || null;
if (commit && !process.env.WORKERS_CI_COMMIT_SHA && git(["status", "--porcelain", "--", "packages/ui-core/src", "packages/ui-react/src", "packages/ui-react/blocks", "examples/editora-docs/docs"])) {
  commit = `${commit}-dirty`;
}

for (const dir of [out, data]) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

const index = buildIndex(packagesDir, { commit });
let bytes = 0;
for (const [file, info] of Object.entries(index.files)) {
  const text = fs.readFileSync(path.join(packagesDir, file), "utf8");
  if (sha256(text) !== info.sha256) throw new Error(`${file} changed while the index was built; run the build again.`);
  const target = path.join(out, "sources", file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text);
  bytes += text.length;
}
fs.writeFileSync(path.join(data, "copy-index.json"), JSON.stringify(index));

const pages = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.mdx?$/.test(entry.name) && !entry.name.startsWith("_")) {
      pages.push({ path: path.relative(docsDir, full).split(path.sep).join("/"), text: fs.readFileSync(full, "utf8") });
    }
  }
};
walk(docsDir);
pages.sort((a, b) => a.path.localeCompare(b.path));
const docsIndex = buildDocsIndex(pages, { commit });
for (const page of pages) {
  if (!docsIndex.pages.some((entry) => entry.path === page.path)) continue;
  const target = path.join(out, "docs", page.path);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, page.text);
}
fs.writeFileSync(path.join(data, "docs-index.json"), JSON.stringify(docsIndex));
const cliVersion = JSON.parse(fs.readFileSync(path.join(packagesDir, "cli", "package.json"), "utf8")).version;
fs.writeFileSync(path.join(data, "meta.json"), JSON.stringify({ version: cliVersion, commit, built: new Date().toISOString() }));

const size = (file) => `${Math.round(fs.statSync(path.join(data, file)).size / 1024)} KB`;
console.log(`editora mcp: ${Object.keys(index.files).length} sources (${Math.round(bytes / 1024)} KB), ${docsIndex.pages.length} docs pages, copy-index.json ${size("copy-index.json")}, docs-index.json ${size("docs-index.json")}, commit ${commit || "none"}`);
