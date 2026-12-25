import { parseEmbedUrl } from '../../plugins/media-manager/src/embeds/providers';
import { buildEmbedFigure } from '../../plugins/media-manager/src/model/embed';
import { buildFigure } from '../../plugins/media-manager/src/model/figure';
import type { AudioValue, FileValue, MediaKind, VideoValue } from '../src/protocol';

/**
 * A file is a link in a paragraph of its own: the web editor, a mail and a Word document all know what to do with it.
 * These say what is behind it.
 */
export const FILE = 'a.rte-file';
const FILE_SIZE = 'data-file-size';
const FILE_TYPE = 'data-file-type';

const isWebAddress = (url: string) => /^https?:\/\/[^\s]+$/i.test(url);

/** The media a figure is around. */
export const mediaIn = (figure: Element | null | undefined): HTMLElement | null => figure?.querySelector<HTMLElement>('img, video, audio, iframe') ?? null;

export function kindOf(element: HTMLElement): MediaKind | 'image' {
  switch (element.tagName) {
    case 'VIDEO':
      return 'video';
    case 'AUDIO':
      return 'audio';
    case 'IFRAME':
      return 'player';
    case 'A':
      return 'file';
    default:
      return 'image';
  }
}

/** The paragraph of a file, when it holds nothing else. */
export function paragraphOf(file: Element): HTMLElement | null {
  const paragraph = file.closest<HTMLElement>('p');
  const text = (element: Element) => (element.textContent ?? '').replace(/\u200B/g, '').trim();
  return paragraph && !paragraph.querySelector('img, video, audio, iframe') && text(paragraph) === text(file) ? paragraph : null;
}

/** An address the user typed can be that of a page about the video: YouTube's and Vimeo's become their player. */
export function buildVideo({ url, width, height, align }: VideoValue): HTMLElement {
  const player = parseEmbedUrl(url);
  if (player) return buildEmbedFigure(player, { align: align ?? 'left' });
  if (!isWebAddress(url) && !/^data:video\//i.test(url)) throw new Error('A video needs an https: address.');
  const video = document.createElement('video');
  video.src = url;
  video.controls = true;
  video.setAttribute('data-media-type', 'video');
  // Its shape, before anything of it is loaded.
  if (width && height && width > 0 && height > 0) {
    video.setAttribute('width', String(Math.round(width)));
    video.setAttribute('height', String(Math.round(height)));
  }
  video.style.height = 'auto';
  return buildFigure(video, align ?? 'left');
}

export function buildAudio({ url, align }: AudioValue): HTMLElement {
  if (!isWebAddress(url) && !/^data:audio\//i.test(url)) throw new Error('A recording needs an https: address.');
  const audio = document.createElement('audio');
  audio.src = url;
  audio.controls = true;
  audio.setAttribute('data-media-type', 'audio');
  audio.style.cssText = 'width: 320px; max-width: 100%;';
  return buildFigure(audio, align ?? 'left');
}

export function buildFile({ url, name, size, type }: FileValue): HTMLElement {
  if (!isWebAddress(url)) throw new Error('A file needs an https: address.');
  const link = document.createElement('a');
  link.className = 'rte-file';
  link.setAttribute('href', url);
  if (size && size > 0) link.setAttribute(FILE_SIZE, String(Math.round(size)));
  if (type) link.setAttribute(FILE_TYPE, type);
  link.textContent = name.trim() || nameIn(url);
  const paragraph = document.createElement('p');
  paragraph.append(link);
  return paragraph;
}

export const nameIn = (url: string): string => {
  const last = url.split(/[?#]/)[0].split('/').filter(Boolean).at(-1) ?? url;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

export const bytesOf = (file: Element): number | null => Number(file.getAttribute(FILE_SIZE)) || null;

/** Where a person watches what the embedded player shows. The player's own address is only for a page around it. */
export function watchUrl(player: string): string {
  let url: URL;
  try {
    url = new URL(player);
  } catch {
    return player;
  }
  const [first, id] = url.pathname.split('/').filter(Boolean);
  if (/(^|\.)youtube(-nocookie)?\.com$/.test(url.hostname) && first === 'embed' && id) {
    const list = url.searchParams.get('list');
    if (id === 'videoseries' && list) return `https://www.youtube.com/playlist?list=${encodeURIComponent(list)}`;
    const start = url.searchParams.get('start');
    return `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}` : ''}`;
  }
  if (url.hostname === 'player.vimeo.com' && first === 'video' && id) {
    const hash = url.searchParams.get('h');
    return `https://vimeo.com/${id}${hash ? `/${hash}` : ''}`;
  }
  return player;
}
