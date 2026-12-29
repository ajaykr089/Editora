// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { EditoraToolbar } from '../src/bars';
import { colorStyles } from '../src/colors';
import type { EditorController } from '../src/controller';
import type { BarColors } from '../src/ui';
import { useEditora, type EditoraOptions } from '../src/useEditora';

afterEach(cleanup);

const own = (editor: EditorController) => (editor as unknown as { config: { css: string } }).config.css;

it('puts the colors before the CSS of the app, and leaves out what is not a color', () => {
  expect(colorStyles(undefined)).toBe('');
  expect(colorStyles({ text: undefined })).toBe('');
  const css = colorStyles({ link: 'red', text: 'blue; } body { display: none', primary: 'rgb(1, 2, 3)' });
  expect(css).toContain('--editora-link: red;');
  expect(css).toContain('caret-color: rgb(1, 2, 3)');
  expect(css).not.toContain('display: none');
  let editor!: EditorController;
  const App = () => ((editor = useEditora({ colors: { link: 'red' }, contentCSS: 'p { margin: 0; }' })), null);
  render(<App />);
  expect(own(editor)).toMatch(/--editora-link: red;.*\np \{ margin: 0; \}$/s);
});

it('gives every bar the colors of the app, from the first drawing on, and one bar its own', () => {
  let editor!: EditorController;
  let changes = 0;
  const App = ({ colors, ...options }: { colors?: Partial<BarColors> } & EditoraOptions) => {
    editor = useEditora(options);
    return <EditoraToolbar editor={editor} colors={colors} />;
  };
  const shown = () => screen.getByRole('button', { name: 'Italic' }).querySelector('img')!.dataset.tint;
  const { rerender } = render(<App barColors={{ text: 'rgb(1, 2, 3)' }} />);
  expect(editor.getBarColors()).toEqual({ text: 'rgb(1, 2, 3)' });
  expect(shown()).toBe('rgb(1, 2, 3)');
  editor.subscribe(() => (changes += 1));
  rerender(<App barColors={{ text: 'rgb(1, 2, 3)' }} />);
  expect(changes).toBe(0);
  rerender(<App barColors={{ text: 'rgb(4, 5, 6)' }} />);
  expect(shown()).toBe('rgb(4, 5, 6)');
  rerender(<App barColors={{ text: 'rgb(4, 5, 6)' }} colors={{ text: 'rgb(7, 8, 9)' }} />);
  expect(shown()).toBe('rgb(7, 8, 9)');
});
