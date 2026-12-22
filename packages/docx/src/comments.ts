import type { Block, Inline } from './ast.js';
import type { Report } from './report.js';
import { children, el, escapeXml, find, findAll, parseXml, textContent, type XElement } from './xml.js';
import { fromUtf8 } from './zip.js';

export interface CommentAuthor {
  id?: string;
  name: string;
}

export interface CommentReply {
  id: string;
  author: CommentAuthor;
  text: string;
  createdAt: string;
}

/** One discussion, in the shape `@editora/comments` stores: give the list to its `setCommentThreads`. */
export interface CommentThread extends CommentReply {
  /** The `id` of the element that marks the text. Missing when the comment is not about a piece of text. */
  anchorId?: string;
  /** The text the comment is about. */
  quote?: string;
  resolved: boolean;
  replies: CommentReply[];
}

/** What `writeDocx` needs of a thread: `CommentThread`, or a simpler one of your own. */
export interface CommentThreadInput {
  id: string;
  anchorId?: string;
  author?: string | { name: string };
  text: string;
  createdAt?: string;
  resolved?: boolean;
  replies?: ReadonlyArray<{ author?: string | { name: string }; text: string; createdAt?: string }>;
}

// ---- reading ------------------------------------------------------------------------------

/** The XML of a related part, found by the last word of its relationship type. */
type PartOf = (type: string) => XElement | undefined;

export interface CommentsRead {
  threads: CommentThread[];
  /** Word's comment id -> the thread it starts. Replies are not in here: they repeat the range of their thread. */
  starts: Map<string, string>;
}

export function readComments(part: PartOf, fallbackDate: string, report: Report): CommentsRead {
  const starts = new Map<string, string>();
  const threads: CommentThread[] = [];
  // Newer Word files keep replies, "resolved" and exact times in parts of their own, by the id of a comment's last paragraph.
  const extended = new Map<string, { parent?: string; done: boolean }>();
  for (const one of findAll(part('commentsExtended'), 'w15:commentEx')) {
    extended.set(one.attrs['w15:paraId'], { parent: one.attrs['w15:paraIdParent'], done: ['1', 'true', 'on'].includes(one.attrs['w15:done'] ?? '') });
  }
  const durable = new Map(findAll(part('commentsIds'), 'w16cid:commentId').map((one) => [one.attrs['w16cid:paraId'], one.attrs['w16cid:durableId']]));
  const utc = new Map(findAll(part('commentsExtensible'), 'w16cex:commentExtensible').map((one) => [one.attrs['w16cex:durableId'], one.attrs['w16cex:dateUtc']]));

  const byParagraph = new Map<string, CommentThread>();
  const replies: Array<{ reply: CommentReply; parent: string }> = [];
  const parents = new Map<string, string>();
  for (const comment of findAll(part('comments'), 'w:comment')) {
    const wordId = comment.attrs['w:id'];
    if (wordId === undefined) continue;
    const paragraphs = findAll(comment, 'w:p');
    const text = paragraphs.map(commentText).join('\n').trim();
    if (find(comment, 'w:drawing') || find(comment, 'w:pict')) report.warn('Pictures in comments were left out');
    const paraId = paragraphs[paragraphs.length - 1]?.attrs['w14:paraId'] ?? '';
    const exact = utc.get(durable.get(paraId) ?? '');
    const date = new Date(exact ?? comment.attrs['w:date'] ?? '');
    const entry: CommentReply = {
      id: `word-${wordId.replace(/[^\w-]/g, '_')}`,
      author: { name: comment.attrs['w:author']?.trim() || 'Unknown' },
      text,
      createdAt: Number.isNaN(date.getTime()) ? fallbackDate : date.toISOString(),
    };
    const { parent, done } = extended.get(paraId) ?? { done: false };
    if (parent) {
      parents.set(paraId, parent);
      replies.push({ reply: entry, parent });
      continue;
    }
    const thread: CommentThread = { ...entry, resolved: done, replies: [] };
    if (paraId) byParagraph.set(paraId, thread);
    threads.push(thread);
    starts.set(wordId, thread.id);
  }
  for (const { reply, parent } of replies) {
    // A reply to a reply belongs to the thread it all started with.
    let root = parent;
    for (let steps = 0; parents.has(root) && steps < 1000; steps += 1) root = parents.get(root)!;
    const thread = byParagraph.get(root);
    if (thread) {
      if (reply.text) thread.replies.push(reply);
    } else threads.push({ ...reply, resolved: false, replies: [] });
  }
  const kept = threads.filter((thread) => thread.text || thread.replies.length);
  for (const thread of kept) thread.text ||= '(no text)';
  const ids = new Set(kept.map((thread) => thread.id));
  for (const [wordId, id] of starts) if (!ids.has(id)) starts.delete(wordId);
  return { threads: kept, starts };
}

