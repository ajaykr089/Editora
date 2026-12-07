// Server tests with Node's own runner and fetch: npm test
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createApp } from "../server.js";

let base;
let server;
before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

/** A tiny browser: keeps cookies, reads the CSRF token from the last page, does not follow redirects. */
function agent() {
  const jar = new Map();
  let csrf = "";
  async function request(path, { method = "GET", form } = {}) {
    const headers = { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") };
    let body;
    if (form) {
      headers["content-type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams({ _csrf: csrf, ...form }).toString();
    }
    const res = await fetch(base + path, { method, headers, body, redirect: "manual" });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = pair.indexOf("=");
      jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const text = await res.text();
    const token = /name="_csrf" value="([^"]+)"/.exec(text);
    if (token) csrf = token[1];
    return { status: res.status, location: res.headers.get("location"), text, headers: res.headers };
  }
  return { get: (path) => request(path), post: (path, form) => request(path, { method: "POST", form }), setCsrf: (v) => (csrf = v) };
}

async function signedIn() {
  const a = agent();
  await a.get("/sign-in");
  const res = await a.post("/sign-in", { email: "demo@example.com", password: "editora-demo", next: "/app" });
  assert.equal(res.status, 302);
  return a;
}

describe("public pages", () => {
  it("renders the landing page with its sections and the server-written theme", async () => {
    const res = await agent().get("/");
    assert.equal(res.status, 200);
    for (const text of ['id="features"', 'id="pricing"', 'id="faq"', "--ui-color-primary", '<script type="importmap">'])
      assert.ok(res.text.includes(text), text);
  });

  it("answers 404 with the error page", async () => {
    const res = await agent().get("/nope");
    assert.equal(res.status, 404);
    assert.match(res.text, /Page not found/);
  });

  it("serves Editora's component modules from node_modules", async () => {
    const res = await fetch(`${base}/vendor/ui-core/button.esm.js`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /javascript/);
  });

  it("sets an HTTP-only, same-site session cookie", async () => {
    const res = await agent().get("/");
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("sid="));
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
  });
});

describe("sign in and sign up", () => {
  it("sends signed-out visitors from the app to sign in, keeping where they were going", async () => {
    const res = await agent().get("/app/orders");
    assert.equal(res.status, 302);
    assert.equal(res.location, "/sign-in?next=%2Fapp%2Forders");
  });

  it("signs in the demo user and opens the app", async () => {
    const a = await signedIn();
    const res = await a.get("/app");
    assert.equal(res.status, 200);
    assert.match(res.text, /Welcome back, Sana/);
  });

  it("rejects a wrong password with one message that does not say which part was wrong", async () => {
    const a = agent();
    await a.get("/sign-in");
    const res = await a.post("/sign-in", { email: "demo@example.com", password: "wrong-password" });
    assert.equal(res.status, 401);
    assert.match(res.text, /That email and password do not match an account/);
    assert.match(res.text, /validation="error"/);
  });

  it("never redirects to another site after sign-in", async () => {
    const a = agent();
    await a.get("/sign-in");
    const res = await a.post("/sign-in", { email: "demo@example.com", password: "editora-demo", next: "//evil.example/x" });
    assert.equal(res.location, "/app");
  });

  it("rejects a form without this session's CSRF token", async () => {
    const a = agent();
    await a.get("/sign-in");
    a.setCsrf("forged");
    const res = await a.post("/sign-in", { email: "demo@example.com", password: "editora-demo" });
    assert.equal(res.status, 403);
  });

  it("gives a new session id on sign-in", async () => {
    const a = agent();
    const first = await a.get("/sign-in");
    const before = first.headers.getSetCookie().find((c) => c.startsWith("sid="));
    const res = await a.post("/sign-in", { email: "demo@example.com", password: "editora-demo" });
    const afterCookie = res.headers.getSetCookie().find((c) => c.startsWith("sid="));
    assert.notEqual(before.split(";")[0], afterCookie.split(";")[0]);
  });

  it("validates sign-up and keeps what was typed", async () => {
    const a = agent();
    await a.get("/sign-up");
    const res = await a.post("/sign-up", { name: "Ana", email: "not-an-email", password: "short" });
    assert.equal(res.status, 422);
    assert.match(res.text, /Enter an email address like name@example.com/);
    assert.match(res.text, /Use at least 10 characters/);
    assert.match(res.text, /Accept the terms/);
    assert.match(res.text, /value="Ana"/);
  });

  it("creates an account, signs in, and refuses a second account with the same email", async () => {
    const a = agent();
    await a.get("/sign-up");
    const ok = await a.post("/sign-up", { name: "Ana Example", email: "ana@example.com", password: "a-long-password", terms: "yes" });
    assert.equal(ok.location, "/app");
    const b = agent();
    await b.get("/sign-up");
    const again = await b.post("/sign-up", { name: "Ana", email: "ANA@example.com", password: "a-long-password", terms: "yes" });
    assert.equal(again.status, 422);
    assert.match(again.text, /already an account/);
  });

  it("signs out", async () => {
    const a = await signedIn();
    await a.get("/app");
    const res = await a.post("/sign-out", {});
    assert.equal(res.location, "/sign-in");
    assert.equal((await a.get("/app")).status, 302);
  });
});

describe("app pages", () => {
  it("filters and pages orders on the server", async () => {
    const a = await signedIn();
    const all = await a.get("/app/orders");
    assert.match(all.text, /64 orders/);
    assert.match(all.text, /href-template="\/app\/orders\?page=\{page\}"/);
    const paid = await a.get("/app/orders?status=paid&page=2");
    assert.match(paid.text, /href-template="\/app\/orders\?status=paid&amp;page=\{page\}"/);
    assert.doesNotMatch(paid.text.split("<tbody>")[1].split("</tbody>")[0], /tone="(warning|danger)"/);
    const none = await a.get("/app/orders?q=nobody-at-all");
    assert.match(none.text, /No orders match/);
  });

  it("escapes what people type", async () => {
    const a = await signedIn();
    const res = await a.get("/app/orders?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E");
    assert.doesNotMatch(res.text, /<script>alert\(1\)<\/script>/);
  });

  it("saves settings, including switches that are turned off", async () => {
    const a = await signedIn();
    await a.get("/app/settings");
    const res = await a.post("/app/settings", { name: "Sana L." });
    assert.equal(res.location, "/app/settings");
    const page = await a.get("/app/settings");
    assert.match(page.text, /value="Sana L\."/);
    assert.match(page.text, /Settings saved/);
    assert.doesNotMatch(page.text, /name="orders"[^>]*checked/);
  });
});
