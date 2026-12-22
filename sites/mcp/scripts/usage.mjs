#!/usr/bin/env node
/*
 * Prints the hosted server's usage from Workers Analytics Engine: calls per tool, outcomes, and the docs searches
 * that found nothing.
 *
 *   CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... node scripts/usage.mjs [days]
 *
 * The token needs the "Account Analytics: Read" permission. Days defaults to 7 (Analytics Engine keeps 3 months).
 */

const DATASET = "editorakit_mcp";
const days = Math.max(1, Math.min(90, Math.floor(Number(process.argv[2] ?? 7)) || 7));
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!account || !token) {
  console.error("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (with Account Analytics: Read).");
  process.exit(1);
}

const since = `timestamp > NOW() - INTERVAL '${days}' DAY`;
// _sample_interval undoes Analytics Engine's sampling, so the sums are real counts.
const queries = {
  "Calls per tool": `SELECT blob2 AS tool, SUM(_sample_interval) AS calls,
      round(SUM(_sample_interval * double1) / SUM(_sample_interval)) AS avg_ms
    FROM ${DATASET} WHERE ${since} AND blob1 = 'tools/call'
    GROUP BY tool ORDER BY calls DESC`,
  "Requests per method": `SELECT blob1 AS method, SUM(_sample_interval) AS requests
    FROM ${DATASET} WHERE ${since} AND blob1 != ''
    GROUP BY method ORDER BY requests DESC`,
  "Outcomes": `SELECT blob3 AS outcome, SUM(_sample_interval) AS requests
    FROM ${DATASET} WHERE ${since}
    GROUP BY outcome ORDER BY requests DESC`,
  "Docs searches that found nothing": `SELECT blob4 AS words, SUM(_sample_interval) AS times
    FROM ${DATASET} WHERE ${since} AND blob4 != ''
    GROUP BY words ORDER BY times DESC LIMIT 50`,
};

async function sql(query) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: query,
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${body.slice(0, 500)}`);
  return JSON.parse(body).data;
}

console.log(`Usage of mcp.editorakit.dev, last ${days} day${days === 1 ? "" : "s"}`);
for (const [title, query] of Object.entries(queries)) {
  console.log(`\n${title}`);
  try {
    const rows = await sql(query);
    if (!rows.length) console.log("  (none)");
    else console.table(rows);
  } catch (error) {
    console.log(`  failed: ${error.message}`);
    if (/dataset|not found|unknown table/i.test(error.message)) console.log("  The dataset appears after the first request to the deployed server.");
  }
}
