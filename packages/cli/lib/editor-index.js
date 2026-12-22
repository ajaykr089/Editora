/* The editor part of the copy index: what the MCP editor tools (list_editor_plugins, get_editor_plugin,
 * get_editor_setup) answer from. Built from the repository at index time, so the local and hosted servers agree:
 *
 *   - the plugin catalog table of packages/plugins/README.md (export, what it adds, toolbar items, entry, subpath and
 *     the name <editora-editor plugins="..."> takes)
 *   - each plugin's options interface, from its source
 *   - the props of the React editor (RichTextEditorProps in packages/react/src/types.ts)
 *   - the versions of the editor packages, and which plugins have a docs page
 *
 * Returns undefined when the checkout has no editor packages (a registry or a test fixture).
 */
const fs = require("fs");
const path = require("path");

const MAX_OPTIONS = 8000;

/** The rows of the first Markdown table under `## heading`. */
function tableAfter(markdown, heading) {
  const start = markdown.indexOf(`\n## ${heading}`);
  if (start < 0) return [];
  const lines = markdown.slice(start).split("\n").slice(1);
  const rows = [];
  let inTable = false;
  for (const line of lines) {
    if (line.startsWith("|")) {
      inTable = true;
      const cells = line.slice(1, line.endsWith("|") ? -1 : undefined).split("|").map((cell) => cell.trim());
      if (!cells.every((cell) => /^-*$/.test(cell))) rows.push(cells);
    } else if (inTable) break;
  }
  return rows.slice(1); // without the header row
}

const code = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
const plain = (cell) => cell.replace(/`([^`]+)`/g, "$1").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/;?\s*see\s+[A-Z][\w ]*$/, "").trim();

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!/^(__tests__|tests?|node_modules|dist)$/.test(entry.name)) walk(full, out);
    } else if (/\.tsx?$/.test(entry.name) && !/\.(test|spec|d)\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** The text of `export interface Name { ... }` (or `export type Name = { ... }`), braces matched. */
function declaration(source, name) {
  const start = new RegExp(`export\\s+(?:interface\\s+${name}\\b[^{]*|type\\s+${name}\\s*=\\s*)\\{`).exec(source);
  if (!start) return null;
  // Keep the JSDoc comment right before it.
  const before = source.slice(0, start.index);
  const doc = /\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*$/.exec(before);
  let depth = 0;
  for (let i = start.index + start[0].length - 1; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && --depth === 0) {
      let end = i + 1;
      if (source[end] === ";") end++;
      return (doc ? doc[0] : "") + source.slice(start.index, end);
    }
  }
  return null;
}

/** The options type a plugin factory takes, and its declaration, from the plugin's sources. */
function pluginOptions(dir, exportName) {
  const files = walk(path.join(dir, "src"));
  const sources = files.map((file) => fs.readFileSync(file, "utf8"));
  const all = sources.join("\n");
  // `export const XPlugin = (options: T = {})`, `(options?: T)`, `(config?: Partial<T>)` or `function XPlugin(options: T)`.
  const signature = new RegExp(`${exportName}\\s*(?:=\\s*(?:\\(|function\\s*\\()|\\()\\s*\\w+\\s*\\??\\s*:\\s*(?:Partial<)?([A-Z]\\w*)`).exec(all);
  const candidates = [signature && signature[1], `${exportName}Options`, `${exportName.replace(/Plugin$/, "")}Options`].filter(Boolean);
  for (const type of candidates) {
    for (const source of sources) {
      const text = declaration(source, type);
      if (text) return { type, text: text.length > MAX_OPTIONS ? `${text.slice(0, MAX_OPTIONS)}\n// … cut; see the plugin's typings` : text };
    }
  }
  return null;
}

function buildEditorIndex(packagesDir) {
  const readme = path.join(packagesDir, "plugins", "README.md");
  if (!fs.existsSync(readme)) return undefined;
  const docsDir = path.join(packagesDir, "..", "examples", "editora-docs", "docs");
  const version = (name) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(packagesDir, name, "package.json"), "utf8")).version;
    } catch {
      return null;
    }
  };

  const plugins = [];
  for (const cells of tableAfter(fs.readFileSync(readme, "utf8"), "Plugin catalog")) {
    if (cells.length < 6) continue;
    const [exportName] = code(cells[0]);
    const [subpath] = code(cells[4]);
    if (!exportName || !subpath) continue;
    const options = pluginOptions(path.join(packagesDir, "plugins", subpath), exportName);
    const docsPage = ["plugins", "editor/plugins"].map((dir) => `${dir}/${subpath}.md`).find((rel) => fs.existsSync(path.join(docsDir, rel)));
    plugins.push({
      export: exportName,
      description: plain(cells[1]),
      toolbar: code(cells[2]),
      entry: code(cells[3])[0] || null,
      subpath,
      name: code(cells[5])[0] || null,
      ...(options ? { optionsType: options.type, options: options.text } : {}),
      ...(docsPage ? { docs: docsPage } : {}),
    });
  }

  let props = null;
  try {
    props = declaration(fs.readFileSync(path.join(packagesDir, "react", "src", "types.ts"), "utf8"), "RichTextEditorProps");
  } catch {
    props = null;
  }

  return {
    versions: {
      "@editora/core": version("core"),
      "@editora/react": version("react"),
      "@editora/plugins": version("plugins"),
      "@editora/themes": version("themes"),
    },
    plugins,
    props,
  };
}

module.exports = { buildEditorIndex, declaration, tableAfter };
