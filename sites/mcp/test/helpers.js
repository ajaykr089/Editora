/* Calls the Worker's fetch handler in Node, with the assets from dist/assets (run `npm run build` first). */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const assets = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist", "assets");

export function makeEnv({ limit = Infinity } = {}) {
  const reads = [];
  let used = 0;
  return {
    reads,
    ASSETS: {
      async fetch(input) {
        const url = new URL(typeof input === "string" ? input : input.url);
        const rel = decodeURIComponent(url.pathname.slice(1));
        reads.push(rel);
        const file = path.join(assets, rel);
        if (!file.startsWith(assets) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return new Response("not found", { status: 404 });
        return new Response(fs.readFileSync(file));
      },
    },
    RATE_LIMITER: { limit: async () => ({ success: ++used <= limit }) },
  };
}

export function post(worker, env, message, headers = {}) {
  return worker.fetch(new Request("https://mcp.editorakit.dev/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
    body: typeof message === "string" ? message : JSON.stringify(message),
  }), env);
}

export const tool = async (worker, env, name, args) => {
  const response = await post(worker, env, { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args } });
  return (await response.json()).result;
};
