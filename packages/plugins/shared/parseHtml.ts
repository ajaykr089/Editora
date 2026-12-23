/**
 * Parse HTML without running anything, for code that only needs to walk or read it (exports, text
 * extraction). `DOMParser` documents have no browsing context, so nothing loads and no handler fires.
 */
export function parseHtmlInert(html: string): HTMLElement {
  return new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
}
