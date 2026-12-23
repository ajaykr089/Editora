import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addCustomTemplate, getAllTemplates, sanitizeTemplate, TemplatePlugin } from '../TemplatePlugin.native';

const RICH =
  '<h5>Terms</h5><hr><p style="text-align: center">Centred <code>x</code> <s>old</s></p>' +
  '<figure><img src="https://example.com/a.png" alt="Logo" width="80"></figure><table><tbody><tr><td colspan="2">Total</td></tr></tbody></table>';

const HOSTILE = {
  id: 'hostile"><img src=x onerror=alert(1)>',
  name: '<img src=x onerror="window.__hit = 1">Name',
  category: 'Bad"><b>cat</b>',
  description: '<script>window.__hit = 1</script>text',
  html: '<p onclick="alert(1)">Safe</p><img src="x" onerror="window.__hit = 1"><script>window.__hit = 1</script><a href="javascript:alert(1)">go</a>',
};

const plugin = TemplatePlugin();
let history: ReturnType<typeof vi.fn<any[], any>>;

function mountEditor(html: string): HTMLElement {
  const host = document.createElement('div');
  host.className = 'editora-editor';
  host.innerHTML = '<div class="editora-content" contenteditable="true"></div>';
  document.body.append(host);
  const content = host.firstElementChild as HTMLElement;
  content.innerHTML = html;
  return content;
}

