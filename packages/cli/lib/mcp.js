/* `editora mcp`: a Model Context Protocol server over stdio, so an AI coding tool (Claude Code, Cursor, VS Code,
 * Windsurf…) can find Editora components, read their API, see their source and copy them into the project.
 *
 * Add it to the tool's MCP settings as the command `npx -y @editora/cli mcp`. It speaks JSON-RPC 2.0, one message
 * per line on stdin/stdout (the MCP stdio transport), with no dependencies. Logs go to stderr.
 *
 * Tools: list_components, get_component_docs, get_component_source, copy_components, install_command. The tools
 * themselves are in mcp-core.js, shared with the hosted server (sites/mcp).
 */
const fs = require("fs");
const path = require("path");
const { copyComponents, loadIndex, readSources, download } = require("./copy");
const { createMcpCore, toolDefinitions } = require("./mcp-core");
const { installCommand } = require("./targets");

/**
 * @param {{ cwd?: string, source?: string, indexFile?: string, fetch?: (url: string) => Promise<string>,
 *           cli: { findProject: Function, findPackageManager: Function },
 *           version: string }} options
 */
function createMcpHandler(options) {
  const cwd = options.cwd || process.cwd();
  let loaded = null;
  const getIndex = () => {
    if (!loaded) loaded = loadIndex({ source: options.source, indexFile: options.indexFile, fetch: options.fetch });
    return loaded;
  };

  return createMcpCore({
    version: options.version,
    mode: "local",
    getIndex,
    async readSources(index, files) {
      const { packagesDir } = await getIndex();
      return readSources(index, packagesDir, files, { fetch: options.fetch });
    },
    async readDoc(docPath) {
      const { index, packagesDir } = await getIndex();
      const rel = `examples/editora-docs/docs/${docPath}`;
      if (packagesDir) {
        const file = path.join(packagesDir, "..", rel);
        return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
      }
      if (!index.commit) return null;
      try {
        return await (options.fetch || download)(`https://raw.githubusercontent.com/${index.repo}/${index.commit}/${rel}`);
      } catch {
        return null;
      }
    },
    packageManager: () => options.cli.findPackageManager({ cwd }).name,
    async copy(names, { dir, prefix, js, react, dryRun, packageManager }) {
      const project = options.cli.findProject(cwd);
      if (!project) return failure(`No package.json in ${cwd} or above it.`);
      try {
        const report = await copyComponents(names, {
          projectDir: project.dir,
          react: react ?? Boolean(project.dependencies.react),
          dir,
          prefix,
          js,
          dryRun,
          source: options.source,
          indexFile: options.indexFile,
          fetch: options.fetch,
        });
        if (report.unknown) return failure(`Unknown names: ${report.unknown.join(", ")}. Use list_components.`);
        const pm = packageManager || options.cli.findPackageManager({ cwd: project.dir }).name;
        const [cmd, args] = installCommand(pm, report.packages);
        const command = report.packages.length ? [cmd, ...args].join(" ") : null;
        return {
          content: [{
            type: "text",
            text: [
              `${dryRun ? "Would copy" : "Copied"} ${report.labels.join(", ")} into ${report.dir} (custom elements prefixed ${report.prefix}-):`,
              ...report.files.map((file) => `${file.status.padEnd(9)} ${file.file}`),
              command ? `\nThey need: ${command}` : "",
            ].join("\n"),
          }],
          structuredContent: {
            names: report.labels,
            dir: report.dir,
            prefix: report.prefix,
            dryRun: Boolean(dryRun),
            files: report.files.map((file) => ({ path: file.file, status: file.status })),
            packages: report.packages,
            installCommand: command,
          },
        };
      } catch (error) {
        return failure(`Could not copy: ${error.message}`);
      }
    },
  });
}

function failure(message) {
  return { content: [{ type: "text", text: message }], isError: true };
}

/** Runs the server on stdin/stdout until stdin closes. */
function runMcpServer(options) {
  const handle = createMcpHandler(options);
  const input = options.stdin || process.stdin;
  const output = options.stdout || process.stdout;
  let buffer = "";
  let chain = Promise.resolve();
  input.setEncoding?.("utf8");
  return new Promise((resolve) => {
    input.on("data", (chunk) => {
      buffer += chunk;
      let newline;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        chain = chain.then(async () => {
          let message;
          try {
            message = JSON.parse(line);
          } catch {
            output.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`);
            return;
          }
          const response = await handle(message);
          if (response) output.write(`${JSON.stringify(response)}\n`);
        });
      }
    });
    input.on("end", () => chain.then(() => resolve(0)));
  });
}

const TOOLS = toolDefinitions({ mode: "local" });

module.exports = { createMcpHandler, runMcpServer, TOOLS };
