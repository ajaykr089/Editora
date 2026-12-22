/* The MCP core's environment on Cloudflare.
 *
 * The copy index, the docs search index and the build's metadata are bundled into the Worker (dist/data, written by
 * scripts/build.mjs), so they are parsed once when an isolate starts, outside any request's CPU budget. The component
 * sources and docs pages are static assets, read through the ASSETS binding when a tool needs them and then kept in
 * memory for the life of the isolate. */
import copyIndex from "../dist/data/copy-index.json" with { type: "json" };
import docsIndex from "../dist/data/docs-index.json" with { type: "json" };
import meta from "../dist/data/meta.json" with { type: "json" };
import { createDocs, searchDocs } from "./docs.js";

// The free plan allows 50 subrequests per request; asset reads may count, so a call reads at most this many files.
export const MAX_FILES_PER_CALL = 40;

// Compile the search path now, at startup, instead of in the first search (about 20 ms the first time, 1-3 ms after).
searchDocs(docsIndex, "editor theme component", 3);

const files = new Map();

async function asset(env, path) {
  const response = await env.ASSETS.fetch(`https://assets.local/${path.split("/").map(encodeURIComponent).join("/")}`);
  if (response.status === 404) {
    await response.body?.cancel();
    return null;
  }
  if (!response.ok) throw new Error(`Could not read ${path} (HTTP ${response.status}).`);
  return response.text();
}

/** What scripts/build.mjs recorded: the CLI version the tools come from, the commit, the build time. */
export function getMeta() {
  return meta;
}

export function createEnv(env) {
  return {
    version: meta.version,
    mode: "remote",
    maxFilesPerCall: MAX_FILES_PER_CALL,
    onError: (error, tool) => console.error(JSON.stringify({ tool, error: String(error && error.stack ? error.stack : error).slice(0, 2000) })),
    getIndex: () => ({ index: copyIndex }),
    async readSources(index, wanted) {
      const out = {};
      await Promise.all(wanted.map(async (file) => {
        if (!Object.prototype.hasOwnProperty.call(index.files, file)) throw new Error(`${file} is not in the copy index.`);
        if (!files.has(file)) {
          const text = await asset(env, `sources/${file}`);
          if (text == null) throw new Error(`${file} is missing from this deployment.`);
          files.set(file, text);
        }
        out[file] = files.get(file);
      }));
      return out;
    },
    readDoc: (path) => asset(env, `docs/${path}`),
    docs: createDocs({ getDocsIndex: () => docsIndex, readPage: (path) => asset(env, `docs/${path}`), base: docsIndex.base }),
    // A docs page's URL as the docs site serves it (front-matter slugs and index pages included).
    docsUrl: (path) => (pageUrls.get(path) || `${docsIndex.base}/docs/${path.replace(/\.mdx?$/, "")}`),
  };
}

const pageUrls = new Map(docsIndex.pages.map((page) => [page.path, page.url]));

/** For tests: forget the files read so far. */
export function resetCache() {
  files.clear();
}
