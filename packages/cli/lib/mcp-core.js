/* The Editora MCP server without a transport: tool definitions and JSON-RPC dispatch, shared by `editora mcp` (stdio,
 * lib/mcp.js) and the hosted server at mcp.editorakit.dev (streamable HTTP, sites/mcp). No Node imports: everything
 * that touches files or the network comes in through `env`.
 *
 * env:
 *   version            server version, reported on initialize
 *   mode               "local" (can write into the project) or "remote" (returns files instead)
 *   getIndex()         resolves to { index } (the copy index, dist/copy-index.json format)
 *   readSources(index, files)  resolves to { [file]: text }
 *   readDoc(path)      a docs page by its path under examples/editora-docs/docs ("ui-react/api/button.md"), or null
 *   packageManager()   local only: the project's package manager (the remote default is npm)
 *   copy(names, opts)  local only: writes a copy into the project, resolves to a tool result
 *   docs               optional { search(query, limit), page(pathOrUrl), list() }: adds search_docs, get_doc_page
 *                      and every docs page as a resource
 *   docsUrl(path)      optional: the docs.editorakit.dev URL of a docs page path ("plugins/table.md")
 *   maxFilesPerCall    optional: read at most this many source files per call (the Worker's subrequest budget);
 *                      the rest are listed for a follow-up call
 */
const { own, rootsFor, closure, destinationOf, transform, toKebab, toPascal } = require("./copy-graph");
const { resolveTarget, installCommand } = require("./targets");
const { createEditorTools, EDITOR_TOOL_DEFS, EDITOR_OUTPUT_SCHEMAS, EDITOR_TITLES, EDITOR_TOOLS, promptList, promptMessages } = require("./mcp-editor");

const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const PACKAGE_MANAGERS = ["npm", "pnpm", "yarn", "bun"];
const RUNTIME_PACKAGES = new Set(["react", "react-dom"]);
// About 45k tokens: clients cut or refuse much larger tool results (Claude Code warns past 25k tokens by default).
const OUTPUT_LIMIT = 180000;

const packageManagerProperty = {
  type: "string",
  enum: PACKAGE_MANAGERS,
  description: "The project's package manager (default: the one its lock file belongs to locally, npm on the hosted server).",
};

const strings = { type: "array", items: { type: "string" } };
const fileList = (extra = {}) => ({
  type: "array",
  items: { type: "object", properties: { path: { type: "string" }, content: { type: "string" }, ...extra }, required: ["path", "content"] },
});

// What each tool returns as structuredContent (MCP 2025-06-18 and later), next to the same answer as text.
const OUTPUT_SCHEMAS = {
  list_components: {
    type: "object",
    properties: {
      react: { ...strings, description: "React components (@editora/ui-react)." },
      elements: { ...strings, description: "Custom elements (@editora/ui-core)." },
      blocks: { type: "array", items: { type: "object", properties: { name: { type: "string" }, description: { type: "string" } }, required: ["name"] } },
    },
    required: ["react", "elements", "blocks"],
  },
  get_component_docs: {
    type: "object",
    properties: {
      name: { type: "string" },
      kind: { type: "string", enum: ["component", "block"] },
      markdown: { type: "string", description: "The API page (components)." },
      description: { type: "string", description: "What the block is (blocks)." },
    },
    required: ["name", "kind"],
  },
  get_component_source: {
    type: "object",
    properties: {
      name: { type: "string" },
      total: { type: "integer", description: "Files in the copy." },
      files: { ...fileList(), description: "Paths in the Editora repository (packages/...)." },
      omitted: { ...strings, description: "Files left out of this answer (size limit)." },
    },
    required: ["name", "total", "files", "omitted"],
  },
  copy_components: {
    type: "object",
    properties: {
      names: strings,
      dir: { type: "string" },
      prefix: { type: "string" },
      dryRun: { type: "boolean" },
      files: { type: "array", items: { type: "object", properties: { path: { type: "string" }, status: { type: "string" } }, required: ["path", "status"] } },
      packages: strings,
      installCommand: { type: ["string", "null"] },
    },
    required: ["names", "dir", "prefix", "files", "packages"],
  },
  get_copy_files: {
    type: "object",
    properties: {
      names: strings,
      commit: { type: ["string", "null"] },
      dir: { type: "string" },
      prefix: { type: "string" },
      total: { type: "integer", description: "Files in the whole copy." },
      files: { ...fileList({ source: { type: "string", description: "The file's path in the Editora repository." } }), description: "Write each at path, relative to the project root." },
      remaining: { ...strings, description: "Repository paths not in this answer: pass them as files in a follow-up call." },
      packages: strings,
      installCommand: { type: ["string", "null"] },
    },
    required: ["names", "dir", "prefix", "total", "files", "remaining", "packages"],
  },
  install_command: {
    type: "object",
    properties: { command: { type: "string" }, packageManager: { type: "string" }, packages: strings },
    required: ["command", "packageManager", "packages"],
  },
  search_docs: {
    type: "object",
    properties: {
      results: {
        type: "array",
        items: {
          type: "object",
          properties: { title: { type: "string" }, url: { type: "string" }, path: { type: "string" }, excerpt: { type: "string" } },
          required: ["title", "url"],
        },
      },
    },
    required: ["results"],
  },
  get_doc_page: {
    type: "object",
    properties: { title: { type: "string" }, url: { type: "string" }, markdown: { type: "string" } },
    required: ["title", "url", "markdown"],
  },
  ...EDITOR_OUTPUT_SCHEMAS,
};

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const TITLES = {
  list_components: "List Editora components",
  get_component_docs: "Read a component's API",
  get_component_source: "Read a component's source",
  copy_components: "Copy components into the project",
  get_copy_files: "Get the files of a component copy",
  install_command: "Install command",
  search_docs: "Search the Editora docs",
  get_doc_page: "Read an Editora docs page",
  ...EDITOR_TITLES,
};
// Hints for clients deciding what needs the user's approval. Only copy_components changes anything: it writes new
// files and never overwrites one the user edited.
const ANNOTATIONS = {
  copy_components: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};

