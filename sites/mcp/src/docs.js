/* search_docs and get_doc_page over the docs index (dist/assets/docs-index.json) and the pages next to it. */
import { cleanMarkdown, stem, terms } from "./text.js";

const vocabularies = new WeakMap();

/** Pages ranked for a query: exact terms first, then terms that start with a query word, whole-title matches on top. */
export function searchDocs(index, query, limit = 8) {
  const words = [...new Set(terms(query))];
  if (!words.length) return [];
  const scores = new Map();
  const hits = new Map();
  if (!vocabularies.has(index)) vocabularies.set(index, Object.keys(index.terms));
  const vocabulary = vocabularies.get(index);
  for (const word of words) {
    const matched = new Map();
    const take = (term, factor) => {
      for (const pair of index.terms[term].split(" ")) {
        const [page, score] = pair.split(":");
        const value = Number(score) * factor;
        if (value > (matched.get(page) || 0)) matched.set(page, value);
      }
    };
    if (index.terms[word]) take(word, 1);
    if (word.length >= 3) {
      let extra = 0;
      for (const term of vocabulary) {
        if (term !== word && term.startsWith(word)) {
          take(term, 0.5);
          if (++extra >= 25) break;
        }
      }
    }
    for (const [page, value] of matched) {
      scores.set(page, (scores.get(page) || 0) + value);
      hits.set(page, (hits.get(page) || 0) + 1);
    }
  }
  const phrase = String(query).trim().toLowerCase();
  const ranked = [...scores].map(([page, score]) => {
    const entry = index.pages[Number(page)];
    let value = score * (hits.get(page) / words.length) ** 2;
    if (phrase.length > 2 && entry.title.toLowerCase().includes(phrase)) value *= 2;
    return [entry, value];
  });
  ranked.sort((a, b) => b[1] - a[1] || a[0].url.localeCompare(b[0].url));
  return ranked.slice(0, limit).map(([entry]) => ({ title: entry.title, url: entry.url, path: entry.url.slice(index.base.length), excerpt: entry.excerpt }));
}

/** The index entry for a page named by URL, path (/docs/x), path without /docs, or Markdown file path. */
export function findPage(index, page) {
  let wanted = String(page).trim().replace(/[#?].*$/, "");
  if (/^https?:\/\//i.test(wanted)) {
    try {
      const url = new URL(wanted);
      if (!/(^|\.)editorakit\.dev$/i.test(url.hostname) && !/netlify\.app$/i.test(url.hostname)) return null;
      wanted = url.pathname;
    } catch {
      return null;
    }
  }
  wanted = wanted.replace(/\/+$/, "").replace(/\.html$/, "");
  const byFile = index.pages.find((entry) => entry.path === wanted.replace(/^\//, ""));
  if (byFile) return byFile;
  if (!wanted.startsWith("/")) wanted = `/${wanted}`;
  if (!/^\/docs(\/|$)/.test(wanted)) wanted = `/docs${wanted}`;
  return index.pages.find((entry) => entry.url === `${index.base}${wanted}`) || null;
}

/** The docs tools' environment for the MCP core. */
export function createDocs({ getDocsIndex, readPage }) {
  return {
    async search(query, limit) {
      return searchDocs(await getDocsIndex(), query, limit);
    },
    async page(page) {
      const entry = findPage(await getDocsIndex(), page);
      if (!entry) return null;
      const text = await readPage(entry.path);
      return text == null ? null : { title: entry.title, url: entry.url, markdown: cleanMarkdown(text) };
    },
  };
}

export { stem };
