// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EditoraToolbar } from '../src/bars';
import { EditorController } from '../src/controller';
import { measured } from './react-native';
import { INITIAL_STATE, type EditorState, type TableState, type ToPage } from '../src/protocol';

const TABLE: TableState = {
  row: 1, column: 1, rows: 2, columns: 2, headerRow: true, headerColumn: false, canMergeRight: true, canMergeDown: false, canSplit: false, columnWidth: null, sized: false,
};

function show(table: TableState | null = null, props: Partial<Parameters<typeof EditoraToolbar>[0]> = {}) {
  const editor = new EditorController();
  const sent: ToPage[] = [];
  editor.attach({
    injectJavaScript: (script) => new Function('window', script)({ __editora: { receive: (message: ToPage) => sent.push(message) } }),
  });
  editor.receive({ type: 'ready' });
  const at = (next: TableState | null, more: Partial<EditorState> = {}) => editor.receive({ type: 'state', state: { ...INITIAL_STATE, table: next, ...more } });
  at(table);
  render(<EditoraToolbar editor={editor} {...props} />);
  return { sent, at: (next: TableState | null, more?: Partial<EditorState>) => act(() => at(next, more)) };
}
const button = (name: string) => screen.queryByRole('button', { name }) as HTMLButtonElement | null;
const names = () => screen.getAllByRole('button').map((item) => item.getAttribute('aria-label'));

afterEach(cleanup);

describe('tables in the toolbar', () => {
  it('asks for the size, then inserts the table', () => {
    const { sent } = show();
    fireEvent.click(button('Table')!);
    expect(button('Bold')).toBeNull();
    fireEvent.click(button('More rows')!);
    fireEvent.click(button('Fewer columns')!);
    fireEvent.click(button('Header row')!);
    fireEvent.click(button('Insert')!);
    expect(sent).toEqual([{ type: 'command', name: 'insertTable', value: { rows: 4, columns: 2, headerRow: false } }]);
    expect(button('Bold')).toBeTruthy();
  });

  it('has no table without a row or a column', () => {
    show();
    fireEvent.click(button('Table')!);
    fireEvent.click(button('Fewer rows')!);
    fireEvent.click(button('Fewer rows')!);
    expect(button('Fewer rows')!.disabled).toBe(true);
    expect(screen.getByText('Rows: 1')).toBeTruthy();
  });

  it('shows every group on a narrow screen, with the buttons for the other cells in one of them', () => {
    Object.assign(measured, { screen: 360, content: 253 });
    const { sent } = show({ ...TABLE, column: 2 });
    expect(names().slice(0, 6)).toEqual(['Text formatting', 'Row', 'Column', 'Cell', 'Table', 'Add row above']);
    fireEvent.click(button('Cell')!);
    expect(names().slice(5, 7)).toEqual(['Previous cell', 'Next cell']);
    fireEvent.click(button('Previous cell')!);
    expect(sent).toEqual([{ type: 'command', name: 'previousCell' }]);
    cleanup();
    measured.screen = 411;
    show(TABLE);
    expect(names().slice(5, 8)).toEqual(['Previous cell', 'Next cell', 'Add row above']);
    measured.screen = 0;
  });

  it('opens the tools by itself while the caret is in a table, in groups', () => {
    const { sent } = show(TABLE);
    expect(names()).toEqual(['Text formatting', 'Row', 'Column', 'Cell', 'Table', 'Previous cell', 'Next cell', 'Add row above', 'Add row below', 'Header row', 'Delete row']);
    expect(screen.getByText('Above')).toBeTruthy();
    expect(button('Previous cell')!.disabled).toBe(true);
    expect(button('Header row')!.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Next cell')!);
    fireEvent.click(button('Add row below')!);
    fireEvent.click(button('Column')!);
    expect(button('Add row below')).toBeNull();
    for (const name of ['Header column', 'Make column wider', 'Make column narrower']) fireEvent.click(button(name)!);
    fireEvent.click(button('Cell')!);
    expect([button('Merge with the cell to the right')!.disabled, button('Merge with the cell below')!.disabled, button('Split cell')!.disabled]).toEqual([false, true, true]);
    fireEvent.click(button('Table')!);
    expect(button('Reset table size')!.disabled).toBe(true);
    fireEvent.click(button('Fit table to the screen')!);
    fireEvent.click(button('Delete table')!);
    expect(sent.map((message) => (message as { name: string }).name)).toEqual(['nextCell', 'addRowBelow', 'toggleHeaderColumn', 'widenColumn', 'narrowColumn', 'fitTable', 'deleteTable']);
  });

  it('makes no column narrower than it can be, and resets only what was sized', () => {
    const { sent } = show({ ...TABLE, columnWidth: 48, sized: true });
    fireEvent.click(button('Column')!);
    expect(button('Make column narrower')!.disabled).toBe(true);
    fireEvent.click(button('Table')!);
    fireEvent.click(button('Reset table size')!);
    expect(sent).toEqual([{ type: 'command', name: 'resetTableSize', value: undefined }]);
  });

  it('gives the formatting buttons back outside the table, and when asked for', () => {
    const { at } = show(TABLE);
    fireEvent.click(button('Text formatting')!);
    expect(names().slice(0, 1)).toEqual(['Table']);
    expect(button('Bold')).toBeTruthy();
    // Still so in the next cell.
    at({ ...TABLE, column: 2 });
    expect(button('Bold')).toBeTruthy();
    fireEvent.click(button('Table')!);
    expect(button('Bold')).toBeNull();
    fireEvent.click(button('Text formatting')!);
    at(null);
    expect(button('Bold')).toBeTruthy();
    at(TABLE);
    expect(button('Add row below')).toBeTruthy();
  });

  it('can still close the keyboard, and has no tools where the text cannot be changed', () => {
    const { at } = show(TABLE);
    expect(button('Hide keyboard')).toBeNull();
    at(TABLE, { focused: true });
    fireEvent.click(button('Hide keyboard')!);
    at(TABLE, { editable: false });
    expect(button('Add row below')).toBeNull();
  });

  it('is translated', () => {
    show(TABLE, { labels: { table: 'Tabelle', addRowBelow: 'Zeile darunter' } });
    expect(button('Tabelle')).toBeTruthy();
    expect(button('Zeile darunter')).toBeTruthy();
  });

  it('shows no table button when the app leaves it out', () => {
    show(TABLE, { items: ['bold'] });
    expect(names()).toEqual(['Bold']);
  });
});
