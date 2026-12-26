import type { DocumentKind } from './types';

const LANGUAGES: Record<string, string> = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx', json: 'json', jsonc: 'json', css: 'css', scss: 'css', less: 'css', xml: 'xml', vue: 'html', svelte: 'html',
  py: 'python', rb: 'ruby', php: 'php', java: 'java', kt: 'kotlin', kts: 'kotlin', swift: 'swift', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', hpp: 'cpp', m: 'c', cs: 'csharp', go: 'go', rs: 'rust', dart: 'dart', scala: 'scala',
  sh: 'bash', bash: 'bash', zsh: 'bash', ps1: 'powershell', sql: 'sql', yml: 'yaml', yaml: 'yaml', toml: 'toml', ini: 'ini', env: 'ini', diff: 'diff', patch: 'diff', graphql: 'graphql', lua: 'lua', r: 'r', pl: 'perl',
};
export const extensionOf = (name: string | undefined): string => /\.([a-z0-9]+)$/i.exec(name ?? '')?.[1].toLowerCase() ?? '';
export const languageOf = (name: string | undefined): string | undefined => LANGUAGES[extensionOf(name)];

const latin = (bytes: Uint8Array) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

/** The type of a picture both phones can show, by its first bytes. */
export function pictureType(head: Uint8Array): string | undefined {
  const start = latin(head.subarray(0, 16));
  if (start.startsWith('\x89PNG\r\n')) return 'image/png';
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (/^GIF8[79]a/.test(start)) return 'image/gif';
  if (/^RIFF[\s\S]{4}WEBP/.test(start)) return 'image/webp';
  if (/^[\s\S]{4}ftyp(heic|heix|heim|heis|hevc|mif1|msf1)/.test(start)) return 'image/heic';
  // The first letters of a text could be `BM` too, but its next bytes are not a size and zeros.
  if (/^BM[\s\S]{4}\0{4}/.test(start)) return 'image/bmp';
  return undefined;
}

/**
 * What a file is. The first bytes are believed before the name, and the name before the type: many servers and phones
 * call everything `application/octet-stream`. `undefined` when there is no preview for it.
 */
export function detectKind(head: Uint8Array, name?: string, type?: string | null): DocumentKind | undefined {
  const start = latin(head.subarray(0, 1024));
  const extension = extensionOf(name);
  const mime = (type ?? '').toLowerCase().split(';')[0].trim();
  // Some programs write a few bytes before it, which every reader allows.
  if (start.includes('%PDF-')) return 'pdf';
  if (pictureType(head)) return 'image';
  const isWord = /^do[ct][xm]$/.test(extension) || /wordprocessingml/.test(mime);
  if (start.startsWith('PK')) return isWord || (!extension && latin(head).includes('word/')) ? 'word' : undefined;
  // The reader for Word files says whether it is an old one or has a password.
  if (start.startsWith('\xd0\xcf\x11\xe0')) return isWord || /^do[ct]$/.test(extension) || mime === 'application/msword' ? 'word' : undefined;
  if (isWord) return 'word';
  if (extension === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (start.startsWith('{\\rtf') || /^image\/|^(audio|video|font)\//.test(mime) || extension === 'svg') return undefined;
  const isWide = start.startsWith('\xff\xfe') || start.startsWith('\xfe\xff');
  if (!isWide && head.includes(0)) return undefined;
  if (/^(md|markdown|mdown|mkd|mdx)$/.test(extension)) return 'markdown';
  if (/^x?html?$/.test(extension)) return 'html';
  if (/^(csv|tsv|tab)$/.test(extension)) return 'table';
  if (LANGUAGES[extension]) return 'code';
  if (/^(txt|text|log)$/.test(extension)) return 'text';
  if (/markdown/.test(mime)) return 'markdown';
  if (/html/.test(mime)) return 'html';
  if (/^text\/(csv|tab-separated-values)$/.test(mime)) return 'table';
  if (/json|javascript|typescript|xml|yaml|^text\/css$/.test(mime)) return 'code';
  if (/^\s*(<!doctype html|<html[\s>])/i.test(start)) return 'html';
  return 'text';
}
