/* `editora doctor`: checks a project's Editora setup and says how to fix what it finds. It only reads: package.json, the
 * installed packages in node_modules, and the project's own source files (for stylesheet imports and "use client").
 *
 * Each check returns { id, title, status, summary, details: string[], fix: string[] } with status one of
 * "ok", "warn", "fail" or "skip". A "fail" is something that breaks at build or run time; a "warn" is something that
 * often does (a stylesheet nobody imports) but that the doctor cannot be sure of.
 */
const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------------------------------------------------
// Versions: enough of semver for the ranges package.json files use (^ ~ >= <= > < = x-ranges, spaces, ||).

function parseVersion(text) {
  const match = /^\s*v?(\d+)(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([0-9A-Za-z.-]+))?/.exec(String(text));
  if (!match) return null;
  const part = (value) => (value === undefined || /^[xX*]$/.test(value) ? null : Number(value));
  return { major: Number(match[1]), minor: part(match[2]), patch: part(match[3]), pre: match[4] || null };
}

function compare(a, b) {
  for (const key of ["major", "minor", "patch"]) {
    const diff = (a[key] || 0) - (b[key] || 0);
    if (diff !== 0) return diff;
  }
  if (a.pre && !b.pre) return -1;
  if (!a.pre && b.pre) return 1;
  return a.pre && b.pre ? (a.pre < b.pre ? -1 : a.pre > b.pre ? 1 : 0) : 0;
}

// One comparator ("^1.2.3", ">=16.8", "1.x") as a list of [operator, version] bounds.
function bounds(comparator) {
  const match = /^(\^|~|>=|<=|>|<|=)?\s*(.*)$/.exec(comparator.trim());
  const operator = match[1] || "";
  const version = parseVersion(match[2]);
  if (!version) return [];
  const { major, minor, patch } = version;
  const floor = { major, minor: minor || 0, patch: patch || 0, pre: version.pre };
  if (operator === "^") {
    const ceiling = major > 0 || minor === null ? { major: major + 1, minor: 0, patch: 0 }
      : minor > 0 || patch === null ? { major, minor: minor + 1, patch: 0 }
      : { major, minor, patch: patch + 1 };
    return [[">=", floor], ["<", ceiling]];
  }
  if (operator === "~") {
    const ceiling = minor === null ? { major: major + 1, minor: 0, patch: 0 } : { major, minor: minor + 1, patch: 0 };
    return [[">=", floor], ["<", ceiling]];
  }
  if (operator === "" || operator === "=") {
    if (minor === null) return [[">=", floor], ["<", { major: major + 1, minor: 0, patch: 0 }]];
    if (patch === null) return [[">=", floor], ["<", { major, minor: minor + 1, patch: 0 }]];
    return [["=", floor]];
  }
  return [[operator, floor]];
}

