// Renders every route to static HTML after `vite build`, so each page arrives complete for search
// engines and first paint, then hydrates. Output: dist/client/<route>/index.html and dist/client/404.html.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";

const root = fileURLToPath(new URL("..", import.meta.url));
const client = join(root, "dist/client");
// Same default and setting as vite.config.ts.
const SITE_URL = (
  process.env.SITE_URL || "https://editorakit.dev"
).replace(/\/+$/, "");
const DOCS_URL = (
  process.env.DOCS_URL || "https://docs.editorakit.dev"
).replace(/\/+$/, "");

const template = readFileSync(join(client, "index.html"), "utf8");
const manifest = JSON.parse(
  readFileSync(join(client, ".vite/manifest.json"), "utf8"),
);
const {
  render,
  routes,
  notFound,
  playgroundCounts,
  faqs,
  markdownFaqs,
  reactNativeFaqs,
  exampleApp,
  guides,
  componentsData,
} = await import(pathToFileURL(join(root, "dist/server/entry-server.js")).href);

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const json = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

async function readMeta() {
  const require = createRequire(join(root, "package.json"));
  let version = "";
  try {
    version = require("@editora/core/package.json").version;
  } catch {
    // The site does not depend on the editor yet (phase 1).
  }
  let stars = null;
  if (!process.env.SITE_OFFLINE) {
    try {
      const headers = {
        accept: "application/vnd.github+json",
        "user-agent": "editora-site-build",
      };
      if (process.env.GITHUB_TOKEN)
        headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
      const res = await fetch(
        "https://api.github.com/repos/ajaykr089/Editora",
        { headers, signal: AbortSignal.timeout(5000) },
      );
      if (res.ok) stars = (await res.json()).stargazers_count ?? null;
    } catch {
      // Offline or rate limited: the header shows the GitHub link without a count.
    }
  }
  const counts = await playgroundCounts();
  const presets = Object.fromEntries(
    Object.entries(counts).map(([id, count]) => [
      id,
      {
        count,
        kb: measureKb(
          `src/editor-page/presets/${id[0].toUpperCase()}${id.slice(1)}.tsx`,
          ["src/pages/Editor.tsx"],
        ),
      },
    ]),
  );
  return { version, stars, editorKb, presets };
}

// A page's manifest key. Vite usually keys a chunk by its source path, but a chunk that shares code
// with another lazy chunk can come out keyed by file name ("_Home-xxxx.js") with no source path.
function pageKey(source) {
  if (manifest[source]) return source;
  const bySrc = Object.keys(manifest).find((k) => manifest[k].src === source);
  if (bySrc) return bySrc;
  const base = source
    .split("/")
    .pop()
    .replace(/\.tsx?$/, "");
  const byName = Object.keys(manifest).filter(
    (k) =>
      manifest[k].isDynamicEntry &&
      manifest[k].file.startsWith(`assets/${base}-`),
  );
  if (byName.length === 1) return byName[0];
  throw new Error(
    `Pre-render: no single chunk found for ${source} in the Vite manifest`,
  );
}

// Collect a chunk's own JS and CSS plus everything it imports statically.
function chunkAssets(key, seen = new Set(), out = { js: [], css: [] }) {
  const chunk = manifest[key];
  if (!chunk || seen.has(key)) return out;
  seen.add(key);
  out.js.push(chunk.file);
  for (const css of chunk.css ?? []) out.css.push(css);
  for (const imp of chunk.imports ?? []) chunkAssets(imp, seen, out);
  return out;
}

const entryKey = Object.keys(manifest).find((k) => manifest[k].isEntry);
const entryAssets = chunkAssets(entryKey);
const entryFiles = new Set([...entryAssets.js, ...entryAssets.css]);

