/* The MCP tools and prompts for the Editora rich-text editor (as opposed to the UI components): find plugins, read a
 * plugin's options, and get a working setup for React or the <editora-editor> web component. They answer from the
 * `editor` part of the copy index (lib/editor-index.js). Shared by the local and hosted servers through mcp-core.js. */

const DEFAULT_PLUGINS = ["heading", "bold", "italic", "underline", "list", "link", "history"];
const FRAMEWORKS = ["react", "web-component"];
const MAX_PLUGINS = 40;

const strings = { type: "array", items: { type: "string" } };
const pluginSummary = {
  type: "object",
  properties: {
    export: { type: "string", description: "The factory function, e.g. TrackChangesPlugin." },
    description: { type: "string" },
    toolbar: { ...strings, description: "Toolbar item names for toolbar.items (React)." },
    import: { type: "string", description: "The smallest import that has it." },
    name: { type: ["string", "null"], description: "The name <editora-editor plugins=\"...\"> takes." },
    hasOptions: { type: "boolean" },
  },
  required: ["export", "description", "toolbar", "import", "hasOptions"],
};

const EDITOR_TOOL_DEFS = {
  list_editor_plugins: {
    description: "List the plugins of the Editora rich-text editor (@editora/plugins): what each adds, its toolbar items and where to import it from. Filter by a word (\"table\", \"comment\", \"markdown\") or an entry point.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to match in the plugin's name or description." },
        entry: { type: "string", enum: ["lite", "enterprise"], description: "Only plugins in @editora/plugins/lite (common) or /enterprise (review, workflow, structured authoring)." },
      },
    },
  },
  get_editor_plugin: {
    description: "One Editora editor plugin in full: how to import it, its toolbar items, its name for the web component, its options as TypeScript, and its docs page.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "The plugin, by export (TrackChangesPlugin), short name (trackChanges, track-changes) or toolbar item (trackchanges)." } },
      required: ["name"],
    },
  },
  get_editor_setup: {
    description: "Everything to add the Editora rich-text editor to a project: the install command, the imports, and a working component for React or markup for the <editora-editor> web component, with the plugins asked for and a toolbar for them. Also returns the editor's props.",
    inputSchema: {
      type: "object",
      properties: {
        framework: { type: "string", enum: FRAMEWORKS, description: "React (default) or the web component, which works in any framework or none." },
        plugins: { ...strings, description: `Plugins to include, by any name get_editor_plugin takes (default: ${DEFAULT_PLUGINS.join(", ")}). Use ["all"] for every plugin.` },
        packageManager: { type: "string", enum: ["npm", "pnpm", "yarn", "bun"], description: "The project's package manager (default npm on the hosted server, the project's own locally)." },
      },
    },
  },
};

const EDITOR_OUTPUT_SCHEMAS = {
  list_editor_plugins: {
    type: "object",
    properties: { versions: { type: "object" }, plugins: { type: "array", items: pluginSummary } },
    required: ["plugins"],
  },
  get_editor_plugin: {
    type: "object",
    properties: {
      ...pluginSummary.properties,
      imports: { type: "object", properties: { entry: { type: ["string", "null"] }, subpath: { type: "string" } }, required: ["subpath"] },
      optionsType: { type: ["string", "null"] },
      options: { type: ["string", "null"], description: "The options interface, as TypeScript." },
      docsUrl: { type: ["string", "null"] },
    },
    required: ["export", "description", "toolbar", "import", "hasOptions", "imports"],
  },
  get_editor_setup: {
    type: "object",
    properties: {
      framework: { type: "string", enum: FRAMEWORKS },
      plugins: strings,
      installCommand: { type: "string" },
      packages: strings,
      code: { type: "string", description: "The component (React) or the imports and markup (web component)." },
      fileName: { type: "string", description: "A suggested file name for code." },
      toolbar: { type: ["string", "null"] },
      needsOptions: { ...strings, description: "Plugins that take options worth setting (read them with get_editor_plugin)." },
      props: { type: ["string", "null"], description: "The React editor's props, as TypeScript." },
    },
    required: ["framework", "plugins", "installCommand", "packages", "code", "fileName", "needsOptions"],
  },
};

const EDITOR_TITLES = {
  list_editor_plugins: "List editor plugins",
  get_editor_plugin: "Read an editor plugin",
  get_editor_setup: "Set up the rich-text editor",
};

