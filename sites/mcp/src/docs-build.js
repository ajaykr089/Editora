/* The search index of the docs, built from the Markdown pages (scripts/build.mjs; the tests build it too). */
import { cleanMarkdown, frontMatter, terms } from "./text.js";

export const DOCS_BASE = "https://docs.editorakit.dev";
const TERMS_PER_PAGE = 150;

/** The page's address on the docs site (Docusaurus rules: slug, index/README, no trailing slash). */
export function docsUrlPath(file, slug) {
  if (slug && slug.startsWith("/")) return `/docs${slug.replace(/\/+$/, "")}`;
  let rel = file.replace(/\.mdx?$/, "");
  if (slug) rel = `${rel.replace(/[^/]*$/, "")}${slug}`;
  rel = rel.replace(/(^|\/)(index|README)$/i, "");
  return rel ? `/docs/${rel}` : "/docs";
}

function excerptOf(description, markdown) {
  if (description) return description;
  const paragraph = markdown
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .find((block) => block && !/^(#|```|~~~|\||<|import |:::|!\[)/.test(block));
  const plain = (paragraph || "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*_>]/g, "").replace(/\s+/g, " ").trim();
  return plain.length > 240 ? `${plain.slice(0, 237).replace(/\s+\S*$/, "")}…` : plain;
}

/**
 * @param {{ path: string, text: string }[]} pages  Markdown files, paths relative to the docs folder
 * @returns {{ schema: 1, commit: string | null, base: string, pages: { path: string, url: string, title: string, excerpt: string }[], terms: Record<string, string> }}
 *   terms maps a term to "page:score page:score …", best first
 */
export function buildDocsIndex(pages, { commit = null } = {}) {
  const entries = [];
  const seen = new Set();
  const weights = [];
  // index.md wins over README.md when both claim a folder's address.
  const ordered = [...pages].sort((a, b) => (/README\.mdx?$/.test(a.path) ? 1 : 0) - (/README\.mdx?$/.test(b.path) ? 1 : 0) || a.path.localeCompare(b.path));
  for (const page of ordered) {
    const { data } = frontMatter(page.text);
    if (data.draft === "true" || data.unlisted === "true") continue;
    const urlPath = docsUrlPath(page.path, data.slug);
    if (seen.has(urlPath)) continue;
    seen.add(urlPath);
    const markdown = cleanMarkdown(page.text);
    const heading = /^#\s+(.+)$/m.exec(markdown);
    const title = data.title || (heading && heading[1].trim()) || page.path;
    const counts = new Map();
    const add = (text, weight, cap = Infinity) => {
      const local = new Map();
      for (const term of terms(text)) local.set(term, (local.get(term) || 0) + 1);
      for (const [term, n] of local) counts.set(term, (counts.get(term) || 0) + weight * Math.min(n, cap));
    };
    const code = [];
    const prose = markdown.replace(/(```|~~~)[^\n]*\n([\s\S]*?)\1/g, (_, fence, body) => {
      code.push(body);
      return " ";
    });
    add(title, 12, 1);
    add(data.sidebar_label || "", 6, 1);
    add((markdown.match(/^#{2,4}\s+.+$/gm) || []).join("\n"), 4, 3);
    add(data.description || "", 4, 2);
    add(data.keywords || "", 4, 1);
    add(page.path.replace(/\.mdx?$/, "").replace(/[/_-]/g, " "), 3, 1);
    add(prose, 1, 8);
    add(code.join("\n"), 0.3, 5);
    weights.push(counts);
    entries.push({ path: page.path, url: `${DOCS_BASE}${urlPath}`, title, excerpt: excerptOf(data.description, markdown) });
  }

  // tf-idf: a term on every page (editora) says little; one on three pages says a lot.
  const df = new Map();
  for (const counts of weights) for (const term of counts.keys()) df.set(term, (df.get(term) || 0) + 1);
  const postings = new Map();
  weights.forEach((counts, page) => {
    const scored = [...counts].map(([term, weight]) => [term, weight * Math.log(1 + entries.length / df.get(term))]);
    scored.sort((a, b) => b[1] - a[1]);
    for (const [term, score] of scored.slice(0, TERMS_PER_PAGE)) {
      if (!postings.has(term)) postings.set(term, []);
      postings.get(term).push([page, Math.round(score * 10) / 10]);
    }
  });
  const termsOut = {};
  for (const [term, list] of [...postings].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    termsOut[term] = list.sort((a, b) => b[1] - a[1]).map(([page, score]) => `${page}:${score}`).join(" ");
  }
  return { schema: 1, commit, base: DOCS_BASE, pages: entries, terms: termsOut };
}
