import { afterEach, describe, expect, it, vi } from 'vitest';
import { EDITOR_PLUGINS } from '../../../shared/editorPlugins';
import { PIIRedactionPlugin, type PIIFinding, type PIIRedactionPluginOptions, type PIIRedactionStats } from '../PIIRedactionPlugin.native';

let live: any[] = [];
function setup(html: string, options: PIIRedactionPluginOptions = {}) {
  const plugin = PIIRedactionPlugin({ enableRealtime: false, ...options }) as any;
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', 'true');
  root.innerHTML = `<div class="rte-content" contenteditable="true">${html}</div>`;
  (root as any)[EDITOR_PLUGINS] = [plugin];
  document.body.append(root);
  const editor = root.firstElementChild as HTMLElement;
  plugin.init(undefined);
  live.push(plugin);
  const context = { contentElement: editor };
  const read = () => {
    let out: { findings: PIIFinding[]; stats: PIIRedactionStats } | undefined;
    plugin.commands.getPIIRedactionFindings((findings: PIIFinding[], stats: PIIRedactionStats) => (out = { findings, stats }), context);
    return out!;
  };
  const scan = async () => {
    await plugin.commands.runPIIScan(undefined, context);
    return read().findings;
  };
  const redact = () => plugin.commands.redactAllPII(undefined, context);
  return { plugin, root, editor, context, read, scan, redact };
}

afterEach(() => {
  live.forEach((plugin) => plugin.destroy());
  live = [];
  document.body.innerHTML = '';
});

describe('what redaction leaves behind', () => {
  it('takes an address out of the link, the tooltip and the picture description too', async () => {
    const { editor, scan, redact } = setup(
      '<p><a href="mailto:john%40example.com" title="Mail john@example.com">Write to John</a> <img src="data:image/gif;base64,R0lGODlh" alt="john@example.com"></p>',
    );
    expect((await scan()).map((finding) => finding.location)).toEqual(['link', 'description', 'description']);
    await redact();
    expect(editor.innerHTML).not.toMatch(/john(@|%40)example/);
    expect(editor.querySelector('a')).toBeNull();
    expect(editor.textContent).toContain('Write to John');
    expect(await scan()).toEqual([]);
  });

  it('finds a value that formatting splits', async () => {
    const { editor, scan, redact } = setup('<p>Mail jo<strong>hn@exam</strong>ple.com now, card 4111 <em>1111 1111</em> 1111</p>');
    expect((await scan()).map((finding) => finding.match)).toEqual(['john@example.com', '4111 1111 1111 1111']);
    await redact();
    expect(editor.textContent).toBe('Mail [REDACTED:EMAIL] now, card [REDACTED:CREDIT-CARD]');
  });

  it('does not join the end of one paragraph to the start of the next', async () => {
    const { scan } = setup('<p>415-555</p><p>-0100</p><p>a@b<br>.com</p>');
    expect(await scan()).toEqual([]);
  });

  it('looks inside code, where keys usually are, unless told not to', async () => {
    const html = '<pre><code>key=sk-ABCDEF1234567890ABCDEF1234567890AB</code></pre>';
    expect(await setup(html).scan()).toHaveLength(1);
    expect(await setup(html, { skipInCodeBlocks: true }).scan()).toEqual([]);
  });

  it('redacts more matches than the panel lists', async () => {
    const { editor, scan, redact } = setup(Array.from({ length: 9 }, (_, index) => `<p>p${index}@example.com</p>`).join(''), { maxFindings: 3 });
    expect(await scan()).toHaveLength(3);
    await redact();
    expect(editor.innerHTML).not.toContain('@');
  });
});

describe('detectors', () => {
  it.each([
    ['(555) 123-4567', 'phone'],
    ['+44 20 7946 0958', 'phone'],
    ['555-123-4567', 'phone'],
    ['GB29 NWBK 6016 1331 9268 19', 'iban'],
    ['DE89370400440532013000', 'iban'],
    ['123-45-6789', 'ssn'],
    ['192.168.10.24', 'ipv4'],
  ])('finds %s whole', async (value, type) => {
    const { scan } = setup(`<p>See ${value}.</p>`);
    expect((await scan()).map((finding) => [finding.match, finding.type])).toEqual([[value, type]]);
  });

  it.each(['On 2024-12-22', 'GB29 NWBK 6016 1331 9268 18', '4111 1111 1111 1112 total', 'version 1.2.3'])('leaves %s alone', async (value) => {
    expect((await setup(`<p>${value}</p>`).scan()).filter((finding) => finding.type !== 'phone')).toEqual([]);
  });

  it('does not take a record number in an attribute for a phone number', async () => {
    expect(await setup('<p data-id="5551234567">Text</p>').scan()).toEqual([]);
  });
});

