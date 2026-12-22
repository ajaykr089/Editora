/* Name lookup shared by the CLI and the hosted MCP server: what a name (button, @editora/toast, DataTable...) installs,
 * and the install command for a package manager. No Node imports, so it also runs in a Cloudflare Worker.
 */
const { uiReactComponents, uiReactExportName, specialRegistry } = require("./registry");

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

function installCommand(pm, packages, options = {}) {
  const dev = Boolean(options.dev);
  const exact = Boolean(options.exact);
  if (pm === "pnpm") return ["pnpm", ["add", ...(dev ? ["-D"] : []), ...(exact ? ["--save-exact"] : []), ...packages]];
  if (pm === "yarn") return ["yarn", ["add", ...(dev ? ["--dev"] : []), ...(exact ? ["--exact"] : []), ...packages]];
  if (pm === "bun") return ["bun", ["add", ...(dev ? ["--dev"] : []), ...(exact ? ["--exact"] : []), ...packages]];
  return ["npm", ["install", ...(dev ? ["--save-dev"] : []), ...(exact ? ["--save-exact"] : []), ...packages]];
}

module.exports = { normalizeTarget, resolveTarget, installCommand, specialLookup, uiReactLookup };
