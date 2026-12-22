/* `editora add <name> --copy`: writes a component's source into the project, so the project owns and edits it
 * (the way shadcn/ui works), instead of installing it as a package.
 *
 * - The files are the ones the component needs and nothing more: its own file and everything it imports, followed
 *   through relative imports and @editora/ui-core entries (lib/copy-index.js has the import graph).
 * - They come from one commit of the repository (the index records it) and each is checked against its SHA-256, or
 *   from a local checkout with `--source <dir>`.
 * - Custom elements are renamed to the project's prefix (app-button, not ui-button), so the copy never collides with an
 *   installed @editora/ui-core in the same page. Theme tokens (--ui-*) keep their names: one theme styles both.
 * - editora.json in the project root remembers the folder, the prefix and the hash of every file written. A file the
 *   project has not changed since is updated on the next copy; one it has changed is left alone (--overwrite replaces).
 */
const fs = require("fs");
const https = require("https");
const path = require("path");
const { spawnSync } = require("child_process");
const { buildIndex, sha256, SCHEMA } = require("./copy-index");
const graph = require("./copy-graph");

const { toPascal, toKebab, rootsFor, closure } = graph;
const destinationOf = (file, dir) => graph.destinationOf(file, dir, path);
const transform = (file, text, options) => graph.transform(file, text, { ...options, path });

const CONFIG_FILE = "editora.json";
const DEFAULT_PREFIX = "app";
const RUNTIME_PACKAGES = new Set(["react", "react-dom"]);

function isUrl(value) {
  return /^https?:\/\//i.test(String(value || ""));
}

/* The commit a checkout's copyable sources are at, so editora.json can record it (editora update rebuilds the copied
 * files from it). None when it is not a git checkout or the sources have uncommitted changes. */
function checkoutCommit(source) {
  const git = (args) => spawnSync("git", ["-C", path.resolve(source), ...args], { encoding: "utf8" });
  const head = git(["rev-parse", "HEAD"]);
  if (head.status !== 0) return null;
  const dirty = git(["status", "--porcelain", "--", "packages/ui-core/src", "packages/ui-react/src", "packages/ui-react/blocks"]);
  return dirty.status === 0 && dirty.stdout.trim() === "" ? head.stdout.trim() : null;
}

async function loadIndex(options = {}) {
  if (options.registry) {
    // Someone else's registry: an index in the same format, from a URL or a file, whose files are
    // fetched from its `baseUrl` (default: next to the index) and checked against their hashes.
    const location = String(options.registry);
    const text = isUrl(location) ? await (options.fetch || download)(location) : fs.readFileSync(path.resolve(location), "utf8");
    let index;
    try {
      index = JSON.parse(text);
    } catch (error) {
      throw new Error(`--registry ${location} is not a JSON copy index: ${error.message}`);
    }
    if (index.schema !== SCHEMA || !index.files) throw new Error(`--registry ${location} is not a copy index (schema ${index.schema}).`);
    const base = index.baseUrl || (isUrl(location) ? location.replace(/[^/]*$/, "") : path.dirname(path.resolve(location)));
    return { index: { ...index, elements: index.elements || {}, react: index.react || {}, blocks: index.blocks || {}, baseUrl: base }, packagesDir: isUrl(base) ? null : base, external: location };
  }
  if (options.source) {
    const packagesDir = path.resolve(options.source, "packages");
    if (!fs.existsSync(path.join(packagesDir, "ui-core", "src"))) {
      throw new Error(`--source ${options.source} is not a checkout of the Editora repository (no packages/ui-core/src).`);
    }
    return { index: buildIndex(packagesDir, { commit: checkoutCommit(options.source) }), packagesDir };
  }
  const file = options.indexFile || path.join(__dirname, "..", "dist", "copy-index.json");
  if (!fs.existsSync(file)) throw new Error("This build of the CLI has no copy index (dist/copy-index.json). Use --source <checkout>.");
  const index = JSON.parse(fs.readFileSync(file, "utf8"));
  if (index.schema !== SCHEMA) throw new Error(`Unsupported copy index (schema ${index.schema}).`);
  return { index, packagesDir: null };
}

