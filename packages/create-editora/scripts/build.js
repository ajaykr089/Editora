#!/usr/bin/env node
"use strict";

/* Copies each starter from examples/ into templates/<name>, the folder the published package ships.
 *
 * - Only files git knows about (tracked, or new and not ignored), so node_modules, dist and local settings stay out.
 *   Outside a git checkout it walks the folder and skips the usual build output instead.
 * - Lock files stay out: the new project gets one from whichever package manager installs it.
 * - .gitignore is written as _gitignore. npm reads a .gitignore inside a package as ignore rules and leaves the file
 *   itself out of the tarball; create-editora renames it back when it copies the template.
 * - A starter without a .gitignore gets a plain one.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { templates } = require("../lib/templates");

const packageDir = path.resolve(__dirname, "..");
const repoDir = path.resolve(packageDir, "..", "..");
const examplesDir = path.join(repoDir, "examples");
const outDir = path.join(packageDir, "templates");

const LOCK_FILES = new Set(["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"]);
const SKIP_DIRS = new Set(["node_modules", "dist", "build", ".svelte-kit", ".angular", ".vite", "coverage", "test-results", "playwright-report", ".git"]);
const DEFAULT_GITIGNORE = ["node_modules", "dist", "build", ".env", ".env.*", "!.env.example", "*.log", ".DS_Store", ""].join("\n");

function gitFiles(dir) {
  const result = spawnSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "."], { cwd: dir, encoding: "utf8" });
  if (result.status !== 0 || result.error) return null;
  // --cached lists files deleted from the working tree too: keep only the ones that are there.
  return result.stdout.split("\0").filter(Boolean).filter((file) => fs.existsSync(path.join(dir, file)));
}

function walkFiles(dir, prefix = "") {
  const files = [];
  for (const entry of fs.readdirSync(path.join(dir, prefix), { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) files.push(...walkFiles(dir, relative));
    } else if (entry.isFile()) {
      files.push(relative);
    }
  }
  return files;
}

function buildTemplate(template) {
  const sourceDir = path.join(examplesDir, template.source);
  if (!fs.existsSync(path.join(sourceDir, "package.json"))) {
    throw new Error(`create-editora: examples/${template.source} has no package.json`);
  }
  const files = (gitFiles(sourceDir) || walkFiles(sourceDir))
    .filter((file) => !LOCK_FILES.has(path.basename(file)))
    .sort();

  const targetDir = path.join(outDir, template.name);
  let hasGitignore = false;
  for (const file of files) {
    const base = path.basename(file);
    const targetName = base === ".gitignore" ? path.join(path.dirname(file), "_gitignore") : file;
    if (file === ".gitignore") hasGitignore = true;
    const target = path.join(targetDir, targetName);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(sourceDir, file), target);
  }
  if (!hasGitignore) fs.writeFileSync(path.join(targetDir, "_gitignore"), DEFAULT_GITIGNORE);
  return files.length + (hasGitignore ? 0 : 1);
}

function build() {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const counts = templates.map((template) => `${template.name} ${buildTemplate(template)}`);
  console.log(`create-editora: templates built (${counts.join(", ")} files)`);
}

if (require.main === module) build();

module.exports = { build };
