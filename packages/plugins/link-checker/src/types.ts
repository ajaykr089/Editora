/** What checking an address on the web found. `moved` still works, at a new address. `unknown` says nothing either way. */
export type LinkStatus = 'ok' | 'broken' | 'moved' | 'unknown';

export type LinkReason =
  /** The site answers, and has no such page (404, 410). */
  | 'not-found'
  /** There is no site with this name. */
  | 'no-site'
  /** The site's server turns connections away. */
  | 'refused'
  /** The site's certificate is not valid: browsers show a warning in place of the page. */
  | 'certificate'
  | 'timeout'
  /** The site does not let programs look (401, 403, 429). */
  | 'denied'
  /** The site has a problem of its own just now (500 and up). */
  | 'site-error'
  /** An address inside a private network, or on an unusual port, which the server does not visit. */
  | 'private'
  | 'failed';

export interface LinkCheckResult {
  url: string;
  status: LinkStatus;
  reason?: LinkReason;
  /** The HTTP status, when there was an answer. */
  code?: number;
  /** Where a `moved` page is now. */
  location?: string;
}
