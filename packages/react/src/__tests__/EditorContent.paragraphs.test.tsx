import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { EditoraEditor } from '../index';

afterEach(cleanup);

// jsdom has no ResizeObserver; the toolbar uses one.
if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

function typeStart(content: HTMLElement) {
  content.focus();
  const event = new InputEvent('beforeinput', { inputType: 'insertText', data: 'H', bubbles: true, cancelable: true });
  content.dispatchEvent(event);
}

/** WebKit puts typed text where the caret was before `beforeinput`: in front of the paragraph made there. */
function typeLikeSafari(content: HTMLElement, data: string) {
  content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data, bubbles: true, cancelable: true }));
  const text = document.createTextNode(data);
  content.prepend(text);
  window.getSelection()!.collapse(text, data.length);
  content.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data, bubbles: true }));
  return text;
}

const compose = (content: HTMLElement, type: string, inputType = 'insertCompositionText') =>
  content.dispatchEvent(
    type === 'input'
      ? new InputEvent('input', { inputType, bubbles: true, isComposing: true })
      : new CompositionEvent(type, { bubbles: true })
  );

async function mountEmpty() {
  const { container } = render(<EditoraEditor value="" onChange={() => {}} placeholder="Write…" plugins={[]} />);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return container.querySelector('.rte-content') as HTMLElement;
}

describe('typing into an empty editor', () => {
  it('keeps the line a command has just made a heading, or Safari made bold', async () => {
    const content = await mountEmpty();
    content.innerHTML = '<h2><br></h2>';
    content.dispatchEvent(new Event('input', { bubbles: true }));
    expect(content.innerHTML).toBe('<h2><br></h2>');
    content.innerHTML = '<p><br></p>';
    content.dispatchEvent(new InputEvent('input', { inputType: 'formatBold', bubbles: true }));
    expect(content.innerHTML).toBe('<p><br></p>');
    content.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }));
    expect(content.innerHTML).toBe('');
  });

  it('starts a paragraph first, so text does not land at the root', async () => {
    const { container } = render(<EditoraEditor value="" onChange={() => {}} placeholder="Write…" plugins={[]} />);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const content = container.querySelector('.rte-content') as HTMLElement;
    expect(content.innerHTML).toBe('');
    typeStart(content);
    expect(content.innerHTML).toBe('<p><br></p>');
    const selection = window.getSelection()!;
    expect(selection.anchorNode).toBe(content.firstChild);
  });

  it('leaves existing content alone', async () => {
    const { container } = render(<EditoraEditor value="<p>Already here</p>" onChange={() => {}} plugins={[]} />);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const content = container.querySelector('.rte-content') as HTMLElement;
    typeStart(content);
    expect(content.innerHTML).toBe('<p>Already here</p>');
  });

  it('moves the text into the paragraph when Safari puts it in front, and keeps the caret', async () => {
    const content = await mountEmpty();
    const text = typeLikeSafari(content, 'H');
    expect(content.innerHTML).toBe('<p>H</p>');
    const selection = window.getSelection()!;
    expect(selection.anchorNode).toBe(text);
    expect(selection.anchorOffset).toBe(1);
  });

  it('starts the paragraph when a composition begins, and does not empty it while composing', async () => {
    const content = await mountEmpty();
    compose(content, 'compositionstart');
    expect(content.innerHTML).toBe('<p><br></p>');
    // Safari deletes the composed text before it inserts the final text.
    compose(content, 'input', 'deleteCompositionText');
    expect(content.innerHTML).toBe('<p><br></p>');
    content.firstElementChild!.textContent = '日本';
    compose(content, 'input', 'insertFromComposition');
    compose(content, 'compositionend');
    expect(content.innerHTML).toBe('<p>日本</p>');
  });

  it('shows the placeholder again after a cancelled composition', async () => {
    const content = await mountEmpty();
    compose(content, 'compositionstart');
    compose(content, 'input', 'deleteCompositionText');
    compose(content, 'compositionend');
    expect(content.innerHTML).toBe('');
  });
});

describe('editor accessible name', () => {
  it('uses ariaLabel, or a visible label by id', async () => {
    const { container, rerender } = render(<EditoraEditor value="" placeholder="Write…" ariaLabel="Message" plugins={[]} />);
    const content = container.querySelector('.rte-content') as HTMLElement;
    expect(content.getAttribute('aria-label')).toBe('Message');
    rerender(<EditoraEditor value="" placeholder="Write…" ariaLabelledBy="body-label" plugins={[]} />);
    expect(content.getAttribute('aria-labelledby')).toBe('body-label');
    expect(content.hasAttribute('aria-label')).toBe(false);
  });

  it('points at an error message and says the content is invalid, for a form', () => {
    const { container, rerender } = render(<EditoraEditor value="" ariaLabelledBy="body-label" ariaDescribedBy="body-error" ariaInvalid plugins={[]} />);
    const content = container.querySelector('.rte-content') as HTMLElement;
    expect(content.getAttribute('aria-describedby')).toBe('body-error');
    expect(content.getAttribute('aria-invalid')).toBe('true');
    rerender(<EditoraEditor value="" ariaLabelledBy="body-label" plugins={[]} />);
    expect(content.hasAttribute('aria-describedby')).toBe(false);
    expect(content.hasAttribute('aria-invalid')).toBe(false);
  });
});

// index.d.ts is written by hand, apart from src/types.ts: ariaLabel and ariaLabelledBy were in the source for a
// release but missing from the typings, so TypeScript users could not pass them. Every prop must be in both.
describe('published typings', () => {
  it('list every editor prop that the source has', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const props = (file: string) => {
      const text = readFileSync(resolve(__dirname, file), 'utf8');
      const body = /export interface RichTextEditorProps[^{]*\{([\s\S]*?)\n\}/.exec(text)![1];
      return [...body.matchAll(/^ {2}(\w+)\??:/gm)].map((match) => match[1]).sort();
    };
    expect(props('../../index.d.ts')).toEqual(props('../types.ts'));
  });
});

describe('controlled editor and its debounced onChange', () => {
  it('does not write its own (older) report back over newer typing', async () => {
    vi.useFakeTimers();
    function Controlled() {
      const [html, setHtml] = React.useState('');
      return <EditoraEditor value={html} onChange={setHtml} plugins={[]} />;
    }
    const { container } = render(<Controlled />);
    const content = container.querySelector('.rte-content') as HTMLElement;
    content.innerHTML = '<p>Hello t</p>';
    content.dispatchEvent(new Event('input', { bubbles: true }));
    // The user keeps typing before the 100ms report fires...
    content.innerHTML = '<p>Hello there</p>';
    // ...then the report of "Hello t" arrives and comes back as value.
    await act(async () => { vi.advanceTimersByTime(150); });
    expect(content.innerHTML).toBe('<p>Hello there</p>');
    vi.useRealTimers();
  });
});
