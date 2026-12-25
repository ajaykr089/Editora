import { fromBase64 } from './bytes';
import { TextEncoder, URL } from './shims';
import type { Bytes, ImageOptions } from './types';

/** One picture that never answers must not keep the whole file waiting. */
const PATIENCE = 20_000;
const AT_ONCE = 4;

async function download(address: string): Promise<Bytes | undefined> {
  const abort = typeof AbortController === 'undefined' ? undefined : new AbortController();
  const timer = setTimeout(() => abort?.abort(), PATIENCE);
  try {
    const response = await fetch(address, abort ? { signal: abort.signal } : undefined);
    return response.ok ? await response.arrayBuffer() : undefined;
  } finally {
    clearTimeout(timer);
  }
}

export function imageLoader(own: ImageOptions['loadImage'], baseUrl: string | undefined): (src: string) => Promise<Bytes | undefined> {
  // A few at a time: a hundred photos at once would fill a phone's memory and connections.
  const waiting: Array<() => void> = [];
  let busy = 0;
  const load = async (src: string) => {
    const given = await own?.(src);
    if (given) return given;
    if (/^data:/i.test(src)) {
      const comma = src.indexOf(',');
      if (comma < 0) return undefined;
      return /;base64$/i.test(src.slice(0, comma)) ? fromBase64(src.slice(comma + 1)) : new TextEncoder().encode(decodeURIComponent(src.slice(comma + 1)));
    }
    const { protocol, href } = new URL(src, baseUrl);
    return /^(https?|blob):$/.test(protocol) ? download(href) : undefined;
  };
  return async (src) => {
    if (busy >= AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
    else busy += 1;
    try {
      return await load(src);
    } finally {
      const next = waiting.shift();
      if (next) next(); // It takes this one's place.
      else busy -= 1;
    }
  };
}
