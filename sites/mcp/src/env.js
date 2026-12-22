/* The MCP core's environment on Cloudflare: everything is read from the Worker's static assets (scripts/build.mjs).
 * Parsed indexes and read files stay in memory for the life of the isolate, so most calls read nothing at all. */
import { createDocs } from "./docs.js";

// The free plan allows 50 subrequests per request; asset reads may count, so a call reads at most this many files.
export const MAX_FILES_PER_CALL = 40;

const cache = { index: null, docsIndex: null, files: new Map() };

async function asset(env, path) {
  const response = await env.ASSETS.fetch(`https://assets.local/${path.split("/").map(encodeURIComponent).join("/")}`);
  if (response.status === 404) {
    await response.body?.cancel();
    return null;
  }
  if (!response.ok) throw new Error(`Could not read ${path} (HTTP ${response.status}).`);
  return response.text();
}

async function json(env, path) {
  const text = await asset(env, path);
  if (text == null) throw new Error(`${path} is missing from this deployment.`);
  return JSON.parse(text);
}

function once(key, load) {
  if (!cache[key]) cache[key] = load().catch((error) => {
    cache[key] = null;
    throw error;
  });
  return cache[key];
}

export function createEnv(env, version) {
  const getDocsIndex = () => once("docsIndex", () => json(env, "docs-index.json"));
  return {
    version,
    mode: "remote",
    maxFilesPerCall: MAX_FILES_PER_CALL,
    getIndex: () => once("index", async () => ({ index: await json(env, "copy-index.json") })),
    async readSources(index, files) {
      const out = {};
      await Promise.all(files.map(async (file) => {
        if (!index.files[file]) throw new Error(`${file} is not in the copy index.`);
        if (!cache.files.has(file)) {
          const text = await asset(env, `sources/${file}`);
          if (text == null) throw new Error(`${file} is missing from this deployment.`);
          cache.files.set(file, text);
        }
        out[file] = cache.files.get(file);
      }));
      return out;
    },
    readDoc: (path) => asset(env, `docs/${path}`),
    docs: createDocs({ getDocsIndex, readPage: (path) => asset(env, `docs/${path}`) }),
  };
}

/** For tests: forget everything read so far. */
export function resetCache() {
  cache.index = null;
  cache.docsIndex = null;
  cache.files.clear();
}