const EDITOR_TOOLS = Object.keys(EDITOR_TOOL_DEFS);

// Plugins whose options are needed for them to do anything useful, and what to set.
const NEEDED_OPTIONS = {
  CollaborationPlugin: { key: "websocketUrl", note: "websocketUrl (your y-websocket server) or provider; it stays off without one" },
  MentionPlugin: { key: "items", note: "items (or api) for the people to mention" },
  MergeTagPlugin: { key: "tags", note: "tags to insert" },
  DataBindingPlugin: { key: "data", note: "data the fields resolve against" },
  TrackChangesPlugin: { key: "author", note: "author, the name edits are attributed to" },
  MediaManagerPlugin: { key: "apiUrl", note: "apiUrl or uploadHandler so uploads go to your server; without one images stay in the document as data URLs" },
};

const normalize = (value) => String(value).toLowerCase().replace(/[^a-z0-9]/g, "").replace(/plugin$/, "");

function importOf(plugin) {
  return plugin.entry ? `@editora/plugins/${plugin.entry}` : `@editora/plugins/${plugin.subpath}`;
}

function summary(plugin) {
  return {
    export: plugin.export,
    description: plugin.description,
    toolbar: plugin.toolbar,
    import: importOf(plugin),
    name: plugin.name,
    hasOptions: Boolean(plugin.options),
  };
}

/**
 * @param {object} deps getIndex, pickPackageManager(requested) -> pm, commandLine(pm, packages), docsUrl(path),
 *                      helpers { stringArg, namesArg, failure, result, ArgumentError }
 */
