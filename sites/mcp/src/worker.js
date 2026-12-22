/* The hosted Editora MCP server (https://mcp.editorakit.dev/mcp): the tools of `editora mcp` over the MCP streamable
 * HTTP transport, stateless. Every POST carries one JSON-RPC message and gets its answer as JSON; there are no
 * sessions and no server-to-client stream, so GET and DELETE on /mcp answer 405. */
import { createMcpCore, PROTOCOL_VERSIONS } from "../../../packages/cli/lib/mcp-core.js";
import { createEnv } from "./env.js";
import { landingPage } from "./landing.js";
import { MAX_BODY, VERSION } from "./constants.js";

const CORS = {
  // Any origin: the server reads public data only and uses no cookies or credentials, so there is nothing for a
  // cross-site page to steal (the spec's Origin check guards local servers against DNS rebinding).
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Max-Age": "86400",
};

function respond(body, status = 200, headers = {}) {
  const isJson = body !== null && typeof body === "object";
  return new Response(isJson ? JSON.stringify(body) : body, {
    status,
    headers: { ...CORS, ...(isJson ? { "Content-Type": "application/json" } : {}), ...headers },
  });
}

const rpcError = (code, message, id = null) => ({ jsonrpc: "2.0", id, error: { code, message } });

let handler = null;
let handlerEnv = null;
function getHandler(env) {
  // One core per isolate (env is the same object for every request of a deployment).
  if (!handler || handlerEnv !== env) {
    handler = createMcpCore(createEnv(env, VERSION));
    handlerEnv = env;
  }
  return handler;
}

async function handleMcp(request, env) {
  if (request.method === "OPTIONS") return respond(null, 204);
  if (request.method === "GET") {
    const accept = request.headers.get("Accept") || "";
    // Someone opened the address in a browser: show them how to connect.
    if (accept.includes("text/html") && !accept.includes("text/event-stream")) return Response.redirect(new URL("/", request.url).toString(), 302);
    return respond(rpcError(-32000, "This server does not open a stream: send JSON-RPC messages with POST."), 405, { Allow: "POST, OPTIONS" });
  }
  if (request.method === "DELETE") return respond(rpcError(-32000, "This server keeps no sessions."), 405, { Allow: "POST, OPTIONS" });
  if (request.method !== "POST") return respond(rpcError(-32000, "Method not allowed."), 405, { Allow: "POST, OPTIONS" });

  const version = request.headers.get("MCP-Protocol-Version");
  if (version && !PROTOCOL_VERSIONS.includes(version)) {
    return respond(rpcError(-32600, `Unsupported MCP-Protocol-Version ${version}; supported: ${PROTOCOL_VERSIONS.join(", ")}.`), 400);
  }
  const type = request.headers.get("Content-Type") || "";
  if (!/^application\/json\b/i.test(type)) return respond(rpcError(-32700, "Send Content-Type: application/json."), 415);
  if (Number(request.headers.get("Content-Length") || 0) > MAX_BODY) return respond(rpcError(-32600, "Message too large."), 413);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return respond(rpcError(-32600, "Message too large."), 413);

  let message;
  try {
    message = JSON.parse(raw);
  } catch {
    return respond(rpcError(-32700, "Parse error"), 400);
  }
  // Batches were removed in protocol 2025-06-18. A batch of one is answered as the single message it holds.
  if (Array.isArray(message)) {
    if (message.length !== 1) return respond(rpcError(-32600, "Batches are not supported: send one message per request."), 400);
    message = message[0];
  }
  if (!message || typeof message !== "object" || message.jsonrpc !== "2.0") return respond(rpcError(-32600, "Invalid request"), 400);

  // Responses and notifications from the client get no answer.
  if (!("method" in message) || message.id === undefined) {
    await getHandler(env)(message);
    return respond(null, 202);
  }
  const started = Date.now();
  const answer = await getHandler(env)(message);
  console.log(JSON.stringify({ method: message.method, tool: message.method === "tools/call" ? message.params?.name : undefined, error: answer?.error?.code || (answer?.result?.isError ? "tool" : undefined), ms: Date.now() - started }));
  return respond(answer);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return respond("ok", 200, { "Content-Type": "text/plain; charset=utf-8" });
    if (url.pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
      return respond(landingPage(url.origin), 200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" });
    }
    if (url.pathname !== "/mcp" && url.pathname !== "/mcp/") return respond("Not found. The MCP endpoint is /mcp.", 404, { "Content-Type": "text/plain; charset=utf-8" });

    if (env.RATE_LIMITER && request.method === "POST") {
      const key = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success } = await env.RATE_LIMITER.limit({ key });
      if (!success) {
        return respond(rpcError(-32000, "Too many requests: this server allows 120 per minute per address. Wait a minute and try again."), 429, { "Retry-After": "60" });
      }
    }
    try {
      return await handleMcp(request, env);
    } catch (error) {
      console.error(JSON.stringify({ error: String(error && error.stack ? error.stack : error) }));
      return respond(rpcError(-32603, "Internal error"), 500);
    }
  },
};