const TOOL_DEFS = {
  list_components: {
    description: "List Editora UI components (React components, custom elements and copyable page blocks), optionally filtered by a search word.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to match in the name, e.g. \"date\", \"chat\", \"select\"." },
        kind: { type: "string", enum: ["react", "element", "block"], description: "Only this kind." },
      },
    },
  },
  get_component_docs: {
    description: "The API reference of an Editora React component: its props with types and descriptions, and the attributes and events of the custom element it renders.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "Component name, e.g. \"Button\", \"message-scroller\", \"DataList\"." } },
      required: ["name"],
    },
  },
  get_component_source: {
    description: "The source files a copy of the component would write (the component and everything it imports), to read before using or changing it.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Component, element (ui-*) or block (block-*) name." },
        react: { type: "boolean", description: "The React component (default) or only the custom element (false)." },
      },
      required: ["name"],
    },
  },
  copy_components: {
    description: "Copy components or blocks into the project as editable source (like `npx @editora/cli add <names> --copy`). Writes files; does not install packages (returns the command).",
    inputSchema: {
      type: "object",
      properties: {
        names: { type: "array", items: { type: "string" }, description: "Component, element or block names." },
        dir: { type: "string", description: "Folder inside the project (default src/components/editora)." },
        prefix: { type: "string", description: "Custom element prefix (default app)." },
        js: { type: "boolean", description: "Write JavaScript instead of TypeScript." },
        react: { type: "boolean", description: "Copy React components (default when the project uses React)." },
        dryRun: { type: "boolean", description: "Only report what would be written." },
        packageManager: packageManagerProperty,
      },
      required: ["names"],
    },
  },
  get_copy_files: {
    description: "The files to write to copy components or blocks into a project as editable source, each with its path and full content, plus the install command for the packages they import. This server cannot write files: write each one yourself, exactly as given. TypeScript only (convert it yourself if the project has no TypeScript).",
    inputSchema: {
      type: "object",
      properties: {
        names: { type: "array", items: { type: "string" }, description: "Component, element or block names, e.g. [\"DatePicker\", \"block-login\"]." },
        dir: { type: "string", description: "Folder in the project the files go in (default src/components/editora)." },
        prefix: { type: "string", description: "Custom element prefix: app-button instead of ui-button (default app)." },
        react: { type: "boolean", description: "Copy the React components (default) or only the custom elements (false)." },
        files: { type: "array", items: { type: "string" }, description: "Only these files (the repository paths a previous answer listed as not shown)." },
        packageManager: packageManagerProperty,
      },
      required: ["names"],
    },
  },
  install_command: {
    description: "The command that installs the packages for the given names instead of copying them (e.g. `npm install @editora/ui-react`), for the project's package manager.",
    inputSchema: {
      type: "object",
      properties: { names: { type: "array", items: { type: "string" } }, packageManager: packageManagerProperty },
      required: ["names"],
    },
  },
  search_docs: {
    description: "Search the Editora documentation (docs.editorakit.dev): editors, plugins, UI components, theming, toast, workflow, content tools, guides and tutorials. Returns the best pages with their URLs and a short excerpt; read one with get_doc_page.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "What to look for, e.g. \"track changes\", \"dark theme\", \"next.js ssr\"." },
        limit: { type: "number", description: "How many pages (default 8, at most 20)." },
      },
      required: ["query"],
    },
  },
  get_doc_page: {
    description: "One page of the Editora documentation as Markdown, by its URL (https://docs.editorakit.dev/docs/...) or path (/docs/... or a search_docs result's path).",
    inputSchema: {
      type: "object",
      properties: { page: { type: "string", description: "The page's URL or path." } },
      required: ["page"],
    },
  },
  ...EDITOR_TOOL_DEFS,
};

