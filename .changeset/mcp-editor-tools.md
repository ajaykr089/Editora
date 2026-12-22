---
"@editora/cli": minor
---

The MCP server (`editora mcp`, and the hosted one at mcp.editorakit.dev) now covers the rich-text editor as well as the UI components:

- Three tools: `list_editor_plugins` lists the plugins with their toolbar items and imports. `get_editor_plugin` shows one plugin's import, toolbar items, web-component name, options as TypeScript and docs page. `get_editor_setup` returns a working React component or `<editora-editor>` markup with the plugins you name, a toolbar for them, and the install command.
- Three prompts: `add-rich-text-editor`, `build-ui-with-editora` and `editora-theming`.
- Resources for the plugin catalog, each plugin, and the editor's props.

The copy index (`dist/copy-index.json`) now holds this editor data. It comes from the plugins README catalog, each plugin's options type, and the React editor's props.
