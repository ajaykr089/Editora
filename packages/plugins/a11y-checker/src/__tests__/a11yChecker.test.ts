import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { A11yCheckerPlugin, type A11yCheckerPluginOptions } from '../A11yCheckerPlugin.native';

let history: ReturnType<typeof vi.fn<any[], any>>;

function mountEditor(html: string, editable = 'true'): HTMLElement {
  const host = document.createElement('div');
  host.className = 'editora-editor';
  host.innerHTML = '<div class="editora-content" tabindex="0"></div>';
  document.body.append(host);
  const content = host.firstElementChild as HTMLElement;
  content.setAttribute('contenteditable', editable);
  content.innerHTML = html;
  return content;
}

async function toggle(content: HTMLElement, options?: A11yCheckerPluginOptions): Promise<void> {
  const before = Boolean(panel(content));
  (A11yCheckerPlugin(options).commands as any).toggleA11yChecker(undefined, { contentElement: content });
  await vi.waitFor(() => expect(Boolean(panel(content))).toBe(!before));
}
async function open(html: string, options?: A11yCheckerPluginOptions, editable?: string): Promise<HTMLElement> {
  const content = mountEditor(html, editable);
  await toggle(content, options);
  return content;
}
const panel = (content: HTMLElement) => content.parentElement!.querySelector<HTMLElement>('.rte-a11y-panel');
const issues = (content: HTMLElement) => Array.from(panel(content)!.querySelectorAll<HTMLElement>('.rte-a11y-issue'));
const rules = (content: HTMLElement) => issues(content).map((item) => item.dataset.rule);
const issue = (content: HTMLElement, rule: string) => issues(content).find((item) => item.dataset.rule === rule)!;
const expand = (item: HTMLElement) => item.querySelector<HTMLElement>('.rte-a11y-toggle')!.click();
const settle = () => new Promise((resolve) => setTimeout(resolve, 450));

