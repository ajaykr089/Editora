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

describe("sign-in messages", () => {
  it("names the empty fields instead of checking an empty attempt", async () => {
    const a = agent();
    await a.get("/sign-in");
    const res = await a.post("/sign-in", { email: "", password: "" });
    assert.equal(res.status, 422);
    assert.match(res.text, /Enter your email address/);
    assert.match(res.text, /Enter your password/);
    assert.doesNotMatch(res.text, /do not match an account/);
  });
});

describe("orders", () => {
  it("shows one order, and links to it from the list", async () => {
    const a = await signedIn();
    const list = await a.get("/app/orders");
    assert.match(list.text, /href="\/app\/orders\/1163"/);
    const res = await a.get("/app/orders/1164");
    assert.equal(res.status, 200);
    assert.match(res.text, /Order #1164/);
    assert.equal((await a.get("/app/orders/9999")).status, 404);
  });

  it("changes an order's status, and refuses one that is not in the list", async () => {
    const a = await signedIn();
    await a.get("/app/orders/1163");
    const ok = await a.post("/app/orders/1163/status", { status: "refunded" });
    assert.equal(ok.location, "/app/orders/1163");
    const page = await a.get("/app/orders/1163");
    assert.match(page.text, /Order #1163 is now refunded/);
    const bad = await a.post("/app/orders/1163/status", { status: "shipped-to-mars" });
    assert.equal(bad.location, "/app/orders/1163");
    assert.match((await a.get("/app/orders/1163")).text, /Choose one of the statuses/);
  });
});

describe("blog posts", () => {
  it("shows published posts on the blog and keeps drafts out", async () => {
    const res = await agent().get("/blog");
    assert.equal(res.status, 200);
    assert.match(res.text, /Welcome to the Acme blog/);
    assert.doesNotMatch(res.text, /our plans for next year/);
    assert.equal((await agent().get("/blog/draft-our-plans-for-next-year")).status, 404);
    const post = await agent().get("/blog/welcome-to-the-acme-blog");
    assert.equal(post.status, 200);
    assert.match(post.text, /<div class="prose"><p>This blog is part of the starter/);
  });

  it("loads the editor only on the post editor, from node_modules", async () => {
    const a = await signedIn();
    const form = await a.get("/app/posts/new");
    assert.match(form.text, /<script type="module" src="\/vendor\/core\/webcomponent.js">/);
    assert.match(form.text, /<editora-editor name="body" required/);
    assert.doesNotMatch((await a.get("/app/posts")).text, /vendor\/core\/webcomponent/);
    const js = await fetch(`${base}/vendor/core/webcomponent.js`);
    assert.equal(js.status, 200);
  });

  it("cleans the editor's HTML on the server before storing it", async () => {
    const a = await signedIn();
    await a.get("/app/posts/new");
    const res = await a.post("/app/posts", {
      title: "Clean me",
      status: "published",
      body:
        '<p onclick="x()">Hi<img src=x onerror="alert(1)"></p><script>alert(2)</script>' +
        '<a href="javascript:alert(3)">bad</a> <a href="https://example.com" target="_blank">good</a>' +
        '<h1>Title</h1><p style="color:red; text-align:center">Centred</p><iframe src="https://evil.example"></iframe>' +
        "<p><b>Bold</b> and <i>italic</i></p><h5>Small heading</h5>" +
        "<table><tbody><tr><td>One</td></tr></tbody></table><table><tbody><tr><td>Two</td></tr></tbody></table>",
    });
    assert.equal(res.status, 302);
    const page = await agent().get("/blog/clean-me");
    const prose = page.text.split('<div class="prose">')[1].split("</article>")[0];
    for (const bad of ["onclick", "onerror", "<img", "<script", "javascript:", "<iframe", "color:red", "<h1"])
      assert.ok(!prose.includes(bad), `kept ${bad}`);
    assert.match(prose, /<a href="https:\/\/example.com" target="_blank" rel="noopener noreferrer">good<\/a>/);
    assert.match(prose, /<h2>Title<\/h2>/);
    assert.match(prose, /<p style="text-align:center">Centred<\/p>/);
    // The editor's <b>, <i> and smallest headings become the tags the blog uses.
    assert.match(prose, /<p><strong>Bold<\/strong> and <em>italic<\/em><\/p><h4>Small heading<\/h4>/);
    // Each table scrolls on its own, in a named region the keyboard can reach.
    assert.match(prose, /<div class="table-scroll" role="region" aria-label="Table 1" tabindex="0"><table><tbody><tr><td>One<\/td><\/tr><\/tbody><\/table><\/div>/);
    assert.match(prose, /aria-label="Table 2" tabindex="0"><table>/);
  });

  it("refuses a post without a title or with an empty editor, and keeps what was typed", async () => {
    const a = await signedIn();
    await a.get("/app/posts/new");
    const res = await a.post("/app/posts", { title: "", body: "<p><br></p>", status: "draft" });
    assert.equal(res.status, 422);
    assert.match(res.text, /Enter a title/);
    assert.match(res.text, /Write something in the post/);
    assert.match(res.text, /aria-invalid="true" aria-describedby="body-error"/);
    const kept = await a.post("/app/posts", { title: "Kept <b>title</b>", body: "", status: "draft" });
    assert.match(kept.text, /value="Kept &lt;b&gt;title&lt;\/b&gt;"/);
  });

  it("saves a draft, publishes it, then deletes it", async () => {
    const a = await signedIn();
    await a.get("/app/posts/new");
    const created = await a.post("/app/posts", { title: "Round trip", body: "<p>First</p>", status: "draft" });
    const edit = created.location;
    assert.match(edit, /^\/app\/posts\/[\w-]+\/edit$/);
    assert.equal((await agent().get("/blog/round-trip")).status, 404);

    const form = await a.get(edit);
    assert.match(form.text, /Draft saved/);
    assert.match(form.text, /<editora-editor[^>]*><p>First<\/p><\/editora-editor>/);
    const id = edit.split("/")[3];
    const saved = await a.post(`/app/posts/${id}`, { title: "Round trip", body: "<p>Second</p>", status: "published" });
    assert.equal(saved.location, edit);
    assert.match((await a.get(edit)).text, /Post published/);
    assert.match((await agent().get("/blog/round-trip")).text, /<p>Second<\/p>/);

    const gone = await a.post(`/app/posts/${id}/delete`, {});
    assert.equal(gone.location, "/app/posts");
    assert.match((await a.get("/app/posts")).text, /“Round trip” was deleted/);
    assert.equal((await agent().get("/blog/round-trip")).status, 404);
    assert.equal((await a.get(edit)).status, 404);
  });

  it("needs a signed-in user and the form's CSRF token to change posts", async () => {
    const outsider = agent();
    await outsider.get("/sign-in"); // a real token, but nobody signed in
    const res = await outsider.post("/app/posts", { title: "x", body: "<p>x</p>" });
    assert.equal(res.status, 302);
    assert.match(res.location, /^\/sign-in\?next=/);
    const a = await signedIn();
    await a.get("/app/posts/new");
    a.setCsrf("forged");
    assert.equal((await a.post("/app/posts", { title: "x", body: "<p>x</p>" })).status, 403);
  });
});

describe("password change", () => {
  async function newUser(email) {
    const a = agent();
    await a.get("/sign-up");
    await a.post("/sign-up", { name: "Pat Example", email, password: "first-password", terms: "yes" });
    return a;
  }

  it("checks the current password and the new one", async () => {
    const a = await newUser("pat1@example.com");
    await a.get("/app/settings");
    const wrong = await a.post("/app/settings/password", { current: "not-it-at-all", password: "second-password" });
    assert.equal(wrong.status, 422);
    assert.match(wrong.text, /That is not your current password/);
    const short = await a.post("/app/settings/password", { current: "first-password", password: "short" });
    assert.match(short.text, /Use at least 10 characters/);
    const same = await a.post("/app/settings/password", { current: "first-password", password: "first-password" });
    assert.match(same.text, /Choose a password you are not using now/);
  });

  it("changes it, ends the other sessions, and the new password signs in", async () => {
    const a = await newUser("pat2@example.com");
    const other = agent();
    await other.get("/sign-in");
    await other.post("/sign-in", { email: "pat2@example.com", password: "first-password" });
    assert.equal((await other.get("/app")).status, 200);

    await a.get("/app/settings");
    const res = await a.post("/app/settings/password", { current: "first-password", password: "second-password" });
    assert.equal(res.location, "/app/settings");
    assert.match((await a.get("/app/settings")).text, /Password changed/);
    assert.equal((await other.get("/app")).status, 302, "the other session ended");

    const again = agent();
    await again.get("/sign-in");
    assert.equal((await again.post("/sign-in", { email: "pat2@example.com", password: "first-password" })).status, 401);
    assert.equal((await again.post("/sign-in", { email: "pat2@example.com", password: "second-password" })).status, 302);
  });
});

describe("components on every page", () => {
  // Every page, as the server renders it. The browser can only show a component whose module the server
  // serves, so this follows each page's scripts through their imports and checks every tag is defined.
  async function pages() {
    const a = await signedIn();
    const post = /href="(\/app\/posts\/[\w-]+\/edit)"/.exec((await a.get("/app/posts")).text)[1];
    const list = [
      ["/", agent()],
      ["/sign-in", agent()],
      ["/sign-up", agent()],
      ["/blog", agent()],
      ["/blog/welcome-to-the-acme-blog", agent()],
      ["/nope", agent()],
      ["/app", a],
      ["/app/orders", a],
      ["/app/orders?q=no-such-order", a],
      ["/app/orders/1164", a],
      ["/app/posts", a],
      ["/app/posts/new", a],
      [post, a],
      ["/app/settings", a],
    ];
    const out = [];
    for (const [path, who] of list) out.push({ path, html: (await who.get(path)).text });
    return out;
  }

  // Not after a quote or a dot: an icon has the alias "import". And no spaces or commas in what is imported: a label such
  // as "Word import" ends with the word, followed by a quote.
  const IMPORT = /(?<!["'.\w$])(?:import\s*(?:[\w$*{}\s,]+?\s*from\s*)?|export\s*[\w$*{}\s,]+?\s*from\s*|import\s*\(\s*)["']([^"'\s,]+)["']/g;
  const DEFINE = /customElements\.define\(\s*["'`]([a-z][a-z0-9]*-[a-z0-9-]*)["'`]/g;
  const modules = new Map(); // url -> { defines, imports }

  async function load(url) {
    if (modules.has(url)) return modules.get(url);
    const entry = { defines: [], imports: [] };
    modules.set(url, entry);
    const res = await fetch(base + url);
    assert.equal(res.status, 200, `${url} is served`);
    assert.match(res.headers.get("content-type"), /javascript/, `${url} is served as JavaScript`);
    const code = await res.text();
    entry.defines = [...code.matchAll(DEFINE)].map((m) => m[1]);
    entry.imports = [...code.matchAll(IMPORT)].map((m) => m[1]);
    return entry;
  }

  async function crawl(entries, importMap) {
    const defined = new Set();
    const queue = [...entries];
    const seen = new Set();
    while (queue.length) {
      const url = queue.shift();
      if (seen.has(url)) continue;
      seen.add(url);
      const { defines, imports } = await load(url);
      defines.forEach((tag) => defined.add(tag));
      for (const spec of imports) {
        let next;
        if (/^(\.|\/)/.test(spec)) next = new URL(spec, base + url).pathname;
        else if (importMap[spec]) next = importMap[spec];
        else assert.fail(`${url} imports "${spec}", which the page's import map does not name`);
        queue.push(next);
      }
    }
    return defined;
  }

  it("serves every component a page uses, and loads the import map first", async () => {
    for (const { path, html } of await pages()) {
      const map = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
      assert.ok(map, `${path} has the import map`);
      const firstModule = html.indexOf('<script type="module"');
      assert.ok(map.index < firstModule, `${path}: the import map comes before any module script`);
      const scripts = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => m[1]);
      const defined = await crawl(scripts, JSON.parse(map[1]).imports);
      const used = new Set([...html.matchAll(/<((?:ui|editora)-[a-z0-9-]+)[\s>]/g)].map((m) => m[1]));
      for (const tag of used) assert.ok(defined.has(tag), `${path} uses <${tag}>, which no served module defines`);
    }
  });

  it("puts the editor's scripts and styles only on the post editor", async () => {
    for (const { path, html } of await pages()) {
      const editor = path.startsWith("/app/posts/");
      assert.equal(html.includes("/vendor/core/webcomponent.js"), editor, path);
      assert.equal(html.includes("/vendor/core/webcomponent.min.css"), editor, path);
      if (editor) assert.equal((await fetch(`${base}/vendor/core/webcomponent.min.css`)).status, 200);
    }
  });
});
