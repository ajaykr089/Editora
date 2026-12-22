import { applyInlineStyle } from '../../shared/inlineStyle';
import { activeSelection } from '../../shared/shadowSelection';

export interface ApplyColorSelectionOptions {
  color: string;
  styleProperty: 'color' | 'background-color';
  /** The words that were selected when the picker opened. */
  savedRange: Range | null;
}

export function applyColorToSelection({ color, styleProperty, savedRange }: ApplyColorSelectionOptions): boolean {
  const selection = activeSelection();
  if (savedRange && selection) {
    selection.removeAllRanges();
    selection.addRange(savedRange.cloneRange());
  }
  return applyInlineStyle(styleProperty, color);
}
