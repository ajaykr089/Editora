/* The hosted Editora MCP server (https://mcp.editorakit.dev/mcp): the tools of `editora mcp` over the MCP streamable
 * HTTP transport, stateless. Every POST carries one JSON-RPC message and gets its answer as JSON; there are no
 * sessions and no server-to-client stream, so GET and DELETE on /mcp answer 405. */
import { createMcpCore, PROTOCOL_VERSIONS } from "../../../packages/cli/lib/mcp-core.js";
import { createEnv, getMeta } from "./env.js";
import { landingPage } from "./landing.js";
import { MAX_BODY, RATE_LIMIT } from "./constants.js";
import { createLocalLimiter } from "./limiter.js";
import { missedSearch, recordUsage } from "./usage.js";

const CORS = {
  // Any origin: the server reads public data only and uses no cookies or credentials, so there is nothing for a
  // cross-site page to steal (the spec's Origin check guards local servers against DNS rebinding).
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "Retry-After",
  "Access-Control-Max-Age": "86400",
};

const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
};

const PAGE_POLICY = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function respond(body, status = 200, headers = {}) {
  const isJson = body !== null && typeof body === "object";
  return new Response(isJson ? JSON.stringify(body) : body, {
    status,
    headers: { ...CORS, ...SECURITY, "Cache-Control": "no-store", ...(isJson ? { "Content-Type": "application/json" } : {}), ...headers },
  });
}

const text = (body, status, headers = {}) => respond(body, status, { "Content-Type": "text/plain; charset=utf-8", ...headers });
const rpcError = (code, message, id = null) => ({ jsonrpc: "2.0", id, error: { code, message } });
const allowPost = { Allow: "POST, OPTIONS" };

let handler = null;
let handlerEnv = null;
function getHandler(env) {
  // One core per isolate (env is the same object for every request of a deployment).
  if (!handler || handlerEnv !== env) {
    handler = createMcpCore(createEnv(env));
    handlerEnv = env;
  }
  return handler;
}

/** The body as text, refused past `limit` bytes even when the client sent no Content-Length. */
async function readBody(request, limit) {
  if (Number(request.headers.get("Content-Length") || 0) > limit) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function handleMcp(request, env) {
  if (request.method === "OPTIONS") return respond(null, 204);
  if (request.method === "GET" || request.method === "HEAD") {
    const accept = request.headers.get("Accept") || "";
    // Someone opened the address in a browser: show them how to connect.
    if (accept.includes("text/html") && !accept.includes("text/event-stream")) return respond(null, 302, { Location: new URL("/", request.url).toString() });
    return respond(rpcError(-32000, "This server does not open a stream: send JSON-RPC messages with POST."), 405, allowPost);
  }
  if (request.method === "DELETE") return respond(rpcError(-32000, "This server keeps no sessions."), 405, allowPost);
  if (request.method !== "POST") return respond(rpcError(-32000, "Method not allowed."), 405, allowPost);

  const version = request.headers.get("MCP-Protocol-Version");
  if (version && !PROTOCOL_VERSIONS.includes(version)) {
    return respond(rpcError(-32600, `Unsupported MCP-Protocol-Version ${version}; supported: ${PROTOCOL_VERSIONS.join(", ")}.`), 400);
  }
  const accept = request.headers.get("Accept");
  if (accept && !/application\/json|application\/\*|\*\/\*/i.test(accept)) {
    return respond(rpcError(-32600, "This server answers with application/json: accept it."), 406);
  }
  const type = request.headers.get("Content-Type") || "";
  if (!/^application\/json\b/i.test(type)) return respond(rpcError(-32700, "Send Content-Type: application/json."), 415);
  const raw = await readBody(request, MAX_BODY);
  if (raw === null) return respond(rpcError(-32600, "Message too large."), 413);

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

  const handle = getHandler(env);
  // Responses and notifications from the client get no answer.
  if (!("method" in message) || message.id === undefined) {
    await handle(message);
    return respond(null, 202);
  }
  const started = Date.now();
  const answer = await handle(message);
  // Method, tool and outcome only: never the arguments or the answer.
  const entry = {
    method: String(message.method).slice(0, 40),
    tool: message.method === "tools/call" ? String(message.params?.name).slice(0, 40) : undefined,
    outcome: answer?.error ? `rpc ${answer.error.code}` : answer?.result?.isError ? "tool error" : "ok",
    ms: Date.now() - started,
  };
  console.log(JSON.stringify(entry));
  // The usage count adds one thing the log leaves out: the words of a docs search that found nothing.
  recordUsage(env, { ...entry, tool: entry.tool || "", missed: missedSearch(message, answer) });
  return respond(answer);
}

const localLimiter = createLocalLimiter({ limit: RATE_LIMIT, periodMs: 60_000 });
let warnedNoBinding = false;

/** Which limit stopped this request: "isolate", "binding", or null when it may go ahead. */
async function limitedBy(request, env) {
  const address = request.headers.get("CF-Connecting-IP");
  // Cloudflare always sets the address; without one (local tests) there is nothing to count by.
  if (address && !localLimiter.take(address)) return "isolate";
  if (!env.RATE_LIMITER) {
    if (!warnedNoBinding) console.warn(JSON.stringify({ warning: "RATE_LIMITER binding missing: only the per-isolate limit applies" }));
    warnedNoBinding = true;
    return null;
  }
  const { success } = await env.RATE_LIMITER.limit({ key: address || "unknown" });
  return success ? null : "binding";
}

async function route(request, env) {
  const url = new URL(request.url);
  const read = request.method === "GET" || request.method === "HEAD";
  if (url.pathname === "/health" && read) {
    const meta = getMeta();
    return respond({
      ok: true,
      version: meta.version,
      commit: meta.commit,
      built: meta.built,
      rateLimit: { perMinute: RATE_LIMIT, binding: Boolean(env.RATE_LIMITER), isolate: true },
      usage: Boolean(env.USAGE),
    });
  }
  if (url.pathname === "/robots.txt" && read) return text("User-agent: *\nDisallow: /mcp\n", 200, { "Cache-Control": "public, max-age=86400" });
  if (url.pathname === "/" && read) {
    return respond(landingPage(url.origin, getMeta()), 200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "Content-Security-Policy": PAGE_POLICY,
    });
  }
  if (url.pathname !== "/mcp" && url.pathname !== "/mcp/") return text("Not found. The MCP endpoint is /mcp.", 404);

  if (request.method === "POST") {
    const by = await limitedBy(request, env);
    if (by) {
      // Which limit held, so Workers Logs show whether the binding does its share. Never the address.
      console.log(JSON.stringify({ outcome: "rate limited", by }));
      recordUsage(env, { method: "", outcome: "rate limited" });
      return respond(rpcError(-32000, `Too many requests: this server allows ${RATE_LIMIT} per minute per address. Wait a minute and try again.`), 429, { "Retry-After": "60" });
    }
  }
  return handleMcp(request, env);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (error) {
      console.error(JSON.stringify({ error: String(error && error.stack ? error.stack : error).slice(0, 2000) }));
      return respond(rpcError(-32603, "Internal error"), 500);
    }
  },
};
