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
  /https:\/\/(?:editora-ecosystem(?:-storybook)?\.netlify\.app|github\.com\/ajaykr089)[^"'`\s<>)\\]*/g;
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
    if (/^https:\/\/(editora-ecosystem|github\.com)/.test(item.href))
      urls.add(item.href);
  }
} finally {
  await vite.close();
}

let broken = 0;
for (const url of [...urls].sort()) {
  let status;
  try {
    status = (
      await fetch(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(10000),
      })
    ).status;
  } catch (error) {
    status = error.name;
  }
  const ok = status === 200;
  if (!ok) broken++;
  console.log(`${ok ? "ok " : "BAD"} ${status} ${url}`);
}
console.log(`\n${urls.size} links, ${broken} broken`);
process.exitCode = broken ? 1 : 0;
