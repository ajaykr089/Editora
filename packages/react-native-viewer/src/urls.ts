const LINK_SCHEMES = ['http', 'https', 'mailto', 'tel', 'sms'];
const IMAGE_DATA = /^data:image\/(?:png|jpe?g|gif|webp|bmp|heic|avif);base64,[a-z0-9+/=\s]+$/i;

/** Without the characters browsers ignore in an address, which hide a scheme such as "java\nscript:". */
const strip = (url: string) => url.replace(/[\u0000-\u0020\u007f-\u00a0]+/g, (gap, index: number, all: string) => (index === 0 || index + gap.length === all.length || /[\u0000-\u001f]/.test(gap) ? '' : '%20'));

function resolve(url: string, baseUrl: string | undefined): string | undefined {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
  if (url.startsWith('//')) return `https:${url}`;
  const base = /^(https?:\/\/[^/?#]+)([^?#]*)/i.exec(baseUrl ?? '');
  if (!base || !url) return undefined;
  if (url.startsWith('/')) return base[1] + url;
  const folders = base[2].split('/').slice(1, -1);
  const [, path, tail] = /^([^?#]*)(.*)$/.exec(url)!;
  for (const part of path.split('/')) {
    if (part === '..') folders.pop();
    else if (part !== '.') folders.push(part);
  }
  return `${base[1]}/${folders.join('/')}${tail}`;
}

/** An address that may be opened, or undefined: no `javascript:`, no files of the phone, no other app's own scheme. */
export function safeLink(url: string | undefined, baseUrl?: string): string | undefined {
  const full = resolve(strip(url ?? ''), baseUrl);
  const scheme = full && /^([a-z][a-z0-9+.-]*):/i.exec(full)?.[1].toLowerCase();
  return scheme && LINK_SCHEMES.includes(scheme) ? full : undefined;
}

/** An address a picture, a video or an embed may be loaded from. */
export function safeSource(url: string | undefined, baseUrl?: string): string | undefined {
  const trimmed = url?.trim();
  if (!trimmed) return undefined;
  if (/^data:/i.test(trimmed)) return IMAGE_DATA.test(trimmed) ? trimmed : undefined;
  const full = resolve(strip(trimmed), baseUrl);
  return full && /^https?:\/\/[^/]/i.test(full) ? full : undefined;
}

/** The page people watch a video on, for the address of a player made to be embedded. */
export function watchUrl(url: string): string {
  const youtube = /^https?:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([\w-]+)/i.exec(url);
  if (youtube && youtube[1] !== 'videoseries') return `https://www.youtube.com/watch?v=${youtube[1]}`;
  const vimeo = /^https?:\/\/player\.vimeo\.com\/video\/(\d+)/i.exec(url);
  return vimeo ? `https://vimeo.com/${vimeo[1]}` : url;
}