function download(url, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { "User-Agent": "editora-cli" } }, (response) => {
      if (response.statusCode && response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        response.resume();
        download(response.headers.location, timeoutMs).then(resolve, reject);
        return;
      }
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`HTTP ${response.statusCode} for ${url}`));
        return;
      }
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error(`Timed out fetching ${url}`)));
    request.on("error", reject);
  });
}

async function readSources(index, packagesDir, files, options = {}) {
  const fetchText = options.fetch || download;
  const contents = {};
  const queue = [...files];
  const workers = Array.from({ length: Math.min(8, queue.length) }, async () => {
    while (queue.length) {
      const file = queue.shift();
      let text;
      if (packagesDir) {
        text = fs.readFileSync(path.join(packagesDir, file), "utf8");
      } else if (index.baseUrl) {
        text = await fetchText(`${String(index.baseUrl).replace(/\/?$/, "/")}${file}`);
      } else {
        if (!index.commit) throw new Error("The copy index records no commit to download from. Use --source <checkout>.");
        text = await fetchText(`https://raw.githubusercontent.com/${index.repo}/${index.commit}/packages/${file}`);
      }
      // A file that differs from the one the import graph was built from is refused, never written.
      if ((!packagesDir || options.registry) && index.files[file].sha256 && sha256(text) !== index.files[file].sha256) {
        throw new Error(`${file} does not match the hash in the copy index; nothing was written.`);
      }
      contents[file] = text;
    }
  });
  await Promise.all(workers);
  return contents;
}

