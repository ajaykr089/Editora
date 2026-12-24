#!/usr/bin/env node
/**
 * Hosting services build from a shallow clone: only the newest commit. Every page then seems to have changed
 * in that commit, so "last updated" and the sitemap dates are wrong. This fetches the rest of the history.
 * If that fails the build goes on, and docusaurus.config.ts leaves the dates out.
 */
const { execFileSync } = require("child_process");

const REPOSITORY = "https://github.com/ajaykr089/Editora.git";
const git = (...args) => execFileSync("git", args, { encoding: "utf8", timeout: 180000, stdio: ["ignore", "pipe", "pipe"] }).trim();
const isShallow = () => git("rev-parse", "--is-shallow-repository") === "true";

try {
  if (!isShallow()) {
    console.log("Git history is complete.");
  } else {
    const head = git("rev-parse", "HEAD");
    for (const remote of ["origin", REPOSITORY]) {
      try {
        git("fetch", "--unshallow", "--no-tags", remote, head);
      } catch (error) {
        console.warn(`Could not fetch the git history from ${remote === REPOSITORY ? remote : "origin"}.`);
      }
      if (!isShallow()) break;
    }
    console.log(isShallow() ? "Git history is incomplete: pages will have no dates." : "Fetched the full git history.");
  }
} catch (error) {
  console.warn("Git is not available: pages will have no dates.");
}
