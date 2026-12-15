#!/usr/bin/env node
/**
 * Tell IndexNow search engines (Bing, Yandex, Seznam, Naver; Bing also feeds
 * Copilot and ChatGPT search) which pages of the Editora sites are new or changed.
 *
 *   node scripts/indexnow.mjs                      # every URL in both sitemaps
 *   node scripts/indexnow.mjs --dry-run            # list what would be sent
 *   node scripts/indexnow.mjs https://editora-ecosystem.netlify.app/docs/compare/tinymce-vs-tiptap ...
 *
 * Run it after a production deploy. The key file (<key>.txt) is served from the
 * root of each site: examples/editora-docs/static and sites/web/public. Before
 * submitting, the script checks that the key file is live on each host and that
 * every listed URL answers 200, so it never reports pages that are not deployed.
 */

const KEY = "c86f8c8f7b314078e1dd2ba45a237a3a";
const ENDPOINT = "https://api.indexnow.org/indexnow";
const SITES = [
  "https://editora-ecosystem.netlify.app",
  "https://editora-free.netlify.app",
];
const BATCH = 10_000;

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const explicit = args.filter((a) => /^https?:\/\//.test(a));

async function text(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.text();
}

/** All <loc> URLs of a sitemap, following sitemap indexes. */
async function sitemapUrls(url) {
  const xml = await text(url);
  const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(
    (m) => m[1],
  );
  if (/<sitemapindex[\s>]/.test(xml))
    return (await Promise.all(locs.map(sitemapUrls))).flat();
  return locs;
}

async function status(url) {
  try {
    return (await fetch(url, { method: "HEAD", redirect: "manual" })).status;
  } catch {
    return 0;
  }
}

async function main() {
  const byHost = new Map();
  if (explicit.length) {
    for (const url of explicit) {
      const { origin } = new URL(url);
      byHost.set(origin, [...(byHost.get(origin) ?? []), url]);
    }
  } else {
    for (const site of SITES)
      byHost.set(site, await sitemapUrls(`${site}/sitemap.xml`));
  }

  let failed = false;
  for (const [origin, urls] of byHost) {
    const keyLocation = `${origin}/${KEY}.txt`;
    const keyBody = (await text(keyLocation).catch(() => "")).trim();
    if (keyBody !== KEY) {
      console.error(
        `${origin}: key file ${keyLocation} is not live yet; deploy first. Skipped.`,
      );
      failed = true;
      continue;
    }

    const live = [];
    for (const url of urls) {
      const code = await status(url);
      if (code === 200) live.push(url);
      else console.warn(`  skip ${url} (${code})`);
    }

    console.log(`${origin}: ${live.length} of ${urls.length} URLs are live`);
    if (dryRun || !live.length) continue;

    for (let i = 0; i < live.length; i += BATCH) {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          host: new URL(origin).host,
          key: KEY,
          keyLocation,
          urlList: live.slice(i, i + BATCH),
        }),
      });
      // 200 and 202 both mean accepted; 202 means the key is still being checked.
      console.log(
        `  IndexNow answered ${res.status} for ${Math.min(BATCH, live.length - i)} URLs`,
      );
      if (res.status !== 200 && res.status !== 202) failed = true;
    }
  }
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