function caret(node: Node, offset = 0): void {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const options = () => Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
const buttonNamed = (name: string) => Array.from(document.querySelectorAll('button')).find((item) => item.textContent === name || item.getAttribute('aria-label') === name)!;
const open = (content: HTMLElement) => (plugin.commands as any).insertTemplate({ contentElement: content });
const press = (target: Element, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const pick = (name: string) => options().find((item) => item.textContent!.includes(name))!.click();

function search(value: string): void {
  const field = $<HTMLInputElement>('input[type="search"]');
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

addCustomTemplate({ id: 'rich', name: 'Rich', category: 'Tests', html: RICH });
addCustomTemplate(HOSTILE);

describe('TemplatePlugin', () => {
  beforeEach(() => {
    history = vi.fn(() => true);
    (window as any).execEditorCommand = history;
  });

  afterEach(() => {
    press(document.body, 'Escape');
    document.body.innerHTML = '';
    delete (window as any).__hit;
  });

  it('keeps the formatting a template was written with', () => {
    expect(sanitizeTemplate(RICH)).toBe(RICH);
  });

  it('removes scripts, handlers and script URLs', () => {
    const clean = sanitizeTemplate(HOSTILE.html);
    expect(clean).not.toMatch(/onerror|onclick|script/);
    expect(clean).toContain('<p>Safe</p>');
  });

  it('never runs or renders markup from a template’s name, category, description or HTML', () => {
    open(mountEditor('<p>Text</p>'));
    search('Name');
    expect(options()).toHaveLength(1);
    expect(options()[0].querySelector('img, script, b')).toBeNull();
    expect(options()[0].textContent).toContain('<img src=x onerror="window.__hit = 1">Name');
    expect(buttonNamed(HOSTILE.category)).toBeTruthy();
    const preview = $('[aria-label="Preview"]');
    expect(preview.innerHTML).not.toMatch(/onerror|onclick|script/);
    expect(preview.textContent).toContain('Safe');
    expect((window as any).__hit).toBeUndefined();
  });

  it('inserts after the paragraph the caret is in, as one undo step, and tells the host', () => {
    const content = mountEditor('<p>Before</p><p>After</p>');
    const onInput = vi.fn();
    content.addEventListener('input', onInput);
    caret(content.firstChild!.firstChild!, 3);
    open(content);
    pick('Rich');
    buttonNamed('Insert').click();
    expect(content.innerHTML).toBe(`<p>Before</p>${RICH}<p>After</p>`);
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(history).toHaveBeenCalledTimes(1);
    expect(history).toHaveBeenCalledWith('recordDomTransaction', content, '<p>Before</p><p>After</p>', content.innerHTML);
    expect(document.querySelector('[role="dialog"], .rte-template-dialog')).toBeNull();
  });

  it('takes the place of an empty paragraph', () => {
    const content = mountEditor('<p><br></p>');
    caret(content.firstChild!);
    open(content);
    pick('Rich');
    buttonNamed('Insert').click();
    expect(content.innerHTML).toBe(RICH);
  });

  it('goes after a list, not between its items, and stays inside a table cell', () => {
    const listed = mountEditor('<ul><li>One<ul><li>Inner</li></ul></li><li>Two</li></ul><p>End</p>');
    caret(listed.querySelector('ul ul li')!.firstChild!, 1);
    open(listed);
    pick('Rich');
    buttonNamed('Insert').click();
    expect(listed.children[0].outerHTML).toBe('<ul><li>One<ul><li>Inner</li></ul></li><li>Two</li></ul>');
    expect(listed.children[1].tagName).toBe('H5');

    const table = mountEditor('<table><tbody><tr><td>Cell</td><td>Next</td></tr></tbody></table>');
    caret(table.querySelector('td')!.firstChild!, 4);
    open(table);
    pick('Rich');
    buttonNamed('Insert').click();
    expect(table.querySelectorAll(':scope > table > tbody > tr > td')).toHaveLength(2);
    expect(table.querySelector('td')!.innerHTML).toContain('<h5>Terms</h5>');
  });

  it('leaves the caret in the last line of the template', () => {
    const content = mountEditor('<p>Before</p>');
    caret(content.firstChild!.firstChild!, 6);
    open(content);
    pick('Formal Letter');
    buttonNamed('Insert').click();
    const range = window.getSelection()!.getRangeAt(0);
    expect(range.startContainer.textContent).toBe('Your Name');
    expect(range.startOffset).toBe('Your Name'.length);
  });

  it('asks before replacing a document that has something in it', () => {
    const content = mountEditor('<p>Keep me</p>');
    open(content);
    pick('Rich');
    buttonNamed('Replace document').click();
    expect(content.innerHTML).toBe('<p>Keep me</p>');
    expect(document.body.textContent).toContain('Everything in the document is replaced with “Rich”.');
    buttonNamed('Back').click();
    expect(document.querySelector('[role="listbox"]')).toBeTruthy();
    buttonNamed('Replace document').click();
    buttonNamed('Replace document').click();
    expect(content.innerHTML).toBe(RICH);
    expect(history).toHaveBeenCalledWith('recordDomTransaction', content, '<p>Keep me</p>', RICH);
  });

  it('replaces an empty document without asking', () => {
    const content = mountEditor('<p><br></p>');
    open(content);
    pick('Rich');
    buttonNamed('Replace document').click();
    expect(content.innerHTML).toBe(RICH);
  });

  it('works in the editor whose toolbar was used, whatever is selected elsewhere', () => {
    const first = mountEditor('<p>First</p>');
    const second = mountEditor('<p>Second</p>');
    caret(first.firstChild!.firstChild!, 2);
    open(second);
    pick('Rich');
    buttonNamed('Insert').click();
    expect(first.innerHTML).toBe('<p>First</p>');
    expect(second.innerHTML).toBe(`<p>Second</p>${RICH}`);
  });

  it('can be used from the keyboard, and keeps the search field while typing', () => {
    const content = mountEditor('<p>Text</p>');
    open(content);
    const field = $<HTMLInputElement>('input[type="search"]');
    expect(document.activeElement).toBe(field);
    press(field, 'ArrowDown');
    expect(options()[1].getAttribute('aria-selected')).toBe('true');
    expect(field.getAttribute('aria-activedescendant')).toBe(options()[1].id);
    search('rich');
    expect($('input[type="search"]')).toBe(field);
    expect(options()).toHaveLength(1);
    press(field, 'Enter');
    expect(content.innerHTML).toBe(`<p>Text</p>${RICH}`);
  });

  it('filters by category, and says so when nothing matches', () => {
    open(mountEditor('<p>Text</p>'));
    expect(options()).toHaveLength(getAllTemplates().length);
    buttonNamed('Letters').click();
    expect(options().map((item) => item.textContent)).toEqual(['Formal LetterProfessional business letter template']);
    expect(buttonNamed('Letters').getAttribute('aria-pressed')).toBe('true');
    search('zzz');
    expect($('.rte-template-empty').textContent).toBe('No templates match “zzz”.');
    expect((buttonNamed('Insert') as HTMLButtonElement).disabled).toBe(true);
  });

  it('closes on Escape without touching the document', () => {
    const content = mountEditor('<p>Text</p>');
    open(content);
    press($('input[type="search"]'), 'Escape');
    expect(document.querySelector('.rte-template-dialog')).toBeNull();
    expect(content.innerHTML).toBe('<p>Text</p>');
    expect(history).not.toHaveBeenCalled();
  });
});
