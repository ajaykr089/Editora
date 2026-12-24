// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EditoraToolbar } from '../src/bars';
import { EditorController } from '../src/controller';
import { INITIAL_STATE, type EditorState, type ToPage } from '../src/protocol';

function show(state: Partial<EditorState> = {}, props: Partial<Parameters<typeof EditoraToolbar>[0]> = {}) {
  const editor = new EditorController();
  const sent: ToPage[] = [];
  editor.attach({
    injectJavaScript: (script) => new Function('window', script)({ __editora: { receive: (message: ToPage) => sent.push(message) } }),
  });
  editor.receive({ type: 'ready' });
  editor.receive({ type: 'state', state: { ...INITIAL_STATE, ...state } });
  render(<EditoraToolbar editor={editor} {...props} />);
  return sent;
}
const button = (name: string) => screen.queryByRole('button', { name }) as HTMLButtonElement | null;
const pressed = (name: string) => button(name)!.getAttribute('aria-pressed');

afterEach(cleanup);

describe('colors in the toolbar', () => {
  it('opens the colors, picks one, and gives the buttons back', () => {
    const sent = show({ color: '#1d4ed8' });
    expect(pressed('Text color')).toBe('true');
    expect(pressed('Highlight')).toBe('false');
    fireEvent.click(button('Text color')!);
    expect(button('Bold')).toBeNull();
    expect([pressed('Dark blue'), pressed('Dark red'), pressed('No color')]).toEqual(['true', 'false', 'false']);
    fireEvent.click(button('Dark red')!);
    expect(sent).toEqual([{ type: 'command', name: 'setTextColor', value: { color: '#b91c1c' } }]);
    expect(button('Bold')).toBeTruthy();
  });

  it('takes the highlight off, and closes without a choice', () => {
    const sent = show({ highlight: '#fef08a' });
    fireEvent.click(button('Highlight')!);
    fireEvent.click(button('No highlight')!);
    fireEvent.click(button('Highlight')!);
    fireEvent.click(button('Back')!);
    expect(sent).toEqual([{ type: 'command', name: 'setHighlight', value: { color: null } }]);
    expect(button('Bold')).toBeTruthy();
  });

  it('offers the colors of the app', () => {
    show({}, { textColors: [{ color: '#7c3aed', label: 'Brand' }] });
    fireEvent.click(button('Text color')!);
    expect(screen.getAllByRole('button').map((item) => item.getAttribute('aria-label'))).toEqual(['Back', 'No color', 'Brand']);
  });
});

describe('alignment and checklists in the toolbar', () => {
  it('aligns, and goes back to none when pressed again', () => {
    const sent = show({ align: 'center' });
    // The button shows how it is aligned. Text always is, so it is never lit.
    expect(pressed('Alignment')).not.toBe('true');
    fireEvent.click(button('Alignment')!);
    expect([pressed('Center'), pressed('Align right')]).toEqual(['true', 'false']);
    fireEvent.click(button('Align right')!);
    fireEvent.click(button('Center')!);
    expect(sent.map((message) => (message as { value: unknown }).value)).toEqual([{ align: 'right' }, { align: null }]);
  });

  it('toggles a checklist', () => {
    const sent = show({ checklist: true });
    expect([pressed('Checklist'), pressed('Bulleted list')]).toEqual(['true', 'false']);
    fireEvent.click(button('Checklist')!);
    expect(sent).toEqual([{ type: 'command', name: 'checklist' }]);
  });
});