function createEditorTools({ getIndex, pickPackageManager, commandLine, docsUrl, helpers }) {
  const { stringArg, namesArg, failure, result, ArgumentError } = helpers;

  async function editorIndex() {
    const { index } = await getIndex();
    if (!index.editor || !Array.isArray(index.editor.plugins)) {
      throw new ArgumentError("This server's index has no editor data (an older CLI build or a custom registry). Update @editora/cli, or use the hosted server at https://mcp.editorakit.dev/mcp.");
    }
    return index.editor;
  }

  function find(editor, name) {
    const wanted = normalize(name);
    if (!wanted) return null;
    return editor.plugins.find((plugin) => normalize(plugin.export) === wanted)
      || editor.plugins.find((plugin) => normalize(plugin.subpath) === wanted || (plugin.name && normalize(plugin.name) === wanted))
      || editor.plugins.find((plugin) => plugin.toolbar.some((item) => normalize(item) === wanted))
      || null;
  }

  function toolbarFor(plugins) {
    const history = plugins.find((plugin) => plugin.export === "HistoryPlugin");
    const groups = [];
    if (history) groups.push(history.toolbar.join(" "));
    let group = [];
    for (const plugin of plugins) {
      if (plugin === history || !plugin.toolbar.length) continue;
      group.push(...plugin.toolbar);
      if (group.length >= 4) {
        groups.push(group.join(" "));
        group = [];
      }
    }
    if (group.length) groups.push(group.join(" "));
    return groups.join(" | ");
  }

  return {
    async list_editor_plugins(args) {
      const query = stringArg(args, "query", { max: 100 }) || "";
      const entry = stringArg(args, "entry", { max: 20 });
      if (entry && !["lite", "enterprise"].includes(entry)) throw new ArgumentError("entry must be lite or enterprise.");
      const editor = await editorIndex();
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const matches = (plugin) => {
        const haystack = `${plugin.export} ${plugin.subpath} ${plugin.name || ""} ${plugin.description} ${plugin.toolbar.join(" ")}`.toLowerCase();
        return words.every((word) => haystack.includes(word) || normalize(haystack).includes(normalize(word)));
      };
      const found = editor.plugins.filter((plugin) => (!entry || plugin.entry === entry) && matches(plugin));
      const structured = { versions: editor.versions, plugins: found.map(summary) };
      if (!found.length) return result(`No editor plugin matches "${query}". list_editor_plugins with no query lists all ${editor.plugins.length}.`, structured);
      const lines = found.map((plugin) => `- ${plugin.export}: ${plugin.description}. Toolbar: ${plugin.toolbar.length ? plugin.toolbar.join(", ") : "none"}. Import from ${importOf(plugin)}${plugin.options ? "; takes options" : ""}.`);
      return result([
        `Editora editor plugins (@editora/plugins ${editor.versions["@editora/plugins"] || ""}), ${found.length} of ${editor.plugins.length}:`,
        ...lines,
        "",
        "Read one with get_editor_plugin; get a full setup with get_editor_setup.",
      ].join("\n"), structured);
    },

    async get_editor_plugin(args) {
      const name = stringArg(args, "name", { required: true, max: 100 });
      const editor = await editorIndex();
      const plugin = find(editor, name);
      if (!plugin) return failure(`No editor plugin named ${name}. Use list_editor_plugins.`);
      const url = plugin.docs ? docsUrl(plugin.docs) : null;
      const call = plugin.options ? `${plugin.export}({ /* ${plugin.optionsType} */ })` : `${plugin.export}()`;
      const lines = [
        `# ${plugin.export}`,
        "",
        `${plugin.description}.`,
        "",
        "## Use it",
        "",
        "React:",
        "",
        "```tsx",
        `import { ${plugin.export} } from '${importOf(plugin)}';`,
        "",
        `const plugins = [${call}];`,
        plugin.toolbar.length ? `// <EditoraEditor plugins={plugins} toolbar={{ items: '${plugin.toolbar.join(" ")}' }} />` : "// <EditoraEditor plugins={plugins} />",
        "```",
        "",
        plugin.name ? `Web component: \`<editora-editor plugins="${plugin.name}">\`${plugin.options ? `, options under \`pluginConfig: { ${plugin.name}: { ... } }\` with setConfig` : ""}.` : "",
        `Also importable from \`@editora/plugins/${plugin.subpath}\` (this plugin only) and \`@editora/plugins\`.`,
        plugin.toolbar.length ? `Toolbar items: ${plugin.toolbar.map((item) => `\`${item}\``).join(", ")}.` : "It adds no toolbar button.",
        NEEDED_OPTIONS[plugin.export] ? `Set: ${NEEDED_OPTIONS[plugin.export].note}.` : "",
      ];
      if (plugin.options) lines.push("", `## Options (${plugin.optionsType})`, "", "```ts", plugin.options, "```");
      else lines.push("", "It takes no options.");
      if (url) lines.push("", `Docs: ${url} (read it with get_doc_page).`);
      return result(lines.filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n"), {
        ...summary(plugin),
        imports: { entry: plugin.entry ? `@editora/plugins/${plugin.entry}` : null, subpath: `@editora/plugins/${plugin.subpath}` },
        optionsType: plugin.optionsType || null,
        options: plugin.options || null,
        docsUrl: url,
      });
    },

    async get_editor_setup(args) {
      const framework = stringArg(args, "framework", { max: 20 }) || "react";
      if (!FRAMEWORKS.includes(framework)) throw new ArgumentError(`framework must be ${FRAMEWORKS.join(" or ")}.`);
      const pm = pickPackageManager(stringArg(args, "packageManager", { max: 10 }));
      const editor = await editorIndex();
      const asked = args.plugins === undefined || args.plugins === null ? DEFAULT_PLUGINS : namesArg(args, "plugins", { max: MAX_PLUGINS, maxLength: 100 });
      const all = asked.length === 1 && asked[0].toLowerCase() === "all";
      const plugins = [];
      const unknown = [];
      for (const name of all ? editor.plugins.filter((plugin) => plugin.export !== "CollaborationPlugin").map((plugin) => plugin.export) : asked) {
        const plugin = find(editor, name);
        if (!plugin) unknown.push(name);
        else if (!plugins.includes(plugin)) plugins.push(plugin);
      }
      if (unknown.length) return failure(`Unknown plugins: ${unknown.join(", ")}. Use list_editor_plugins.`);
      const needsOptions = plugins.filter((plugin) => NEEDED_OPTIONS[plugin.export]);
      const toolbar = toolbarFor(plugins);
      const notes = needsOptions.map((plugin) => `- ${plugin.export}: set ${NEEDED_OPTIONS[plugin.export].note} (get_editor_plugin shows every option).`);

      let packages;
      let code;
      let fileName;
      if (framework === "react") {
        packages = ["@editora/core", "@editora/react", "@editora/plugins", "@editora/themes"];
        const bySource = new Map();
        for (const plugin of plugins) {
          const from = importOf(plugin);
          if (!bySource.has(from)) bySource.set(from, []);
          bySource.get(from).push(plugin.export);
        }
        const call = (plugin) => (NEEDED_OPTIONS[plugin.export] ? `  ${plugin.export}({ /* ${NEEDED_OPTIONS[plugin.export].key}: … */ }),` : `  ${plugin.export}(),`);
        code = [
          "import { EditoraEditor } from '@editora/react';",
          ...[...bySource].map(([from, names]) => `import { ${names.join(", ")} } from '${from}';`),
          "",
          "import '@editora/themes/themes/default.css';",
          "import '@editora/plugins/styles.css';",
          "",
          "// Created once, outside the component, so the editor is not rebuilt on every render.",
          "const plugins = [",
          ...plugins.map(call),
          "];",
          "",
          "export default function RichTextEditor({ defaultValue = '', onChange }: {",
          "  defaultValue?: string;",
          "  onChange?: (html: string) => void;",
          "}) {",
          "  return (",
          "    <EditoraEditor",
          "      defaultValue={defaultValue}",
          "      placeholder=\"Start writing…\"",
          "      onChange={onChange}",
          "      plugins={plugins}",
          toolbar ? `      toolbar={{ items: '${toolbar}' }}` : null,
          "    />",
          "  );",
          "}",
          "",
        ].filter((line) => line !== null).join("\n");
        fileName = "RichTextEditor.tsx";
      } else {
        packages = ["@editora/core", "@editora/plugins", "@editora/themes"];
        const names = plugins.map((plugin) => plugin.name).filter(Boolean);
        code = [
          "// With a bundler, once in your entry file (or use the CDN tags in the docs instead):",
          "import '@editora/core/webcomponent'; // registers <editora-editor>; plugins load when an editor names them",
          "import '@editora/core/webcomponent.css';",
          "",
          "<!-- In your page or template. Without toolbar-items the toolbar shows every loaded plugin's buttons. -->",
          `<editora-editor name="body" plugins="${all ? "all" : names.join(" ")}" placeholder="Start writing…" aria-label="Rich text editor"></editora-editor>`,
          "",
          "<script type=\"module\">",
          "  const editor = document.querySelector('editora-editor');",
          "  editor.addEventListener('content-change', () => console.log(editor.getContent()));",
          needsOptions.length ? `  // Options: editor.setConfig({ pluginConfig: { ${needsOptions.map((plugin) => `${plugin.name}: { /* ${NEEDED_OPTIONS[plugin.export].key}: … */ }`).join(", ")} } });` : null,
          "</script>",
          "",
        ].filter((line) => line !== null).join("\n");
        fileName = "editor.html";
      }
      const installCommand = commandLine(pm, packages);
      const text = [
        `Editora rich-text editor for ${framework === "react" ? "React" : "the web component (any framework)"}, with ${plugins.length} plugins: ${plugins.map((plugin) => plugin.export).join(", ")}.`,
        "",
        `1. Install: ${installCommand}`,
        `2. ${framework === "react" ? `Add this component as ${fileName}` : "Load the element and use it"}:`,
        "",
        `\`\`\`${framework === "react" ? "tsx" : "html"}`,
        code.trimEnd(),
        "```",
        notes.length ? `\n3. These plugins need options:\n${notes.join("\n")}` : "",
        framework === "react" && editor.props ? "\nThe editor's props (RichTextEditorProps), for anything else to set:\n\n```ts\n" + editor.props + "\n```" : "",
        framework === "web-component" ? "\nThe element is a form field: give it a name and it submits its HTML with the form. Docs: https://docs.editorakit.dev/docs/editor/web-component" : "",
      ].filter(Boolean).join("\n");
      return result(text, {
        framework,
        plugins: plugins.map((plugin) => plugin.export),
        installCommand,
        packages,
        code,
        fileName,
        toolbar: framework === "react" ? toolbar || null : null,
        needsOptions: needsOptions.map((plugin) => plugin.export),
        props: framework === "react" ? editor.props || null : null,
      });
    },

    /** For resources: the catalog as JSON, one plugin's page, and the props. */
    async catalog() {
      const editor = await editorIndex();
      return { versions: editor.versions, plugins: editor.plugins.map(summary) };
    },
    async pluginMarkdown(name) {
      const editor = await editorIndex();
      if (!find(editor, name)) return null;
      const answer = await this.get_editor_plugin({ name });
      return answer.content[0].text;
    },
    async props() {
      return (await editorIndex()).props || null;
    },
  };
}

