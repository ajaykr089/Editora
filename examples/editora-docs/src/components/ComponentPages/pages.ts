/**
 * Which @editora/ui-react pages belong together: the guide of a component (interactive/ or form-inputs/)
 * and its generated props page (api/). Read from the list of docs, so a new component is picked up by itself.
 */
import { CANONICAL_PATHS } from "../../seo/docSeo";

export type DocList = Record<string, { id: string; title: string }>;
export type PageLink = { label: string; to: string };

const API = "ui-react/api/";
const GUIDES = ["ui-react/interactive/", "ui-react/form-inputs/"];

/** Components whose guide has another name, because one guide covers several of them. */
const GUIDE_OF: Record<string, string> = {
  heading: "typography",
  text: "typography",
  prose: "typography",
  message: "chat",
  bubble: "chat",
  "bubble-group": "chat",
  marker: "chat",
  "message-scroller": "chat",
  attachment: "chat",
  "attachment-group": "chat",
  trace: "chat",
  "trace-item": "chat",
  question: "questionnaire",
  "item-group": "item",
  col: "row",
  "navigation-provider": "navigation",
};

const to = (id: string) => `/docs/${id}`;
const label = (title: string) => title.replace(/ API$/, "");

function guideId(docs: DocList, name: string): string | undefined {
  const ids = GUIDES.map((dir) => dir + name).filter((id) => docs[id]);
  // Two copies of a guide: the one search engines are pointed at.
  return ids.find((id) => !CANONICAL_PATHS[to(id)]) ?? ids[0];
}

function guideOf(docs: DocList, component: string): string | undefined {
  return guideId(docs, component) ?? (GUIDE_OF[component] ? guideId(docs, GUIDE_OF[component]) : undefined);
}

/** The other page(s) about the component a page is about: its guide, or its props. */
export function relatedPages(docs: DocList, id: string): { kind: "guide" | "api"; links: PageLink[] } | null {
  if (id.startsWith(API)) {
    const guide = guideOf(docs, id.slice(API.length));
    return guide ? { kind: "guide", links: [{ label: label(docs[guide].title), to: to(guide) }] } : null;
  }
  const dir = GUIDES.find((prefix) => id.startsWith(prefix));
  if (!dir) return null;
  const name = id.slice(dir.length);
  const links = [name, ...Object.keys(GUIDE_OF).filter((component) => GUIDE_OF[component] === name)]
    .filter((component, i, all) => all.indexOf(component) === i && docs[API + component])
    .map((component) => ({ label: docs[API + component].title, to: to(API + component) }));
  return links.length ? { kind: "api", links } : null;
}

/** Every component, with its guide and its props page, by name. */
export function allComponents(docs: DocList): { name: string; guide?: string; api?: string }[] {
  const rows = new Map<string, { name: string; guide?: string; api?: string }>();
  for (const id of Object.keys(docs)) {
    if (id.startsWith(API)) {
      const component = id.slice(API.length);
      const guide = guideOf(docs, component);
      rows.set(component, { name: label(docs[id].title), guide: guide && to(guide), api: to(id) });
    }
  }
  for (const id of Object.keys(docs)) {
    const dir = GUIDES.find((prefix) => id.startsWith(prefix));
    const name = dir && id.slice(dir.length);
    if (name && !rows.has(name)) rows.set(name, { name: docs[id].title, guide: to(guideId(docs, name)!) });
  }
  // Array.from, not a spread: the browser build only spreads arrays. And a plain comparison, not localeCompare:
  // the order has to be the same on the server and in every reader's language.
  const key = (row: { name: string }) => row.name.toLowerCase();
  return Array.from(rows.values()).sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}