// The hero editor's own cost: its chunk and everything it imports that the page does not already
// load (React and the shell are not counted), gzipped the way a server sends them.
function measureKb(key, alreadyLoaded = []) {
  key = pageKey(key);
  const skip = new Set(entryFiles);
  for (const page of alreadyLoaded) {
    const a = chunkAssets(pageKey(page));
    [...a.js, ...a.css].forEach((f) => skip.add(f));
  }
  const { js, css } = chunkAssets(key);
  const files = [...new Set([...js, ...css])].filter((f) => !skip.has(f));
  const bytes = files.reduce(
    (sum, f) => sum + gzipSync(readFileSync(join(client, f))).length,
    0,
  );
  return Math.round(bytes / 102.4) / 10;
}
// The home page chunk is already on the page when the editor loads, so it is not counted either.
const editorKb = measureKb("src/home/LiveEditor.tsx", ["src/pages/Home.tsx"]);

const description = routes.find((r) => r.path === "/").description;
const GITHUB = "https://github.com/ajaykr089/Editora";
// Pages live at <route>/index.html and Netlify redirects /editor to /editor/, so the public address
// ends in a slash: canonicals, og:url, JSON-LD and the sitemap must not name a redirect.
const abs = (path) => (path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}/`);

const faqPage = (list) => ({
  "@type": "FAQPage",
  mainEntity: list.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
});

// Structured data per page (schema.org JSON-LD), built from the same data the pages render.
function structuredDataFor(route, meta) {
  const url = abs(route.path);
  const website = {
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: "Editora",
    url: `${SITE_URL}/`,
    description,
    inLanguage: "en",
    publisher: { "@id": `${SITE_URL}/#org` },
  };
  const org = {
    "@type": "Organization",
    "@id": `${SITE_URL}/#org`,
    name: "Editora",
    url: `${SITE_URL}/`,
    logo: `${SITE_URL}/favicon-180.png`,
    sameAs: [GITHUB, "https://www.npmjs.com/org/editora", DOCS_URL],
  };
  if (route.path === "/") {
    const app = {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#software`,
      name: "Editora",
      alternateName: ["Editora rich text editor", "Editora UI"],
      url: `${SITE_URL}/`,
      description,
      image: `${SITE_URL}/og-image.png`,
      applicationCategory: "DeveloperApplication",
      applicationSubCategory:
        "Rich text editor (WYSIWYG) and React UI component library",
      operatingSystem: "Any (browser, Node.js)",
      ...(meta.version ? { softwareVersion: meta.version } : {}),
      license: "https://opensource.org/licenses/MIT",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      downloadUrl: "https://www.npmjs.com/package/@editora/core",
      softwareHelp: { "@type": "CreativeWork", url: `${DOCS_URL}/docs/intro` },
      author: { "@id": `${SITE_URL}/#org` },
      sameAs: [GITHUB, "https://www.npmjs.com/package/@editora/core", DOCS_URL],
    };
    const code = {
      "@type": "SoftwareSourceCode",
      name: "Editora",
      codeRepository: GITHUB,
      programmingLanguage: ["TypeScript", "JavaScript"],
      runtimePlatform: ["Browser", "Node.js"],
      license: "https://opensource.org/licenses/MIT",
      targetProduct: { "@id": `${SITE_URL}/#software` },
    };
    const faq = faqPage(faqs(meta.editorKb));
    return {
      "@context": "https://schema.org",
      "@graph": [website, org, app, code, faq],
    };
  }
  const name = route.title.replace(/ \| Editora$/, "");
  const guide = guides.find((g) => g.slug === route.guide);
  const parent = routes.find((r) => r.path === dirname(route.path) && r.path !== "/");
  const page = {
    "@type":
      ["/components", "/blocks", "/guides"].includes(route.path)
        ? "CollectionPage"
        : route.path === "/about"
          ? "AboutPage"
          : "WebPage",
    "@id": `${url}#page`,
    url,
    name,
    description: route.description,
    isPartOf: { "@id": `${SITE_URL}/#website` },
    inLanguage: "en",
    breadcrumb: {
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Editora",
          item: `${SITE_URL}/`,
        },
        // A page below another one, such as /react-native/example-app, names that one too.
        ...(parent
          ? [
              {
                "@type": "ListItem",
                position: 2,
                name: parent.title.replace(/ \| Editora$/, ""),
                item: abs(parent.path),
              },
            ]
          : []),
        { "@type": "ListItem", position: parent ? 3 : 2, name, item: url },
      ],
    },
  };
  if (route.path === "/components") {
    page.mainEntity = {
      "@type": "ItemList",
      numberOfItems: componentsData.count,
      itemListElement: componentsData.components.map((c, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: c.name,
        url: c.docs ? `${DOCS_URL}${c.docs}` : `${url}#c-${c.slug}`,
      })),
    };
  }
  const graph = [website, page];
  if (route.path === "/markdown") {
    graph.push(
      {
        "@type": "WebApplication",
        "@id": `${url}#app`,
        name: "Editora WYSIWYG Markdown editor",
        url,
        description: route.description,
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Any (browser)",
        browserRequirements: "Requires JavaScript",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        featureList: [
          "WYSIWYG and Markdown source editing",
          "Live preview",
          "Tables, task lists, footnotes and LaTeX math",
          "Export to .md, HTML and PDF",
        ],
      },
      faqPage(markdownFaqs),
    );
  }
  if (guide)
    graph.push({
      "@type": "TechArticle",
      "@id": `${url}#article`,
      headline: guide.title,
      description: guide.description,
      datePublished: guide.published,
      dateModified: guide.updated,
      inLanguage: "en",
      image: `${SITE_URL}/og-image.png`,
      mainEntityOfPage: { "@id": `${url}#page` },
      author: {
        "@type": "Person",
        name: "ajaykr089",
        url: "https://github.com/ajaykr089",
      },
      publisher: { "@type": "Organization", name: "Editora", url: `${SITE_URL}/` },
    });
  if (route.path === "/react-native") graph.push(faqPage(reactNativeFaqs));
  if (route.path === "/react-native/example-app")
    graph.push({
      "@type": "MobileApplication",
      "@id": `${url}#app`,
      name: "Sitebook",
      url,
      description: route.description,
      applicationCategory: "DeveloperApplication",
      operatingSystem: exampleApp.androidApp.needs,
      softwareVersion: exampleApp.androidApp.version,
      downloadUrl: exampleApp.androidApp.url,
      image: `${SITE_URL}/react-native/example/today.webp`,
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    });
  return { "@context": "https://schema.org", "@graph": graph };
}