const LOCAL_TOOLS = ["list_components", "get_component_docs", "get_component_source", "copy_components", "install_command", ...EDITOR_TOOLS];
const REMOTE_TOOLS = ["list_components", "get_component_docs", "get_component_source", "get_copy_files", "install_command", ...EDITOR_TOOLS];
const DOC_TOOLS = ["search_docs", "get_doc_page"];

function failure(message) {
  return { content: [{ type: "text", text: message }], isError: true };
}

function toolNames(env) {
  return [...(env.mode === "remote" ? REMOTE_TOOLS : LOCAL_TOOLS), ...(env.docs ? DOC_TOOLS : [])];
}

/** The tool list for tools/list. */
function toolDefinitions(env) {
  return toolNames(env).map((name) => ({
    name,
    title: TITLES[name],
    ...TOOL_DEFS[name],
    outputSchema: OUTPUT_SCHEMAS[name],
    annotations: { title: TITLES[name], ...(ANNOTATIONS[name] || readOnly) },
  }));
}

/** A tool answer: text for the model and people, the same data as JSON for programs. */
function result(value, structured) {
  return { content: [{ type: "text", text: value }], structuredContent: structured };
}

function negotiateVersion(requested) {
  return PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0];
}

// Argument limits. Generous for real use; they stop a client from making one call do unbounded work.
const MAX_NAMES = 30;
const MAX_NAME = 100;
const MAX_TEXT = 500;
const MAX_FILES = 100;

class ArgumentError extends Error {}

/** A string argument, trimmed; undefined when absent and not required. */
function stringArg(args, key, { required = false, max = MAX_TEXT } = {}) {
  const value = args[key];
  if (value === undefined || value === null || value === "") {
    if (required) throw new ArgumentError(`${key} is required.`);
    return undefined;
  }
  if (typeof value !== "string") throw new ArgumentError(`${key} must be a string.`);
  if (value.length > max) throw new ArgumentError(`${key} is too long (at most ${max} characters).`);
  return value.trim();
}

function booleanArg(args, key) {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") throw new ArgumentError(`${key} must be true or false.`);
  return value;
}

/** A non-empty list of names, duplicates dropped. */
function namesArg(args, key = "names", { max = MAX_NAMES, maxLength = MAX_NAME } = {}) {
  const value = args[key];
  if (!Array.isArray(value) || !value.length) throw new ArgumentError(`${key} must be a non-empty array.`);
  if (value.length > max) throw new ArgumentError(`${key} can hold at most ${max} entries; split the request.`);
  for (const item of value) {
    if (typeof item !== "string" || !item.trim()) throw new ArgumentError(`${key} must hold non-empty strings.`);
    if (item.length > maxLength) throw new ArgumentError(`Each of ${key} is at most ${maxLength} characters.`);
  }
  return [...new Set(value.map((item) => item.trim()))];
}

function packagesFor(names) {
  const packages = [];
  const unknown = [];
  for (const name of names) {
    const resolved = resolveTarget(name);
    if (!resolved) unknown.push(name);
    else for (const pkg of resolved.entry.packages) if (!packages.includes(pkg)) packages.push(pkg);
  }
  return { packages, unknown };
}

