/* `editora update`: brings copied components up to date with the source the CLI copies from now, keeping your edits.
 *
 * Every file editora.json recorded is one of (as `editora diff` sees them):
 *   up-to-date, local (only you changed it)        left alone
 *   update (only upstream changed it), new         written
 *   missing (you deleted it)                       left deleted
 *   conflict (both changed it)                     merged: the file as it was copied is rebuilt from the commit
 *                                                  editora.json records, checked against the recorded hash, and
 *                                                  the three versions are merged line by line. Stretches both
 *                                                  sides changed get git-style conflict markers.
 * A file whose copied version cannot be rebuilt (a --registry copy, an old commit that cannot be downloaded) is left
 * as it is and reported.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { planCopies } = require("./diff");
const { download, CONFIG_FILE } = require("./copy");
const { sha256 } = require("./copy-index");
const { merge3 } = require("./merge3");

/** The source of `file` (a path under packages/) at `commit`, or null when it cannot be had. */
async function sourceAt(file, commit, { source, repo, fetch, registry }) {
  if (!commit || registry) return null;
  if (source) {
    const result = spawnSync("git", ["-C", path.resolve(source), "show", `${commit}:packages/${file}`], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
    return result.status === 0 ? result.stdout : null;
  }
  if (!repo) return null;
  try {
    return await (fetch || download)(`https://raw.githubusercontent.com/${repo}/${commit}/packages/${file}`);
  } catch {
    return null;
  }
}

/**
 * Plans and (unless dryRun) applies the update. Returns { components, from, to, files: [{ file, status }], packages }
 * with status one of up-to-date, local, updated, added, merged, conflict, kept (could not merge), missing.
 */
async function updateCopies(names, options) {
  const projectDir = options.projectDir;
  const plan = await planCopies(names, options);
  const { config, saved, planned } = plan;
  const recorded = { ...(saved.files || {}) };
  const files = [];

  for (const [file, entry] of [...planned].sort(([a], [b]) => a.localeCompare(b))) {
    const abs = path.join(projectDir, file);
    const was = recorded[file];
    const write = (text) => {
      if (options.dryRun) return;
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, text);
    };
    if (!fs.existsSync(abs)) {
      if (was) {
        files.push({ file, status: "missing" });
      } else {
        write(entry.content);
        recorded[file] = entry.hash;
        files.push({ file, status: "added" });
      }
      continue;
    }
    const local = fs.readFileSync(abs, "utf8");
    const localHash = sha256(local);
    if (localHash === entry.hash) {
      recorded[file] = entry.hash;
      files.push({ file, status: "up-to-date" });
      continue;
    }
    const upstreamChanged = was ? entry.hash !== was : true;
    const localChanged = was ? localHash !== was : true;
    if (!upstreamChanged) {
      files.push({ file, status: "local" });
      continue;
    }
    if (!localChanged) {
      write(entry.content);
      recorded[file] = entry.hash;
      files.push({ file, status: "updated" });
      continue;
    }
    // Both changed: rebuild the copied version, the merge base.
    const old = await sourceAt(entry.source, saved.commit, { source: options.source, repo: plan.repo, fetch: options.fetch, registry: options.registry || saved.registry });
    const base = old === null ? null : entry.rebuild(entry.source, old);
    if (base === null || !was || sha256(base) !== was) {
      files.push({ file, status: "kept", reason: old === null ? "the copied version could not be downloaded" : "the copied version could not be rebuilt exactly" });
      continue;
    }
    const merged = merge3(base, local, entry.content, { yours: "yours", base: `as copied (${String(saved.commit).slice(0, 8)})`, upstream: `upstream (${String(plan.commit || "").slice(0, 8)})` });
    write(merged.text);
    // The new base for later merges is what upstream has now; your edits on top show as local changes.
    recorded[file] = entry.hash;
    files.push(merged.conflicts > 0 ? { file, status: "conflict", conflicts: merged.conflicts } : { file, status: "merged" });
  }

  if (!options.dryRun) {
    config.copy = {
      ...saved,
      commit: plan.commit || saved.commit || null,
      files: Object.fromEntries(Object.entries(recorded).sort(([a], [b]) => a.localeCompare(b)))
    };
    fs.writeFileSync(path.join(projectDir, CONFIG_FILE), `${JSON.stringify(config, null, 2)}\n`);
  }
  const counts = files.reduce((acc, f) => ({ ...acc, [f.status]: (acc[f.status] || 0) + 1 }), {});
  return { components: plan.wanted, from: saved.commit || null, to: plan.commit, files, counts, packages: plan.packages };
}

module.exports = { updateCopies };