describe('commands', () => {
  it('redacts one finding and leaves the others', async () => {
    const { plugin, editor, context, scan } = setup('<p>a@example.com and a@example.com</p>');
    const findings = await scan();
    await plugin.commands.redactPIIFinding(findings[1].id, context);
    expect(editor.textContent).toBe('a@example.com and [REDACTED:EMAIL]');
  });

  it('does nothing in a read-only editor', async () => {
    const { editor, scan, redact } = setup('<p>a@example.com</p>');
    editor.setAttribute('contenteditable', 'false');
    await scan();
    expect(await redact()).toBe(false);
    expect(editor.textContent).toBe('a@example.com');
  });

  it('applies options changed later', async () => {
    const { plugin, context, scan } = setup('<p>a@example.com</p>');
    plugin.commands.setPIIRedactionOptions({ detectors: { email: false } }, context);
    expect(await scan()).toEqual([]);
  });

  it('hands out copies of its findings', async () => {
    const { scan, read } = setup('<p>a@example.com</p>');
    const findings = await scan();
    findings[0].match = 'changed';
    findings.push(findings[0]);
    expect(read().findings.map((finding) => finding.match)).toEqual(['a@example.com']);
  });

  it('masks in a way that is not found again', async () => {
    const { scan, redact, editor } = setup('<p>audit-team@example.com, 555-123-4567, 123-45-6789</p>', { redactionMode: 'mask', maskChar: '-' });
    await scan();
    await redact();
    expect(editor.textContent).toContain('[at]');
    expect(await scan()).toEqual([]);
  });

  it('checks the text when the panel opens instead of saying that nothing was found', async () => {
    const { plugin, context } = setup('<p>a@example.com</p>');
    plugin.commands.togglePIIRedactionPanel(true, context);
    const panel = document.querySelector('.rte-pii-redaction-panel')!;
    await vi.waitFor(() => expect(panel.querySelectorAll('.rte-pii-redaction-item')).toHaveLength(1));
    expect(panel.textContent).toContain('Names, street addresses');
  });
});

describe('two editors', () => {
  it('keeps their options and findings apart', async () => {
    const one = setup('<p>a@example.com 192.168.10.24</p>', { detectors: { ipv4: false } });
    const two = setup('<p>b@example.com 192.168.10.24</p>', { detectors: { email: false }, labels: { panelTitle: 'Second' } });
    two.editor.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect((await one.scan()).map((finding) => finding.type)).toEqual(['email']);
    expect((await two.scan()).map((finding) => finding.type)).toEqual(['ipv4']);
    two.plugin.commands.togglePIIRedactionPanel(true, two.context);
    expect(document.querySelector('.rte-pii-redaction-panel.show h2')!.textContent).toBe('Second');
  });

  it('stays out of an editor that does not use it, and of keys pressed outside any editor', async () => {
    const { editor } = setup('<p>a@example.com</p>');
    const other = document.createElement('div');
    other.setAttribute('data-editora-editor', 'true');
    other.innerHTML = '<div class="rte-content" contenteditable="true"><p>b@example.com</p></div><button>Out</button>';
    (other as any)[EDITOR_PLUGINS] = [];
    document.body.append(other);
    for (const target of [other.querySelector('.rte-content')!, document.body]) {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, altKey: true, shiftKey: true, bubbles: true }));
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', ctrlKey: true, altKey: true, shiftKey: true, bubbles: true }));
    }
    await Promise.resolve();
    expect(other.textContent).toContain('b@example.com');
    expect(editor.textContent).toBe('a@example.com');
    expect(document.querySelector('.rte-pii-redaction-panel.show')).toBeNull();
  });

  it('takes its panel away with the editor', async () => {
    const { plugin, root, context } = setup('<p>a@example.com</p>');
    plugin.commands.togglePIIRedactionPanel(true, context);
    root.remove();
    await vi.waitFor(() => expect(document.querySelector('.rte-pii-redaction-panel')).toBeNull());
  });
});
