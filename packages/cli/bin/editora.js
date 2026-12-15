#!/usr/bin/env node

/* eslint-disable no-console */
const { spawnSync } = require("child_process");
const path = require("path");
const packageJson = require("../package.json");
const { uiReactComponents, uiReactExportName, specialRegistry, groupOrder } = require("../lib/registry");
const { writeStyleImports } = require("../lib/entry-imports");
const { copyComponents } = require("../lib/copy");
const { buildRegistry } = require("../lib/registry-build");
const { diffCopies } = require("../lib/diff");
const {
  SUPPORTED_PACKAGE_MANAGERS,
  findProject,
  findPackageManager,
  detectPackageManager,
  detectFramework
} = require("../lib/project");

const helpText = `
Editora CLI

Usage:
  editora add <name> [name...]   Install what a name needs, then show how to use it
  editora add <name> --copy      Copy the component's source into your project, to own and edit it
  editora init [name...]         Detect the project, pick what to set up, and install it
  editora list [search]          Show every name you can add
  editora mcp                    Run an MCP server so AI coding tools can find, read and copy components
  editora diff [name...]         Compare copied components with their source: your edits and upstream changes
  editora doctor                 Check the project's Editora setup: versions, duplicate copies, styles, React, SSR
  editora upgrade [name...]      Move every @editora package to its latest release, together, in one install
  editora update [name...]       Bring copied components up to date with the source, merging in your own edits
  editora theme --brand <color>  Make a UI theme from your brand colour, with its contrast checked
  editora registry build <dir>   Make a copy index of your own components, for: add <name> --copy --registry <url>

Examples:
  npx @editora/cli add editor
  npx @editora/cli add button data-table toast
  npx @editora/cli add @editora/ui-sortable
  npx @editora/cli init
  npx @editora/cli list date

  npx @editora/cli add button message-scroller --copy

Options:
  --dry-run              Show what would be installed, copied or written, and change nothing
  --json                 With list, doctor, diff, upgrade, update or theme: print JSON
  --package-manager <pm> Use npm, pnpm, yarn or bun (by default, the one your lock file belongs to)
  --write                Also add the stylesheet imports to your app's entry file (src/main.tsx, app/layout.tsx...)
  -h, --help             Show this help text
  --version              Print the CLI version

Copying source (add --copy, diff, update):
  --copy                 Copy the source (and what it imports) instead of installing the package
  --dir <folder>         Where the files go (default src/components/editora)
  --prefix <name>        Element name prefix, app-button instead of ui-button (default app)
  --elements             Copy the custom element only, not the React component
  --overwrite            Replace files you changed since they were copied (with theme: a file it did not write)
  --no-install           Only print the install command for the packages the files need
  --js                   Write JavaScript (.js/.jsx), compiled with the project's TypeScript
  --source <checkout>    Read from a local Editora checkout instead of downloading
  --registry <url|file>  Copy from another registry's index (same format) instead of Editora's
  --check                With diff: exit 1 when anything differs (for CI)

Theme (theme):
  --brand <color>        The brand colour, as hex (6d28d9, quoted if it starts with #), rgb() or oklch()
  --format <css|tokens>  A CSS file, or a tokens module for ThemeProvider (the default with ui-react)
  --dark-selector <sel>  With --format css: where the dark theme applies (default [data-theme="dark"])
  --out <file>           The file to write (default src/editora-theme.ts, .js or .css)
  --check                Exit 1 when contrast falls short

Your own registry (registry build):
  --out <file>           Where the index goes (default <dir>/registry.json)
  --base-url <url>       Where the files are served from (default: next to the index)
  --name <name>          The registry's name, shown to people who copy from it

Blocks (page sections, always copied): editora add block-login block-dashboard
  block-login, block-signup, block-settings-profile, block-dashboard, block-app-shell, block-chat,
  block-pricing, block-orders, block-checkout, block-team, block-faq, block-empty-state, block-not-found
  Writing apps: block-document-editor, block-notes, block-post-editor, block-email-composer, block-docx
`;

// ---------------------------------------------------------------------------------------------------------------------
// Names

// Aliases (code-editor, web-components...) become full entries, so specialRegistry can be read like a plain table.
for (const [name, entry] of Object.entries(specialRegistry)) {
  if (entry.alias) specialRegistry[name] = { ...specialRegistry[entry.alias], aliasOf: entry.alias };
}

function normalizeTarget(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^ui[-_]/, "")
    .replace(/[^a-z0-9]/g, "");
}

const uiReactLookup = new Map(uiReactComponents.map((name) => [normalizeTarget(name), name]));

// Names written loosely (DataTable, light_code_editor) find their entry. The ui-* names that are packages of their
// own (ui-core, ui-sortable...) only match as written: loosely, `ui-sortable` is the Sortable of @editora/ui-react.
const LOOSE_UI_NAMES = new Set(["ui-react", "ui-components"]);
const specialLookup = new Map();
for (const name of Object.keys(specialRegistry)) {
  if (/^ui-/.test(name) && !LOOSE_UI_NAMES.has(name)) continue;
  const key = normalizeTarget(name);
  if (!specialLookup.has(key)) specialLookup.set(key, name);
}

// "@editora/toast" -> toast: a package name finds the entry that installs it first.
const packageLookup = new Map();
for (const [name, entry] of Object.entries(specialRegistry)) {
  if (entry.aliasOf || name === "all") continue;
  if (!packageLookup.has(entry.packages[0])) packageLookup.set(entry.packages[0], name);
}

// A word on the components that also come as a package of their own.
const componentHints = {
  sortable: " (on its own, without the rest of the library: editora add ui-sortable)"
};

function uiComponentEntry(uiName) {
  return {
    canonicalName: uiName,
    entry: {
      packages: ["@editora/ui-react"],
      note: `${uiReactExportName(uiName)} from @editora/ui-react${componentHints[uiName] || ""}`,
      requires: ["react", "react-dom"],
      component: uiReactExportName(uiName),
      docs: "https://www.npmjs.com/package/@editora/ui-react"
    }
  };
}

function resolveTarget(rawTarget) {
  const raw = String(rawTarget).trim();
  const lower = raw.toLowerCase();

  if (lower.startsWith("@editora/")) {
    const name = packageLookup.get(lower);
    return name ? { canonicalName: name, entry: specialRegistry[name] } : null;
  }
  if (Object.prototype.hasOwnProperty.call(specialRegistry, lower)) {
    return { canonicalName: lower, entry: specialRegistry[lower] };
  }

  const normalized = normalizeTarget(raw);
  if (/^ui[-_]/i.test(raw) && uiReactLookup.has(normalized)) return uiComponentEntry(uiReactLookup.get(normalized));

  const specialName = specialLookup.get(normalized);
  if (specialName) return { canonicalName: specialName, entry: specialRegistry[specialName] };

  const uiName = uiReactLookup.get(normalized);
  if (uiName) return uiComponentEntry(uiName);

  return null;
}

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

