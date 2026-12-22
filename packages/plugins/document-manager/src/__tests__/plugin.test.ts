import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { read } from '@editora/rich-text-convert';
import { readDocx, writeDocx } from '@editora/docx';
import { DocumentManagerPlugin } from '../DocumentManagerPlugin.native';
import { DEFAULT_CONFIG, setDocumentManagerConfig, type DocumentManagerConfig } from '../constants';

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
let saved: Array<{ name: string; blob: Blob }>;
let history: Array<{ before: string; after: string }>;

function editor(html: string, attributes = 'contenteditable="true"'): HTMLElement {
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', '');
  root.innerHTML = `<div class="rte-content" ${attributes}>${html}</div>`;
  document.body.appendChild(root);
  return root.firstElementChild as HTMLElement;
}
const card = () => document.querySelector<HTMLElement>('.rte-docmgr-card');
const button = (label: string) => Array.from(card()?.querySelectorAll('button') ?? []).find((one) => one.textContent === label || one.getAttribute('aria-label') === label);
const settled = () => vi.waitFor(() => expect(card()?.dataset.kind).toMatch(/success|warning|error|question/), { timeout: 5000 });
const run = (command: string, content: HTMLElement, config?: Partial<DocumentManagerConfig>) =>
  (DocumentManagerPlugin(config).commands as any)[command](undefined, { contentElement: content });

async function wordFile(html: string, name = 'notes.docx', options = {}): Promise<File> {
  const { data } = await writeDocx(read(html, 'html') as never, options);
  return new File([data as Uint8Array<ArrayBuffer>], name);
}
/** Run the import command and choose `file` in its dialog. */
async function choose(content: HTMLElement, file: File, config?: Partial<DocumentManagerConfig>, meanwhile?: () => void) {
  expect(run('importWord', content, config)).toBe(true);
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, 'files', { value: [file] });
  input.dispatchEvent(new Event('change'));
  meanwhile?.();
  await settled();
}

