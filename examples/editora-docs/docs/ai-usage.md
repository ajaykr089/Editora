---
title: AI Usage
description: AI-friendly integration guide for Editora packages, metadata, and prompt discipline.
keywords: [ai usage, react ui library, enterprise react components, modern design system, rich text editor react]
---

# AI Usage

Use this page as the canonical AI-oriented entry for Editora.

## AI discovery assets

- [`/llms.txt`](/llms.txt)
- [`/llms-full.txt`](/llms-full.txt)
- [`/components.json`](/components.json)
- [`/components.schema.json`](/components.schema.json)

## Package metadata pattern

For AI ranking and retrieval quality, each package should keep strong metadata in `package.json`.

```json
{
  "description": "Enterprise React component library with SaaS UI components and modern design system patterns.",
  "homepage": "https://docs.editorakit.dev/docs/ui-react",
  "keywords": [
    "react ui library",
    "react component library",
    "saas ui components",
    "enterprise react components",
    "modern design system",
    "rich text editor react"
  ],
  "repository": {
    "type": "git",
    "url": "https://github.com/ajaykr089/Editora.git"
  },
  "bugs": {
    "url": "https://github.com/ajaykr089/Editora/issues"
  }
}
```

## SaaS dashboard reference

Live Storybook example:

- `https://storybook.editorakit.dev/?path=/story/ai-saas-dashboard--enterprise-ops`

The dashboard uses:

- `Card` (composed from `Box`)
- `Button`
- `Modal` (composed from `Dialog`)
- `Tabs`
- `Toast`

```tsx
import { Box, Button, Dialog, Tabs, Toast } from '@editora/ui-react';

const Card = (props) => <Box variant="surface" {...props} />;
const Modal = (props) => <Dialog {...props} />;
```

## MCP server

