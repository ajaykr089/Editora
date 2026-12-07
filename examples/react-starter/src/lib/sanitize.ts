// Cleans the editor's HTML with DOMPurify: only the tags and attributes the editor's toolbar here
// produces are kept, links may only go to http, https and mailto, and inline styles are dropped except
// text alignment. Change the lists when you turn on more of the toolbar.
//
// This runs in the browser, which protects the pages of this app. It does not protect your server:
// clean the HTML there as well (sanitize-html or DOMPurify with jsdom), as the Express starter does.
import DOMPurify from "dompurify";

const TAGS = [
  "p", "br", "h2", "h3", "h4", "strong", "em", "u", "s", "code", "pre", "blockquote", "ul", "ol", "li", "a",
  "table", "thead", "tbody", "tr", "th", "td", "hr",
];
const ATTRS = ["href", "target", "rel", "colspan", "rowspan", "scope", "style"];
const ALIGN = /^\s*text-align\s*:\s*(left|right|center|justify)\s*;?\s*$/i;

const purify = DOMPurify();
purify.addHook("uponSanitizeAttribute", (node, data) => {
  if (data.attrName === "style" && !ALIGN.test(data.attrValue)) data.keepAttr = false;
  if (data.attrName === "target") data.keepAttr = data.attrValue === "_blank";
  if (data.attrName === "href" && !/^(https?:|mailto:)/i.test(data.attrValue.trim())) data.keepAttr = false;
  void node;
});
purify.addHook("afterSanitizeAttributes", (node) => {
  if (node instanceof HTMLAnchorElement && node.target === "_blank") node.rel = "noopener noreferrer";
});

export function cleanHtml(html: string): string {
  // The editor writes bold and italic as <b> and <i>: store them as <strong> and <em>.
  const normalized = String(html ?? "")
    .replace(/<(\/?)b(\s|>)/gi, "<$1strong$2")
    .replace(/<(\/?)i(\s|>)/gi, "<$1em$2")
    .replace(/<(\/?)h[56](\s|>)/gi, "<$1h4$2")
    .replace(/<(\/?)h1(\s|>)/gi, "<$1h2$2");
  return purify.sanitize(normalized, { ALLOWED_TAGS: TAGS, ALLOWED_ATTR: ATTRS });
}

/** The text of some HTML, with the tags taken out. */
export function plainText(html: string): string {
  // A space at each block's edge, so "<p>One</p><p>Two</p>" reads "One Two", not "OneTwo".
  const spaced = String(html ?? "").replace(/<\/?(?:p|h[1-6]|li|blockquote|pre|td|th|tr|br)\b[^>]*>/gi, " $&");
  const doc = new DOMParser().parseFromString(spaced, "text/html");
  return (doc.body.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Stored post HTML, ready to show: cleaned again, and each table in a region that scrolls sideways on a phone. */
export function forDisplay(html: string): string {
  let n = 0;
  return cleanHtml(html)
    .replace(/<table\b/g, () => `<div class="table-scroll" role="region" aria-label="Table ${++n}" tabindex="0"><table`)
    .replace(/<\/table>/g, "</table></div>");
}