function readConfig(projectDir) {
  const file = path.join(projectDir, CONFIG_FILE);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${CONFIG_FILE} is not valid JSON: ${error.message}`);
  }
}

function defaultDir(projectDir) {
  return fs.existsSync(path.join(projectDir, "src")) ? "src/components/editora" : "components/editora";
}

/**
 * Plans and (unless dryRun) writes a copy. Returns a report; throws on unusable input.
 * @param {string[]} names
 * @param {{ projectDir: string, react: boolean, dir?: string, prefix?: string, overwrite?: boolean, dryRun?: boolean,
 *           source?: string, indexFile?: string, fetch?: (url: string) => Promise<string> }} options
 */
async function copyComponents(names, options) {
  const projectDir = options.projectDir;
  const config = readConfig(projectDir) || {};
  const saved = config.copy || {};
  const dir = options.dir || saved.dir || defaultDir(projectDir);
  const prefix = (options.prefix || saved.prefix || DEFAULT_PREFIX).toLowerCase();
  if (!/^[a-z][a-z0-9]*$/.test(prefix)) throw new Error(`--prefix must be lowercase letters and digits (got "${prefix}").`);
  if (saved.prefix && options.prefix && saved.prefix !== prefix) {
    throw new Error(`${CONFIG_FILE} says the copied components use the prefix "${saved.prefix}"; mixing "${prefix}" in would break them. Move or delete ${saved.dir} first.`);
  }
  const absDir = path.resolve(projectDir, dir);
  if (path.relative(projectDir, absDir).startsWith("..")) throw new Error(`--dir must be inside the project (${dir}).`);

  const { index, packagesDir, external } = await loadIndex(options);
  const unknown = [];
  const labels = [];
  const roots = [];
  for (const name of names) {
    const found = rootsFor(index, name, { react: options.react });
    if (!found.roots.length) unknown.push(name);
    else {
      labels.push(found.label);
      roots.push(...found.roots);
    }
  }
  if (unknown.length) return { unknown };

  const files = closure(index, roots);
  const sources = await readSources(index, packagesDir, files, options);
  const tags = Object.entries(index.elements).filter(([, file]) => files.includes(file)).map(([tag]) => tag);

  const packages = new Set();
  for (const file of files) for (const pkg of index.files[file].packages) if (!RUNTIME_PACKAGES.has(pkg)) packages.add(pkg);
  if (packages.has("@editora/ui-core")) {
    throw new Error("These components import the whole @editora/ui-core catalogue; copy them one by one instead.");
  }

  let ts = null;
  // A project that copied JavaScript before keeps getting JavaScript.
  if (options.js === undefined && saved.js) options = { ...options, js: true };
  if (options.js) {
    try {
      ts = require(require.resolve("typescript", { paths: [projectDir] }));
    } catch {
      throw new Error("--js compiles the TypeScript sources with the project's own TypeScript: install it first (npm i -D typescript), or copy without --js.");
    }
  }
  const recorded = saved.files || {};
  // Blocks import @editora/ui-react itself: install its latest release (the index was built before the
  // release that numbers these sources, so a range from it could exclude them).
  const ranges = index.dependencyRanges || {};
  const report = { dir, prefix, labels, files: [], packages: [...packages].sort().map((pkg) => (ranges[pkg] && !/^@editora\/ui-(core|react)$/.test(pkg) ? `${pkg}@${ranges[pkg]}` : pkg)), tags, external: external || null, js: !!ts };
  // A source file as it is written into the project. `editora update` uses it on older sources to rebuild what was
  // copied then, the base of its three-way merge.
  const render = (file, text) => {
    let content = transform(file, text, { dir: absDir, destination: destinationOf(file, absDir), tags, prefix, index });
    if (ts) {
      // JSX stays JSX (.jsx), types go; the relative imports have no extension, so they still resolve.
      content = ts.transpileModule(content, {
        fileName: file,
        compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.Preserve, verbatimModuleSyntax: false, removeComments: false },
      }).outputText;
    }
    return content;
  };
  if (options.collect) {
    Object.defineProperty(report, "rebuild", { value: render, enumerable: false });
    report.commit = index.commit || null;
    report.repo = index.repo || null;
  }
  for (const file of files) {
    let destination = destinationOf(file, absDir);
    if (ts) destination = destination.replace(/\.tsx$/, ".jsx").replace(/\.ts$/, ".js");
    const relDest = path.relative(projectDir, destination).split(path.sep).join("/");
    const content = render(file, sources[file]);
    const hash = sha256(content);
    let status = "create";
    if (fs.existsSync(destination)) {
      const current = fs.readFileSync(destination, "utf8");
      const currentHash = sha256(current);
      if (currentHash === hash) status = "unchanged";
      else if (options.overwrite) status = "overwrite";
      else if (recorded[relDest] && recorded[relDest] === currentHash) status = "update";
      else status = "skip";
    }
    report.files.push(options.collect ? { file: relDest, status, content, hash, source: file } : { file: relDest, status });
    if (options.dryRun || status === "unchanged" || status === "skip") {
      if (status === "unchanged") recorded[relDest] = hash;
      continue;
    }
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, content);
    recorded[relDest] = hash;
  }

  if (!options.dryRun) {
    const components = new Set([...(saved.components || []), ...labels]);
    config.copy = {
      dir,
      prefix,
      commit: index.commit || null,
      ...(external ? { registry: external } : {}),
      ...(ts ? { js: true } : {}),
      components: [...components].sort(),
      files: Object.fromEntries(Object.entries(recorded).sort(([a], [b]) => a.localeCompare(b))),
    };
    fs.writeFileSync(path.join(projectDir, CONFIG_FILE), `${JSON.stringify(config, null, 2)}\n`);
  }
  report.typescript = fs.existsSync(path.join(projectDir, "tsconfig.json"));
  return report;
}

module.exports = { copyComponents, rootsFor, closure, transform, toPascal, toKebab, loadIndex, readSources, download, destinationOf, CONFIG_FILE, DEFAULT_PREFIX };