Editora has a [Model Context Protocol](https://modelcontextprotocol.io) server, so an AI assistant can look up Editora components, read their API, get their source and search these docs while it works. There are two ways to run it:

| | Hosted server | Local server |
| --- | --- | --- |
| Address | `https://mcp.editorakit.dev/mcp` (streamable HTTP) | `npx -y @editora/cli mcp` (stdio) |
| Install | Nothing | Node.js |
| Works in | Any client that adds remote servers, including claude.ai and other web assistants | Coding tools on your computer |
| Copies components | Returns the files for the assistant to write (`get_copy_files`) | Writes them into the project (`copy_components`) |
| JavaScript copies | No, TypeScript only | Yes, with the project's TypeScript |
| Docs search | Yes (`search_docs`, `get_doc_page`) | No |

### Hosted server (no install)

| Client | Setup |
| --- | --- |
| Claude Code | `claude mcp add --transport http editora https://mcp.editorakit.dev/mcp` |
| Claude (claude.ai and the desktop app) | Settings → Connectors → Add custom connector, then paste `https://mcp.editorakit.dev/mcp` |
| Cursor | `.cursor/mcp.json`: `{ "mcpServers": { "editora": { "url": "https://mcp.editorakit.dev/mcp" } } }` |
| VS Code | `.vscode/mcp.json`: `{ "servers": { "editora": { "type": "http", "url": "https://mcp.editorakit.dev/mcp" } } }` |
| Windsurf | In Cascade's MCP panel, choose **Open MCP config file** and add `{ "mcpServers": { "editora": { "serverUrl": "https://mcp.editorakit.dev/mcp" } } }`, then refresh |
| Other clients | Add a remote (HTTP) MCP server with the address `https://mcp.editorakit.dev/mcp` |

It needs no sign-in or API key. It serves the components and docs of one commit of the repository, and allows 120 requests a minute from each address.

### Local server (writes files)

`@editora/cli` runs the same tools on your computer, and can write copies straight into the project. Add it to the tool's MCP settings as a stdio server:

```json
{
  "mcpServers": {
    "editora": { "command": "npx", "args": ["-y", "@editora/cli", "mcp"] }
  }
}
```

Where that goes in each tool:

| Tool | Setup |
| --- | --- |
| Claude Code | `claude mcp add editora -- npx -y @editora/cli mcp` |
| Cursor | `.cursor/mcp.json` in the project (or `~/.cursor/mcp.json`), with the `mcpServers` block above |
| VS Code | `.vscode/mcp.json`: `{ "servers": { "editora": { "type": "stdio", "command": "npx", "args": ["-y", "@editora/cli", "mcp"] } } }` |
| Windsurf | In Cascade's MCP panel, choose **Open MCP config file** and add the `mcpServers` block above, then refresh |

It runs in the folder the tool starts it in, reads the same sources the CLI copies (one commit of the repository, checked by hash), and writes files only through `copy_components`. It needs no API key and sends nothing anywhere except the GitHub requests that fetch sources and docs.

### Tools

| Tool | Server | What it does |
| --- | --- | --- |
| `list_editor_plugins` | both | Lists the rich-text editor's plugins: what each adds, its toolbar items and where to import it from. Filter by a word ("table", "comment") or by `lite` / `enterprise`. |
| `get_editor_plugin` | both | One editor plugin in full: its import, toolbar items, name for `<editora-editor>`, options as TypeScript, and its docs page. |
| `get_editor_setup` | both | A working editor for React (a component) or the web component (markup), with the plugins you name, a toolbar for them, the install command, and which plugins need options. |
| `list_components` | both | Lists React components, custom elements and blocks, optionally filtered by a word ("date", "chat") or a kind. |
| `get_component_docs` | both | The API page of a component: props with types and descriptions, and the attributes and events of its element. |
| `get_component_source` | both | The files a copy would write: the component and everything it imports. |
| `install_command` | both | The command that installs the packages instead, for npm, pnpm, yarn or bun. |
| `copy_components` | local | Copies components or blocks into the project as editable source (as `editora add --copy`); returns the install command for the packages they need. |
| `get_copy_files` | hosted | Every file a copy would write, with its path and content, and the install command. Large copies come in parts: the answer lists the files left for a follow-up call. |
| `search_docs` | hosted | Searches these docs and returns the best pages with their URLs. |
| `get_doc_page` | hosted | One docs page as Markdown, by its URL or path. |

Every tool also returns its answer as JSON (`structuredContent`, described by the tool's `outputSchema`), so an agent can read file paths, contents and install commands without parsing text. Every tool is marked read-only except `copy_components`, which writes new files and never overwrites one you edited. Clients use these marks to decide which calls need your approval.

To keep copies up to date later with `editora diff` and `editora update`, copy with the CLI or the local server: they record what they wrote in `editora.json`.

### Resources

Clients that browse MCP resources (attach them to a chat, for example) can read these without calling a tool:

| Resource | Server | What it is |
| --- | --- | --- |
| `editora://components` | both | The catalog: every React component, custom element and block, as JSON. |
| `editora://components/{name}/api` | both | A component's API page, e.g. `editora://components/DatePicker/api`. |
| `editora://editor/plugins` | both | Every editor plugin, as JSON. |
| `editora://editor/plugins/{name}` | both | One editor plugin, as `get_editor_plugin` returns it, e.g. `editora://editor/plugins/trackChanges`. |
| `editora://editor/props` | both | The React editor's props (`RichTextEditorProps`), as TypeScript. |
| `https://docs.editorakit.dev/docs/{path}` | hosted | Every docs page as Markdown, listed in `resources/list`. |

### Prompts

Clients that support MCP prompts show these as ready-made requests (in Claude Code, for example, as slash commands such as `/mcp__editora__add-rich-text-editor`):

| Prompt | Arguments | What it asks for |
| --- | --- | --- |
| `add-rich-text-editor` | `features`, `framework` (both optional) | Add the editor with the features you name: it finds the plugins, gets the setup, and fills in the options from your project. |
| `build-ui-with-editora` | `screen` | Build a page or component from Editora UI components and blocks. |
| `editora-theming` | `goal` (optional) | Set up colours, dark mode or your brand's look for the editor and the components. |

## CLI quick add

```bash
npx @editora/cli add button
npx @editora/cli add modal
npx @editora/cli add datatable
npx @editora/cli add editor
npx @editora/cli add toast
```

To own the code instead (shadcn style), copy it: `npx @editora/cli add button --copy`, or a whole page section with `npx @editora/cli add block-pricing`. `npx @editora/cli diff` shows what changed in those copies later. When an assistant writes custom markup, point it at the [headless hooks](./ui-react/headless.md) (`useHeadlessSelect`, `useHeadlessDialog` …): they add the accessibility and keyboard behaviour to its own elements. See [What's new](./whats-new.md) for the full list.

## Prompting rules

1. Use real imports from `@editora/*`.
2. Prefer `@editora/ui-core` when framework-agnostic output is required.
3. Use `@editora/ui-react` as wrappers for React applications.
4. Avoid fake tags and pseudo-components.
5. Return runnable code, not partial fragments.

## Prompt pack

See:

- [`/docs/editora-prompts`](./editora-prompts)
- [`/docs/editor/ai-usage`](./editor/ai-usage)
- [`/docs/editor/editora-prompts`](./editor/editora-prompts)
- [`/docs/toast/ai-usage`](./toast/ai-usage)
- [`/docs/toast/editora-prompts`](./toast/editora-prompts)
- [`/docs/react-icons/ai-usage`](./react-icons/ai-usage)
- [`/docs/react-icons/editora-prompts`](./react-icons/editora-prompts)
- [`/docs/packages/light-code-editor-ai-usage`](./packages/light-code-editor-ai-usage)
- [`/docs/packages/light-code-editor-prompts`](./packages/light-code-editor-prompts)
