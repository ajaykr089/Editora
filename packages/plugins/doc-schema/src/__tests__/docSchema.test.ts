import { afterEach, describe, expect, it } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { DocSchemaPlugin } from '../DocSchemaPlugin.native';

const schema = (strictOrder: boolean) => ({
  defaultSchemaId: 's',
  schemas: [{ id: 's', label: 'S', strictOrder, allowUnknownHeadings: false, sections: [{ title: 'Scope' }, { title: 'Terms' }, { title: 'End' }] }],
});
const issuesOf = (html: string) => {
  const { run } = testEditor(html, [DocSchemaPlugin(schema(true))]);
  run('runDocSchemaValidation');
  let state: any;
  run('getDocSchemaState', (value: any) => (state = value));
  return state.issues.map((issue: any) => issue.type);
};
const outline = (editor: HTMLElement) => Array.from(editor.children).map((element) => `${element.tagName}:${element.textContent}`);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('document schema', () => {
  it('leaves the title and subheadings to the author', () => {
    const rest = '<h2>Scope</h2><h3>In scope</h3><h2>Terms</h2><h2>End</h2>';
    expect(issuesOf(`<h1>Contract with Acme</h1>${rest}`)).toEqual([]);
    expect(issuesOf(`${rest}<h2>Extra</h2>`)).toEqual(['unknown-heading']);
  });

  it('puts a missing section after the whole section before it', () => {
    const { editor, run } = testEditor('<h2>Scope</h2><p>a</p><h3>Detail</h3><p>b</p>', [DocSchemaPlugin(schema(true))]);
    run('insertMissingDocSchemaSections');
    expect(outline(editor).slice(0, 5)).toEqual(['H2:Scope', 'P:a', 'H3:Detail', 'P:b', 'H2:Terms']);
  });

  it('never puts a heading inside a paragraph or a list', () => {
    const { editor, run, select } = testEditor('<ul><li><p>item</p></li></ul><p>last</p>', [DocSchemaPlugin(schema(false))]);
    select('item', true);
    run('insertMissingDocSchemaSections');
    expect(outline(editor).slice(0, 2)).toEqual(['UL:item', 'H2:Scope']);
    expect(editor.querySelector('ul h2, p h2')).toBeNull();
  });
});
