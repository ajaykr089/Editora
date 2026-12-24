import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RichTextEditorElement } from '../RichTextEditor';
import { PluginLoader } from '../../config/PluginLoader';

// A starting document that is only a table, a picture or a line was put in a paragraph. Browsers end the paragraph in
// front of those, so the document opened with an empty line above it and one below, and was saved like that.

async function open(html: string) {
  const el = document.createElement('editora-editor') as any;
  el.innerHTML = html;
  document.body.appendChild(el);
  for (let i = 0; i < 40 && !el.querySelector('.editora-content'); i++) await new Promise((r) => setTimeout(r, 25));
  return el.querySelector('.editora-content') as HTMLElement;
}

describe('<editora-editor> opens a document of one block as it is', () => {
  beforeAll(() => {
    (RichTextEditorElement as any).__globalPluginLoader = new PluginLoader();
    if (!customElements.get('editora-editor')) customElements.define('editora-editor', RichTextEditorElement);
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it.each([
    ['a table', '<table><tbody><tr><td>a</td></tr></tbody></table>'],
    ['a line', '<hr>'],
    ['a picture', '<figure><img src="https://e.test/a.png"></figure>'],
    ['a list', '<ul><li>a</li></ul>'],
  ])('%s', async (_name, html) => {
    expect((await open(html)).innerHTML).toBe(html);
  });

  it('still puts text in a paragraph', async () => {
    expect((await open('some <b>text</b>')).innerHTML).toBe('<p>some <b>text</b></p>');
  });
});
