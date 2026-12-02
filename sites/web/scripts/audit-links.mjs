// Full link audit of a built static site (this site's dist/client, or the docs' build), run after a build.
//   node scripts/audit-links.mjs [site|docs] [--external]
// Checks every <a href> and src in every HTML page (and the site's JS chunks, where the gallery and
// search build their links):
//   - internal links: the target file exists, and a #fragment matches an id on that page;
//   - links into the docs site: the page exists in the docs' local build (what the next deploy publishes);
//   - with --external: every other http(s) link answers (GitHub file links via the contents API, npm
//     skipped because it refuses scripted requests).
// Exits 1 when anything is broken.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const site = fileURLToPath(new URL("..", import.meta.url));
const which = process.argv[2] === "docs" ? "docs" : "site";
const external = process.argv.includes("--external");
const DOCS_HOST = (process.env.DOCS_URL || "https://editora-ecosystem.netlify.app").replace(/\/+$/, "");
const SITE_HOST = (process.env.SITE_URL || "https://editora-free.netlify.app").replace(/\/+$/, "");
const docsBuild = join(site, "../../examples/editora-docs/build");
const root = which === "docs" ? docsBuild : join(site, "dist/client");
const ownHost = which === "docs" ? DOCS_HOST : SITE_HOST;
if (!existsSync(root)) throw new Error(`${root} does not exist: build it first`);

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name.endsWith(".html") || (which === "site" && /\.js$/.test(name))) files.push(p);
  }
})(root);

// Redirects in this site's _redirects count as existing pages.
const redirects = new Set();
if (existsSync(join(root, "_redirects"))) {
  for (const l of readFileSync(join(root, "_redirects"), "utf8").split("\n")) {
    const from = l.trim().split(/\s+/)[0];
    if (from && !from.startsWith("#")) redirects.add(from);
  }
}

