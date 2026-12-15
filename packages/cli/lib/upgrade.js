/* `editora upgrade`: moves every @editora package a project depends on to its latest release, in one install, so
 * packages that are released together (core, plugins, react, themes...) never end up a release apart.
 *
 * It asks the npm registry for each package's `latest` tag, keeps the style of each range in package.json (^, ~ or an
 * exact version), and says which moves are breaking (a new major, or a new minor of a 0.x package).
 */
const https = require("https");
const { parseVersion, installed } = require("./doctor");

const DEFAULT_REGISTRY = "https://registry.npmjs.org/";

/** The registry npm would use for @editora packages: npm passes its config to the scripts it runs as npm_config_*. */
function registryUrl(env = process.env) {
  const url = env["npm_config_@editora:registry"] || env.npm_config_registry || DEFAULT_REGISTRY;
  return url.endsWith("/") ? url : `${url}/`;
}

function fetchJson(url, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { "User-Agent": "editora-cli", Accept: "application/vnd.npm.install-v1+json; q=1.0, application/json; q=0.8" } }, (response) => {
      if (response.statusCode && response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        response.resume();
        fetchJson(new URL(response.headers.location, url).toString(), timeoutMs).then(resolve, reject);
        return;
      }
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`HTTP ${response.statusCode} for ${url}`));
        return;
      }
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch (error) {
          reject(new Error(`Not JSON from ${url}: ${error.message}`));
        }
      });
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error(`Timed out fetching ${url}`)));
    request.on("error", reject);
  });
}

// Ranges the registry has nothing to say about: workspaces, local folders, git, tarballs, aliases.
const NOT_FROM_REGISTRY = /^(workspace:|file:|link:|portal:|npm:|git|github:|https?:|\.|\/)/;

function rangeStyle(range) {
  const text = String(range).trim();
  if (text.startsWith("~")) return "~";
  if (/^=?\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(text)) return "exact";
  return "^";
}

function isBreaking(from, to) {
  if (!from || !to) return false;
  if (to.major !== from.major) return true;
  return to.major === 0 && to.minor !== from.minor;
}

/**
 * Plans the upgrade. Returns { packages: [{ name, dev, range, installed, latest, spec, style, breaking, status }],
 * failed: [{ name, error }] }, status being "upgrade" or "current". `names` limits it to some packages.
 */
async function planUpgrade({ project, names = [], env = process.env, fetchJson: getJson = fetchJson }) {
  const json = project.json;
  const wanted = names.map((name) => (String(name).startsWith("@editora/") ? String(name) : `@editora/${name}`));
  const entries = [];
  for (const [field, dev] of [["dependencies", false], ["devDependencies", true]]) {
    for (const [name, range] of Object.entries(json[field] || {})) {
      if (!name.startsWith("@editora/") || NOT_FROM_REGISTRY.test(String(range))) continue;
      if (wanted.length > 0 && !wanted.includes(name)) continue;
      entries.push({ name, dev, range: String(range) });
    }
  }
  const unknown = wanted.filter((name) => !entries.some((entry) => entry.name === name));
  const registry = registryUrl(env);
  const failed = [];
  const packages = [];
  await Promise.all(
    entries.map(async (entry) => {
      let latest;
      try {
        const meta = await getJson(`${registry}${entry.name.replace("/", "%2f")}`);
        latest = meta && meta["dist-tags"] && meta["dist-tags"].latest;
        if (!latest) throw new Error("no latest tag");
      } catch (error) {
        failed.push({ name: entry.name, error: error.message });
        return;
      }
      const have = installed(entry.name, project.dir);
      const current = have ? have.version : (String(entry.range).match(/\d+\.\d+\.\d+/) || [null])[0];
      const style = rangeStyle(entry.range);
      const spec = style === "exact" ? latest : `${style}${latest}`;
      const status = entry.range === spec && (!have || have.version === latest) ? "current" : "upgrade";
      packages.push({ ...entry, installed: have ? have.version : null, latest, spec, style, status, breaking: status === "upgrade" && isBreaking(parseVersion(current), parseVersion(latest)) });
    })
  );
  packages.sort((a, b) => a.name.localeCompare(b.name));
  return { packages, failed, unknown };
}

module.exports = { planUpgrade, registryUrl, rangeStyle, fetchJson };
