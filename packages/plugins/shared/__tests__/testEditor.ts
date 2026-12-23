import { EDITOR_PLUGINS } from '../editorPlugins';

// jsdom has no layout.
Element.prototype.scrollIntoView ??= () => {};
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();
globalThis.DOMRect ??= class { x = 0; y = 0; width = 0; height = 0; top = 0; left = 0; right = 0; bottom = 0; } as any;
(globalThis as any).CSS ??= {};
CSS.escape ??= (text: string) => text.replace(/[^\w-]/g, '\\$&');

/** An editor as the wrappers build it, with its plugins, for tests in jsdom. */
export function testEditor(html: string, plugins: any[]) {
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', 'true');
  root.innerHTML = `<div class="rte-content" contenteditable="true">${html}</div>`;
  (root as any)[EDITOR_PLUGINS] = plugins;
  document.body.append(root);
  const editor = root.firstElementChild as HTMLElement;
  plugins.forEach((plugin) => plugin.init?.(plugin.config));
  const run = (command: string, value?: unknown) => {
    const plugin = plugins.find((item) => item.commands?.[command]);
    return plugin.commands[command](value, { contentElement: editor, editorElement: root });
  };
  /** The caret before `text`, or `text` selected. */
  const select = (text: string, caret = false) => {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text; node; node = walker.nextNode() as Text) {
      const at = node.data.indexOf(text);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, caret ? at : at + text.length);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
      return;
    }
    throw new Error(`No "${text}"`);
  };
  return { root, editor, run, select };
}