// Prompts: ready-made requests a client can offer (as slash commands, for example). Each one tells the model which
// tools to use, so it works the same on the local and hosted servers.
const PROMPTS = {
  "add-rich-text-editor": {
    title: "Add the Editora rich-text editor",
    description: "Add a rich-text editor to this project, with the features you name.",
    arguments: [
      { name: "features", description: "What it should do, e.g. \"tables, mentions and track changes\" (default: basic formatting, lists and links).", required: false },
      { name: "framework", description: "react or web-component (default: whatever the project uses).", required: false },
    ],
    text: ({ features, framework }) => [
      `Add the Editora rich-text editor to this project${framework ? ` (${framework})` : ""}${features ? `, with ${features}` : ""}.`,
      "",
      "1. Find the plugins for those features with list_editor_plugins (search by feature words).",
      `2. Call get_editor_setup with ${framework ? `framework "${framework}" and ` : "the framework the project uses (react if it uses React, otherwise web-component) and "}those plugins.`,
      "3. For each plugin it says needs options, read get_editor_plugin and set them from what the project has (its user, its data, its upload endpoint). Ask me when the project doesn't say.",
      "4. Install the packages, add the component or markup where a rich-text field belongs, and wire its value to the project's state or form.",
    ].join("\n"),
  },
  "build-ui-with-editora": {
    title: "Build a screen with Editora components",
    description: "Build a page or component from Editora UI components.",
    arguments: [{ name: "screen", description: "What to build, e.g. \"a settings page with tabs and a form\".", required: true }],
    text: ({ screen }) => [
      `Build ${screen} with Editora UI components.`,
      "",
      "1. Find the components it needs with list_components (search by words like \"tabs\", \"form\", \"table\"), and check the blocks it lists for a ready-made section.",
      "2. Read the props of each with get_component_docs before using it.",
      "3. Install them with the command install_command gives (or copy editable source with copy_components or get_copy_files when the project wants to own the code).",
      "4. Write the screen in the project's own style and folder structure.",
    ].join("\n"),
  },
  "editora-theming": {
    title: "Theme Editora",
    description: "Set up Editora's theme: colours, dark mode, or matching the project's design.",
    arguments: [{ name: "goal", description: "What to achieve, e.g. \"dark mode that follows the system\" or \"match our brand colours\".", required: false }],
    text: ({ goal }) => [
      `Set up Editora theming in this project${goal ? `: ${goal}` : ""}.`,
      "",
      "1. Search the docs with search_docs (\"theme\", \"dark mode\", \"tokens\") and read the pages that fit with get_doc_page.",
      "2. Find where the project loads its styles and where it decides light or dark, and apply the theme there, for the rich-text editor (@editora/themes) and the UI components alike.",
      "3. Show me the result: what changed and how to switch it.",
    ].join("\n"),
  },
};

