import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { EditoraEditor } from '../index';

afterEach(cleanup);

if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

// Chromium, joining two paragraphs, wraps the moved text in a style span that changes nothing on screen
// (`font-family` written as an alias of the computed font). The editor takes it out again after the edit.
describe('joining two paragraphs', () => {
  it('leaves no style span that changes nothing', async () => {
    const font = 'Inter, sans-serif';
    let reported = '';
    const { container } = render(
      <EditoraEditor value={`<p style="font-family: ${font}">One.</p><p style="font-family: ${font}">Two.</p>`} onChange={(html) => { reported = html; }} plugins={[]} />
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    const content = container.querySelector('.rte-content') as HTMLElement;
    content.focus();
    const [first, second] = Array.from(content.querySelectorAll('p'));
    const caret = (node: Node) => {
      const range = document.createRange();
      range.setStart(node, 0);
      range.collapse(true);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
    };
    caret(second.firstChild!);
    content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
    // What the browser does for that Backspace.
    const span = document.createElement('span');
    span.setAttribute('style', `font-family: ${font}`);
    const moved = second.firstChild!;
    span.append(moved);
    first.append(span);
    second.remove();
    caret(moved);
    content.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }));
    expect(content.innerHTML).toBe(`<p style="font-family: ${font}">One.Two.</p>`);
    expect(getSelection()!.anchorNode).toBe(moved);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(reported).not.toContain('<span');
  });
});