function commentText(node: XElement): string {
  return node.children
    .map((one) => {
      if (typeof one === 'string') return '';
      if (one.name === 'w:t') return textContent(one);
      if (one.name === 'w:tab') return '\t';
      if (one.name === 'w:br' || one.name === 'w:cr') return '\n';
      return /^w:(pPr|rPr|del|moveFrom|drawing|pict|instrText)$/.test(one.name) ? '' : commentText(one);
    })
    .join('');
}

/** Tell each thread where its text is and what it says, now that the document has been read. */
export function anchorThreads(threads: CommentThread[], blocks: Block[]): void {
  const quotes = new Map<string, string[]>();
  let last: unknown;
  eachText(blocks, (node, parent) => {
    for (const { id } of node.comments ?? []) {
      const parts = quotes.get(id) ?? [];
      if (parts.length && parent !== last) parts.push(' ');
      parts.push(node.text);
      quotes.set(id, parts);
    }
    last = parent;
  });
  for (const thread of threads) {
    const quote = quotes.get(thread.id)?.join('').replace(/\s+/g, ' ').trim();
    if (!quote) continue;
    thread.anchorId = `${thread.id}-anchor`;
    thread.quote = quote;
  }
}

type TextInline = Extract<Inline, { type: 'text' }>;

function eachText(blocks: Block[], visit: (node: TextInline, parent: Block) => void): void {
  for (const block of blocks) {
    if (block.type === 'paragraph' || block.type === 'heading') block.children.forEach((node) => node.type === 'text' && visit(node, block));
    else if (block.type === 'blockquote') eachText(block.children, visit);
    else if (block.type === 'list') block.items.forEach((item) => eachText(item.children, visit));
    else if (block.type === 'table') block.rows.forEach((row) => row.cells.forEach((cell) => eachText(cell.children, visit)));
  }
}

// ---- writing ------------------------------------------------------------------------------

export interface CommentsWritten {
  /** Markup to put before and after a piece of text. */
  before: Map<Inline, string>;
  after: Map<Inline, string>;
  /** References of comments about no piece of text, to put somewhere in the document. */
  loose: string;
  /** The parts, by file name, with their relationship and content types. */
  parts: Array<{ name: string; type: string; contentType: string; xml: string }>;
}

const W14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
const NAMESPACES = {
  'xmlns:w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'xmlns:mc': 'http://schemas.openxmlformats.org/markup-compatibility/2006',
  'xmlns:w14': W14,
  'mc:Ignorable': 'w14',
};
const nameOf = (author: string | { name: string } | undefined) => ((typeof author === 'string' ? author : author?.name) || '').trim() || 'Unknown';
const initials = (name: string) => name.split(/\s+/).map((word) => Array.from(word)[0]).slice(0, 3).join('').toUpperCase();
const hex = (value: number) => value.toString(16).toUpperCase().padStart(8, '0');

