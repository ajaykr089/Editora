import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plugin } from '@editora/core';
import { ApprovalWorkflowPlugin } from '../../approval-workflow/src/ApprovalWorkflowPlugin.native';
import { BlocksLibraryPlugin } from '../../blocks-library/src/BlocksLibraryPlugin.native';
import { CitationsPlugin } from '../../citations/src/CitationsPlugin.native';
import { ConditionalContentPlugin } from '../../conditional-content/src/ConditionalContentPlugin.native';
import { ContentRulesPlugin } from '../../content-rules/src/ContentRulesPlugin.native';
import { DataBindingPlugin } from '../../data-binding/src/DataBindingPlugin.native';
import { DocSchemaPlugin } from '../../doc-schema/src/DocSchemaPlugin.native';
import { FindReplacePlugin } from '../../find-replace/src/FindReplacePlugin.native';
import { MarkdownShortcutsPlugin } from '../../markdown-shortcuts/src/MarkdownShortcutsPlugin.native';
import { MediaManagerPlugin } from '../../media-manager/src/MediaManagerPlugin.native';
import { getMediaController } from '../../media-manager/src/ui/mediaController';
import { MentionPlugin } from '../../mentions/src/MentionPlugin.native';
import { PIIRedactionPlugin } from '../../pii-redaction/src/PIIRedactionPlugin.native';
import { SlashCommandsPlugin } from '../../slash-commands/src/SlashCommandsPlugin.native';
import { SmartPastePlugin } from '../../smart-paste/src/SmartPastePlugin.native';
import { TrackChangesPlugin } from '../../track-changes/src/TrackChangesPlugin.native';
import { TranslationWorkflowPlugin } from '../../translation-workflow/src/TranslationWorkflowPlugin.native';
import { VersionDiffPlugin } from '../../version-diff/src/VersionDiffPlugin.native';

// The editors run `destroy` once for every `init`. A plugin object can serve several editors on a page, so the end of
// one editor must leave the others as they were, and the same object must work again when an editor starts anew.

const EDITOR_PLUGINS = Symbol.for('editora.plugins');

type Editor = { root: HTMLElement; content: HTMLElement; plugin: Plugin; context: any };

/** What the React editor does: the root lists its plugins, `init` gets the plugin's config, `destroy` the root. */
function start(plugin: Plugin, html = '<p>Some text</p>'): Editor {
  const root = document.createElement('div');
  root.className = 'rte-editor';
  root.setAttribute('data-editora-editor', '');
  root.innerHTML = `<div class="rte-toolbar"></div><div class="rte-content" contenteditable="true">${html}</div>`;
  document.body.appendChild(root);
  (root as any)[EDITOR_PLUGINS] = [plugin];
  const content = root.querySelector<HTMLElement>('.rte-content')!;
  plugin.initialize?.(plugin.config);
  plugin.init?.(plugin.config);
  return { root, content, plugin, context: { editorElement: root, contentElement: content } };
}

function end(editor: Editor): void {
  editor.plugin.destroy?.({ editorElement: editor.root });
  editor.root.remove();
}

const run = (editor: Editor, command: string, value?: unknown) => (editor.plugin.commands as any)[command](value, editor.context);

function caret(node: Node, offset: number): void {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Type `text` into the editor's paragraph as the browser reports it. */
function type(editor: Editor, text: string): void {
  editor.content.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  const node = editor.content.querySelector('p')!.firstChild as Text;
  node.data = text;
  caret(node, text.length);
  editor.content.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text.slice(-1) }));
}

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const factories: Record<string, () => Plugin> = {
  approvalWorkflow: () => ApprovalWorkflowPlugin(),
  blocksLibrary: () => BlocksLibraryPlugin(),
  citations: () => CitationsPlugin(),
  conditionalContent: () => ConditionalContentPlugin(),
  contentRules: () => ContentRulesPlugin(),
  dataBinding: () => DataBindingPlugin(),
  docSchema: () => DocSchemaPlugin(),
  findReplace: () => FindReplacePlugin(),
  markdownShortcuts: () => MarkdownShortcutsPlugin(),
  mentions: () => MentionPlugin({ items: [{ id: 'ana', label: 'Ana' }] }),
  piiRedaction: () => PIIRedactionPlugin(),
  slashCommands: () => SlashCommandsPlugin(),
  smartPaste: () => SmartPastePlugin(),
  trackChanges: () => TrackChangesPlugin(),
  translationWorkflow: () => TranslationWorkflowPlugin(),
  versionDiff: () => VersionDiffPlugin(),
};

const panelCommands: Record<string, string> = {
  approvalWorkflow: 'toggleApprovalWorkflowPanel',
  blocksLibrary: 'toggleBlocksLibraryPanel',
  citations: 'toggleCitationsPanel',
  contentRules: 'toggleContentRulesPanel',
  docSchema: 'toggleDocSchemaPanel',
  findReplace: 'openFindReplace',
  piiRedaction: 'togglePIIRedactionPanel',
  smartPaste: 'toggleSmartPastePanel',
  translationWorkflow: 'toggleTranslationWorkflowPanel',
};

