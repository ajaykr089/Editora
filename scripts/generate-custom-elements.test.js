// The generated element data must list attributes a component reads without watching them, and the form
// attributes of form-associated elements: the Svelte and Vue template typings are built from that list, and a
// missing attribute is a type error in a template that works (ui-layout sidebar-label, ui-checkbox name).
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const core = join(__dirname, '../packages/ui-core');
const manifest = JSON.parse(readFileSync(join(core, 'custom-elements.json'), 'utf8'));
const svelte = readFileSync(join(core, 'types/svelte.d.ts'), 'utf8');
const vue = readFileSync(join(core, 'types/vue.d.ts'), 'utf8');

const attributes = (tag) => {
  const declaration = manifest.modules.map((m) => m.declarations[0]).find((d) => d.tagName === tag);
  assert.ok(declaration, `${tag} is in the manifest`);
  return new Map(declaration.attributes.map((a) => [a.name, a.type.text]));
};
/** The body of one element's entry in a generated .d.ts. */
const entry = (dts, tag) => {
  const start = dts.indexOf(`'${tag}': `);
  assert.ok(start >= 0, `${tag} is in the typings`);
  return dts.slice(start, dts.indexOf('\n    }', start));
};

test('attributes read but not observed are listed', () => {
  assert.ok(attributes('ui-layout').has('sidebar-label'));
  assert.ok(attributes('ui-message-scroller').has('jump-label'));
  assert.ok(attributes('ui-tree-item').has('label'));
  assert.match(entry(svelte, 'ui-layout'), /'sidebar-label'\?: string/);
  assert.match(entry(vue, 'ui-layout'), /sidebarLabel\?: string/);
});

test('form-associated elements take name, required and form', () => {
  for (const tag of ['ui-checkbox', 'ui-switch', 'ui-select', 'ui-input', 'ui-slider']) {
    const attrs = attributes(tag);
    for (const name of ['name', 'required', 'form']) assert.ok(attrs.has(name), `${tag} ${name}`);
  }
  assert.ok(attributes('ui-checkbox').has('value'));
  const checkbox = entry(svelte, 'ui-checkbox');
  assert.match(checkbox, /\bname\?: string/);
  assert.match(checkbox, /\brequired\?: boolean/);
  // and they replace the base attribute of the same name, so the element's type wins
  assert.match(checkbox, /^'ui-checkbox': Omit<HTMLAttributes<HTMLElement>, [^>]*'name'/);
});

test('presence flags are boolean, attributes the element fills in are not', () => {
  assert.equal(attributes('ui-tags-input').get('allow-duplicates'), 'boolean');
  assert.equal(attributes('ui-toolbar').get('no-loop'), 'boolean');
  assert.equal(attributes('ui-dropzone').get('surface'), 'string');
});

test('global HTML attributes read by an element stay with the base types', () => {
  // Each reads these with this.getAttribute (role, aria-label, data-auto-role) without observing them.
  assert.ok(!attributes('ui-avatar').has('role'));
  assert.ok(!attributes('ui-badge').has('aria-label'));
  assert.ok(!attributes('ui-item').has('data-auto-role'));
});
