/* A shadcn registry of Editora UI, so `npx shadcn add <url>` (or `@editora/<name>` once the namespace is set up)
 * installs the same files `editora add <name> --copy` writes.
 *
 * Each item is made by running the copy itself (lib/copy.js) as a dry run into an empty project and keeping what it
 * would write: the component's files and everything they import, custom elements renamed to the prefix (app-*), and
 * @editora/ui-core imports made relative. So the two ways of copying can never drift apart.
 *
 * - One item per React component of @editora/ui-react (`button`, `data-table`, ...) and per block (`block-login`).
 * - Every file carries its content and a target under the project's components alias: @components/editora/...,
 *   which keeps the folder layout the relative imports expect (core/, react/, blocks/).
 * - Files shared by several components (the element base class, the React wrapper helpers) are in each item that
 *   needs them, with the same content, so installing a second component rewrites them with identical text.
 * - `registry.json` lists the items without file contents, as the shadcn registry index wants.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { copyComponents, loadIndex } = require("./copy");
const { uiReactComponents, uiReactExportName } = require("./registry");

const SCHEMA_ITEM = "https://ui.shadcn.com/schema/registry-item.json";
const SCHEMA_INDEX = "https://ui.shadcn.com/schema/registry.json";
const DIR = "components/editora";

function titleOf(name) {
  return name.replace(/^block-/, "").split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" ");
}

function itemDocs(prefix, tags) {
  const shown = tags.slice(0, 3).map((tag) => tag.replace(/^ui-/, `${prefix}-`)).join(", ");
  return [
    `Copied into editora/ in your components folder: the same files as \`npx @editora/cli add <name> --copy\`.`,
    tags.length ? `Its custom elements are named ${prefix}-* (${shown}${tags.length > 3 ? ", ..." : ""}); the theme tokens (--ui-*) are shared with @editora/ui-core.` : null,
    "Docs: https://editora-ecosystem.netlify.app/docs/ui-react"
  ].filter(Boolean).join(" ");
}

/**
 * @param {{ source?: string, registry?: string, prefix?: string, names?: string[], homepage?: string,
 *           fetch?: (url: string) => Promise<string> }} options
 *   source: a checkout of the Editora repository (or registry: a copy index); names: only these items.
 * @returns {Promise<{ index: object, items: Record<string, object>, skipped: string[] }>}
 */
async function buildShadcnRegistry(options = {}) {
  const prefix = options.prefix || "app";
  const { index } = await loadIndex(options);
  const components = uiReactComponents.filter((name) => index.react[uiReactExportName(name)]);
  const blocks = Object.keys(index.blocks || {}).sort();
  const blockNames = new Set(blocks);
  const wanted = options.names ? new Set(options.names) : null;
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "editora-shadcn-"));
  const items = {};
  const skipped = [];
  try {
    for (const name of [...components, ...blocks]) {
      if (wanted && !wanted.has(name)) continue;
      const block = blockNames.has(name);
      const exportName = block ? name : uiReactExportName(name);
      let report;
      try {
        report = await copyComponents([exportName], {
        projectDir,
        react: true,
        dir: DIR,
        prefix,
        dryRun: true,
        collect: true,
        source: options.source,
        registry: options.registry,
        fetch: options.fetch
        });
      } catch (error) {
        // The same components `editora add --copy` refuses (they import the whole @editora/ui-core catalogue).
        if (/whole @editora\/ui-core catalogue/.test(error.message)) {
          skipped.push(name);
          continue;
        }
        throw error;
      }
      if (report.unknown) throw new Error(`shadcn registry: ${name} has no files in the copy index`);
      const type = block ? "registry:block" : "registry:ui";
      items[name] = {
        $schema: SCHEMA_ITEM,
        name,
        type,
        title: block ? `${titleOf(name)} block` : exportName,
        description: block
          ? (index.blocks[name].description || `${titleOf(name)} page section`)
          : `${exportName} from Editora UI: the React component and the custom element under it, as source you own.`,
        dependencies: report.packages,
        files: report.files.map(({ file, content }) => ({
          path: `registry/editora/${file.slice(DIR.length + 1)}`,
          type: "registry:component",
          target: `@components/editora/${file.slice(DIR.length + 1)}`,
          content
        })),
        docs: itemDocs(prefix, report.tags),
        categories: block ? ["editora", "block"] : ["editora", "ui"],
        meta: { source: "https://github.com/ajaykr089/Editora", ...(index.commit ? { commit: index.commit } : {}) }
      };
    }
  } finally {
    fs.rmSync(projectDir, { recursive: true, force: true });
  }

  const registry = {
    $schema: SCHEMA_INDEX,
    name: "editora",
    homepage: options.homepage || "https://editora-ecosystem.netlify.app/docs/reference/shadcn",
    items: Object.values(items).map((item) => ({
      name: item.name,
      type: item.type,
      title: item.title,
      description: item.description,
      dependencies: item.dependencies,
      files: item.files.map(({ path: file, type, target }) => ({ path: file, type, target })),
      categories: item.categories
    }))
  };
  return { index: registry, items, skipped };
}

/** Writes registry.json and <name>.json for every item into outDir. Returns the item names and the skipped ones. */
async function writeShadcnRegistry(outDir, options = {}) {
  const { index, items, skipped } = await buildShadcnRegistry(options);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "registry.json"), `${JSON.stringify(index, null, 2)}\n`);
  for (const [name, item] of Object.entries(items)) {
    fs.writeFileSync(path.join(outDir, `${name}.json`), `${JSON.stringify(item, null, 2)}\n`);
  }
  return { names: Object.keys(items), skipped };
}

module.exports = { buildShadcnRegistry, writeShadcnRegistry };
