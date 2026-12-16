// Checks every link from the built site to the docs, Storybook and GitHub (run after `npm run build`).
// npm's website refuses scripted requests (403), so npm links are listed but not fetched.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../dist/client", import.meta.url));
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(html|js)$/.test(name)) files.push(p);
  }
})(root);

const pattern =
  /https:\/\/(?:(?:docs|storybook)\.editorakit\.dev|github\.com\/ajaykr089)[^"'`\s<>)&\\]*/g;
const urls = new Set();
for (const file of files)
  for (const m of readFileSync(file, "utf8").matchAll(pattern))
    urls.add(m[0].replace(/[.,]$/, ""));

// Search entries and nav links are built at runtime, so read them from the source as well.
const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});
try {
  const { searchIndex } = await vite.ssrLoadModule("/src/data/search.ts");
  const { mainNav, footerColumns } =
    await vite.ssrLoadModule("/src/data/site.ts");
  for (const item of [
    ...searchIndex,
    ...mainNav,
    ...footerColumns.flatMap((c) => c.links),
  ]) {
    if (
      /^https:\/\/((?:docs|storybook)\.editorakit\.dev|github\.com)/.test(
        item.href,
      )
    )
      urls.add(item.href);
  }
} finally {
  await vite.close();
}

// Gallery links: guide and API pages. (Storybook ids come from Storybook's own index.json, and its
// ?path= URLs always answer 200, so fetching them would prove nothing.)
const gallery = JSON.parse(
  readFileSync(
    new URL("../src/data/components.generated.json", import.meta.url),
    "utf8",
  ),
);
for (const c of gallery.components) {
  for (const path of [c.docs, c.api])
    if (path)
      urls.add(
        `${process.env.DOCS_URL || "https://docs.editorakit.dev"}${path}`,
      );
}

// Where the old site's redirected URLs now point (written by scripts/legacy.mjs).
try {
  for (const line of readFileSync(join(root, "_redirects"), "utf8").split(
    "\n",
  )) {
    const to = line.trim().split(/\s+/)[1];
    if (to && /^https:\/\//.test(to)) urls.add(to);
  }
} catch {
  // No build yet: nothing to check.
}

const list = [...urls].sort();
const results = new Array(list.length);
let next = 0;
// GitHub's web pages throttle scripted requests with 503s; a file or folder link is checked through the
// contents API instead, which answers 200 when the path exists on that branch.
const probeUrl = (url) => {
  const m = url.match(
    /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:blob|tree)\/([^/]+)\/(.+)$/,
  );
  return m
    ? `https://api.github.com/repos/${m[1]}/${m[2]}/contents/${m[4]}?ref=${m[3]}`
    : url;
};
async function worker() {
  while (next < list.length) {
    const i = next++;
    try {
      results[i] = (
        await fetch(probeUrl(list[i]), {
          redirect: "follow",
          signal: AbortSignal.timeout(15000),
        })
      ).status;
    } catch (error) {
      results[i] = error.name;
    }
  }
}
// Eight at a time: quick, and gentle on the docs host.
await Promise.all(Array.from({ length: 8 }, worker));
// GitHub answers bursts with 429 or 503: ask those again one at a time, slowly.
for (let i = 0; i < list.length; i++) {
  if (results[i] !== 429 && results[i] !== 503) continue;
  await new Promise((r) => setTimeout(r, 1500));
  try {
    results[i] = (
      await fetch(list[i], {
        redirect: "follow",
        signal: AbortSignal.timeout(15000),
      })
    ).status;
  } catch (error) {
    results[i] = error.name;
  }
}

let broken = 0;
list.forEach((url, i) => {
  const ok = results[i] === 200;
  if (!ok) broken++;
  console.log(`${ok ? "ok " : "BAD"} ${results[i]} ${url}`);
});
console.log(`\n${urls.size} links, ${broken} broken`);
process.exitCode = broken ? 1 : 0;