beforeEach(() => {
  saved = [];
  history = [];
  let blob: Blob;
  URL.createObjectURL = vi.fn((made: Blob) => ((blob = made), 'blob:x')) as never;
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, blob });
  });
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  (window as any).execEditorCommand = (command: string, _editor: HTMLElement, before: string, after: string) => {
    if (command === 'recordDomTransaction') history.push({ before, after });
    return true;
  };
  setDocumentManagerConfig({ ...DEFAULT_CONFIG, apiUrl: undefined, fileName: undefined, pdf: undefined });
});
afterEach(() => {
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
  delete (window as any).execEditorCommand;
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('export', () => {
  it('saves the editor the command was given in, named after its heading', async () => {
    editor('<h1>Wrong</h1>');
    const content = editor('<h1>Q3: plan/review?</h1><p>Text</p>');
    expect(await run('exportWord', content)).toBe(true);
    expect(saved[0].name).toBe('Q3 plan review.docx');
    expect(card()?.dataset.kind).toBe('success');
    expect(card()?.textContent).toContain('Saved Q3 plan review.docx');
    await run('exportPdf', content);
    expect(saved[1].name).toBe('Q3 plan review.pdf');
    expect(document.querySelectorAll('.rte-docmgr-card')).toHaveLength(1);
  });

  it('refuses to guess between two editors, and exports a read-only one', async () => {
    editor('<p>a</p>');
    const locked = editor('<p>b</p>', 'contenteditable="false"');
    expect((DocumentManagerPlugin().commands as any).exportWord()).toBe(false);
    expect(saved).toEqual([]);
    expect(await run('exportPdf', locked)).toBe(true);
    expect(saved).toHaveLength(1);
  });

  it('uses the options of the editor over the shared ones', async () => {
    setDocumentManagerConfig({ fileName: 'shared', pdf: { page: 'letter' } });
    const onExport = vi.fn();
    const content = editor('<p>a</p>');
    await run('exportPdf', content, { fileName: () => 'own.PDF', pdf: async () => ({ page: { width: 300, height: 400 }, compress: false }), onExport });
    expect(saved[0].name).toBe('own.PDF');
    expect(onExport).toHaveBeenCalledWith({ format: 'pdf', filename: 'own.PDF', warnings: [], editor: content });
  });

  it('lists what was lost, and does not start twice', async () => {
    const content = editor('<p>a <span data-track-change="insert">b</span></p><p style="line-height:2">c</p>');
    const [first, second] = [run('exportWord', content), run('exportWord', content)];
    expect(await second).toBe(false);
    expect(await first).toBe(true);
    expect(saved).toHaveLength(1);
    expect(card()?.dataset.kind).toBe('warning');
    expect(card()?.querySelectorAll('li')).toHaveLength(1);
    expect(card()?.textContent).toContain('Line spacing was not kept.');
  });

  it('asks before it saves a PDF with text that cannot be read', async () => {
    const content = editor('<p>नमस्ते</p>');
    await run('exportPdf', content);
    expect(saved).toEqual([]);
    expect(card()?.dataset.kind).toBe('question');
    expect(card()?.getAttribute('role')).toBe('alertdialog');
    expect(document.activeElement).toBe(button('Print…'));
    expect(card()?.textContent).toContain('of their script: Devanagari.');
    button('Download anyway')!.click();
    expect(saved).toHaveLength(1);
    expect(card()?.textContent).toContain('Saved document.pdf');
    expect(card()?.textContent).not.toMatch(/pass |fallback/);
  });

  it('says why a file could not be made', async () => {
    const content = editor('<p>a</p>');
    expect(await run('exportWord', content, { useClientSideFallback: false })).toBe(false);
    expect(card()?.dataset.kind).toBe('error');
    expect(card()?.textContent).toContain('no API is configured');
    expect(card()?.textContent).not.toMatch(/console/i);
  });
});

describe('import', () => {
  it('puts the file into the editor the command came from, as one undo step the app hears about', async () => {
    const other = editor('<p>other</p>');
    const content = editor('<p>before</p>');
    const heard = vi.fn();
    const onImport = vi.fn();
    content.parentElement!.addEventListener('input', heard);
    const file = await wordFile('<h1>Title</h1><p><strong>Bold</strong> <a href="https://a.test/">link</a></p>', 'notes.docx', { header: 'Top' });
    await choose(content, file, { onImport }, () => other.focus());
    expect(content.querySelector('h1')?.textContent).toBe('Title');
    expect(content.querySelector('a')?.getAttribute('href')).toBe('https://a.test/');
    expect(other.innerHTML).toBe('<p>other</p>');
    expect(history).toEqual([{ before: '<p>before</p>', after: content.innerHTML }]);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(card()?.textContent).toContain('The header was left out');
    expect(onImport.mock.calls[0][0].layout.header).toBeTruthy();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it('can be undone from the card, until the new text is edited', async () => {
    const content = editor('<p>before</p>');
    const file = await wordFile('<p>new</p>');
    await choose(content, file);
    button('Undo import')!.click();
    expect(content.innerHTML).toBe('<p>before</p>');
    expect(history).toHaveLength(2);

    await choose(content, file);
    content.querySelector('p')!.append(' more');
    await vi.waitFor(() => expect(button('Undo import')).toBeUndefined());
    expect(content.textContent).toBe('new more');
  });

  it('offers no undo when the editor was empty', async () => {
    await choose(editor('<p><br></p>'), await wordFile('<p>new</p>'));
    expect(button('Undo import')).toBeUndefined();
  });

  it('changes nothing when the file is not a Word file, or the document was locked meanwhile', async () => {
    const content = editor('<p>before</p>');
    await choose(content, new File(['plain'], 'fake.docx'));
    expect(card()?.dataset.kind).toBe('error');
    await choose(content, await wordFile('<p>new</p>'), {}, () => content.setAttribute('contenteditable', 'false'));
    expect(card()?.textContent).toContain('read-only');
    expect(content.innerHTML).toBe('<p>before</p>');
    expect(history).toEqual([]);
    expect(run('importWord', content)).toBe(false);
  });

  it('gives comments to the comments plugin, and new ids when the file is imported again', async () => {
    const content = editor('<p></p>');
    const threads: any[] = [];
    (content.parentElement as any)[Symbol.for('editora.comments')] = { get: () => threads, add: (more: any[]) => threads.push(...more) };
    const comments = [{ id: 'a', author: { id: 'u', name: 'Ann' }, text: 'Why?', createdAt: '2026-01-01T00:00:00.000Z', resolved: false, replies: [] }];
    const file = await wordFile('<p>One <span data-comment-id="a">two</span></p>', 'c.docx', { comments });
    await choose(content, file);
    await choose(content, file);
    expect(threads).toHaveLength(2);
    expect(threads[0].id).not.toBe(threads[1].id);
    expect(content.querySelector('[data-comment-id]')?.getAttribute('data-comment-id')).toBe(threads[1].id);

    await run('exportWord', content);
    const bytes = await new Promise<ArrayBuffer>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(saved[0].blob);
    });
    expect((await readDocx(bytes)).comments.some((thread) => thread.text === 'Why?')).toBe(true);
  });

  it('says that comments were left out when the editor has no comments', async () => {
    const comments = [{ id: 'a', author: { id: 'u', name: 'Ann' }, text: 'Why?', createdAt: '2026-01-01T00:00:00.000Z', resolved: false, replies: [] }];
    await choose(editor('<p></p>'), await wordFile('<p>One <span data-comment-id="a">two</span></p>', 'c.docx', { comments }));
    expect(card()?.textContent).toContain('A comment was left out');
  });
});

describe('the message card', () => {
  it('closes with Escape and gives the focus back', async () => {
    const content = editor('<p>नमस्ते</p>');
    content.tabIndex = 0;
    content.focus();
    await run('exportPdf', content);
    button('Print…')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(content);
  });

  it('shows names from a file as text', async () => {
    await choose(editor('<p></p>'), new File(['x'], '<img src=x onerror=1>.docx'));
    expect(card()?.querySelector('img')).toBeNull();
    expect(card()?.textContent).toContain('<img src=x');
  });
});
