// The typings of @editora/link-checker/server. Kept in step with src/server.ts by its test.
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

export interface CheckLinksOptions {
  /** Milliseconds to wait for one site. Default 8000. */
  timeout?: number;
  /** Addresses visited at the same time. Default 8. */
  concurrency?: number;
  /** The most addresses to visit in one call; the rest are `unknown`. Default 100. */
  max?: number;
  /** Also visit private networks and any port: for an intranet, where everybody who can call this may see all of it. */
  allowPrivateNetworks?: boolean;
  /** How the checker introduces itself to sites. */
  userAgent?: string;
}

/** Visits every address and says which work. Gives one result for each, in order. */
export function checkLinks(urls: readonly string[], options?: CheckLinksOptions): Promise<LinkCheckResult[]>;
/** Whether an IP address is outside the public internet. */
export function isPrivateAddress(address: string): boolean;
/** The endpoint for the plugin's `check` option, for servers that work with `Request` and `Response`. */
export function createLinkCheckHandler(options?: CheckLinksOptions): (request: Request) => Promise<Response>;