describe('A11yCheckerPlugin', () => {
  beforeEach(() => {
    history = vi.fn(() => true);
    (window as any).execEditorCommand = history;
  });

  afterEach(() => {
    document.querySelectorAll<HTMLElement>('.rte-docked-close').forEach((item) => item.click());
    document.body.innerHTML = '';
  });

  it('finds what the old checker scored 100/100', async () => {
    const content = await open(
      '<p style="color: #eeeeee">Nearly invisible</p><p><strong>Looks like a heading</strong></p><p>Text</p><img src="a.png" alt="IMG_0042.jpg">',
    );
    expect(rules(content)).toEqual(expect.arrayContaining(['text-contrast', 'heading-fake', 'image-alt-filename']));
  });

  it('does not flag link text that only contains a generic word', async () => {
    const content = await open('<p>See the <a href="/a">LinkedIn page</a> and <a href="/b">where to find us</a>.</p>');
    expect(rules(content)).toEqual([]);
  });

  it('never claims that content conforms to WCAG', async () => {
    const content = await open('<p>Fine.</p>');
    const text = panel(content)!.textContent!;
    expect(text).toContain('No problems found');
    expect(text).toContain('Automatic checks find some problems, not all');
    expect(text).not.toMatch(/meets|complian|conform|score/i);
  });

  it('writes nothing into the document while it is open, and nothing is left after', async () => {
    const html = '<p>Text</p><p><a href="/x">click here</a></p>';
    const content = await open(html);
    expand(issues(content)[0]);
    expect(content.innerHTML).toBe(html);
    await toggle(content);
    expect(panel(content)).toBeNull();
    expect(content.innerHTML).toBe(html);
    expect(content.parentElement!.children).toHaveLength(1);
    expect(content.parentElement!.hasAttribute('data-rte-docked')).toBe(false);
  });

  it('a fix is one undo step, reaches the host at once and moves on to the next problem', async () => {
    const before = '<h2></h2><p>Text</p><p><a href="/x"></a>More</p>';
    const content = await open(before);
    const onInput = vi.fn();
    content.addEventListener('input', onInput);
    expand(issue(content, 'heading-empty'));
    issue(content, 'heading-empty').querySelector<HTMLElement>('.rte-a11y-button')!.click();
    expect(content.innerHTML).toBe('<p>Text</p><p><a href="/x"></a>More</p>');
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(history).toHaveBeenCalledTimes(1);
    expect(history).toHaveBeenCalledWith('recordDomTransaction', content, before, content.innerHTML);
    expect(rules(content)).toEqual(['link-empty']);
    expect(document.activeElement).toBe(issue(content, 'link-empty').querySelector('.rte-a11y-toggle'));
    expect(panel(content)!.querySelector('[role="status"]')!.textContent).toBe('Fixed. 1 error.');
  });

  it('takes the text a fix needs from the person, as text', async () => {
    const content = await open('<img src="a.png">');
    expand(issues(content)[0]);
    const field = issues(content)[0].querySelector('input')!;
    const enter = () => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    enter();
    expect(history).not.toHaveBeenCalled();
    field.value = 'A "cat" <b>';
    enter();
    expect(content.querySelector('img')!.getAttribute('alt')).toBe('A "cat" <b>');
    expect(history).toHaveBeenCalledTimes(1);
  });

  it('keeps the merged cells of a table it gives headers', async () => {
    const content = await open('<table><tbody><tr><td colspan="2">Name</td><td>Size</td></tr><tr><td>A</td><td>B</td><td>3</td></tr></tbody></table>');
    expand(issue(content, 'table-headers'));
    issue(content, 'table-headers').querySelector<HTMLElement>('.rte-a11y-button')!.click();
    expect(content.querySelector('thead th')!.getAttribute('colspan')).toBe('2');
  });

  it('follows the document, and keeps a half-written description while it does', async () => {
    const content = await open('<img src="a.png"><p>Text</p>');
    expand(issues(content)[0]);
    const field = issues(content)[0].querySelector('input')!;
    field.value = 'Half';
    content.querySelector('p')!.textContent = 'Other text';
    await settle();
    expect(issues(content)[0].querySelector('input')).toBe(field);
    content.insertAdjacentHTML('beforeend', '<h3></h3>');
    await settle();
    expect(rules(content)).toContain('heading-empty');
  });

  it('does not edit something that has gone from the document', async () => {
    const content = await open('<h2></h2><p>Text</p>');
    const item = issue(content, 'heading-empty');
    expand(item);
    content.innerHTML = '<p>Text</p>';
    item.querySelector<HTMLElement>('.rte-a11y-button')!.click();
    expect(history).not.toHaveBeenCalled();
    expect(rules(content)).toEqual([]);
  });

  it('fixes the document as it is now, not as it was when the list was drawn', async () => {
    const content = await open('<p>- One</p><p>- Two</p><p>End</p>');
    const button = issue(content, 'list-fake').querySelector<HTMLElement>('.rte-a11y-button')!;
    // The second line is replaced by another one: the same problem and message, other paragraphs.
    content.children[1].outerHTML = '<p>- New</p>';
    button.click();
    expect(content.innerHTML).toBe('<ul><li>One</li><li>New</li></ul><p>End</p>');
  });

  it('never submits the form of the page the editor is in', async () => {
    const form = document.createElement('form');
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    form.addEventListener('submit', onSubmit);
    const content = await open('<h2></h2><p>Text</p><img src="a.png">');
    form.append(content.parentElement!);
    document.body.append(form);
    expect(form.querySelector('form')).toBeNull();
    const field = issue(content, 'image-alt-missing').querySelector('input')!;
    field.value = 'Cat';
    issue(content, 'image-alt-missing').querySelectorAll<HTMLElement>('.rte-a11y-button').forEach((button) => button.click());
    issue(content, 'heading-empty').querySelector<HTMLElement>('.rte-a11y-button')!.click();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('goes away with the editor it belongs to', async () => {
    const content = await open('<h2></h2>');
    const host = content.parentElement!;
    host.remove();
    window.dispatchEvent(new Event('resize'));
    expect(host.querySelector('.rte-docked-panel')).toBeNull();
  });

  it('lists problems but offers no fixes where the text cannot be edited', async () => {
    const content = await open('<h2></h2><p>Text</p>', undefined, 'false');
    expect(rules(content)).toEqual(['heading-empty']);
    expect(panel(content)!.querySelector('.rte-a11y-button, input')).toBeNull();
  });

  it('takes the options of checkContent', async () => {
    const content = await open('<h1>Title</h1><h2></h2><p>Text</p>', { minHeadingLevel: 2, rules: { 'heading-empty': 'off' } });
    expect(rules(content)).toEqual(['heading-too-high']);
  });

  it('two editors have their own panels; Escape closes one and gives the focus back to its text', async () => {
    const first = await open('<h2></h2>');
    const second = await open('<h3></h3><p><a href="/x"></a></p>');
    expect(issues(first)).toHaveLength(1);
    expect(issues(second)).toHaveLength(2);
    expect(panel(second)!.contains(document.activeElement)).toBe(true);
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(panel(second)).toBeNull();
    expect(panel(first)).toBeTruthy();
    expect(document.activeElement).toBe(second);
  });

  it('two quick presses do not open it twice', async () => {
    const content = mountEditor('<h2></h2>');
    const { toggleA11yChecker } = A11yCheckerPlugin().commands as any;
    toggleA11yChecker(undefined, { contentElement: content });
    toggleA11yChecker(undefined, { contentElement: content });
    await settle();
    expect(document.querySelectorAll('.rte-a11y-panel')).toHaveLength(1);
  });

  it('shows what a message says as text', async () => {
    const content = await open('<p><strong>&lt;img src=x onerror=alert(1)&gt;</strong></p><p>Text</p>');
    expect(panel(content)!.querySelector('img')).toBeNull();
  });
});