function satisfies(versionText, range) {
  const version = parseVersion(versionText);
  if (!version) return false;
  const text = String(range || "").trim();
  if (text === "" || text === "*" || text === "latest") return true;
  return text.split("||").some((alternative) => {
    const comparators = alternative.trim().replace(/(\^|~|>=|<=|>|<|=)\s+/g, "$1").split(/\s+/).filter(Boolean);
    return comparators.every((comparator) =>
      bounds(comparator).every(([operator, bound]) => {
        const diff = compare(version, bound);
        return operator === ">=" ? diff >= 0 : operator === "<=" ? diff <= 0 : operator === ">" ? diff > 0 : operator === "<" ? diff < 0 : diff === 0;
      })
    );
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The installed packages

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** The installed copy of a package that Node would find from `dir`: { version, dir, json } or null. */
function installed(name, dir) {
  let current = dir;
  for (;;) {
    const file = path.join(current, "node_modules", ...name.split("/"), "package.json");
    const json = readJson(file);
    if (json) return { name, version: json.version, dir: path.dirname(file), json };
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function realDir(dir) {
  try {
    return fs.realpathSync(dir);
  } catch {
    return dir;
  }
}

/* Every copy of an @editora package the project loads, as Node resolves them: the copy the project gets for each
 * @editora package it depends on, then, from each copy's own folder, the copies of that package's @editora
 * dependencies (a nested node_modules with npm or Yarn, pnpm's store through the real path). Packages the project does
 * not depend on, and copies in parent folders that a nearer copy shadows, are never loaded, so they are not counted.
 * Returns Map name -> [{ version, dir }]. */
function editoraCopies(project) {
  const names = Object.keys(project.dependencies).filter((name) => name.startsWith("@editora/"));
  const projectDir = project.dir;
  const copies = new Map();
  const seen = new Set();
  const queue = [];
  const visit = (pkg) => {
    if (!pkg) return;
    const real = realDir(pkg.dir);
    if (seen.has(real)) return;
    seen.add(real);
    if (!copies.has(pkg.name)) copies.set(pkg.name, []);
    copies.get(pkg.name).push({ version: pkg.version, dir: pkg.dir });
    queue.push({ ...pkg, real });
  };
  for (const name of names) visit(installed(name, projectDir));
  while (queue.length > 0) {
    const pkg = queue.shift();
    const deps = { ...(pkg.json.dependencies || {}), ...(pkg.json.peerDependencies || {}) };
    for (const name of Object.keys(deps)) if (name.startsWith("@editora/")) visit(installed(name, pkg.real));
  }
  return copies;
}

// ---------------------------------------------------------------------------------------------------------------------
// The project's source files

const SOURCE_EXTENSIONS = /\.(m?[jt]sx?|c[jt]s|vue|svelte|astro|css|scss|sass|less|html|mdx)$/;
const SKIPPED_DIRS = new Set(["node_modules", "dist", "build", "out", "coverage", "storybook-static", ".git", ".next", ".nuxt", ".svelte-kit", ".astro", ".turbo", ".vercel", ".output", ".cache", ".parcel-cache", ".angular"]);
const MAX_FILES = 5000;
const MAX_SIZE = 1024 * 1024;

function sourceFiles(dir) {
  const files = [];
  const walk = (folder) => {
    let entries;
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (files.length >= MAX_FILES) return;
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name) && !entry.name.startsWith(".")) walk(path.join(folder, entry.name));
      } else if (entry.isFile() && SOURCE_EXTENSIONS.test(entry.name)) {
        files.push(path.join(folder, entry.name));
      }
    }
  };
  walk(dir);
  return files;
}

function readSource(file) {
  try {
    if (fs.statSync(file).size > MAX_SIZE) return "";
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The checks

const REACT_PACKAGES = ["react", "react-dom"];
// Packages that define custom elements: two copies of one of these in a page means two definitions of the same tags.
const ELEMENT_PACKAGES = ["@editora/ui-core", "@editora/core", "@editora/toast", "@editora/light-code-editor"];

/* The stylesheets a package needs imported once, with the `editora add` name that prints (and --write adds) them.
 * A theme can be any of the theme files, so it is a pattern. */
const THEME = { label: "a theme from @editora/themes (themes/default.css)", pattern: /@editora\/themes\/[^'"`\s)]*\.css/ };
const style = (name) => ({ label: name, pattern: new RegExp(name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")) });
const STYLE_RULES = [
  { pkg: "@editora/react", add: "editor", styles: [THEME, style("@editora/plugins/styles.css")] },
  { pkg: "@editora/markdown-editor", add: "markdown-editor", styles: [THEME, style("@editora/light-code-editor/light-code-editor.css")] },
  // The web component, when nothing above already brings @editora/core.
  { pkg: "@editora/core", add: "web-editor", styles: [style("@editora/core/webcomponent.css")], unless: ["@editora/react", "@editora/markdown-editor"] },
  { pkg: "@editora/light-code-editor", add: "light-code-editor", styles: [style("@editora/light-code-editor/light-code-editor.css")], unless: ["@editora/markdown-editor"] }
];

// Packages whose React components use hooks with no "use client" in their build, so a Server Component cannot render them.
const CLIENT_ONLY = ["@editora/react", "@editora/markdown-editor"];

function result(id, title, status, summary, details = [], fix = []) {
  return { id, title, status, summary, details, fix };
}

function directDependencies(project) {
  return Object.keys(project.dependencies).filter((name) => name.startsWith("@editora/")).sort();
}

function checkInstalled(project, found) {
  const names = [...directDependencies(project), ...REACT_PACKAGES.filter((name) => project.dependencies[name])];
  if (names.length === 0) return result("installed", "Installed", "skip", "no @editora packages in package.json");
  const missing = names.filter((name) => !found.get(name));
  if (missing.length > 0) {
    return result("installed", "Installed", "fail", `${missing.join(", ")} ${missing.length > 1 ? "are" : "is"} in package.json but not installed`, [], [{ kind: "install" }]);
  }
  const editora = names.filter((name) => name.startsWith("@editora/")).length;
  return result("installed", "Installed", "ok", `${editora} @editora package${editora === 1 ? "" : "s"}, all installed`);
}

function checkVersions(project, found) {
  const problems = [];
  const fixes = new Map();
  let checked = 0;
  for (const name of directDependencies(project)) {
    const pkg = found.get(name);
    if (!pkg) continue;
    const wanted = project.dependencies[name];
    if (wanted && !/^(workspace:|file:|link:|npm:|git|https?:)/.test(wanted) && !satisfies(pkg.version, wanted)) {
      problems.push(`package.json asks for ${name} ${wanted}, but ${pkg.version} is installed`);
      fixes.set("install", { kind: "install" });
    }
    for (const [peer, range] of Object.entries(pkg.json.peerDependencies || {})) {
      const optional = pkg.json.peerDependenciesMeta && pkg.json.peerDependenciesMeta[peer] && pkg.json.peerDependenciesMeta[peer].optional;
      const have = installed(peer, pkg.dir) || found.get(peer);
      checked += 1;
      if (!have) {
        if (!optional) {
          problems.push(`${name} ${pkg.version} needs ${peer} ${range}, which is not installed`);
          fixes.set(peer, { kind: "add", spec: `${peer}@${range}` });
        }
      } else if (!satisfies(have.version, range)) {
        problems.push(`${name} ${pkg.version} needs ${peer} ${range}; ${have.version} is installed`);
        fixes.set(peer, { kind: "add", spec: `${peer}@${range}` });
      }
    }
  }
  if (problems.length === 0) {
    return checked === 0 && directDependencies(project).length === 0
      ? result("versions", "Versions", "skip", "nothing to compare")
      : result("versions", "Versions", "ok", "every @editora package has the versions it needs");
  }
  return result("versions", "Versions", "fail", `${problems.length} mismatch${problems.length === 1 ? "" : "es"}`, problems, [...fixes.values()]);
}

// A copy's folder relative to the project, whether it was reached through a link (pnpm, /var -> /private/var) or not.
function shortPath(projectDir, dir) {
  const candidates = [path.relative(projectDir, dir), path.relative(realDir(projectDir), dir), path.relative(realDir(projectDir), realDir(dir))];
  return candidates.find((candidate) => !candidate.startsWith("..")) || dir;
}

function checkDuplicates(project) {
  const all = editoraCopies(project);
  const duplicates = [];
  for (const name of ELEMENT_PACKAGES) {
    const copies = all.get(name) || [];
    if (new Set(copies.map((copy) => copy.version)).size > 1) duplicates.push({ name, copies });
  }
  if (duplicates.length === 0) return result("duplicates", "One copy each", "ok", "no package that defines custom elements is installed twice");
  const details = [];
  for (const { name, copies } of duplicates) {
    details.push(`${name}: ${copies.map((copy) => `${copy.version} (${shortPath(project.dir, copy.dir)})`).join(", ")}`);
  }
  return result(
    "duplicates",
    "One copy each",
    "fail",
    `${duplicates.map((item) => item.name).join(", ")} ${duplicates.length > 1 ? "are" : "is"} installed in more than one version`,
    [...details, "Each copy defines the same custom elements, and a tag can only be defined once: components from the other copy run against the wrong version."],
    [{ kind: "dedupe" }, ...duplicates.map(({ name, copies }) => ({ kind: "add", spec: `${name}@${copies.map((copy) => copy.version).sort((a, b) => compare(parseVersion(b), parseVersion(a)))[0]}` }))]
  );
}

function checkReact(project, found) {
  const needsReact = [...found.values()].filter((pkg) => pkg && pkg.name.startsWith("@editora/") && pkg.json.peerDependencies && pkg.json.peerDependencies.react);
  if (needsReact.length === 0) return result("react", "React", "skip", "no installed @editora package uses React");
  const react = found.get("react") || installed("react", project.dir);
  const dom = found.get("react-dom") || installed("react-dom", project.dir);
  const users = needsReact.map((pkg) => pkg.name).join(", ");
  if (!react || !dom) {
    const missing = [!react && "react", !dom && "react-dom"].filter(Boolean);
    return result("react", "React", "fail", `${users} need${needsReact.length === 1 ? "s" : ""} ${missing.join(" and ")}, which ${missing.length > 1 ? "are" : "is"} not installed`, [], [{ kind: "add", spec: missing.join(" ") }]);
  }
  if (react.version !== dom.version) {
    return result("react", "React", "fail", `react ${react.version} and react-dom ${dom.version} are different versions`, ["React refuses to render with a react-dom of another version."], [{ kind: "add", spec: `react-dom@${react.version}` }]);
  }
  return result("react", "React", "ok", `react and react-dom ${react.version}`);
}

function checkStyles(project, found, files) {
  const rules = STYLE_RULES.filter((rule) => project.dependencies[rule.pkg] && found.get(rule.pkg) && !(rule.unless || []).some((other) => project.dependencies[other]));
  if (rules.length === 0) return result("styles", "Styles", "skip", "no installed package needs a stylesheet");
  const texts = files.map((file) => ({ file, text: readSource(file) }));
  const missing = [];
  const add = [];
  for (const rule of rules) {
    for (const item of rule.styles) {
      if (!texts.some(({ text }) => item.pattern.test(text))) {
        missing.push(`${rule.pkg} needs ${item.label}, which no file imports`);
        if (!add.includes(rule.add)) add.push(rule.add);
      }
    }
  }
  if (missing.length === 0) return result("styles", "Styles", "ok", `the stylesheets ${rules.map((rule) => rule.pkg).join(", ")} need${rules.length === 1 ? "s" : ""} are imported`);
  return result("styles", "Styles", "warn", `${missing.length} stylesheet${missing.length === 1 ? " is" : "s are"} not imported`, [...missing, `Without ${missing.length === 1 ? "it" : "them"} the editor renders unstyled: no toolbar layout, no theme.`], [{ kind: "cli", args: ["add", ...add, "--write"] }]);
}

function checkServerComponents(project, framework, files) {
  if (framework.name !== "Next.js") return result("ssr", "Server Components", "skip", "not a Next.js app");
  const appDirs = ["app", "src/app"].map((dir) => path.join(project.dir, dir) + path.sep);
  const offenders = [];
  for (const file of files) {
    if (!appDirs.some((dir) => file.startsWith(dir)) || !/\.(m?[jt]sx?)$/.test(file)) continue;
    const text = readSource(file);
    const imported = CLIENT_ONLY.find((name) => new RegExp(`from\\s+['"]${name.replace("/", "\\/")}(/[^'"]*)?['"]`).test(text));
    if (!imported) continue;
    const firstStatement = text.replace(/^(\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, "");
    if (/^['"]use client['"]/.test(firstStatement)) continue;
    offenders.push(`${path.relative(project.dir, file)} imports ${imported} without "use client"`);
  }
  if (offenders.length === 0) return result("ssr", "Server Components", "ok", "every app/ file that renders the editor is a Client Component");
  return result(
    "ssr",
    "Server Components",
    "warn",
    `${offenders.length} file${offenders.length === 1 ? "" : "s"} may render the editor as a Server Component`,
    [...offenders, "The editor uses React state and the DOM, so it has to render in a Client Component."],
    [{ kind: "text", text: `Put 'use client'; on the first line of ${offenders.length === 1 ? "that file" : "those files"}, or move the editor into a component file that has it.` }]
  );
}

/** Runs every check. `project` comes from findProject, `framework` from detectFramework. */
function runDoctor({ project, framework }) {
  const names = [...new Set([...directDependencies(project), ...REACT_PACKAGES])];
  const found = new Map(names.map((name) => [name, installed(name, project.dir)]));
  const files = sourceFiles(project.dir);
  const checks = [
    checkInstalled(project, found),
    checkVersions(project, found),
    checkDuplicates(project),
    checkReact(project, found),
    checkStyles(project, found, files),
    checkServerComponents(project, framework, files)
  ];
  const count = (status) => checks.filter((check) => check.status === status).length;
  return { project: project.json.name || path.basename(project.dir), framework: framework.name, checks, failed: count("fail"), warned: count("warn") };
}

module.exports = { runDoctor, satisfies, parseVersion, editoraCopies, installed };
