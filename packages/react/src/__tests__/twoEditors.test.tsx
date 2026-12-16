import React from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { EditoraEditor } from '../index';

// Two <EditoraEditor>s on one page. Toolbar commands went through a page-wide registry where the last
// editor to register a command name won, so a click in editor A ran editor B's plugin instance, with B's
// options: a comment in A was signed with B's user and reached B's callbacks.

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function recordingPlugin(tag: string, ran: string[]) {
  return {
    name: 'recorder',
    toolbar: [{ label: 'Record', command: 'recordIt' }],
    commands: {
      recordIt: (_value?: unknown, context?: { editorElement?: HTMLElement | null }) => {
        ran.push(`${tag} in ${context?.editorElement?.id ?? '?'}`);
        return true;
      },
    },
  };
}

beforeAll(() => {
  (globalThis as any).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => cleanup());

describe('two <EditoraEditor>s on a page', () => {
  it('runs a toolbar command with the plugin instance of the editor it was clicked in', async () => {
    const ran: string[] = [];
    const pluginsA = [recordingPlugin('A', ran)];
    const pluginsB = [recordingPlugin('B', ran)];
    const { container } = render(
      <>
        <EditoraEditor id="editor-a" plugins={pluginsA} toolbar={{ items: ['recordIt'] }} />
        <EditoraEditor id="editor-b" plugins={pluginsB} toolbar={{ items: ['recordIt'] }} />
      </>,
    );
    await act(async () => sleep(50));

    const [buttonA, buttonB] = Array.from(container.querySelectorAll('[data-command="recordIt"]')) as HTMLElement[];
    expect(buttonA && buttonB, 'both toolbars').toBeTruthy();

    await act(async () => {
      buttonA.click();
      buttonB.click();
      buttonA.click();
    });

    expect(ran).toEqual(['A in editor-a', 'B in editor-b', 'A in editor-a']);
  });

  it('lists each editor’s own plugins on its root, for plugins with page-wide listeners', async () => {
    const pluginsA = [recordingPlugin('A', [])];
    const pluginsB = [recordingPlugin('B', [])];
    const { container } = render(
      <>
        <EditoraEditor id="editor-a" plugins={pluginsA} />
        <EditoraEditor id="editor-b" plugins={pluginsB} />
      </>,
    );
    await act(async () => sleep(20));

    const key = Symbol.for('editora.plugins');
    const roots = Array.from(container.querySelectorAll('[data-editora-editor]')) as any[];
    expect(roots[0][key]).toEqual(pluginsA);
    expect(roots[1][key]).toEqual(pluginsB);
  });
});
