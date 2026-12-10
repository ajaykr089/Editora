// Serves dist/client the way Netlify does, to check the built site locally:
// /components/ -> components/index.html (/components redirects there, as on Netlify), /x -> x.html, anything else -> 404.html with status 404.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../dist/client", import.meta.url));
const portArg = process.argv.indexOf("--port");
const port = portArg > -1 ? Number(process.argv[portArg + 1]) : 4173;
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".json": "application/json",
  ".xml": "application/xml",
  ".txt": "text/plain",
};

let redirects = null;
async function loadRedirects() {
  if (redirects) return redirects;
  redirects = new Map();
  try {
    for (const line of (await readFile(join(root, "_redirects"), "utf8")).split(
      "\n",
    )) {
      const [from, to, status] = line.trim().split(/\s+/);
      if (from && to && !from.startsWith("#"))
        redirects.set(from, { to, status: Number(status) || 301 });
    }
  } catch {}
  return redirects;
}

async function isFile(p) {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  // Netlify-style _redirects (exact paths only, which is all the build writes).
  const target =
    (await loadRedirects()).get(url.pathname.replace(/\/$/, "") || "/") ??
    (await loadRedirects()).get(url.pathname);
  if (target) {
    res.writeHead(target.status, { location: target.to });
    res.end();
    return;
  }
  const rel = normalize(decodeURIComponent(url.pathname)).replace(
    /^(\.\.[/\\])+/,
    "",
  );
  // Netlify answers /editor with a 301 to /editor/ when editor/index.html exists, so do the same:
  // a link or canonical without the slash then shows up as a redirect in local checks too.
  if (
    !url.pathname.endsWith("/") &&
    (await isFile(join(root, rel, "index.html")))
  ) {
    res.writeHead(301, { location: `${url.pathname}/${url.search}` });
    res.end();
    return;
  }
  const candidates = [
    join(root, rel),
    join(root, rel, "index.html"),
    join(root, `${rel.replace(/\/$/, "")}.html`),
  ];
  for (const file of candidates) {
    if (file.startsWith(root) && (await isFile(file))) {
      res.writeHead(200, {
        "content-type": types[extname(file)] ?? "application/octet-stream",
      });
      res.end(await readFile(file));
      return;
    }
  }
  res.writeHead(404, { "content-type": types[".html"] });
  res.end(await readFile(join(root, "404.html")));
}).listen(port, () =>
  console.log(`Serving dist/client at http://localhost:${port}`),
);
