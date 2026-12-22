/* search_docs and get_doc_page over the docs index (dist/assets/docs-index.json) and the pages next to it. */
import { cleanMarkdown, stem, terms } from "./text.js";

// Per index (one per isolate): the sorted vocabulary, and each term's postings once parsed.
const prepared = new WeakMap();
const MAX_WORDS = 8;
const MAX_PREFIX_TERMS = 10;
// A synonym match counts a little less than the word itself, so a page that uses the reader's own word ranks first.
const SYNONYM_WEIGHT = 0.8;

// Words people search with that the docs don't use, mapped to words they do. Keys and values go through terms(), so
// write them as plain words. Add one when a search people make finds nothing (scripts/usage.mjs lists them).
const SYNONYM_WORDS = {
  // No entry for "wysiwyg": the docs use the word on the right pages (Quick Start first), and "editor" would outrank them.
  wysiwig: "wysiwyg",
  rte: "rich text editor",
  richtext: "rich text editor",
  ssr: "server rendering nextjs",
  nextjs: "next",
  suggestion: "track changes",
  suggest: "track changes",
  redline: "track changes",
  redlining: "track changes",
  revision: "track changes",
  collab: "collaboration",
  realtime: "collaboration",
  multiplayer: "collaboration",
  coauthoring: "collaboration",
  yjs: "collaboration",
  websocket: "collaboration",
  spellcheck: "spell check",
  spellchecker: "spell check",
  grammar: "spell check",
  modal: "dialog",
  popup: "dialog popover",
  lightbox: "dialog",
  night: "dark",
  mention: "mentions",
  tag: "mentions",
  slash: "slash commands",
  a11y: "accessibility",
  wcag: "accessibility",
  i18n: "translation localization",
  l10n: "translation localization",
  rtl: "direction",
  toast: "toast notification",
  snackbar: "toast",
  datepicker: "date picker",
  calendar: "date picker calendar",
  dnd: "sortable drag",
  draggable: "sortable drag",
  kanban: "sortable board",
  upload: "media upload",
  docx: "word",
};
const SYNONYMS = new Map();
for (const [word, alternatives] of Object.entries(SYNONYM_WORDS)) {
  const [key] = terms(word);
  const values = terms(alternatives).filter((term) => term !== key);
  if (key && values.length) SYNONYMS.set(key, [...new Set([...(SYNONYMS.get(key) || []), ...values])]);
}

/** The other terms that stand for `term` (a stemmed query word), for tests and the search. */
export function synonymsOf(term) {
  return SYNONYMS.get(term) || [];
}

function prepare(index) {
  let state = prepared.get(index);
  if (!state) {
    state = { vocabulary: Object.keys(index.terms).sort(), postings: new Map() };
    prepared.set(index, state);
  }
  return state;
}

function postingsOf(index, state, term) {
  let list = state.postings.get(term);
  if (!list) {
    list = index.terms[term].split(" ").map((pair) => {
      const colon = pair.indexOf(":");
      return [Number(pair.slice(0, colon)), Number(pair.slice(colon + 1))];
    });
    state.postings.set(term, list);
  }
  return list;
}

/** Terms that start with `prefix` (other than itself), by binary search in the sorted vocabulary. */
function withPrefix(vocabulary, prefix, max) {
  let low = 0;
  let high = vocabulary.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (vocabulary[mid] < prefix) low = mid + 1;
    else high = mid;
  }
  const out = [];
  for (let i = low; i < vocabulary.length && out.length < max && vocabulary[i].startsWith(prefix); i++) {
    if (vocabulary[i] !== prefix) out.push(vocabulary[i]);
  }
  return out;
}

/** Pages ranked for a query: exact terms first, then terms that start with a query word, whole-title matches on top. */
export function searchDocs(index, query, limit = 8) {
  const words = [...new Set(terms(query))].slice(0, MAX_WORDS);
  if (!words.length) return [];
  const state = prepare(index);
  const scores = new Map();
  const hits = new Map();
  for (const word of words) {
    const matched = new Map();
    const take = (term, factor) => {
      for (const [page, score] of postingsOf(index, state, term)) {
        const value = score * factor;
        if (value > (matched.get(page) || 0)) matched.set(page, value);
      }
    };
    if (Object.prototype.hasOwnProperty.call(index.terms, word)) take(word, 1);
    if (word.length >= 3) for (const term of withPrefix(state.vocabulary, word, MAX_PREFIX_TERMS)) take(term, 0.5);
    for (const term of synonymsOf(word)) if (Object.prototype.hasOwnProperty.call(index.terms, term)) take(term, SYNONYM_WEIGHT);
    for (const [page, value] of matched) {
      scores.set(page, (scores.get(page) || 0) + value);
      hits.set(page, (hits.get(page) || 0) + 1);
    }
  }
  const phrase = String(query).trim().toLowerCase();
  const ranked = [...scores].map(([page, score]) => {
    const entry = index.pages[page];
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
export function createDocs({ getDocsIndex, readPage, base }) {
  return {
    base,
    async list() {
      return (await getDocsIndex()).pages;
    },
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