function head(route, isNotFound) {
  const url = abs(route.path);
  const page = chunkAssets(pageKey(route.source));
  const lines = [
    `<title>${esc(route.title)}</title>`,
    `<meta name="description" content="${esc(route.description)}">`,
    isNotFound
      ? '<meta name="robots" content="noindex">'
      : `<link rel="canonical" href="${url}">`,
    isNotFound
      ? ""
      : '<meta name="robots" content="index, follow, max-image-preview:large">',
    '<meta property="og:site_name" content="Editora">',
    `<meta property="og:type" content="${route.guide ? "article" : "website"}">`,
    `<meta property="og:title" content="${esc(route.title)}">`,
    `<meta property="og:description" content="${esc(route.description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${SITE_URL}/og-image.png">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="Editora rich text editor">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(route.title)}">`,
    `<meta name="twitter:description" content="${esc(route.description)}">`,
    `<meta name="twitter:image" content="${SITE_URL}/og-image.png">`,
    // The site starts dark whatever the system setting, so the browser chrome matches it.
    '<meta name="theme-color" content="#0e1015">',
    // Page chunk and its imports, so the browser fetches them alongside the entry, not after it.
    ...page.js
      .filter((f) => !entryFiles.has(f))
      .map((f) => `<link rel="modulepreload" href="/${f}" fetchpriority="low">`),
    ...page.css
      .filter((f) => !entryFiles.has(f))
      .map((f) => `<link rel="stylesheet" href="/${f}">`),
  ];
  if (route.path === "/") {
    // Search engine ownership checks. The built-in tokens belong to the old editora-free.netlify.app
    // address. On any other domain set GOOGLE_SITE_VERIFICATION and BING_SITE_VERIFICATION, or verify
    // the domain through DNS, as editorakit.dev is.
    const onDefault = SITE_URL === "https://editora-free.netlify.app";
    const google =
      process.env.GOOGLE_SITE_VERIFICATION ||
      (onDefault ? "V_8PYagNIPKGlhnz6pYADRrmThuaZ-MpVU3MxMk9_Gw" : "");
    const bing =
      process.env.BING_SITE_VERIFICATION ||
      (onDefault ? "9DE9CBB2C195ED321B95D19218575BD8" : "");
    if (google)
      lines.push(
        `<meta name="google-site-verification" content="${esc(google)}">`,
      );
    if (bing) lines.push(`<meta name="msvalidate.01" content="${esc(bing)}">`);
  }
  if (!isNotFound) {
    // A Markdown version of the page for AI agents (written by scripts/ai-files.mjs).
    lines.push(
      `<link rel="alternate" type="text/markdown" href="/${route.path === "/" ? "index" : route.path.slice(1)}.md">`,
    );
    lines.push(
      `<script type="application/ld+json">${json(structuredDataFor(route, meta))}</script>`,
    );
  }
  return lines.filter(Boolean).join("\n    ");
}