function fileFor(buildRoot, pathname) {
  const clean = decodeURIComponent(pathname).replace(/\/+$/, "") || "/";
  const candidates = [join(buildRoot, clean), join(buildRoot, clean, "index.html"), join(buildRoot, `${clean}.html`)];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) || null;
}
const idCache = new Map();
function idsOf(file) {
  if (!idCache.has(file)) {
    const html = readFileSync(file, "utf8");
    idCache.set(file, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  }
  return idCache.get(file);
}

const problems = [];
const externals = new Map(); // url -> first page that links it
let checked = 0;

for (const file of files) {
  const rel = "/" + file.slice(root.length + 1);
  const isJs = file.endsWith(".js");
  // HTML comments are not links (pages keep commented-out alternatives); preconnect hints are not links.
  const text = readFileSync(file, "utf8")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<link[^>]*rel="(?:preconnect|dns-prefetch)"[^>]*>/g, "");
  // Legacy demo pages are copied unchanged from the old site; their own links are audited, not their scripts.
  const refs = isJs
    ? // In JS, only addresses on Editora's own sites are links; libraries also carry XML namespace URIs.
      [...text.matchAll(/["'`](https?:\/\/[^"'`\s<>)\\$]+|\/(?:components|blocks|editor|themes)(?:#[a-z0-9-]+)?)["'`]/g)]
        .map((m) => m[1])
        .filter((u) => u.startsWith("/") || /^https:\/\/(editora-|github\.com\/ajaykr089)/.test(u) || u.startsWith(ownHost) || u.startsWith(DOCS_HOST))
    : [...text.matchAll(/\s(?:href|src)="([^"]+)"/g)]
        // Skip attributes inside HTML-escaped code examples (&lt;link href="..."&gt;): text, not links.
        .filter((m) => text.lastIndexOf("&lt;", m.index) <= text.lastIndexOf("<", m.index))
        .map((m) => m[1].replace(/&amp;/g, "&"));
  for (const raw of refs) {
    if (/^(mailto:|tel:|javascript:|data:|#$)/.test(raw)) continue;
    checked++;
    let url;
    try {
      url = new URL(raw, `${ownHost}${rel.replace(/index\.html$/, "")}`);
    } catch {
      problems.push(`${rel}: unparseable link ${raw}`);
      continue;
    }
    const href = url.href;
    if (url.origin === new URL(ownHost).origin) {
      // Internal link.
      if (redirects.has(url.pathname) || redirects.has(url.pathname.replace(/\/$/, ""))) continue;
      const target = fileFor(root, url.pathname);
      if (!target) {
        problems.push(`${rel}: missing page ${url.pathname}`);
        continue;
      }
      if (url.hash && target.endsWith(".html")) {
        const id = decodeURIComponent(url.hash.slice(1));
        if (id && !idsOf(target).has(id)) problems.push(`${rel}: ${url.pathname}${url.hash} has no element with that id`);
      }
    } else if (url.origin === new URL(DOCS_HOST).origin && which === "site") {
      // Into the docs: must exist in the docs' local build.
      if (/\.(json|txt|xml)$/.test(url.pathname)) {
        if (!fileFor(docsBuild, url.pathname)) problems.push(`${rel}: docs file missing ${url.pathname}`);
        continue;
      }
      if (!existsSync(docsBuild)) {
        problems.push("docs build missing: run npm run build in examples/editora-docs");
        break;
      }
      const target = fileFor(docsBuild, url.pathname);
      if (!target) problems.push(`${rel}: docs page missing ${url.pathname}`);
      else if (url.hash) {
        const id = decodeURIComponent(url.hash.slice(1));
        if (!idsOf(target).has(id)) problems.push(`${rel}: docs ${url.pathname}${url.hash} has no such heading`);
      }
    } else if (url.origin === new URL(SITE_HOST).origin && which === "docs") {
      // Into this site: must exist in its local build (what the next deploy publishes).
      const siteBuild = join(site, "dist/client");
      if (!fileFor(siteBuild, url.pathname) && !url.pathname.match(/^\/?$/)) problems.push(`${rel}: site page missing ${url.pathname}`);
    } else if (/^https?:/.test(href)) {
      if (!externals.has(href)) externals.set(href, rel);
    }
  }
}

if (external) {
  const list = [...externals.keys()].filter(
    (u) => !/^https:\/\/(www\.)?npmjs\.com\//.test(u) && !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(u),
  );
  const probe = (u) => {
    const m = u.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:blob|tree)\/([^/]+)\/([^#?]+)/);
    return m ? `https://api.github.com/repos/${m[1]}/${m[2]}/contents/${m[4]}?ref=${m[3]}` : u;
  };
  const results = new Map();
  let i = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (i < list.length) {
        const u = list[i++];
        try {
          const res = await fetch(probe(u), {
            redirect: "follow",
            signal: AbortSignal.timeout(15000),
            headers: {
              "user-agent": "editora-link-audit",
              // GitHub's API rate-limits anonymous requests; a token (GITHUB_TOKEN) lifts the limit.
              ...(process.env.GITHUB_TOKEN && u !== probe(u) ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
            },
          });
          results.set(u, res.status);
        } catch (e) {
          results.set(u, e.name);
        }
      }
    }),
  );
  for (const [u, status] of results) {
    // 403/429 from sites that refuse scripted requests are not proof of a broken link; list them apart.
    if (status === 200) continue;
    if (status === 403 || status === 429 || status === 999) console.log(`  unverified (${status}): ${u}`);
    else problems.push(`${externals.get(u)}: ${status} ${u}`);
  }
  console.log(`${list.length} external links fetched`);
}

console.log(`${which}: ${files.length} files, ${checked} links checked, ${externals.size} external`);
if (problems.length) {
  console.log(`\n${problems.length} problems:\n${[...new Set(problems)].sort().join("\n")}`);
  process.exitCode = 1;
} else console.log("no broken or missing links");
