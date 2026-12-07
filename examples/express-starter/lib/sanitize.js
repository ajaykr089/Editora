// HTML from the editor is cleaned on the server before it is stored, because a form post can contain
// anything: the editor's own sanitizing protects the page it runs in, not your database. Only the tags
// and attributes the post editor can produce are kept; everything else (scripts, event handlers,
// javascript: links, styles other than text alignment) is removed.
import sanitizeHtml from "sanitize-html";

const OPTIONS = {
  allowedTags: [
    "p", "br", "h2", "h3", "h4", "strong", "em", "u", "s", "del", "mark", "sub", "sup", "code", "pre",
    "blockquote", "ul", "ol", "li", "a", "hr", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    ol: ["start"],
    th: ["colspan", "rowspan", "scope"],
    td: ["colspan", "rowspan"],
    p: ["style"],
    h2: ["style"],
    h3: ["style"],
    h4: ["style"],
  },
  allowedStyles: {
    "*": { "text-align": [/^(left|right|center|justify)$/] },
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowProtocolRelative: false,
  transformTags: {
    // The page's own title is the <h1>, so a heading 1 in the body becomes a heading 2, and the editor's
    // smallest headings become the smallest one the blog styles; dropping them would leave loose text.
    h1: "h2",
    h5: "h4",
    h6: "h4",
    // The editor's bold and italic buttons write <b> and <i>; store the tags that carry the meaning.
    b: "strong",
    i: "em",
    // Links that open a new tab cannot reach back into this page.
    a: (tagName, attribs) => ({
      tagName,
      attribs: attribs.target === "_blank" ? { ...attribs, rel: "noopener noreferrer" } : attribs,
    }),
  },
  // Paragraphs and list items the editor leaves empty are dropped, so an "empty" post really is empty.
  exclusiveFilter: (frame) => ["p", "li"].includes(frame.tag) && !frame.text.trim() && !frame.mediaChildren?.length,
};

/** The HTML to store and show: only what the post editor can make. */
export function cleanHtml(html) {
  return sanitizeHtml(String(html ?? ""), OPTIONS).trim();
}

/**
 * Cleaned post HTML, ready to show: each table goes in a region that scrolls sideways when the table is wider
 * than the page, so the table itself can fill the width. Done when showing, not storing, so the editor gets
 * back exactly what it wrote. Only call this on HTML that cleanHtml has made.
 */
export function withScrollingTables(html) {
  let n = 0;
  return String(html ?? "")
    .replace(/<table\b/g, () => `<div class="table-scroll" role="region" aria-label="Table ${++n}" tabindex="0"><table`)
    .replace(/<\/table>/g, "</table></div>");
}

/** The text of some HTML, on one line, for summaries and search. */
export function plainText(html) {
  // A space at each block's edge, so "<p>One</p><p>Two</p>" reads "One Two", not "OneTwo".
  const spaced = String(html ?? "").replace(/<\/?(?:p|h[1-6]|li|blockquote|pre|td|th|tr|br)\b[^>]*>/gi, " $&");
  return sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}