const meta = await readMeta();
const metaScript = `<script type="application/json" id="site-meta">${json(meta)}</script>`;

// The pre-rendered HTML is complete, so let the browser paint it before the app script runs: the
// script still downloads straight away (modulepreload), but it starts after the first frame. On a slow
// phone this moved first paint about 0.5 s earlier on the components page; links and content work
// before it runs, only the search button and theme toggle wait one frame.
function deferEntry(html) {
  const tag = /<script type="module" crossorigin src="([^"]+)"><\/script>/;
  const m = tag.exec(html);
  if (!m)
    throw new Error(
      "Pre-render: the entry script tag was not found in index.html",
    );
  const src = m[1];
  return html
    .replace(tag, "")
    .replace(
      "</head>",
      `  <link rel="modulepreload" crossorigin href="${src}" fetchpriority="low">\n  </head>`,
    )
    .replace(
      "</body>",
      `  <script>requestAnimationFrame(function(){setTimeout(function(){var s=document.createElement("script");s.type="module";s.crossOrigin="";s.src=${JSON.stringify(src)};document.body.appendChild(s)},0)})</script>\n  </body>`,
    );
}

async function write(route, outFile, isNotFound = false) {
  const { html } = await render(route.path, meta);
  const page = deferEntry(template)
    .replace("<!--app-head-->", () => head(route, isNotFound))
    // As a function: in a text, "$&" and the like would be replaced once more.
    .replace("<!--app-html-->", () => html)
    .replace("</body>", () => `  ${metaScript}\n  </body>`);
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, page);
  console.log(
    `  ${route.path.padEnd(14)} -> ${outFile.slice(client.length + 1)}`,
  );
}

// The components page title names the component count; fail the build if the data has moved on.
const componentCount = JSON.parse(
  readFileSync(join(root, "src/data/components.generated.json"), "utf8"),
).count;
const componentsRoute = routes.find((r) => r.path === "/components");
if (
  !componentsRoute.title.includes(String(componentCount)) ||
  !componentsRoute.description.includes(String(componentCount))
) {
  throw new Error(
    `Pre-render: /components title and description must say ${componentCount} components (src/routes.ts)`,
  );
}

console.log(
  `Pre-rendering (core ${meta.version || "n/a"}, stars ${meta.stars ?? "n/a"})`,
);
for (const route of routes) {
  await write(
    route,
    route.path === "/"
      ? join(client, "index.html")
      : join(client, route.path.slice(1), "index.html"),
  );
}
await write(notFound, join(client, "404.html"), true);

const today = new Date().toISOString().slice(0, 10);
writeFileSync(
  join(client, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes
    .map(
      (r) =>
        // A guide changes when its text does; the other pages are measured and built again each time.
        `  <url><loc>${abs(r.path)}</loc><lastmod>${guides.find((g) => g.slug === r.guide)?.updated ?? today}</lastmod></url>`,
    )
    .join("\n")}\n</urlset>\n`,
);
writeFileSync(
  join(client, "robots.txt"),
  `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`,
);

// The manifest is a build artefact, not something to publish.
if (existsSync(join(client, ".vite")))
  rmSync(join(client, ".vite"), { recursive: true });
console.log("Done.");
