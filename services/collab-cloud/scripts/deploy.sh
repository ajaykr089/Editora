#!/usr/bin/env bash
# Deploys the hosted sync service to your Cloudflare account.
# First run: creates the PROJECTS KV namespace and writes its ids into wrangler.toml, then asks for ADMIN_TOKEN.
# Later runs: deploys the current code.
set -euo pipefail
cd "$(dirname "$0")/.."
WRANGLER="npx -y wrangler@4"

if grep -q 'REPLACE_WITH_PROJECTS_KV_ID' wrangler.toml; then
  echo "Creating the PROJECTS KV namespace..."
  id=$($WRANGLER kv namespace create PROJECTS 2>&1 | grep -oE '"?id"? *[:=] *"[0-9a-f]{32}"' | grep -oE '[0-9a-f]{32}' | head -n 1)
  preview=$($WRANGLER kv namespace create PROJECTS --preview 2>&1 | grep -oE '"?(preview_)?id"? *[:=] *"[0-9a-f]{32}"' | grep -oE '[0-9a-f]{32}' | head -n 1)
  if [ -z "$id" ] || [ -z "$preview" ]; then
    echo "Could not read the new namespace ids. Create them with 'npx wrangler kv namespace create PROJECTS' (and --preview) and put them in wrangler.toml." >&2
    exit 1
  fi
  sed -i.bak -e "s/REPLACE_WITH_PROJECTS_KV_ID/$id/" -e "s/REPLACE_WITH_PROJECTS_KV_PREVIEW_ID/$preview/" wrangler.toml && rm wrangler.toml.bak
  echo "Set ADMIN_TOKEN (32+ characters; 'openssl rand -hex 32' makes one). Keep it: the admin API needs it."
  $WRANGLER secret put ADMIN_TOKEN
fi

$WRANGLER deploy
