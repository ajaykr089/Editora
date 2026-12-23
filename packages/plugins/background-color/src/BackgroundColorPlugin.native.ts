import type { Plugin } from '@editora/core';
import { applyColorToSelection } from '../../src/utils/colorSelectionApply';
import { toggleColorPicker, type ColorPickerOptions } from '../../shared/colorPicker';

/** Highlight: a picker under the toolbar button, and `setBackgroundColor` for a colour from code. */
const PICKER: ColorPickerOptions = {
  command: 'openBackgroundColorPicker',
  property: 'background-color',
  title: 'Highlight color',
  resetLabel: 'No highlight',
  nothingSelected: 'Please select text to apply background color',
  className: 'rte-bg-color-picker',
  tones: [
    { name: 'Pale', colors: ['#f3f4f6', '#fee2e2', '#ffedd5', '#fef9c3', '#dcfce7', '#dbeafe', '#f3e8ff', '#fce7f3'] },
    { name: 'Light', colors: ['#e5e7eb', '#fecaca', '#fed7aa', '#fef08a', '#bbf7d0', '#bfdbfe', '#e9d5ff', '#fbcfe8'] },
    { name: '', colors: ['#d1d5db', '#fca5a5', '#fdba74', '#fde047', '#86efac', '#93c5fd', '#d8b4fe', '#f9a8d4'] },
    { name: 'Strong', colors: ['#9ca3af', '#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'] }
  ]
};

export const BackgroundColorPlugin = (): Plugin => {
  return {
    name: "backgroundColor",

    marks: {
      backgroundColor: {
        attrs: {
          color: { default: '#ffffff' },
        },
        parseDOM: [
          {
            tag: 'span[style*="background-color"]',
            getAttrs: (dom) => {
              const element = dom as HTMLElement;
              const style = element.getAttribute('style') || '';
              const colorMatch = style.match(/background-color:\s*([^;]+)/);
              if (colorMatch) {
                return { color: colorMatch[1] };
              }
              return null;
            },
          },
          {
            tag: "mark",
            getAttrs: (dom) => {
              const element = dom as HTMLElement;
              const color = element.style.backgroundColor || "#ffff00";
              return { color };
            },
          },
        ],
        toDOM: (mark) => {
          return [
            "span",
            { 
              style: `background-color: ${mark.attrs?.color || '#ffffff'}`,
              class: 'rte-bg-color'
            },
            0,
          ];
        },
      },
    },

    toolbar: [
      {
        label: "Background Color",
        command: "openBackgroundColorPicker",
        icon: `<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><g fill-rule="evenodd"><path class="tox-icon-highlight-bg-color__color" d="M3 18h18v3H3z" fill="#000000"></path><path fill-rule="nonzero" d="M7.7 16.7H3l3.3-3.3-.7-.8L10.2 8l4 4.1-4 4.2c-.2.2-.6.2-.8 0l-.6-.7-1.1 1.1zm5-7.5L11 7.4l3-2.9a2 2 0 0 1 2.6 0L18 6c.7.7.7 2 0 2.7l-2.9 2.9-1.8-1.8-.5-.6"></path></g></svg>`,
        shortcut: "Mod-Shift-h",
      },
    ],

    commands: {
      openBackgroundColorPicker: () => {
        return toggleColorPicker(PICKER);
      },

      setBackgroundColor: (color?: string) => {
        if (!color) return false;
        return applyColorToSelection({ color, styleProperty: 'background-color', savedRange: null });
      },
    },

    keymap: {
      'Mod-Shift-h': 'openBackgroundColorPicker',
    },
  };
};