// Up to three names close to one that was not found ("datatabel" -> data-table).
function suggestTargets(rawTarget) {
  const wanted = normalizeTarget(rawTarget);
  if (!wanted) return [];
  const names = [...Object.keys(specialRegistry), ...uiReactComponents];
  const scored = names
    .map((name) => {
      const key = normalizeTarget(name);
      const score = key.includes(wanted) || wanted.includes(key) ? 0 : distance(wanted, key);
      return { name, score };
    })
    .filter((item) => item.score <= Math.max(1, Math.floor(wanted.length / 4)))
    .sort((a, b) => a.score - b.score || a.name.length - b.name.length);
  return [...new Set(scored.map((item) => item.name))].slice(0, 3);
}

// The blocks the shipped copy index lists, each with the packages its file imports (empty for a build without one).
function copyBlocks() {
  let index;
  try {
    index = JSON.parse(require("fs").readFileSync(path.join(__dirname, "..", "dist", "copy-index.json"), "utf8"));
  } catch {
    return {};
  }
  const blocks = {};
  for (const [name, block] of Object.entries(index.blocks || {})) {
    const file = (index.files || {})[block.file];
    const packages = ((file && file.packages) || []).filter((pkg) => pkg !== "react" && pkg !== "react-dom");
    blocks[name] = { ...block, packages: packages.length ? packages : ["@editora/ui-react"] };
  }
  return blocks;
}

