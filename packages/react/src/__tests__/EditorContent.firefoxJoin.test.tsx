import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { EditoraEditor } from '../index';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

// Firefox, joining a paragraph into a heading, deletes everything from the first inline element on. The editor makes
// that join itself.
describe('Backspace at the start of a paragraph below a heading, in Firefox', () => {
  it('keeps the whole line, and reports it', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (X11; rv:162.0) Gecko/20100101 Firefox/162.0');
    let reported = '';
    const { container } = render(
      <EditoraEditor defaultValue="<h2>Service</h2><p>The <b>bold</b> end</p>" onChange={(html) => { reported = html; }} plugins={[]} />
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    const content = container.querySelector('.rte-content') as HTMLElement;
    content.focus();
    const heading = content.querySelector('h2')!.firstChild!;
    const text = content.querySelector('p')!.firstChild!;
    getSelection()!.collapse(text, 0);
    const event = new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true });
    Object.defineProperty(event, 'getTargetRanges', {
      value: () => [{ startContainer: heading, startOffset: 7, endContainer: text, endOffset: 0 }],
    });
    content.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(content.innerHTML).toBe('<h2>ServiceThe <b>bold</b> end</h2>');
    expect(getSelection()!.anchorNode).toBe(heading);
    expect(getSelection()!.anchorOffset).toBe(7);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(reported).toBe('<h2>ServiceThe <b>bold</b> end</h2>');
  });
});