beforeEach(() => {
  (document as any).execCommand ??= () => false;
  (Element.prototype as any).scrollIntoView ??= () => {};
  (Range.prototype as any).getBoundingClientRect ??= () => new DOMRect();
  (Range.prototype as any).getClientRects ??= () => [];
  (globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe.each(['one shared instance', 'an instance each'])('two editors with %s', (kind) => {
  const pair = (make: () => Plugin, html?: string): [Editor, Editor] => {
    const first = make();
    return [start(first, html), start(kind === 'one shared instance' ? first : make(), html)];
  };

  it.each(Object.entries(panelCommands))('%s: the panel of the other editor stays open', async (name, command) => {
    const [a, b] = pair(factories[name]);
    const closed = b.root.childElementCount + b.root.querySelectorAll('*').length;
    run(a, command);
    run(b, command);
    await tick(20);
    const open = b.root.querySelectorAll('*').length + b.root.childElementCount;
    expect(open, 'the panel is open').toBeGreaterThan(closed);

    end(a);
    await tick(20);
    expect(b.root.querySelectorAll('*').length + b.root.childElementCount).toBe(open);
    end(b);
  });

  it('slash commands: the menu opens in the other editor, and not after its own end', () => {
    const [a, b] = pair(factories.slashCommands);
    end(a);
    type(b, '/');
    expect(document.querySelector('.rte-slash-panel.show, .rte-slash-panel')).toBeTruthy();
    end(b);
    expect(document.querySelector('.rte-slash-panel')).toBeNull();
  });

  it('mentions: suggestions open in the other editor, and not after its own end', async () => {
    const [a, b] = pair(factories.mentions);
    end(a);
    type(b, '@an');
    await tick(20);
    expect(document.querySelector('.rte-mention-item')).toBeTruthy();
    end(b);
    expect(document.querySelector('.rte-mention-item')).toBeNull();
  });

  it('track changes: the other editor goes on tracking', () => {
    const [a, b] = pair(factories.trackChanges);
    run(a, 'toggleTrackChanges');
    run(b, 'toggleTrackChanges');
    end(a);
    caret(b.content.querySelector('p')!.firstChild!, 4);
    const typed = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: 'x' });
    b.content.dispatchEvent(typed);
    expect(b.content.querySelector('[data-track-change="insert"]')?.textContent).toBe('x');
    end(b);
  });

  it('media manager: media stays selectable until the last editor ends', () => {
    const [a, b] = pair(() => MediaManagerPlugin(), '<p><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt=""></p>');
    const controller = getMediaController();
    controller.select(a.content.querySelector('img')!);
    end(a);
    expect(controller.isAttached).toBe(true);
    expect(controller.selection).toBeNull();
    end(b);
    expect(controller.isAttached).toBe(false);
  });
});

describe('approval workflow', () => {
  const approved = async (editor: Editor) => {
    run(editor, 'approveDocument', { author: 'Ana', comment: 'ok' });
    await tick(20);
  };

  it('keeps the other editor of a shared instance locked', async () => {
    const plugin = factories.approvalWorkflow();
    const a = start(plugin);
    const b = start(plugin);
    await tick(10);
    await approved(b);
    expect(b.content.getAttribute('data-approval-locked')).toBe('true');
    end(a);
    expect(b.content.getAttribute('data-approval-locked')).toBe('true');
    end(b);
  });

  it('locks the text again when the same editor starts anew (React Strict Mode)', async () => {
    const plugin = factories.approvalWorkflow();
    const a = start(plugin);
    await tick(10);
    await approved(a);
    plugin.destroy?.({ editorElement: a.root });
    expect(a.content.hasAttribute('data-approval-locked')).toBe(false);
    plugin.init?.();
    await tick(10);
    expect(a.content.getAttribute('data-approval-locked')).toBe('true');
    end(a);
  });
});

describe('an instance made again on every render (a React list written in the JSX)', () => {
  it('keeps find and replace open, and closes it when the editor ends', () => {
    const first = factories.findReplace();
    const a = start(first);
    run(a, 'openFindReplace');
    const open = a.root.querySelectorAll('*').length;

    const second = factories.findReplace();
    (a.root as any)[EDITOR_PLUGINS] = [second];
    first.destroy?.({ editorElement: a.root });
    second.init?.();
    expect(a.root.querySelectorAll('*').length).toBe(open);

    second.destroy?.({ editorElement: a.root });
    expect(a.root.querySelectorAll('*').length).toBeLessThan(open);
  });
});

describe('page-wide listeners', () => {
  /** Listeners on the page now, as `type` counts. */
  function watch() {
    const live = new Map<string, number>();
    const seen = new WeakMap<object, Set<string>>();
    [document, window].forEach((target) => {
      const { addEventListener, removeEventListener } = target;
      const key = (type: string, options: any) => `${target === document ? 'document' : 'window'} ${type} ${Boolean(typeof options === 'object' ? options?.capture : options)}`;
      vi.spyOn(target, 'addEventListener').mockImplementation((type: string, listener: any, options?: any) => {
        const id = key(type, options);
        const known = seen.get(listener) ?? new Set();
        if (!known.has(id)) live.set(id, (live.get(id) ?? 0) + 1);
        seen.set(listener, known.add(id));
        addEventListener.call(target, type, listener, options);
      });
      vi.spyOn(target, 'removeEventListener').mockImplementation((type: string, listener: any, options?: any) => {
        const id = key(type, options);
        if (seen.get(listener)?.delete(id)) live.set(id, live.get(id)! - 1);
        removeEventListener.call(target, type, listener, options);
      });
    });
    return () => Object.fromEntries([...live].filter(([, count]) => count > 0).sort());
  }

  it.each(Object.keys(factories))('%s: as many go as came, and they come back for the next editor', async (name) => {
    const plugin = factories[name]();
    const listeners = watch();
    const before = listeners();
    const a = start(plugin);
    const one = listeners();
    const b = start(plugin);
    end(a);
    expect(listeners(), 'with one of two left').toEqual(one);
    end(b);
    expect(listeners(), 'with none left').toEqual(before);
    const c = start(plugin);
    expect(listeners(), 'started again').toEqual(one);
    end(c);
    await tick();
    expect(listeners()).toEqual(before);
  });
});