// Every name, for `editora list`.
function listTargets(query) {
  const wanted = query ? String(query).toLowerCase() : "";
  // "Editora" is in every package name and many notes; it would make "editor" match them all.
  const searchable = (text) => String(text).toLowerCase().replace(/@editora\//g, "").replace(/\beditora\b/g, "");
  const matches = (...texts) => !wanted || texts.some((text) => searchable(text).includes(wanted));
  const items = [];
  for (const [name, entry] of Object.entries(specialRegistry)) {
    if (!matches(name, entry.note, entry.packages.join(" "))) continue;
    items.push({
      name,
      group: entry.group,
      description: entry.note,
      packages: entry.packages,
      dev: Boolean(entry.dev),
      requires: entry.requires || [],
      aliasOf: entry.aliasOf || null
    });
  }
  for (const [name, block] of Object.entries(copyBlocks())) {
    if (!matches(name, block.description)) continue;
    items.push({
      name,
      group: "Blocks (copied into your project)",
      description: block.description,
      packages: block.packages,
      dev: false,
      requires: ["react", "react-dom"],
      aliasOf: null
    });
  }
  for (const name of uiReactComponents) {
    if (!matches(name, uiReactExportName(name)) && !(wanted && normalizeTarget(name).includes(normalizeTarget(wanted)))) continue;
    items.push({
      name,
      group: "UI components",
      description: `${uiReactExportName(name)} from @editora/ui-react`,
      packages: ["@editora/ui-react"],
      dev: false,
      requires: ["react", "react-dom"],
      aliasOf: null
    });
  }
  return items;
}

// ---------------------------------------------------------------------------------------------------------------------
// Arguments

function parseArgs(argv) {
  const parsed = {
    command: null,
    targets: [],
    dryRun: false,
    packageManager: undefined,
    json: false,
    copy: false,
    elements: false,
    overwrite: false,
    noInstall: false,
    js: undefined,
    registry: undefined,
    check: false,
    out: undefined,
    baseUrl: undefined,
    name: undefined,
    dir: undefined,
    prefix: undefined,
    source: undefined,
    help: false,
    version: false,
    unknownOptions: []
  };

  if (!argv || argv.length === 0) return parsed;

  if (argv[0] === "-h" || argv[0] === "--help") {
    parsed.help = true;
    return parsed;
  }
  if (argv[0] === "--version" || argv[0] === "-v") {
    parsed.version = true;
    return parsed;
  }

  parsed.command = argv[0];

  let index = 1;
  while (index < argv.length) {
    const arg = argv[index];

    if (arg === "--dry-run") {
      parsed.dryRun = true;
      index += 1;
      continue;
    }
    if (arg === "--json") {
      parsed.json = true;
      index += 1;
      continue;
    }
    if (arg === "--no-install") {
      parsed.noInstall = true;
      index += 1;
      continue;
    }
    if (arg === "--js") {
      parsed.js = true;
      index += 1;
      continue;
    }
    if (arg === "--check") {
      parsed.check = true;
      index += 1;
      continue;
    }
    if (arg === "--write") {
      parsed.write = true;
      index += 1;
      continue;
    }
    if (arg === "--copy" || arg === "--elements" || arg === "--overwrite") {
      parsed[arg.slice(2)] = true;
      index += 1;
      continue;
    }
    const valueOption = ["--dir", "--prefix", "--source", "--registry", "--out", "--base-url", "--name", "--brand", "--format", "--dark-selector"].find((name) => arg === name || arg.startsWith(`${name}=`));
    if (valueOption) {
      const key = valueOption === "--base-url" ? "baseUrl" : valueOption === "--dark-selector" ? "darkSelector" : valueOption.slice(2);
      const inline = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : undefined;
      const next = argv[index + 1];
      if (inline) {
        parsed[key] = inline;
        index += 1;
      } else if (next && !next.startsWith("-")) {
        parsed[key] = next;
        index += 2;
      } else {
        parsed.unknownOptions.push(arg);
        index += 1;
      }
      continue;
    }
    if (arg === "-h" || arg === "--help") {
      parsed.help = true;
      index += 1;
      continue;
    }
    if (arg === "--version") {
      parsed.version = true;
      index += 1;
      continue;
    }
    if (arg === "--package-manager" || arg.startsWith("--package-manager=")) {
      const value = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : undefined;
      if (value) {
        parsed.packageManager = value;
        index += 1;
        continue;
      }
      const next = argv[index + 1];
      if (next && !next.startsWith("-")) {
        parsed.packageManager = next;
        index += 2;
        continue;
      }
      parsed.unknownOptions.push(arg);
      index += 1;
      continue;
    }
    if (arg.startsWith("-") && !arg.startsWith("@")) {
      parsed.unknownOptions.push(arg);
      index += 1;
      continue;
    }

    parsed.targets.push(arg);
    index += 1;
  }

  return parsed;
}

function formatHelpText() {
  return helpText.trim();
}

function getVersion() {
  return packageJson.version;
}

function installCommand(pm, packages, options = {}) {
  const dev = Boolean(options.dev);
  const exact = Boolean(options.exact);
  if (pm === "pnpm") return ["pnpm", ["add", ...(dev ? ["-D"] : []), ...(exact ? ["--save-exact"] : []), ...packages]];
  if (pm === "yarn") return ["yarn", ["add", ...(dev ? ["--dev"] : []), ...(exact ? ["--exact"] : []), ...packages]];
  if (pm === "bun") return ["bun", ["add", ...(dev ? ["--dev"] : []), ...(exact ? ["--exact"] : []), ...packages]];
  return ["npm", ["install", ...(dev ? ["--save-dev"] : []), ...(exact ? ["--save-exact"] : []), ...packages]];
}

// ---------------------------------------------------------------------------------------------------------------------
// Output

function createOutput(options) {
  const env = options.env || process.env;
  const stdoutIsTTY = options.isTTY !== undefined ? options.isTTY : Boolean(process.stdout.isTTY);
  const color =
    options.color !== undefined
      ? options.color
      : env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== "0"
        ? true
        : stdoutIsTTY && env.NO_COLOR === undefined && env.TERM !== "dumb";
  const paint = (code) => (text) => (color ? `\u001b[${code}m${text}\u001b[0m` : String(text));
  return {
    log: options.log || ((text = "") => console.log(text)),
    error: options.error || ((text = "") => console.error(text)),
    bold: paint("1"),
    dim: paint("2"),
    green: paint("32"),
    yellow: paint("33"),
    red: paint("31"),
    cyan: paint("36")
  };
}

function pad(text, width) {
  return text + " ".repeat(Math.max(1, width - text.length));
}

function wrapWords(words, width, indent) {
  const lines = [];
  let line = "";
  for (const word of words) {
    if (line && line.length + word.length + 2 > width) {
      lines.push(indent + line);
      line = word;
    } else {
      line = line ? `${line}  ${word}` : word;
    }
  }
  if (line) lines.push(indent + line);
  return lines;
}

function unknownTargets(out, unknown) {
  for (const name of unknown) {
    const suggestions = suggestTargets(name);
    out.error(`${out.red("Unknown name:")} ${name}${suggestions.length ? `. Did you mean ${suggestions.join(", ")}?` : ""}`);
  }
  out.error("Run `editora list` to see every name you can add.");
}

function printList(out, args) {
  const query = args.targets.join(" ");
  const items = listTargets(query);
  if (args.json) {
    out.log(JSON.stringify(items, null, 2));
    return items.length > 0 ? 0 : 1;
  }
  if (items.length === 0) {
    out.error(`Nothing matches "${query}".`);
    return 1;
  }

  // Aliases are shown on the entry they stand for; JSON keeps them as entries of their own.
  const aliases = {};
  for (const item of items) if (item.aliasOf) (aliases[item.aliasOf] = aliases[item.aliasOf] || []).push(item.name);
  const shown = items.filter((item) => !item.aliasOf);
  const width = Math.max(...shown.filter((item) => item.group !== "UI components").map((item) => item.name.length), 0) + 3;
  const groups = [...groupOrder, "UI components", "Blocks (copied into your project)"];
  let first = true;
  for (const group of groups) {
    const inGroup = shown.filter((item) => item.group === group);
    if (inGroup.length === 0) continue;
    if (!first) out.log("");
    first = false;
    if (group === "UI components") {
      out.log(out.bold("UI components") + out.dim("  from @editora/ui-react, add any of them by name"));
      // A component that shares its name with an entry above (toast) is added with its ui- name.
      const names = inGroup.map((item) => (Object.prototype.hasOwnProperty.call(specialRegistry, item.name) ? `ui-${item.name}` : item.name));
      for (const line of wrapWords(names, 100, "  ")) out.log(line);
      continue;
    }
    out.log(out.bold(group));
    for (const item of inGroup) {
      const extra = [item.dev ? "dev dependency" : "", aliases[item.name] ? `also ${aliases[item.name].join(", ")}` : ""].filter(Boolean);
      out.log(`  ${out.cyan(pad(item.name, width))}${item.description}${extra.length ? out.dim(` (${extra.join("; ")})`) : ""}`);
    }
  }
  if (!query) {
    out.log("");
    out.log(out.dim("A package name works too: editora add @editora/ui-sortable"));
  }
  return 0;
}

/* What to do after installing: the CSS to import once, then a few lines that use each name. */
function stylesFor(resolved) {
  const styles = [];
  for (const item of resolved) for (const style of item.resolved.entry.styles || []) if (!styles.includes(style)) styles.push(style);
  return styles;
}

function printNextSteps(out, resolved, framework, written = null) {
  const styles = [];
  const sections = [];
  const components = [];

  for (const item of resolved) {
    const { entry } = item.resolved;
    for (const style of entry.styles || []) if (!styles.includes(style)) styles.push(style);
    if (entry.component) {
      // The components share one block, where the first of them was named.
      if (components.length === 0) sections.push({ components });
      components.push({ name: item.resolved.canonicalName, component: entry.component });
      continue;
    }
    if (sections.some((section) => section.entry === entry)) continue;
    sections.push({ name: item.resolved.canonicalName, entry });
  }

  if (styles.length === 0 && sections.length === 0 && components.length === 0) return;

  out.log("");
  out.log(out.bold("Next steps"));

  if (styles.length > 0 && written && written.reason === undefined) {
    out.log("");
    const state = written.added.length === 0 ? "already imported" : written.dryRun ? "would be imported" : "imported";
    out.log(`Styles: ${state} in ${out.cyan(written.file)}.`);
  } else if (styles.length > 0) {
    const where = framework && framework.entry ? framework.entry : "your app's entry file";
    out.log("");
    out.log(`Import the styles once, in ${out.cyan(where)}:`);
    out.log("");
    for (const style of styles) out.log(`  import '${style}';`);
    if (framework && framework.entry && !written) out.log(out.dim("  Or add --write and the CLI adds these lines for you."));
  }

  for (const section of sections) {
    if (section.components) {
      const names = [...new Set(section.components.map((item) => item.component))];
      out.log("");
      out.log(`${out.cyan(section.components.map((item) => item.name).join(", "))}:`);
      out.log("");
      out.log(`  import { ${names.join(", ")} } from '@editora/ui-react';`);
      out.log("");
      out.log(out.dim("  Docs: https://www.npmjs.com/package/@editora/ui-react"));
      continue;
    }
    const { name, entry } = section;
    out.log("");
    out.log(`${out.cyan(name)}:`);
    if (entry.usage && entry.usage.length > 0) {
      out.log("");
      for (const line of entry.usage) out.log(line ? `  ${line}` : "");
    }
    if (entry.docs) {
      out.log("");
      out.log(out.dim(`  Docs: ${entry.docs}`));
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Commands

function spawnInstall(cmd, cmdArgs, options) {
  if (options.spawn) return options.spawn(cmd, cmdArgs);
  // npm, pnpm and yarn are .cmd files on Windows, which only a shell can start. The arguments are package names from the
  // registry, never user input, so joining them into one command line is safe.
  return process.platform === "win32"
    ? spawnSync([cmd, ...cmdArgs].join(" "), { stdio: "inherit", shell: true, cwd: options.cwd })
    : spawnSync(cmd, cmdArgs, { stdio: "inherit", cwd: options.cwd });
}

function install(out, args, targets, options, context = {}) {
  const cwd = options.cwd || process.cwd();
  const resolved = targets.map((input) => ({ input, resolved: resolveTarget(input) }));
  const unknown = resolved.filter((item) => !item.resolved).map((item) => item.input);
  if (unknown.length > 0) {
    unknownTargets(out, unknown);
    return 1;
  }

  const project = context.project !== undefined ? context.project : findProject(cwd);
  const framework = context.framework || detectFramework(project);

  let pm;
  let reason;
  if (args.packageManager) {
    pm = args.packageManager;
    reason = "--package-manager";
  } else {
    ({ name: pm, reason } = findPackageManager({ cwd, env: options.env }));
  }
  if (!SUPPORTED_PACKAGE_MANAGERS.includes(pm)) {
    out.error(`Unsupported package manager: ${pm}`);
    return 1;
  }

  if (!project && !args.dryRun) {
    out.error(`No package.json in ${cwd} or any folder above it, so there is no project to add packages to.`);
    out.error("Run this in your project's folder, or start a new one with Editora set up: npm create editora@latest");
    return 1;
  }

  const normal = [];
  const dev = [];
  for (const item of resolved) {
    const list = item.resolved.entry.dev ? dev : normal;
    for (const pkg of item.resolved.entry.packages) if (!list.includes(pkg)) list.push(pkg);
  }
  const devOnly = dev.filter((pkg) => !normal.includes(pkg));

  const width = Math.max(...resolved.map((item) => item.resolved.canonicalName.length)) + 3;
  out.log("");
  out.log(`${out.bold(context.title || "Adding")} ${resolved.map((item) => item.resolved.canonicalName).join(", ")}`);
  out.log("");
  for (const item of resolved) {
    out.log(`  ${out.cyan(pad(item.resolved.canonicalName, width))}${item.resolved.entry.note}`);
  }

  // React and the like: what the packages need that the project does not have.
  if (project) {
    const missing = [];
    for (const item of resolved) {
      for (const name of item.resolved.entry.requires || []) {
        if (!project.dependencies[name] && !missing.includes(name)) missing.push(name);
      }
    }
    if (missing.length > 0) {
      const [cmd, cmdArgs] = installCommand(pm, missing);
      out.log("");
      out.log(`${out.yellow("Note:")} this needs ${missing.join(" and ")}, which ${path.relative(cwd, project.file) || "package.json"} does not list. Add ${missing.length > 1 ? "them" : "it"} with:`);
      out.log(`  ${[cmd, ...cmdArgs].join(" ")}`);
    }
  } else {
    out.log("");
    out.log(`${out.yellow("Note:")} no package.json in ${cwd} or above it.`);
  }

  const commands = [];
  if (normal.length > 0) commands.push(installCommand(pm, normal));
  if (devOnly.length > 0) commands.push(installCommand(pm, devOnly, { dev: true }));

  out.log("");
  out.log(`Installing with ${out.bold(pm)} ${out.dim(`(${reason})`)}:`);
  for (const [cmd, cmdArgs] of commands) out.log(`  ${[cmd, ...cmdArgs].join(" ")}`);

  if (args.dryRun) {
    out.log("");
    out.log(out.yellow("Dry run: nothing was installed."));
  } else {
    for (const [cmd, cmdArgs] of commands) {
      out.log("");
      const result = spawnInstall(cmd, cmdArgs, { ...options, cwd: project ? project.dir : cwd });
      if (result.error) {
        out.error(`Could not run ${cmd}: ${result.error.message}`);
        out.error(`Install ${cmd}, or pick another with --package-manager <npm|pnpm|yarn|bun>.`);
        return 1;
      }
      const status = result.status == null ? 1 : result.status;
      if (status !== 0) {
        out.error(`${out.red("The install failed")} (${cmd} exited with status ${status}).`);
        return status;
      }
    }
    out.log(out.green("Installed."));
  }

  let written = null;
  const styles = stylesFor(resolved);
  if (args.write && styles.length > 0) {
    written = writeStyleImports({ projectDir: project ? project.dir : cwd, entry: framework.entry, styles, dryRun: args.dryRun });
    written.dryRun = Boolean(args.dryRun);
    out.log("");
    if (written.reason !== undefined) {
      out.log(`${out.yellow("Note:")} --write changed nothing: ${written.reason}. Add the imports below yourself.`);
    } else if (written.added.length > 0) {
      out.log(`${args.dryRun ? "Would add to" : "Added to"} ${out.cyan(written.file)}:`);
      for (const line of written.added) out.log(out.green(`  + ${line}`));
    } else {
      out.log(`${out.cyan(written.file)} already imports the styles.`);
    }
  }

  printNextSteps(out, resolved, framework, written);
  return 0;
}

// The choices `editora init` offers, for a React project or any other.
const INIT_CHOICES = {
  react: [
    ["ui-react", "UI components"],
    ["editor", "Rich text editor"],
    ["markdown-editor", "Markdown editor"],
    ["toast", "Toast notifications"],
    ["react-icons", "Icons"],
    ["all", "Everything: UI, editor, toasts, icons, code editor"]
  ],
  other: [
    ["ui-core", "UI components, as web components"],
    ["web-editor", "Rich text editor, as a web component"],
    ["toast", "Toast notifications"],
    ["icons", "Icons"]
  ]
};

function initChoices(project) {
  return project && project.dependencies.react ? INIT_CHOICES.react : INIT_CHOICES.other;
}

// "1 3", "1,3", "editor toast" -> names; null when an answer is not a choice.
function parseInitAnswer(answer, choices) {
  const parts = String(answer || "")
    .split(/[\s,]+/)
    .filter(Boolean);
  if (parts.length === 0) return null;
  const names = [];
  for (const part of parts) {
    const number = Number(part);
    const name = Number.isInteger(number) ? (choices[number - 1] || [])[0] : resolveTarget(part) ? part : undefined;
    if (!name) return null;
    if (!names.includes(name)) names.push(name);
  }
  return names;
}

function defaultAsk(question) {
  const readline = require("readline");
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
    rl.on("SIGINT", () => {
      rl.close();
      resolve("");
    });
  });
}

function init(out, args, options) {
  const cwd = options.cwd || process.cwd();
  const project = findProject(cwd);
  if (!project) {
    out.error(`No package.json in ${cwd} or any folder above it.`);
    out.error("Start a new project with Editora set up (npm create editora@latest), or run editora init in your project's folder.");
    return 1;
  }
  const framework = detectFramework(project);
  const pm = args.packageManager
    ? { name: args.packageManager, reason: "--package-manager" }
    : findPackageManager({ cwd, env: options.env });

  out.log("");
  out.log(`${out.bold("Project")}          ${project.json.name || path.basename(project.dir)} ${out.dim(`(${path.relative(cwd, project.file) || "package.json"})`)}`);
  out.log(`${out.bold("Framework")}        ${framework.name || "none found"}${framework.entry ? out.dim(` (styles go in ${framework.entry})`) : ""}`);
  out.log(`${out.bold("Package manager")}  ${pm.name} ${out.dim(`(${pm.reason})`)}`);

  const context = { project, framework, title: "Setting up" };
  if (args.targets.length > 0) return install(out, args, args.targets, options, context);

  const choices = initChoices(project);
  const labelWidth = Math.max(...choices.map(([, label]) => label.length)) + 3;
  const menu = choices.map(([name, label], index) => `  ${index + 1}  ${pad(label, labelWidth)}${out.dim(name)}`);
  const interactive = options.interactive !== undefined ? options.interactive : Boolean(process.stdin.isTTY && process.stdout.isTTY);

  if (!interactive) {
    out.log("");
    out.log("What do you want to set up? Name it, for example:");
    out.log(`  editora init ${choices[0][0]} ${choices.find(([name]) => name === "toast")[0]}`);
    out.log("");
    out.log(menu.join("\n"));
    return 1;
  }

  out.log("");
  out.log(out.bold("What do you want to set up?"));
  out.log(menu.join("\n"));
  const ask = options.ask || defaultAsk;
  return Promise.resolve(ask(`Numbers or names, separated by spaces ${out.dim("(Enter to cancel)")}: `)).then((answer) => {
    if (!String(answer || "").trim()) {
      out.log("Nothing was installed.");
      return 1;
    }
    const names = parseInitAnswer(answer, choices);
    if (!names) {
      out.error(`Not a choice: ${answer}. Use the numbers 1 to ${choices.length}, or names from editora list.`);
      return 1;
    }
    return install(out, args, names, options, context);
  });
}

// The commands a doctor fix names, for this project's package manager.
function fixCommand(fix, pm) {
  if (fix.kind === "install") return pm === "yarn" ? "yarn install" : `${pm} install`;
  if (fix.kind === "add") {
    const [cmd, cmdArgs] = installCommand(pm, fix.spec.split(" "));
    return [cmd, ...cmdArgs].join(" ");
  }
  if (fix.kind === "dedupe") return pm === "bun" ? null : `${pm} dedupe`;
  if (fix.kind === "cli") return `npx @editora/cli ${fix.args.join(" ")}`;
  return null;
}

function doctor(out, args, options) {
  const cwd = options.cwd || process.cwd();
  const project = findProject(cwd);
  if (!project) {
    out.error(`No package.json in ${cwd} or any folder above it, so there is no project to check.`);
    return 1;
  }
  const { runDoctor } = require("../lib/doctor");
  const pm = args.packageManager || findPackageManager({ cwd, env: options.env }).name;
  const report = runDoctor({ project, framework: detectFramework(project) });
  for (const check of report.checks) {
    check.commands = check.fix.map((fix) => fixCommand(fix, pm)).filter(Boolean);
    check.notes = check.fix.filter((fix) => fix.kind === "text").map((fix) => fix.text);
  }

  if (args.json) {
    out.log(JSON.stringify({ ...report, packageManager: pm, checks: report.checks.map(({ fix, ...check }) => check) }, null, 2));
    return report.failed > 0 ? 1 : 0;
  }

  const marks = { ok: out.green("✔"), warn: out.yellow("!"), fail: out.red("✖"), skip: out.dim("-") };
  const width = Math.max(...report.checks.map((check) => check.title.length)) + 3;
  out.log("");
  out.log(`${out.bold("Editora doctor")}  ${report.project}${report.framework ? out.dim(` (${report.framework})`) : ""}`);
  out.log("");
  for (const check of report.checks) {
    const summary = check.status === "skip" ? out.dim(check.summary) : check.summary;
    out.log(`  ${marks[check.status]} ${pad(check.title, width)}${summary}`);
    const indent = " ".repeat(width + 4);
    for (const line of check.details) out.log(`${indent}${out.dim(line)}`);
    for (const command of check.commands) out.log(`${indent}Fix: ${out.cyan(command)}`);
    for (const note of check.notes) out.log(`${indent}Fix: ${note}`);
  }
  out.log("");
  if (report.failed === 0 && report.warned === 0) out.log(out.green("Everything looks right."));
  else {
    const parts = [report.failed && `${report.failed} problem${report.failed === 1 ? "" : "s"}`, report.warned && `${report.warned} warning${report.warned === 1 ? "" : "s"}`].filter(Boolean);
    out.log(`${parts.join(" and ")}.`);
  }
  return report.failed > 0 ? 1 : 0;
}

/* Runs a command line and returns its exit status. `editora init` with no names in a terminal asks what to set up, and
 * then returns a Promise of the status; everything else returns the status itself. */
function run(argv, options = {}) {
  const out = createOutput(options);
  const args = parseArgs(argv);

  if (args.help || !argv || argv.length === 0) {
    out.log(formatHelpText());
    return 0;
  }

  if (args.version) {
    out.log(getVersion());
    return 0;
  }

  if (args.unknownOptions.length > 0) {
    out.error(`Unknown option(s): ${args.unknownOptions.join(", ")}`);
    out.log(formatHelpText());
    return 1;
  }

  if (args.command === "list" || args.command === "ls") return printList(out, args);

  if (args.command === "init") return init(out, args, options);

  if (args.command === "mcp") {
    const { runMcpServer } = require("../lib/mcp");
    // stdout is the protocol channel: nothing else may be written to it.
    return runMcpServer({
      cwd: options.cwd || process.cwd(),
      source: args.source,
      indexFile: options.copyIndexFile,
      fetch: options.fetch,
      stdin: options.stdin,
      stdout: options.stdout,
      version: getVersion(),
      cli: { resolveTarget, installCommand, findProject, findPackageManager },
    });
  }

  if (args.command === "registry") return registryCommand(out, args);

  if (args.command === "diff") return diff(out, args, options);

  if (args.command === "doctor") return doctor(out, args, options);

  if (args.command === "upgrade") return upgrade(out, args, options);

  if (args.command === "update") return update(out, args, options);

  if (args.command === "theme") return theme(out, args, options);

  if (args.command !== "add") {
    out.error(`Unknown command: ${args.command || "<missing>"}`);
    out.log(formatHelpText());
    return 1;
  }

  if (args.targets.length === 0) {
    out.error("Missing name(s). For example: editora add editor, or editora list to see them all.");
    out.log(formatHelpText());
    return 1;
  }

  // Blocks are page sections to edit, not packages: they are always copied. (BlockControls is a component.)
  const isBlock = (target) => /^block-/i.test(target) && !uiReactComponents.includes(String(target).toLowerCase());
  if (!args.copy && args.targets.some(isBlock)) {
    if (args.targets.some((target) => !isBlock(target))) {
      out.error("Blocks are copied into your project; add them in a separate command, or add --copy for everything.");
      return 1;
    }
    args.copy = true;
  }
  if (args.copy && args.write) {
    out.error("--write adds stylesheet imports for installed packages; copied components and blocks need none. Leave out --write.");
    return 1;
  }
  if (args.copy) return copy(out, args, options);
  if (args.dir || args.prefix || args.source || args.registry || args.elements || args.overwrite || args.js) {
    out.error("--dir, --prefix, --source, --registry, --elements, --overwrite and --js only work with --copy.");
    return 1;
  }

  return install(out, args, args.targets, options);
}

// ---------------------------------------------------------------------------------------------------------------------
// --copy

async function copy(out, args, options) {
  const cwd = options.cwd || process.cwd();
  const project = findProject(cwd);
  if (!project) {
    out.error(`No package.json in ${cwd} or any folder above it: --copy writes into a project.`);
    return 1;
  }
  const react = !args.elements && Boolean(project.dependencies.react);
  let report;
  try {
    report = await copyComponents(args.targets, {
      projectDir: project.dir,
      react,
      dir: args.dir,
      prefix: args.prefix,
      overwrite: args.overwrite,
      dryRun: args.dryRun,
      source: args.source,
      registry: args.registry,
      js: args.js,
      indexFile: options.copyIndexFile,
      fetch: options.fetch,
    });
  } catch (error) {
    out.error(`${out.red("Could not copy:")} ${error.message}`);
    return 1;
  }
  if (report.unknown) {
    unknownTargets(out, report.unknown);
    return 1;
  }

  const counts = {};
  for (const item of report.files) counts[item.status] = (counts[item.status] || 0) + 1;
  out.log("");
  if (report.external) out.log(`${out.yellow("Note:")} copying code from ${report.external}, not from Editora. Read it before you run it.`);
  out.log(`${out.bold(args.dryRun ? "Would copy" : "Copied")} ${report.labels.join(", ")} ${out.dim(`into ${report.dir}${report.js ? " as JavaScript" : ""}`)}`);
  out.log("");
  const marks = { create: out.green("+"), update: out.cyan("~"), overwrite: out.yellow("!"), unchanged: out.dim("="), skip: out.yellow("-") };
  for (const item of report.files) out.log(`  ${marks[item.status]} ${item.file}${item.status === "skip" ? out.yellow("  (you changed it: kept; --overwrite replaces it)") : ""}`);
  out.log("");
  out.log(out.dim(Object.entries(counts).map(([status, n]) => `${n} ${status}`).join(", ")));
  if (report.tags.length) {
    out.log(`Elements are named ${out.bold(`${report.prefix}-*`)} (${report.tags.slice(0, 3).map((tag) => tag.replace(/^ui-/, `${report.prefix}-`)).join(", ")}${report.tags.length > 3 ? ", …" : ""}); the theme tokens (--ui-*) are shared.`);
  }
  if (!report.typescript && !report.js) out.log(`${out.yellow("Note:")} the copied files are TypeScript and this project has no tsconfig.json (--js writes JavaScript).`);

  if (report.packages.length) {
    let pm = args.packageManager;
    if (!pm) ({ name: pm } = findPackageManager({ cwd, env: options.env }));
    const [cmd, cmdArgs] = installCommand(pm, report.packages);
    out.log("");
    out.log(`They need ${report.packages.join(", ")}:`);
    out.log(`  ${[cmd, ...cmdArgs].join(" ")}`);
    if (!args.dryRun && !args.noInstall) {
      const result = spawnInstall(cmd, cmdArgs, { ...options, cwd: project.dir });
      const status = result && result.status == null ? 1 : result ? result.status : 0;
      if (result && (result.error || status !== 0)) {
        out.error(`${out.red("The install failed;")} run the command above yourself.`);
        return status || 1;
      }
    }
  }

  if (!args.dryRun) {
    const base = report.dir.split(path.sep).join("/");
    out.log("");
    out.log(out.bold("Use it:"));
    const ext = report.js ? "" : "";
    for (const label of report.labels) {
      if (/^block-/.test(label)) {
        const name = `${label.replace(/^block-/, "").split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join("")}Block`;
        out.log(`  import { ${name} } from './${base}/blocks/${label}${ext}';`);
      } else if (/^ui-/.test(label)) {
        out.log(`  import './${base}/core/components/${label}';`);
        out.log(`  <${label.replace(/^ui-/, `${report.prefix}-`)}></${label.replace(/^ui-/, `${report.prefix}-`)}>`);
      } else {
        out.log(`  import { ${label} } from './${base}/react/components/${label}';`);
      }
    }
    out.log(out.dim("(paths from the project root; editora.json remembers the folder and prefix for next time)"));
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------------------------------
// registry build

function registryCommand(out, args) {
  const [sub, dir] = args.targets;
  if (sub !== "build" || !dir) {
    out.error("Usage: editora registry build <dir> [--out <file>] [--base-url <url>] [--name <name>]");
    return 1;
  }
  const outFile = path.resolve(args.out || path.join(dir, "registry.json"));
  let result;
  try {
    result = buildRegistry(dir, { baseUrl: args.baseUrl, name: args.name, exclude: [outFile] });
  } catch (error) {
    out.error(`${out.red("Could not build the registry:")} ${error.message}`);
    return 1;
  }
  const { index, warnings } = result;
  const count = (obj) => Object.keys(obj).length;
  if (!args.dryRun) {
    require("fs").mkdirSync(path.dirname(outFile), { recursive: true });
    require("fs").writeFileSync(outFile, `${JSON.stringify(index, null, 2)}\n`);
  }
  out.log(`${out.bold(args.dryRun ? "Would write" : "Wrote")} ${path.relative(process.cwd(), outFile) || outFile}: ${count(index.files)} files, ${count(index.react)} React components, ${count(index.elements)} elements, ${count(index.blocks)} blocks.`);
  for (const warning of warnings) out.log(`  ${out.yellow("!")} ${warning}`);
  const names = [...Object.keys(index.react), ...Object.keys(index.elements), ...Object.keys(index.blocks)].slice(0, 3);
  if (names.length) {
    out.log("");
    out.log(`Serve ${dir} with the index ${args.baseUrl ? `(files from ${args.baseUrl})` : "next to its files"}, then:`);
    out.log(`  npx @editora/cli add ${names.join(" ")} --copy --registry <url of ${path.basename(outFile)}>`);
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------------------------------
// diff

async function upgrade(out, args, options) {
  const cwd = options.cwd || process.cwd();
  const project = findProject(cwd);
  if (!project) {
    out.error(`No package.json in ${cwd} or any folder above it, so there is nothing to upgrade.`);
    return 1;
  }
  const { planUpgrade } = require("../lib/upgrade");
  let plan;
  try {
    plan = await planUpgrade({ project, names: args.targets, env: options.env || process.env, ...(options.fetchJson ? { fetchJson: options.fetchJson } : {}) });
  } catch (error) {
    out.error(`${out.red("Could not check the registry:")} ${error.message}`);
    return 1;
  }
  const pm = args.packageManager || findPackageManager({ cwd, env: options.env }).name;
  const moving = plan.packages.filter((item) => item.status === "upgrade");
  const commands = [];
  for (const dev of [false, true]) {
    for (const exact of [false, true]) {
      const specs = moving.filter((item) => item.dev === dev && (item.style === "exact") === exact).map((item) => `${item.name}@${item.spec}`);
      if (specs.length > 0) commands.push(installCommand(pm, specs, { dev, exact }));
    }
  }

  if (args.json) {
    out.log(JSON.stringify({ ...plan, packageManager: pm, commands: commands.map(([cmd, cmdArgs]) => [cmd, ...cmdArgs].join(" ")) }, null, 2));
    return plan.failed.length > 0 || plan.unknown.length > 0 ? 1 : 0;
  }

  if (plan.unknown.length > 0) {
    out.error(`Not in package.json: ${plan.unknown.join(", ")}.`);
    return 1;
  }
  if (plan.packages.length === 0 && plan.failed.length === 0) {
    out.log("No @editora packages from the registry in package.json: nothing to upgrade.");
    return 0;
  }

  out.log("");
  out.log(`${out.bold("Upgrading")} the @editora packages in ${project.json.name || path.basename(project.dir)}`);
  out.log("");
  const width = Math.max(...plan.packages.map((item) => item.name.length), ...plan.failed.map((item) => item.name.length)) + 3;
  const from = Math.max(...plan.packages.map((item) => item.range.length)) + 2;
  for (const item of plan.packages) {
    if (item.status === "current") {
      out.log(`  ${pad(item.name, width)}${pad(item.range, from)}    ${out.dim("up to date")}`);
      continue;
    }
    const note = item.breaking ? out.yellow("  breaking") : "";
    out.log(`  ${out.cyan(pad(item.name, width))}${pad(item.range, from)}->  ${item.spec}${note}`);
  }
  for (const item of plan.failed) out.log(`  ${pad(item.name, width)}${out.red(`could not check: ${item.error}`)}`);

  const breaking = moving.filter((item) => item.breaking);
  if (breaking.length > 0) {
    out.log("");
    out.log(`${out.yellow("Note:")} ${breaking.map((item) => item.name).join(", ")} ${breaking.length > 1 ? "move" : "moves"} to a new major (or a new 0.x minor), which can change APIs. Read the changelog before you ship.`);
  }

  if (moving.length === 0) {
    out.log("");
    out.log(out.green("Everything is on its latest release."));
    return plan.failed.length > 0 ? 1 : 0;
  }

  out.log("");
  out.log(`Installing with ${out.bold(pm)}:`);
  for (const [cmd, cmdArgs] of commands) out.log(`  ${[cmd, ...cmdArgs].join(" ")}`);
  if (args.dryRun) {
    out.log("");
    out.log(out.yellow("Dry run: nothing was installed."));
    return plan.failed.length > 0 ? 1 : 0;
  }
  for (const [cmd, cmdArgs] of commands) {
    out.log("");
    const result = spawnInstall(cmd, cmdArgs, { ...options, cwd: project.dir });
    if (result.error) {
      out.error(`Could not run ${cmd}: ${result.error.message}`);
      return 1;
    }
    const status = result.status == null ? 1 : result.status;
    if (status !== 0) {
      out.error(`${out.red("The install failed")} (${cmd} exited with status ${status}).`);
      return status;
    }
  }
  out.log(out.green("Upgraded."));
  out.log("");
  out.log(`Check the result with ${out.cyan("npx @editora/cli doctor")}.`);
  if (require("fs").existsSync(path.join(project.dir, "editora.json"))) {
    out.log(`Copied components keep their own copy of the source: ${out.cyan("npx @editora/cli update")} brings them up to date.`);
  }
  return plan.failed.length > 0 ? 1 : 0;
}

function theme(out, args, options) {
  const cwd = options.cwd || process.cwd();
  const fs = require("fs");
  const { buildTheme, themeCss, themeModule } = require("../lib/theme");
  if (!args.brand) {
    out.error("Name the brand colour: editora theme --brand 6d28d9 (or \"#6d28d9\", rgb(...), oklch(...)).");
    return 1;
  }
  let built;
  try {
    built = buildTheme(args.brand);
  } catch (error) {
    out.error(error.message);
    return 1;
  }
  const command = `npx @editora/cli theme --brand ${built.brand.slice(1)}`;
  const failing = [];
  const report = () => {
    out.log("");
    out.log(`${out.bold("Theme")} for ${built.brand}`);
    for (const mode of ["light", "dark"]) {
      out.log("");
      out.log(`  ${out.bold(mode === "light" ? "Light" : "Dark")}  ${out.dim(Object.values(built[mode].palette.accent).join(" "))}`);
      for (const check of built[mode].checks) {
        const ok = check.ratio >= check.needs;
        // The brand against the page is fixed by moving the focus ring, so it is a note, not a failure.
        if (!ok && check.id !== "brand-on-page") failing.push(`${mode}: ${check.label}`);
        const mark = ok ? out.green("✔") : check.note ? out.yellow("!") : out.red("✖");
        out.log(`    ${mark} ${pad(check.label, 58)}${check.ratio.toFixed(2)}:1 ${out.dim(`(needs ${check.needs}:1)`)}`);
        if (check.note) out.log(`      ${out.dim(check.note)}`);
      }
    }
    if (built.suggestion) {
      out.log("");
      out.log(`${out.yellow("Note:")} no text colour reads on ${built.brand} at 4.5:1. ${built.suggestion} is the nearest that does: ${command.replace(built.brand.slice(1), built.suggestion.slice(1))}`);
    }
  };

  if (args.json) {
    out.log(JSON.stringify(built, null, 2));
    const fails = ["light", "dark"].some((mode) => built[mode].checks.some((check) => check.id !== "brand-on-page" && check.ratio < check.needs));
    return args.check && fails ? 1 : 0;
  }

  const project = findProject(cwd);
  if (!project) {
    out.error(`No package.json in ${cwd} or any folder above it.`);
    return 1;
  }
  let runtime;
  let version = null;
  try {
    runtime = require(require.resolve("@editora/ui-core/runtime", { paths: [project.dir] }));
    const pkg = require("../lib/doctor").installed("@editora/ui-core", project.dir);
    version = pkg ? pkg.version : null;
  } catch {
    report();
    out.log("");
    out.error("Writing the theme needs @editora/ui-core in the project (it comes with @editora/ui-react): npx @editora/cli add ui-core");
    out.error("It builds the theme with the same code your app runs. Add --json to get the palette without it.");
    return 1;
  }
  if (typeof runtime.createThemeTokens !== "function" || typeof runtime.themeToCss !== "function") {
    out.error("This @editora/ui-core is too old for editora theme (no createThemeTokens / themeToCss in @editora/ui-core/runtime). Run npx @editora/cli upgrade.");
    return 1;
  }

  const format = args.format || (project.dependencies["@editora/ui-react"] ? "tokens" : "css");
  if (!["css", "tokens"].includes(format)) {
    out.error(`--format is css or tokens, not ${format}.`);
    return 1;
  }
  const typescript = fs.existsSync(path.join(project.dir, "tsconfig.json"));
  const base = fs.existsSync(path.join(project.dir, "src")) ? "src/" : "";
  const file = args.out || `${base}editora-theme.${format === "css" ? "css" : typescript ? "ts" : "js"}`;
  const abs = path.resolve(project.dir, file);
  const text = format === "css"
    ? themeCss(built, runtime, { command, version, darkSelector: args.darkSelector })
    : themeModule(built, runtime, { command, version, typescript: /\.tsx?$/.test(file) });

  report();
  out.log("");
  if (fs.existsSync(abs) && !/Generated by `npx @editora\/cli theme/.test(fs.readFileSync(abs, "utf8").slice(0, 300)) && !args.overwrite) {
    out.error(`${file} exists and was not made by editora theme: choose another --out, or add --overwrite.`);
    return 1;
  }
  if (args.dryRun) {
    out.log(`${out.bold("Would write")} ${file}:`);
    out.log("");
    out.log(text);
  } else {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
    out.log(`${out.bold("Wrote")} ${file}`);
  }
  out.log("");
  const rel = `./${path.relative(path.join(project.dir, base), abs).split(path.sep).join("/")}`;
  if (format === "tokens") {
    out.log("Use it:");
    out.log("");
    out.log(`  import { lightTheme, darkTheme } from '${rel.replace(/\.(ts|js)$/, "")}';`);
    out.log("");
    out.log("  <ThemeProvider tokens={dark ? darkTheme : lightTheme}>");
  } else {
    out.log(`Import it once, after the Editora styles, in ${out.cyan(detectFramework(project).entry || "your app's entry file")}:`);
    out.log("");
    out.log(`  import '${rel}';`);
    out.log("");
    out.log(out.dim(`  Apps that use ThemeProvider set the theme from JavaScript, which wins over this file: use --format tokens there.`));
  }
  if (failing.length > 0) {
    out.log("");
    out.log(`${out.red("Contrast falls short")} for: ${failing.join("; ")}.`);
    return args.check ? 1 : 0;
  }
  return 0;
}

async function update(out, args, options) {
  const cwd = options.cwd || process.cwd();
  const project = findProject(cwd);
  if (!project) {
    out.error(`No package.json in ${cwd} or any folder above it.`);
    return 1;
  }
  const { updateCopies } = require("../lib/update");
  let report;
  try {
    report = await updateCopies(args.targets, { projectDir: project.dir, source: args.source, registry: args.registry, indexFile: options.copyIndexFile, fetch: options.fetch, dryRun: args.dryRun });
  } catch (error) {
    out.error(`${out.red("Could not update:")} ${error.message}`);
    return 1;
  }
  const failed = (report.counts.conflict || 0) + (report.counts.kept || 0);
  if (args.json) {
    out.log(JSON.stringify(report, null, 2));
    return failed > 0 ? 1 : 0;
  }
  const marks = { "up-to-date": out.dim("="), local: out.dim("*"), updated: out.cyan("~"), added: out.cyan("+"), merged: out.green("M"), conflict: out.red("!"), kept: out.yellow("?"), missing: out.dim("-") };
  const verb = (done, would) => (args.dryRun ? would : done);
  const notes = {
    local: "only you changed it: kept",
    updated: verb("updated from upstream", "would be updated from upstream"),
    added: verb("new upstream file, added", "new upstream file, would be added"),
    merged: verb("your edits and upstream's, merged", "your edits and upstream's would merge cleanly"),
    missing: "you deleted it: left deleted",
  };
  const changed = report.files.filter((file) => !["up-to-date", "local", "missing"].includes(file.status)).length;
  out.log("");
  out.log(`${out.bold(changed === 0 ? "Checked" : args.dryRun ? "Would update" : "Updated")} ${report.components.join(", ")}${report.from && report.to && report.from !== report.to ? out.dim(` (${report.from.slice(0, 8)} -> ${report.to.slice(0, 8)})`) : ""}`);
  out.log("");
  for (const file of report.files) {
    let note = notes[file.status];
    if (file.status === "conflict") note = verb(`${file.conflicts} conflict${file.conflicts === 1 ? "" : "s"}: resolve the <<<<<<< markers`, `${file.conflicts} conflict${file.conflicts === 1 ? "" : "s"} to resolve by hand`);
    if (file.status === "kept") note = `you and upstream both changed it, and ${file.reason}: kept yours (see editora diff)`;
    out.log(`  ${marks[file.status]} ${file.file}${note ? out.dim(`  (${note})`) : ""}`);
  }
  out.log("");
  if (changed === 0) {
    out.log(out.green("Everything is up to date."));
    if (report.from && report.to && report.from === report.to) out.log(out.dim("This CLI copies from the same commit as before: run it as npx @editora/cli@latest update for newer sources."));
  } else if (args.dryRun) {
    out.log(out.yellow("Dry run: nothing was written."));
  }
  const missing = report.packages.filter((pkg) => !project.dependencies[pkg.replace(/(.)@.*$/, "$1")]);
  if (missing.length > 0 && !args.dryRun) {
    const pm = args.packageManager || findPackageManager({ cwd, env: options.env }).name;
    const [cmd, cmdArgs] = installCommand(pm, missing);
    out.log(`The copied files now import ${missing.length > 1 ? "packages" : "a package"} your project does not list: ${[cmd, ...cmdArgs].join(" ")}`);
  }
  if (failed > 0) {
    const files = `${failed} file${failed === 1 ? "" : "s"}`;
    if (args.dryRun) out.log(`${out.red(`${files} would need you`)}: both sides changed the same lines.`);
    else out.log(`${out.red(`${files} need${failed === 1 ? "s" : ""} you.`)} Fix ${failed === 1 ? "it" : "them"}, then run ${out.cyan("npx @editora/cli diff")} to check.`);
    return 1;
  }
  return 0;
}

async function diff(out, args, options) {
  const cwd = options.cwd || process.cwd();
  const project = findProject(cwd);
  if (!project) {
    out.error(`No package.json in ${cwd} or any folder above it.`);
    return 1;
  }
  let report;
  try {
    report = await diffCopies(args.targets, { projectDir: project.dir, source: args.source, registry: args.registry, indexFile: options.copyIndexFile, fetch: options.fetch });
  } catch (error) {
    out.error(`${out.red("Could not diff:")} ${error.message}`);
    return 1;
  }
  if (args.json) {
    out.log(JSON.stringify(report, null, 2));
    return args.check && report.files.some((f) => f.status !== "up-to-date") ? 1 : 0;
  }
  const marks = { "up-to-date": out.dim("="), update: out.cyan("~"), local: out.green("*"), conflict: out.red("!"), missing: out.yellow("-"), new: out.cyan("+") };
  const notes = { update: "upstream changed; copying again updates it", local: "you changed it", conflict: "you and upstream both changed it", missing: "deleted here", new: "new upstream file" };
  out.log("");
  out.log(`${out.bold("Copied components:")} ${report.components.join(", ")}`);
  out.log("");
  for (const file of report.files) out.log(`  ${marks[file.status]} ${file.file}${notes[file.status] ? out.dim(`  (${notes[file.status]})`) : ""}`);
  for (const file of report.files) {
    if (!file.patch) continue;
    out.log("");
    for (const line of file.patch.replace(/\n$/, "").split("\n")) {
      out.log(line.startsWith("+") && !line.startsWith("+++") ? out.green(line) : line.startsWith("-") && !line.startsWith("---") ? out.red(line) : line.startsWith("@@") ? out.cyan(line) : line);
    }
  }
  out.log("");
  out.log(out.dim(Object.entries(report.counts).map(([status, n]) => `${n} ${status}`).join(", ")));
  const updatable = report.files.filter((f) => f.status === "update" || f.status === "new" || f.status === "missing").length;
  if (updatable) out.log(`Take upstream changes to files you have not edited: ${out.bold(`editora add ${report.components.join(" ")} --copy`)}`);
  if (report.counts.conflict) out.log(`Files changed on both sides are kept; merge them by hand, or add ${out.bold("--overwrite")} to take upstream.`);
  return args.check && report.files.some((f) => f.status !== "up-to-date") ? 1 : 0;
}

if (require.main === module) {
  Promise.resolve(run(process.argv.slice(2))).then(
    (status) => process.exit(status),
    (error) => {
      console.error(error && error.stack ? error.stack : error);
      process.exit(1);
    }
  );
}

module.exports = {
  normalizeTarget,
  resolveTarget,
  suggestTargets,
  listTargets,
  detectPackageManager,
  findPackageManager,
  findProject,
  detectFramework,
  installCommand,
  parseArgs,
  parseInitAnswer,
  run,
  getVersion,
  formatHelpText,
  uiReactComponents,
  specialRegistry
};
