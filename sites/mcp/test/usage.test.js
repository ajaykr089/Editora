import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { missedQuery, recordUsage } from "../src/usage.js";
import { makeEnv, post, tool } from "./helpers.js";

function withUsage(options) {
  const env = makeEnv(options);
  const points = [];
  env.USAGE = { writeDataPoint: (point) => points.push(point) };
  return { env, points };
}

test("missedQuery keeps the words, not personal data", () => {
  assert.equal(missedQuery("  How do I add  @Mentions?? "), "how do i add @mentions");
  assert.equal(missedQuery("contact jane.doe@example.com about 4111111111111111"), "contact [email] about [number]");
  assert.equal(missedQuery("<script>alert(1)</script>"), "script alert 1 /script");
  assert.equal(missedQuery("x".repeat(300)).length, 100);
  assert.equal(missedQuery(undefined), "");
});

test("each answered request writes one data point, with no arguments", async () => {
  const { env, points } = withUsage();
  await tool(worker, env, "list_components", {});
  await post(worker, env, { jsonrpc: "2.0", id: 1, method: "ping" });
  await post(worker, env, { jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(points.length, 2, "notifications are not counted");
  const [call, ping] = points;
  assert.deepEqual(call.blobs, ["tools/call", "list_components", "ok", ""]);
  assert.deepEqual(call.indexes, ["list_components"]);
  assert.equal(typeof call.doubles[0], "number");
  assert.deepEqual(ping.blobs, ["ping", "", "ok", ""]);
  assert.deepEqual(ping.indexes, ["ping"]);
});

test("a docs search keeps its words only when it found nothing", async () => {
  const { env, points } = withUsage();
  const found = await tool(worker, env, "search_docs", { query: "dark mode theme" });
  assert.ok(found.structuredContent.results.length > 0);
  const missed = await tool(worker, env, "search_docs", { query: "Zzqx  Frobnicate!" });
  assert.deepEqual(missed.structuredContent.results, []);
  assert.equal(points[0].blobs[3], "");
  assert.equal(points[1].blobs[3], "zzqx frobnicate");
  await tool(worker, env, "get_component_docs", { name: "zzqx" });
  assert.equal(points[2].blobs[2], "tool error");
  assert.equal(points[2].blobs[3], "", "only search_docs keeps words");
});

test("refused requests are counted; a missing or failing binding changes nothing", async () => {
  const { env, points } = withUsage({ limit: 0 });
  const refused = await post(worker, env, { jsonrpc: "2.0", id: 1, method: "ping" });
  assert.equal(refused.status, 429);
  assert.deepEqual(points[0].blobs, ["", "", "rate limited", ""]);

  const bare = makeEnv();
  assert.equal((await post(worker, bare, { jsonrpc: "2.0", id: 1, method: "ping" })).status, 200);
  const health = await (await worker.fetch(new Request("https://mcp.editorakit.dev/health"), bare)).json();
  assert.equal(health.usage, false);

  const broken = makeEnv();
  broken.USAGE = { writeDataPoint() { throw new Error("quota"); } };
  const answer = await post(worker, broken, { jsonrpc: "2.0", id: 2, method: "ping" });
  assert.equal(answer.status, 200);
  assert.doesNotThrow(() => recordUsage({ USAGE: {} }, { method: "x" }));
});
