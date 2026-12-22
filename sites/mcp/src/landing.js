/* The page at / : what the server is and how to connect a client to it. */
const escape = (value) => String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function landingPage(origin, meta = {}) {
  const endpoint = `${origin}/mcp`;
  const snippet = (title, code) => `<h3>${title}</h3><pre><code>${escape(code)}</code></pre>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Editora MCP server</title>
<meta name="description" content="A hosted MCP server for Editora: find UI components, read their API, get their source and search the docs from any AI assistant.">
<style>
  :root { color-scheme: light dark; --fg: #18181b; --muted: #52525b; --bg: #fff; --code: #f4f4f5; --border: #e4e4e7; --link: #4338ca; }
  @media (prefers-color-scheme: dark) { :root { --fg: #fafafa; --muted: #a1a1aa; --bg: #09090b; --code: #18181b; --border: #27272a; --link: #a5b4fc; } }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 46rem; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
  h1 { font-size: 1.9rem; line-height: 1.2; margin: 0 0 .5rem; }
  h2 { font-size: 1.25rem; margin: 2.25rem 0 .5rem; }
  h3 { font-size: 1rem; margin: 1.5rem 0 .4rem; }
  p, li { color: var(--muted); }
  a { color: var(--link); }
  pre { background: var(--code); border: 1px solid var(--border); border-radius: 8px; padding: .75rem 1rem; overflow-x: auto; }
  code { font: 14px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
  .endpoint { font-size: 1.05rem; }
</style>
</head>
<body>
<main>
<h1>Editora MCP server</h1>
<p>Lets an AI assistant find Editora UI components, read their props and events, get their source to copy into a project, and search the Editora docs. Nothing to install: add the address below to your MCP client.</p>
<pre class="endpoint"><code>${escape(endpoint)}</code></pre>
<p>Transport: streamable HTTP. No sign-in. Up to 120 requests per minute per address.</p>
<p>Privacy: the server counts which tools are called and how they went. It keeps no addresses, and nothing you send, except the words of a docs search that found nothing, so missing pages can be written. Emails and long numbers are removed from those words.</p>

<h2>Connect</h2>
${snippet("Claude Code", `claude mcp add --transport http editora ${endpoint}`)}
<h3>Claude (claude.ai and the desktop app)</h3>
<p>Settings → Connectors → Add custom connector, then paste the address.</p>
${snippet("Cursor (.cursor/mcp.json)", JSON.stringify({ mcpServers: { editora: { url: endpoint } } }, null, 2))}
${snippet("VS Code (.vscode/mcp.json)", JSON.stringify({ servers: { editora: { type: "http", url: endpoint } } }, null, 2))}
<p>Other clients: add a remote (HTTP) server with the address above.</p>

<h2>Tools</h2>
<ul>
<li><code>list_editor_plugins</code>, <code>get_editor_plugin</code> and <code>get_editor_setup</code>: the rich-text editor's plugins, their options, and a working setup for React or the web component.</li>
<li><code>list_components</code>: React components, custom elements and page blocks, with a search word.</li>
<li><code>get_component_docs</code>: a component's props, attributes and events.</li>
<li><code>get_component_source</code>: the source of a component and what it imports.</li>
<li><code>get_copy_files</code>: the files to write to own a component's source, and the install command.</li>
<li><code>install_command</code>: the install command for npm, pnpm, yarn or bun.</li>
<li><code>search_docs</code> and <code>get_doc_page</code>: the Editora documentation.</li>
</ul>
<p>Every tool returns JSON too (<code>structuredContent</code> with an <code>outputSchema</code>) and is marked read-only. Resources: <code>editora://components</code>, <code>editora://components/{name}/api</code>, <code>editora://editor/plugins</code>, <code>editora://editor/props</code>, and every docs page by its URL. Prompts: <code>add-rich-text-editor</code>, <code>build-ui-with-editora</code>, <code>editora-theming</code>.</p>
<p>This server can't write to your disk, and it returns TypeScript only. To have files written for you, or to get JavaScript, run the local server instead: <code>npx -y @editora/cli mcp</code>.</p>
<p>Serving Editora ${escape(meta.version || "")} components and docs${meta.commit ? `, commit <code>${escape(String(meta.commit).slice(0, 12))}</code>` : ""}${meta.built ? `, built ${escape(String(meta.built).slice(0, 10))}` : ""}.</p>
<p><a href="https://docs.editorakit.dev/docs/ai-usage">AI usage docs</a> · <a href="https://editorakit.dev">editorakit.dev</a> · <a href="https://github.com/ajaykr089/Editora">GitHub</a></p>
</main>
</body>
</html>
`;
}
