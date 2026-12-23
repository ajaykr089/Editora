import { describe, expect, it } from 'vitest';
import { scrollWhenWide } from '../scroll-when-wide';

function sized(content: number, place: number) {
  const box = document.createElement('div');
  const inner = document.createElement('div');
  box.append(inner);
  Object.defineProperty(box, 'clientWidth', { get: () => place });
  Object.defineProperty(inner, 'offsetWidth', { get: () => content });
  return { box, inner };
}

describe('scrollWhenWide', () => {
  it('makes a box a named tab stop while its content is wider', () => {
    const { box, inner } = sized(800, 300);
    scrollWhenWide(box, inner, () => 'Data flow')();
    expect(box.hasAttribute('data-wide')).toBe(true);
    expect(box.getAttribute('tabindex')).toBe('0');
    expect(box.getAttribute('aria-label')).toBe('Data flow (scrollable)');
  });

  it('leaves a box alone when the content fits, a border more or less', () => {
    const { box, inner } = sized(302, 300);
    scrollWhenWide(box, inner, () => 'Data flow')();
    expect(box.getAttributeNames()).toEqual([]);
  });
});
