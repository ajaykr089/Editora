// Keeps the old editora-free URLs working after the redesign (run after the pre-render):
// - the standalone demo pages from examples/web (theme comparison, web component labs, vanilla HTML
//   examples, test pages) are copied as they are, with their assets, at their old paths;
// - the old docs/*.html and plugins/*.html pages, which the docs site now covers, get 301 redirects;
// - the old robots.txt rules that keep test pages out of search are kept.
import {
  cpSync,
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const site = fileURLToPath(new URL("..", import.meta.url));
const legacy = join(site, "../../examples/web");
const out = join(site, "dist/client");
const DOCS = `${(process.env.DOCS_URL || "https://docs.editorakit.dev").replace(/\/+$/, "")}/docs`;
const SITE_URL = (process.env.SITE_URL || "https://editorakit.dev").replace(
  /\/+$/,
  "",
);

// The old robots.txt hid internal test and debug pages from search: they were developer tools, not
// demos, and several loaded builds that only exist on a developer's machine. They are not published any
// more; their URLs redirect to the editor playground. Two more pages only ever ran in local development.
const oldRobots = readFileSync(join(legacy, "robots.txt"), "utf8");
const testPages = [...oldRobots.matchAll(/^Disallow: \/(.+\.html)$/gm)].map(
  (m) => m[1],
);
const devOnly = {
  "basic-example.html": "/editor/",
  "vanilla-html-local.html": "/vanilla-html-cdn",
};
const retired = new Map([
  ...testPages.map((p) => [p, "/editor/"]),
  ...Object.entries(devOnly),
]);

// Demo pages, copied unchanged apart from their address. index.html is replaced by the new home page.
// They are served without .html (Cloudflare drops it), so their old .html addresses get a permanent
// redirect below, and the pages link to each other by the new addresses.
// They are served without .html (Cloudflare drops it), so old .html addresses get a permanent redirect
// below, and the pages link to each other by the new addresses.
const pages = readdirSync(legacy).filter(
  (f) => f.endsWith(".html") && f !== "index.html" && !retired.has(f),
);
const bare = (page) => `/${page.replace(/\.html$/, "")}`;
// A demo page that is indexed names its own address as the canonical one, so search engines do not have to guess
// between it and copies of the address with a query string. A canonical in the source page is replaced.
//
// Most of them are an editor with a line or two of text, made to try one feature. They keep working for the links
// that point to them, but a search result should lead to the playground or the docs instead, so they ask not to be
// indexed. (robots.txt must go on allowing them, or crawlers would never see that.) The toast page stays: it
// explains what it shows, and the package's README links to it.
const indexed = new Set(["toast-demo.html"]);
const withCanonical = (html, page) => {
  const url = `${SITE_URL}${bare(page)}`;
  const cleaned = html
    .replace(/[ \t]*<link\b[^>]*\brel=["']?canonical\b[^>]*>\n?/gi, "")
    .replace(/(<meta property="og:url" content=")[^"]*(")/g, `$1${url}$2`);
  // Two pages leave out the closing head tag, which HTML allows: their head ends where the body starts.
  const headEnd = cleaned.search(/<\/head>|<body\b/i);
  if (headEnd === -1)
    throw new Error(`legacy page ${page} has no place for its canonical tag`);
  const before = cleaned.slice(0, headEnd);
  const after = cleaned.slice(headEnd);
  if (indexed.has(page))
    return `${before}  <link rel="canonical" href="${url}">\n${after}`;
  // Some pages carry an "index, follow" tag from the old site: one page must not say both.
  const head = before.replace(/[ \t]*<meta\b[^>]*\bname=["']?robots\b[^>]*>\n?/gi, "");
  return `${head}  <meta name="robots" content="noindex, follow">\n${after}`;
};
for (const page of pages) {
  if (existsSync(join(out, page)))
    throw new Error(`legacy page ${page} would overwrite a new page`);
  // Some of their links and social tags name the old address; point them at this site's address instead.
  const html = readFileSync(join(legacy, page), "utf8")
    .replaceAll("https://editora-free.netlify.app", SITE_URL)
    .replace(/href="([a-z0-9-]+\.html)"/g, (link, target) =>
      target === "index.html"
        ? `href="/"`
        : pages.includes(target)
          ? `href="${bare(target)}"`
          : link,
    );
  writeFileSync(join(out, page), withCanonical(html, page));
}
// Their stylesheets, scripts and images live in assets/{css,js,img}, next to Vite's hashed files.
for (const dir of ["css", "js", "img"]) {
  cpSync(join(legacy, "assets", dir), join(out, "assets", dir), {
    recursive: true,
  });
}

// The old in-site docs, now on the docs site.
const docs = {
  about: "getting-started/about",
  api: "reference/api",
  "custom-plugins": "guide/custom-plugins",
  "enterprise-plugins": "packages/plugins",
  examples: "examples/live-examples",
  features: "guide/features",
  icons: "icons",
  installation: "getting-started/installation",
  "keyboard-shortcuts": "guide/keyboard-shortcuts",
  "react-icons": "react-icons",
  "ui-core": "ui-core",
  "ui-react": "ui-react",
};
const plugins = readdirSync(join(legacy, "plugins"))
  .filter((f) => f.endsWith(".html") && f !== "index.html")
  .map((f) => f.replace(/\.html$/, ""));

const rules = [];
const both = (from, to) => {
  rules.push(`${from}  ${to}  301`, `${from}.html  ${to}  301`);
};
for (const [old, page] of Object.entries(docs))
  both(`/docs/${old}`, `${DOCS}/${page}`);
both("/plugins/index", `${DOCS}/packages/plugins`);
rules.push(
  `/plugins  ${DOCS}/packages/plugins  301`,
  `/plugins/  ${DOCS}/packages/plugins  301`,
);
for (const p of plugins) both(`/plugins/${p}`, `${DOCS}/plugins/${p}`);
rules.push(`/index.html  /  301`);
for (const [page, to] of retired) rules.push(`/${page}  ${to}  301`);
for (const page of pages) rules.push(`/${page}  ${bare(page)}  301`);
writeFileSync(
  join(out, "_redirects"),
  `# Generated by scripts/legacy.mjs: the old site's docs and plugin pages, now on the docs site.\n${rules.join("\n")}\n`,
);

// robots.txt: everyone welcome, the sitemap, and the AI files.
writeFileSync(
  join(out, "robots.txt"),
  [
    "# Search engines and AI crawlers are all welcome. The main ones are named so the intent is explicit;",
    "# they share these rules with everyone else.",
    "User-agent: *",
    ...[
      "Googlebot",
      "Applebot",
      "GPTBot",
      "OAI-SearchBot",
      "ChatGPT-User",
      "ClaudeBot",
      "Claude-SearchBot",
      "Claude-User",
      "PerplexityBot",
      "Perplexity-User",
      "Google-Extended",
      "Applebot-Extended",
      "Bingbot",
      "CCBot",
    ].map((a) => `User-agent: ${a}`),
    "Allow: /",
    "",
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    "",
    "# For AI assistants: a map of the project, and the same in full",
    `# ${SITE_URL}/llms.txt`,
    `# ${SITE_URL}/llms-full.txt`,
    "",
  ].join("\n"),
);

console.log(
  `legacy: ${pages.length} demo pages copied, ${rules.length} redirects (${retired.size} retired test and dev pages)`,
);
