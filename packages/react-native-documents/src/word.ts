import { normalize, type Block, type Doc, type Inline } from '../../rich-text-convert/src/ast';
import { writeHtml } from '../../rich-text-convert/src/formats/html';
import { DocxError, readDocx, writeDocx } from '../../docx/src/index';
import { asBytes, toBase64 } from './bytes';
import { imageLoader } from './images';
import { cleanDoc, toEditorHtml } from './output';
import { pause, pauseIfLong } from './pause';
import { fileName, forPeople, prepare } from './prepare';
import { DocumentError, NOT_READABLE, type Bytes, type CommentThread, type DocumentErrorCode, type DocumentFile, type ImportedDocument, type WordExportOptions, type WordImportOptions } from './types';

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MB = 1024 * 1024;

/** A .docx file from the editor's HTML. */
export async function exportWord(html: string, options: WordExportOptions = {}): Promise<DocumentFile> {
  const { fileName: wanted, loadImage, convertImage, ...rest } = options;
  await pause();
  const { doc, title, warnings } = prepare(html, 'word');
  await pause();
  const written = await writeDocx(doc, {
    page: 'a4',
    ...rest,
    pause: pauseIfLong,
    title: options.title ?? (title || undefined),
    loadImage: imageLoader(loadImage, options.baseUrl),
    ...(convertImage ? { rasterizeImage: convertImage } : {}),
  });
  return { name: fileName(wanted, options.title ?? title, 'docx'), mimeType: WORD, data: written.data, warnings: forPeople([...warnings, ...written.warnings]) };
}

const CODES: Record<DocxError['code'], DocumentErrorCode> = { 'not-docx': 'unsupported', 'legacy-or-encrypted': 'protected', 'too-large': 'too-large', corrupt: 'damaged' };

/** The HTML, comments and page of a .docx file. */
export async function importWord(data: Bytes, options: WordImportOptions = {}): Promise<ImportedDocument> {
  const { saveImage, takenCommentIds, ...rest } = options;
  await pause();
  let failed: { error: unknown } | undefined;
  let read: Awaited<ReturnType<typeof readDocx>>;
  try {
    read = await readDocx(asBytes(data), {
      maxSize: 50 * MB,
      maxUncompressedSize: 200 * MB,
      ...rest,
      image: async ({ data: bytes, contentType, alt }) => {
        if (!saveImage) return `data:${contentType};base64,${toBase64(bytes)}`;
        try {
          return await saveImage({ data: bytes, contentType, ...(alt ? { alt } : {}) });
        } catch (error) {
          failed = { error };
          throw error;
        }
      },
    });
  } catch (error) {
    // The app could not store a picture: that says nothing about the file.
    if (failed) throw failed.error;
    if (error instanceof DocxError && error.code === 'not-docx' && !/Excel|PowerPoint/.test(error.message)) throw new DocumentError(NOT_READABLE, 'unsupported', error);
    if (error instanceof DocxError) throw new DocumentError(error.message.replace(/\s*\((?:maxSize|maxUncompressedSize)\)/, ''), CODES[error.code], error);
    throw error;
  }
  await pause();
  const comments = renumber(read.doc, read.comments, new Set(takenCommentIds ?? []));
  return { format: 'word', html: toEditorHtml(writeHtml(cleanDoc(normalize(read.doc)))), warnings: forPeople(read.warnings), comments, layout: read.layout };
}

/** Gives the comments new ids when one of theirs is taken. */
function renumber(doc: Doc, threads: CommentThread[], taken: Set<string>): CommentThread[] {
  if (!threads.some((thread) => taken.has(thread.id))) return threads;
  let suffix = '';
  for (let copy = 2; !suffix || threads.some((thread) => taken.has(thread.id + suffix)); copy += 1) suffix = `-${copy}`;
  const inlines = (nodes: Inline[]) => {
    for (const node of nodes) {
      if (node.type === 'text' && node.comments) node.comments = node.comments.map(({ id }) => ({ id: id + suffix }));
    }
  };
  const blocks = (list: Block[]) => {
    for (const block of list) {
      if (block.type === 'paragraph' || block.type === 'heading') inlines(block.children);
      else if (block.type === 'blockquote') blocks(block.children);
      else if (block.type === 'list') block.items.forEach((item) => blocks(item.children));
      else if (block.type === 'table') block.rows.forEach((row) => row.cells.forEach((cell) => blocks(cell.children)));
    }
  };
  blocks(doc.children);
  return threads.map((thread) => ({
    ...thread,
    id: thread.id + suffix,
    ...(thread.anchorId ? { anchorId: `${thread.id}${suffix}-anchor` } : {}),
    replies: thread.replies.map((reply) => ({ ...reply, id: reply.id + suffix })),
  }));
}
