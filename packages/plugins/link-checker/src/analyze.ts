export type LinkIssueKind =
  /** No address at all, or only "#". */
  | 'empty'
  /** Not an address a browser can open: "htp://", "www.example.com", "https://example". */
  | 'address'
  /** Runs code instead of opening a page. */
  | 'unsafe'
  /** "#name", and nothing in the document has that name. */
  | 'anchor'
  /** Only works on the writer's own computer or network. */
  | 'local'
  /** Not an email address, or not a phone number. */
  | 'contact';

export interface AddressIssue {
  kind: LinkIssueKind;
  /** What the writer most likely meant. */
  suggestion?: string;
}

const PLACEHOLDER = /\{\{|\{%|\$\{|%%|\*\||%7B%7B/i;
const DOMAIN = /^[^\s/?#@:]+\.(com|org|net|io|dev|app|co|edu|gov|info|ai|eu|uk|de|fr|es|it|nl|in|us|ca|au|jp|br|ch|se|pl)(?=[/?#:]|$)/i;
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>.]+$/;

const isPrivateHost = (host: string): boolean =>
  /^(0|10|127)(\.\d+){3}$|^(192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))(\.\d+){2}$|^\[(::1\]|f[cde])/.test(host) || /(^|\.)(local|localhost|internal|lan|test)$/.test(host);

const decode = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** Whether something in `root` is called `id`, so that "#id" goes there. */
function hasTarget(root: ParentNode, id: string): boolean {
  if (id.toLowerCase() === 'top') return true;
  const names = new Set([id, decode(id)]);
  return Array.from(root.querySelectorAll('[id], a[name]')).some((element) => names.has(element.id) || names.has(element.getAttribute('name') ?? ''));
}

/** What is wrong with an address, as far as it can be told without visiting it. `root` is where "#name" is looked up. */
export function checkAddress(href: string | null, root: ParentNode): AddressIssue | null {
  const value = (href ?? '').trim();
  if (!value || value === '#') return { kind: 'empty' };
  // A merge tag or template: the address is filled in later.
  if (PLACEHOLDER.test(value)) return null;
  if (value.startsWith('#')) return hasTarget(root, value.slice(1)) ? null : { kind: 'anchor' };

  // Browsers read past control characters and spaces in "java\nscript:".
  // eslint-disable-next-line no-control-regex
  if (/^(javascript|vbscript|data):/i.test(value.replace(/[\u0000-\u0020]/g, ''))) return { kind: 'unsafe' };
  if (/^(file:|[a-z]:[\\/]|\\\\)/i.test(value)) return { kind: 'local' };

  const twice = /^https?:\/\/(https?)[:;]?\/\/?(.+)$/i.exec(value);
  if (twice) return { kind: 'address', suggestion: `${twice[1].toLowerCase()}://${twice[2]}` };
  const mistyped = /^(?!https?:\/\/)(?:h?t{1,3}p|http|hhtp|htttp)(s?)(?:[:;]?\/{1,3}|[:;])(?=[^/\s])(.+)$/i.exec(value);
  if (mistyped) return { kind: 'address', suggestion: `http${mistyped[1] ? 's' : ''}://${mistyped[2]}` };

  const mail = /^mailto:([^?]*)/i.exec(value);
  if (mail) {
    const people = decode(mail[1]).split(',').map((address) => address.trim()).filter(Boolean);
    const fine = people.length ? people.every((address) => EMAIL.test(address)) : /[?&](to|cc|bcc|body|subject)=/i.test(value);
    return fine ? null : { kind: 'contact' };
  }
  const phone = /^(?:tel|sms):([^?;]*)/i.exec(value);
  if (phone) return /^[+\d\s().*#-]*$/.test(decode(phone[1])) && phone[1].replace(/\D/g, '').length >= 3 ? null : { kind: 'contact' };

  if (/^(https?:)?\/\//i.test(value)) {
    let url: URL;
    try {
      url = new URL(value, 'https://example.com');
    } catch {
      return { kind: 'address' };
    }
    if (isPrivateHost(url.hostname)) return { kind: 'local' };
    return /^\[|\.[^.]/.test(url.hostname) && !/\.\./.test(url.hostname) ? null : { kind: 'address' };
  }
  if (/^localhost(?=[:/]|$)/i.test(value)) return { kind: 'local' };
  // Without "https://" a browser looks for a page of that name next to the current one.
  if (EMAIL.test(value)) return { kind: 'address', suggestion: `mailto:${value}` };
  if (/^www\.[^\s/]+\.[^\s/]/i.test(value) || DOMAIN.test(value)) return { kind: 'address', suggestion: `https://${value}` };
  return null;
}

/** The address to visit for a link, or null when there is nothing on the web to visit. */
export function webAddress(href: string, baseUrl?: string): string | null {
  const value = href.trim();
  if (value.startsWith('#') || PLACEHOLDER.test(value)) return null;
  try {
    const url = baseUrl ? new URL(value, baseUrl) : new URL(value.startsWith('//') ? `https:${value}` : value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

/** The links a writer made. Not those of a table of contents and other parts that write themselves, nor deleted text on show. */
export function linksIn(root: Element): HTMLAnchorElement[] {
  return Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).filter((link) => {
    if (!link.hasAttribute('href') && (link.id || link.hasAttribute('name'))) return false;
    if (link.closest('[data-track-change="delete"], [data-track-change="block-delete"]')) return false;
    for (let node: Element | null = link; node && node !== root; node = node.parentElement) {
      if (node.hasAttribute('data-track-change')) continue;
      const editable = node.getAttribute('contenteditable');
      if (editable !== null) return editable !== 'false';
    }
    return true;
  });
}

export interface LinkIssue extends AddressIssue {
  link: HTMLAnchorElement;
  /** The address as it is written in the document. */
  href: string;
}

/** The links in `root` whose address cannot be right, without visiting any of them. */
export function findLinkIssues(root: Element): LinkIssue[] {
  return linksIn(root).flatMap((link) => {
    const href = link.getAttribute('href') ?? '';
    const issue = checkAddress(href, root);
    return issue ? [{ ...issue, link, href }] : [];
  });
}
