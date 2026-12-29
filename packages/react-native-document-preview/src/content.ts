import { parseMarkdown } from '@editora/react-native-markdown';
import { parseContent, type Block } from '@editora/react-native-viewer';
import { fromBase64 } from './base64';
import { onlyAllowed } from './images';
import { detectKind, languageOf, pictureType } from './kind';
import type { LoadedFile } from './load';
import { pictureSize } from './pictureSize';
import { decodeText, parseTable, tidyText } from './text';
import { PreviewError, type DocumentKind, type PreviewErrorCode } from './types';
import type { Size } from './zoom';

/** Loaded with the first Word file: it is a lot of code for an app to read each time it starts. */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const importWord = () => (require('@editora/react-native-documents/word') as typeof import('@editora/react-native-documents/word')).importWord;

/** A file, ready to be shown. */
export type Content =
  | { kind: 'pdf' }
  | { kind: 'image'; uri: string; size: Size | null }
  | { kind: 'word' | 'markdown' | 'html'; blocks: Block[]; isCut: boolean }
  | { kind: 'text' | 'code'; text: string; language?: string; isCut: boolean }
  | { kind: 'table'; rows: string[][]; isCut: boolean };

/** More text than this is only shown in part: a phone would need long for it, and nobody reads that far. */
const MOST_TEXT = 4 * 1024 * 1024;
/** So the "loading" people see is drawn before the phone is busy with the file. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 16));

export async function readContent(file: LoadedFile, wanted: DocumentKind | undefined, allowImage?: (src: string) => boolean): Promise<Content> {
  if (!file.size) throw new PreviewError('The file is empty.', 'damaged');
  const head = fromBase64(await file.read(0, 6144));
  const kind = wanted ?? detectKind(head, file.name, file.type);
  if (!kind) throw new PreviewError('There is no preview for this kind of file.', 'unsupported');
  if (kind === 'pdf') return { kind };
  if (kind === 'image') return { kind, uri: file.uri ?? `data:${pictureType(head) ?? file.type ?? 'image/png'};base64,${await file.read(0, file.size)}`, size: await pictureSize(file) };
  const allowed = (blocks: Block[]) => (allowImage ? onlyAllowed(blocks, allowImage) : blocks);
  await breathe();
  if (kind === 'word') {
    const bytes = await file.bytes();
    let html: string;
    try {
      html = (await importWord()(bytes)).html;
    } catch (cause) {
      const { code, message } = cause as { code?: PreviewErrorCode; message?: string };
      throw new PreviewError(message ?? 'The file could not be read.', code && ['unsupported', 'protected', 'too-large'].includes(code) ? code : 'damaged', { cause });
    }
    await breathe();
    return { kind, blocks: allowed(parseContent(html)), isCut: false };
  }
  const isCut = file.size > MOST_TEXT;
  const size = isCut ? MOST_TEXT - (MOST_TEXT % 3) : file.size;
  const quick = head.includes(0) ? null : await file.text(size);
  let text = quick === null ? decodeText(isCut ? fromBase64(await file.read(0, size)) : await file.bytes()) : tidyText(quick);
  // Up to the last whole line.
  if (isCut && kind !== 'html') text = text.slice(0, text.lastIndexOf('\n') + 1 || undefined);
  await breathe();
  if (kind === 'markdown') return { kind, blocks: allowed(parseMarkdown(text)), isCut };
  if (kind === 'html') return { kind, blocks: allowed(parseContent(text)), isCut };
  if (kind === 'table') {
    const rows = parseTable(text, file.name);
    return rows.length ? { kind, rows, isCut } : { kind: 'text', text, isCut };
  }
  return { kind, text, language: kind === 'code' ? languageOf(file.name) ?? /json|javascript|typescript|xml|yaml|css/.exec(file.type ?? '')?.[0] : undefined, isCut };
}