function commandLine(pm, packages) {
  const [cmd, args] = installCommand(pm, packages);
  return [cmd, ...args].join(" ");
}

function validPackageManager(requested) {
  if (requested !== undefined && !PACKAGE_MANAGERS.includes(requested)) throw new ArgumentError(`packageManager must be one of ${PACKAGE_MANAGERS.join(", ")}.`);
  return requested;
}

function pickPackageManager(env, requested) {
  if (requested !== undefined && !PACKAGE_MANAGERS.includes(requested)) throw new ArgumentError(`packageManager must be one of ${PACKAGE_MANAGERS.join(", ")}.`);
  return { pm: requested || (env.packageManager ? env.packageManager() : "npm") };
}

const CATALOG_URI = "editora://components";
const API_TEMPLATE = "editora://components/{name}/api";
const EDITOR_PLUGINS_URI = "editora://editor/plugins";
const EDITOR_PROPS_URI = "editora://editor/props";
const EDITOR_PLUGIN_TEMPLATE = "editora://editor/plugins/{name}";
const RESOURCES_PER_PAGE = 100;

/**
 * Resources: the component catalog (JSON), each component's API page (a template), and, with docs, every docs page
 * by its docs.editorakit.dev URL. resources/list pages with an opaque cursor.
 */
function createResources(env, getIndex, apiPage, editor) {
  const docsTemplate = env.docs && env.docs.base ? `${env.docs.base}/docs/{+path}` : null;

  async function catalog() {
    const { index } = await getIndex();
    return {
      commit: index.commit || null,
      react: Object.keys(index.react).filter((name) => name !== "Headless").sort(),
      elements: Object.keys(index.elements).sort(),
      blocks: Object.entries(index.blocks || {}).map(([name, block]) => ({ name, description: block.description || "" })),
    };
  }

  return {
    async list(cursor) {
      const fixed = [{
        uri: CATALOG_URI,
        name: "components",
        title: "Editora component catalog",
        description: "Every React component, custom element and copyable block, as JSON.",
        mimeType: "application/json",
      }, {
        uri: EDITOR_PLUGINS_URI,
        name: "editor-plugins",
        title: "Editora editor plugins",
        description: "Every plugin of the rich-text editor: what it adds, its toolbar items and its import, as JSON.",
        mimeType: "application/json",
      }, {
        uri: EDITOR_PROPS_URI,
        name: "editor-props",
        title: "Editora editor props",
        description: "The props of the React rich-text editor (RichTextEditorProps), as TypeScript.",
        mimeType: "text/x-typescript",
      }];
      const docs = env.docs ? (await env.docs.list()).map((page) => ({
        uri: page.url,
        name: page.path,
        title: page.title,
        description: page.excerpt,
        mimeType: "text/markdown",
      })) : [];
      const all = [...fixed, ...docs];
      let start = 0;
      if (cursor !== undefined && cursor !== null) {
        start = /^\d{1,6}$/.test(String(cursor)) ? Number(cursor) : -1;
        if (start < 0 || start > all.length) throw new ArgumentError("Invalid cursor.");
      }
      const page = all.slice(start, start + RESOURCES_PER_PAGE);
      return start + RESOURCES_PER_PAGE < all.length ? { resources: page, nextCursor: String(start + RESOURCES_PER_PAGE) } : { resources: page };
    },

    templates() {
      const resourceTemplates = [{
        uriTemplate: API_TEMPLATE,
        name: "component-api",
        title: "Component API",
        description: "A component's props, attributes and events, e.g. editora://components/DatePicker/api.",
        mimeType: "text/markdown",
      }, {
        uriTemplate: EDITOR_PLUGIN_TEMPLATE,
        name: "editor-plugin",
        title: "Editor plugin",
        description: "One rich-text editor plugin: import, toolbar items and options, e.g. editora://editor/plugins/trackChanges.",
        mimeType: "text/markdown",
      }];
      if (docsTemplate) {
        resourceTemplates.push({
          uriTemplate: docsTemplate,
          name: "docs-page",
          title: "Editora docs page",
          description: `A page of the Editora docs as Markdown, e.g. ${env.docs.base}/docs/theming/dark-mode.`,
          mimeType: "text/markdown",
        });
      }
      return { resourceTemplates };
    },

    async read(uri) {
      if (uri === CATALOG_URI) return { uri, mimeType: "application/json", text: JSON.stringify(await catalog()) };
      if (uri === EDITOR_PLUGINS_URI) return { uri, mimeType: "application/json", text: JSON.stringify(await editor.catalog()) };
      if (uri === EDITOR_PROPS_URI) {
        const props = await editor.props();
        return props ? { uri, mimeType: "text/x-typescript", text: props } : null;
      }
      const plugin = /^editora:\/\/editor\/plugins\/([A-Za-z0-9_-]{1,100})$/.exec(uri);
      if (plugin) {
        const markdown = await editor.pluginMarkdown(plugin[1]);
        return markdown ? { uri, mimeType: "text/markdown", text: markdown } : null;
      }
      const api = /^editora:\/\/components\/([^/?#]{1,100})\/api$/.exec(uri);
      if (api) {
        let name;
        try {
          name = decodeURIComponent(api[1]);
        } catch {
          return null;
        }
        const page = await apiPage(name);
        return page ? { uri, mimeType: "text/markdown", text: page.markdown } : null;
      }
      if (env.docs && /^https:\/\//.test(uri)) {
        const page = await env.docs.page(uri);
        return page ? { uri, mimeType: "text/markdown", text: page.markdown } : null;
      }
      return null;
    },
  };
}

/**
 * @param {object} env see the top of this file
 * @returns {(message: object) => Promise<object | null>} handles one JSON-RPC message; null for a notification
 */
function createMcpCore(env) {
  let indexPromise = null;
  const getIndex = () => {
    if (!indexPromise) indexPromise = Promise.resolve(env.getIndex()).catch((error) => {
      indexPromise = null;
      throw error;
    });
    return indexPromise;
  };

  /** A component's API page, without front matter or MDX comments. */
  const apiPage = async (name) => {
    // A component name is letters, digits, spaces, - and _: anything else (a / or ..) could leave the API folder.
    if (!/^[A-Za-z0-9 _-]{1,100}$/.test(String(name))) return null;
    const slug = toKebab(toPascal(name));
    const doc = await env.readDoc(`ui-react/api/${slug}.md`);
    if (!doc) return null;
    const markdown = doc.replace(/^---[\s\S]*?---\n/, "").replace(/\{\/\*[\s\S]*?\*\/\}\n?/g, "").trim();
    return { name: toPascal(name), slug, markdown };
  };

  const editor = createEditorTools({
    getIndex,
    pickPackageManager: (requested) => pickPackageManager(env, requested).pm,
    commandLine,
    docsUrl: env.docsUrl || ((page) => `https://docs.editorakit.dev/docs/${page.replace(/(\/index)?\.mdx?$/, "")}`),
    helpers: { stringArg, namesArg, failure, result, ArgumentError },
  });

  const resources = createResources(env, getIndex, apiPage, editor);

  const tools = {
    list_editor_plugins: (args) => editor.list_editor_plugins(args),
    get_editor_plugin: (args) => editor.get_editor_plugin(args),
    get_editor_setup: (args) => editor.get_editor_setup(args),

    async list_components(args) {
      const query = stringArg(args, "query", { max: MAX_NAME }) || "";
      const kind = stringArg(args, "kind", { max: 20 });
      if (kind && !["react", "element", "block"].includes(kind)) throw new ArgumentError("kind must be react, element or block.");
      const { index } = await getIndex();
      const wanted = String(query).toLowerCase().replace(/[^a-z0-9]/g, "");
      const matches = (name) => !wanted || name.toLowerCase().replace(/[^a-z0-9]/g, "").includes(wanted);
      const found = { react: [], elements: [], blocks: [] };
      const lines = [];
      if (!kind || kind === "react") {
        found.react = Object.keys(index.react).filter((name) => !/^(Headless)$/.test(name) && matches(name)).sort();
        if (found.react.length) lines.push(`React components (@editora/ui-react): ${found.react.join(", ")}`);
      }
      if (!kind || kind === "element") {
        found.elements = Object.keys(index.elements).filter(matches).sort();
        if (found.elements.length) lines.push(`Custom elements (@editora/ui-core, any framework): ${found.elements.join(", ")}`);
      }
      if (!kind || kind === "block") {
        found.blocks = Object.entries(index.blocks || {})
          .filter(([name, block]) => matches(name) || matches(block.description || ""))
          .map(([name, block]) => ({ name, description: block.description || "" }));
        if (found.blocks.length) lines.push(`Blocks (page sections, copied):\n${found.blocks.map((block) => `- ${block.name}: ${block.description}`).join("\n")}`);
      }
      if (!lines.length) return result(`No component matches "${query}".`, found);
      const copyTool = env.mode === "remote" ? "get_copy_files" : "copy_components";
      lines.push(`Read one with get_component_docs; install with install_command, or copy the source with ${copyTool}.`);
      return result(lines.join("\n\n"), found);
    },

    async get_component_docs(args) {
      const name = stringArg(args, "name", { required: true, max: MAX_NAME });
      if (/^block-/i.test(name)) {
        const { index } = await getIndex();
        const block = own(index.blocks, String(name).toLowerCase());
        const copyTool = env.mode === "remote" ? "get_copy_files" : "copy_components";
        if (!block) return failure(`No block named ${name}.`);
        const blockName = String(name).toLowerCase();
        return result(`${blockName}: ${block.description}\nCopy it with ${copyTool} (names: ["${blockName}"]); read it with get_component_source.`, { name: blockName, kind: "block", description: block.description || "" });
      }
      const page = await apiPage(name);
      if (!page) return failure(`No API page for ${name}. Use list_components to find the right name.`);
      return result(page.markdown, { name: page.name, kind: "component", markdown: page.markdown });
    },

    async get_component_source(args) {
      const name = stringArg(args, "name", { required: true, max: MAX_NAME });
      const react = booleanArg(args, "react") ?? true;
      const { index } = await getIndex();
      const found = rootsFor(index, name, { react });
      if (!found.roots.length) return failure(`No component named ${name}.`);
      const files = closure(index, found.roots);
      const sources = await env.readSources(index, files.slice(0, env.maxFilesPerCall || files.length));
      let total = 0;
      const shown = [];
      const omitted = [];
      for (const file of files) {
        const body = sources[file];
        if (omitted.length || body === undefined || total + body.length > OUTPUT_LIMIT) {
          omitted.push(file);
          continue;
        }
        total += body.length;
        shown.push({ path: file, content: body });
      }
      const parts = [`${found.label}: ${files.length} files (paths in the Editora repository, packages/…)`, ...shown.map((file) => `\n===== ${file.path} =====\n${file.content}`)];
      if (omitted.length) {
        const copyTool = env.mode === "remote" ? "get_copy_files" : "copy_components";
        parts.push(`\n… ${omitted.length} more files not shown (output limit); ${copyTool} ${env.mode === "remote" ? "returns" : "writes"} them all.`);
      }
      return result(parts.join("\n"), { name: found.label, total: files.length, files: shown, omitted });
    },

    async copy_components(args) {
      const names = namesArg(args);
      return env.copy(names, {
        dir: stringArg(args, "dir", { max: 200 }),
        prefix: stringArg(args, "prefix", { max: 30 }),
        js: booleanArg(args, "js"),
        react: booleanArg(args, "react"),
        dryRun: booleanArg(args, "dryRun"),
        // Only a package manager the caller named (checked); otherwise the copy finds the project's own.
        packageManager: validPackageManager(stringArg(args, "packageManager", { max: 10 })),
      });
    },

    async get_copy_files(args) {
      const names = namesArg(args);
      const { pm } = pickPackageManager(env, stringArg(args, "packageManager", { max: 10 }));
      const react = booleanArg(args, "react") ?? true;
      const only = args.files === undefined || args.files === null ? null : namesArg(args, "files", { max: MAX_FILES, maxLength: 200 });
      const prefix = (stringArg(args, "prefix", { max: 30 }) || "app").toLowerCase();
      if (!/^[a-z][a-z0-9]*$/.test(prefix)) return failure(`prefix must be lowercase letters and digits (got "${prefix}").`);
      const dir = (stringArg(args, "dir", { max: 200 }) || "src/components/editora").replace(/\\/g, "/").replace(/^(\.\/)+/, "").replace(/\/+$/, "");
      if (!dir || dir.startsWith("/") || /^[a-zA-Z]:/.test(dir) || dir.startsWith("~") || dir.split("/").some((part) => part === ".." || part === "." || part === "") || /[\u0000-\u001f<>:"|?*]/.test(dir)) {
        return failure(`dir must be a relative folder inside the project, like src/components/editora (got "${dir}").`);
      }

      const { index } = await getIndex();
      const unknown = [];
      const labels = [];
      const roots = [];
      for (const name of names) {
        const found = rootsFor(index, name, { react });
        if (!found.roots.length) unknown.push(name);
        else {
          labels.push(found.label);
          roots.push(...found.roots);
        }
      }
      if (unknown.length) return failure(`Unknown names: ${unknown.join(", ")}. Use list_components.`);

      const all = closure(index, roots);
      const packages = new Set();
      for (const file of all) for (const pkg of index.files[file].packages) if (!RUNTIME_PACKAGES.has(pkg)) packages.add(pkg);
      if (packages.has("@editora/ui-core")) return failure("These components import the whole @editora/ui-core catalogue; copy them one by one instead.");
      const ranges = index.dependencyRanges || {};
      const install = [...packages].sort().map((pkg) => (ranges[pkg] && !/^@editora\/ui-(core|react)$/.test(pkg) ? `${pkg}@${ranges[pkg]}` : pkg));
      const tags = Object.entries(index.elements).filter(([, file]) => all.includes(file)).map(([tag]) => tag);

      let wanted = all;
      if (only) {
        const missing = only.filter((file) => !all.includes(file));
        if (missing.length) return failure(`Not part of this copy: ${missing.join(", ")}.`);
        wanted = all.filter((file) => only.includes(file));
      }
      const sources = await env.readSources(index, wanted.slice(0, env.maxFilesPerCall || wanted.length));
      const parts = [];
      const written = [];
      const left = [];
      let total = 0;
      for (const file of wanted) {
        if (left.length || sources[file] === undefined) {
          left.push(file);
          continue;
        }
        const destination = destinationOf(file, dir);
        const content = transform(file, sources[file], { dir, destination, tags, prefix, index });
        if (total + content.length > OUTPUT_LIMIT) {
          left.push(file);
          continue;
        }
        total += content.length;
        parts.push(`===== ${destination} =====\n${content}`);
        written.push({ path: destination, source: file, content });
      }
      const command = install.length ? commandLine(pm, install) : null;
      const header = [
        `${labels.join(", ")}: ${all.length} files${wanted.length < all.length ? ` (${wanted.length} asked for here)` : ""}, from Editora commit ${index.commit ? index.commit.slice(0, 12) : "unknown"}.`,
        `Write each file below at the path shown (relative to the project root), with exactly the content shown. Custom elements are renamed ${prefix}-*.`,
        command ? `Then install what they import: ${command}` : "They import no packages beyond React.",
        left.length ? `${left.length} files are not shown (size limit per answer). Ask for them with get_copy_files and the same names, dir and prefix plus files: ${JSON.stringify(left)}` : "",
        "To keep copies updatable (editora diff / editora update), copy with the CLI instead: npx @editora/cli add <names> --copy.",
      ].filter(Boolean);
      return result(`${header.join("\n")}\n\n${parts.join("\n\n")}`, {
        names: labels,
        commit: index.commit || null,
        dir,
        prefix,
        total: all.length,
        files: written,
        remaining: left,
        packages: install,
        installCommand: command,
      });
    },

    async install_command(args) {
      const names = namesArg(args);
      const { pm } = pickPackageManager(env, stringArg(args, "packageManager", { max: 10 }));
      const { packages, unknown } = packagesFor(names);
      if (unknown.length) return failure(`Unknown names: ${unknown.join(", ")}. Use list_components.`);
      const command = commandLine(pm, packages);
      return result(command, { command, packageManager: pm, packages });
    },

    async search_docs(args) {
      const query = stringArg(args, "query", { required: true, max: 200 });
      if (!query) throw new ArgumentError("query is required.");
      if (args.limit !== undefined && args.limit !== null && typeof args.limit !== "number") throw new ArgumentError("limit must be a number.");
      const count = Math.max(1, Math.min(20, Math.floor(args.limit ?? 8) || 8));
      const results = await env.docs.search(query, count);
      const found = results.map(({ title, url, path, excerpt }) => ({ title, url, path, excerpt }));
      if (!found.length) return result(`No documentation page matches "${query}". Try other words, or list_components for UI components.`, { results: [] });
      return result(found.map((page, i) => `${i + 1}. ${page.title}\n   ${page.url}\n   ${page.excerpt}`).join("\n\n") + "\n\nRead a page with get_doc_page.", { results: found });
    },

    async get_doc_page(args) {
      const page = stringArg(args, "page", { required: true, max: 500 });
      const found = await env.docs.page(page);
      if (!found) return failure(`No documentation page at ${page}. Use search_docs to find one.`);
      // Most pages open with their own # heading; give the title only to those that do not.
      const heading = /^#\s/.test(found.markdown) ? "" : `# ${found.title}\n`;
      return result(`${heading}Source: ${found.url}\n\n${found.markdown}`, { title: found.title, url: found.url, markdown: found.markdown });
    },
  };

  const enabled = new Set(toolNames(env));

  return async function handle(message) {
    const { id, method, params } = message || {};
    const isNotification = id === undefined;
    const reply = (result) => (isNotification ? null : { jsonrpc: "2.0", id, result });
    const error = (code, msg) => (isNotification ? null : { jsonrpc: "2.0", id, error: { code, message: msg } });
    if (!message || typeof message !== "object" || Array.isArray(message)) return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } };
    if (!method) return isNotification ? null : error(-32600, "Invalid request");
    if (method === "initialize") {
      return reply({
        protocolVersion: negotiateVersion(params && params.protocolVersion),
        capabilities: { tools: {}, resources: {}, prompts: {} },
        serverInfo: { name: "editora", title: "Editora UI", version: env.version },
        instructions: env.mode === "remote"
          ? "Editora: the rich-text editor and UI components for React and web components, and the Editora docs. For the editor, find plugins with list_editor_plugins, read one with get_editor_plugin and get a full setup with get_editor_setup. For UI components, find components with list_components, read their props with get_component_docs, install with install_command or get editable source to write into the project with get_copy_files. Search the docs with search_docs and read a page with get_doc_page."
          : "Editora: the rich-text editor and UI components for React and web components. For the editor, find plugins with list_editor_plugins, read one with get_editor_plugin and get a full setup with get_editor_setup. For UI components, find components with list_components, read their props with get_component_docs, install with install_command or copy editable source with copy_components.",
      });
    }
    if (method === "ping") return reply({});
    if (method.startsWith("notifications/")) return null;
    if (method === "tools/list") return reply({ tools: toolDefinitions(env) });
    if (method === "prompts/list") return reply({ prompts: promptList() });
    if (method === "prompts/get") {
      const name = params && params.name;
      if (typeof name !== "string") return error(-32602, "name must be a string.");
      try {
        const prompt = promptMessages(name, params.arguments, ArgumentError);
        return prompt ? reply(prompt) : error(-32602, `Unknown prompt: ${name}`);
      } catch (err) {
        if (err instanceof ArgumentError) return error(-32602, err.message);
        throw err;
      }
    }
    if (method === "resources/list" || method === "resources/templates/list" || method === "resources/read") {
      try {
        if (method === "resources/list") return reply(await resources.list(params && params.cursor));
        if (method === "resources/templates/list") return reply(resources.templates());
        const uri = params && params.uri;
        if (typeof uri !== "string" || !uri || uri.length > 500) return error(-32602, "uri must be a string of at most 500 characters.");
        const contents = await resources.read(uri);
        if (!contents) return isNotification ? null : { jsonrpc: "2.0", id, error: { code: -32002, message: `Resource not found: ${uri}`, data: { uri } } };
        return reply({ contents: [contents] });
      } catch (err) {
        if (err instanceof ArgumentError) return error(-32602, err.message);
        if (env.onError) env.onError(err, method);
        return error(-32603, env.mode === "remote" ? "Internal error" : (err && err.message ? err.message : String(err)));
      }
    }
    if (method === "tools/call") {
      const name = params && params.name;
      if (!enabled.has(name)) return error(-32602, `Unknown tool: ${name}`);
      const args = params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments : {};
      try {
        return reply(await tools[name](args));
      } catch (err) {
        if (err instanceof ArgumentError) return reply(failure(err.message));
        // Anything else is the server's fault: say so without the details, and let the host log it.
        if (env.onError) env.onError(err, name);
        return reply(failure(env.mode === "remote" ? `The ${name} tool failed on the server. Try again; if it keeps failing, report it at https://github.com/ajaykr089/Editora/issues.` : (err && err.message ? err.message : String(err))));
      }
    }
    return error(-32601, `Method not found: ${method}`);
  };
}

module.exports = { createMcpCore, toolDefinitions, negotiateVersion, PROTOCOL_VERSIONS, TOOL_DEFS };