export function writeComments(threads: readonly CommentThreadInput[], blocks: Block[], fallbackDate: string): CommentsWritten {
  const out: CommentsWritten = { before: new Map(), after: new Map(), loose: '', parts: [] };
  const first = new Map<string, Inline>();
  const last = new Map<string, Inline>();
  eachText(blocks, (node) => {
    for (const { id, anchor } of node.comments ?? []) {
      for (const key of [`id ${id}`, `anchor ${anchor ?? `${id}-anchor`}`]) {
        if (!first.has(key)) first.set(key, node);
        last.set(key, node);
      }
    }
  });

  let count = 0;
  const comments: string[] = [];
  const extended: string[] = [];
  const ids: string[] = [];
  const extensible: string[] = [];
  const write = (entry: { author?: string | { name: string }; text: string; createdAt?: string }, resolved: boolean, parent?: string) => {
    const id = count;
    count += 1;
    const paraId = hex(0x10000000 + id);
    const durableId = hex(0x20000000 + id);
    const date = new Date(entry.createdAt ?? '');
    const time = (Number.isNaN(date.getTime()) ? fallbackDate : date.toISOString()).replace(/\.\d{3}Z$/, 'Z');
    const author = nameOf(entry.author);
    const lines = entry.text.split(/\r\n|[\r\n]/);
    const body = lines.map((line, index) => el(
      'w:p',
      index === lines.length - 1 ? { 'w14:paraId': paraId } : null,
      index === 0 ? `<w:r>${el('w:annotationRef')}</w:r>` : '',
      ...line.split(/(\t)/).filter(Boolean).map((part) => `<w:r>${part === '\t' ? el('w:tab') : `<w:t xml:space="preserve">${escapeXml(part)}</w:t>`}</w:r>`),
    ));
    comments.push(el('w:comment', { 'w:id': id, 'w:author': author, 'w:date': time, 'w:initials': initials(author) }, ...body));
    extended.push(el('w15:commentEx', { 'w15:paraId': paraId, 'w15:paraIdParent': parent, 'w15:done': resolved ? 1 : 0 }));
    ids.push(el('w16cid:commentId', { 'w16cid:paraId': paraId, 'w16cid:durableId': durableId }));
    extensible.push(el('w16cex:commentExtensible', { 'w16cex:durableId': durableId, 'w16cex:dateUtc': time }));
    return { id, paraId };
  };
  const add = (map: Map<Inline, string>, node: Inline, xml: string) => map.set(node, (map.get(node) ?? '') + xml);
  for (const thread of threads) {
    const root = write(thread, !!thread.resolved);
    // Word gives every reply the range of the comment it answers.
    const own = [root.id, ...(thread.replies ?? []).map((reply) => write(reply, !!thread.resolved, root.paraId).id)];
    const key = first.has(`id ${thread.id}`) ? `id ${thread.id}` : `anchor ${thread.anchorId}`;
    const from = first.get(key);
    const to = last.get(key);
    const references = own.map((id) => `<w:r>${el('w:commentReference', { 'w:id': id })}</w:r>`);
    if (from && to) {
      add(out.before, from, own.map((id) => el('w:commentRangeStart', { 'w:id': id })).join(''));
      add(out.after, to, own.map((id, index) => el('w:commentRangeEnd', { 'w:id': id }) + references[index]).join(''));
    } else out.loose += references.join('');
  }
  if (!count) return out;
  const mc = { 'xmlns:mc': NAMESPACES['xmlns:mc'] };
  const microsoft = 'http://schemas.microsoft.com/office';
  const word = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  out.parts = [
    { name: 'comments', type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments', contentType: `${word}.comments+xml`, xml: el('w:comments', NAMESPACES, ...comments) },
    { name: 'commentsExtended', type: `${microsoft}/2011/relationships/commentsExtended`, contentType: `${word}.commentsExtended+xml`, xml: el('w15:commentsEx', { ...mc, 'xmlns:w15': `${microsoft}/word/2012/wordml`, 'mc:Ignorable': 'w15' }, ...extended) },
    { name: 'commentsIds', type: `${microsoft}/2016/09/relationships/commentsIds`, contentType: `${word}.commentsIds+xml`, xml: el('w16cid:commentsIds', { ...mc, 'xmlns:w16cid': `${microsoft}/word/2016/wordml/cid`, 'mc:Ignorable': 'w16cid' }, ...ids) },
    { name: 'commentsExtensible', type: `${microsoft}/2018/08/relationships/commentsExtensible`, contentType: `${word}.commentsExtensible+xml`, xml: el('w16cex:commentsExtensible', { ...mc, 'xmlns:w16cex': `${microsoft}/word/2018/wordml/cex`, 'mc:Ignorable': 'w16cex' }, ...extensible) },
  ];
  return out;
}

export const hasCommentRefs = (blocks: Block[]): boolean => {
  let found = false;
  eachText(blocks, (node) => (found ||= !!node.comments?.length));
  return found;
};

export const partOf = (files: Map<string, Uint8Array>, rels: Iterable<{ target: string; type: string }>): PartOf => {
  const all = [...rels];
  return (type) => {
    const bytes = files.get(all.find((rel) => rel.type.endsWith(`/${type}`))?.target ?? '');
    return bytes && children(parseXml(fromUtf8(bytes)))[0];
  };
};