function promptList() {
  return Object.entries(PROMPTS).map(([name, prompt]) => ({ name, title: prompt.title, description: prompt.description, arguments: prompt.arguments }));
}

/** prompts/get: the messages for one prompt, or null when there is no such prompt. Throws on a missing argument. */
function promptMessages(name, args, ArgumentError) {
  const prompt = Object.prototype.hasOwnProperty.call(PROMPTS, name) ? PROMPTS[name] : null;
  if (!prompt) return null;
  const values = {};
  for (const argument of prompt.arguments) {
    const value = args && Object.prototype.hasOwnProperty.call(args, argument.name) ? args[argument.name] : undefined;
    if (value !== undefined && value !== null && typeof value !== "string") throw new ArgumentError(`${argument.name} must be a string.`);
    const text = typeof value === "string" ? value.trim().slice(0, 500) : "";
    if (argument.required && !text) throw new ArgumentError(`${argument.name} is required.`);
    if (text) values[argument.name] = text;
  }
  return {
    description: prompt.description,
    messages: [{ role: "user", content: { type: "text", text: prompt.text(values) } }],
  };
}

module.exports = { createEditorTools, EDITOR_TOOL_DEFS, EDITOR_OUTPUT_SCHEMAS, EDITOR_TITLES, EDITOR_TOOLS, promptList, promptMessages, normalize };
