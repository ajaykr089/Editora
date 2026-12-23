import type { Plugin } from '@editora/core';
import { applyColorToSelection } from '../../src/utils/colorSelectionApply';
import { toggleColorPicker, type ColorPickerOptions } from '../../shared/colorPicker';

/** Text colour: a picker under the toolbar button, and `setTextColor` for a colour from code. */
const PICKER: ColorPickerOptions = {
  command: 'openTextColorPicker',
  property: 'color',
  title: 'Text color',
  resetLabel: 'Automatic',
  nothingSelected: 'Please select text to color',
  className: 'rte-text-color-picker',
  tones: [
    { name: 'Dark', colors: ['#111827', '#7f1d1d', '#7c2d12', '#713f12', '#14532d', '#1e3a8a', '#581c87', '#831843'] },
    { name: '', colors: ['#4b5563', '#b91c1c', '#c2410c', '#a16207', '#15803d', '#1d4ed8', '#7e22ce', '#be185d'] },
    { name: 'Bright', colors: ['#9ca3af', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'] },
    { name: 'Light', colors: ['#e5e7eb', '#fca5a5', '#fdba74', '#fde047', '#86efac', '#93c5fd', '#d8b4fe', '#f9a8d4'] }
  ]
};

export const TextColorPlugin = (): Plugin => ({
  name: 'textColor',

  marks: {
    textColor: {
      attrs: {
        color: { default: '#000000' }
      },
      parseDOM: [
        {
          tag: 'span[style*=color]',
          getAttrs: (node: HTMLElement) => {
            const style = node.getAttribute('style') || '';
            const colorMatch = style.match(/color:\s*([^;]+)/);
            if (colorMatch) {
              return { color: colorMatch[1] };
            }
            return null;
          }
        },
        {
          tag: 'font[color]',
          getAttrs: (node: HTMLElement) => {
            const color = node.getAttribute('color');
            return color ? { color } : null;
          }
        }
      ],
      toDOM: (mark) => [
        'span',
        {
          style: `color: ${mark.attrs?.color || '#000000'}`,
          class: 'rte-text-color'
        },
        0
      ]
    }
  },

  toolbar: [
    {
      label: 'Text Color',
      command: 'openTextColorPicker',
      icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><g fill-rule="evenodd"><path class="tox-icon-text-color__color" d="M3 18h18v3H3z" fill="currentColor"></path><path d="M8.7 16h-.8a.5.5 0 0 1-.5-.6l2.7-9c.1-.3.3-.4.5-.4h2.8c.2 0 .4.1.5.4l2.7 9a.5.5 0 0 1-.5.6h-.8a.5.5 0 0 1-.4-.4l-.7-2.2c0-.3-.3-.4-.5-.4h-3.4c-.2 0-.4.1-.5.4l-.7 2.2c0 .3-.2.4-.4.4Zm2.6-7.6-.6 2a.5.5 0 0 0 .5.6h1.6a.5.5 0 0 0 .5-.6l-.6-2c0-.3-.3-.4-.5-.4h-.4c-.2 0-.4.1-.5.4Z"></path></g></svg>'
    }
  ],

  commands: {
    openTextColorPicker: () => {
      return toggleColorPicker(PICKER);
    },
    setTextColor: (color?: string) => {
      if (!color) return false;
      return applyColorToSelection({ color, styleProperty: 'color', savedRange: null });
    }
  },

  keymap: {}
});
