import { applyInlineStyle } from '../../shared/inlineStyle';
import type { Plugin } from '@editora/core';

/**
 * FontFamilyPlugin - Native implementation for font family formatting
 * 
 * Features:
 * - Inline menu with predefined web-safe font families
 * - Applies font family to selected text using span elements
 * - Supports proper font family stacking with fallbacks
 * 
 * Commands:
 * - setFontFamily: Sets the font family to specified value
 * 
 * UI/UX Features:
 * - Inline dropdown menu with font previews
 * - 8 carefully curated web-safe fonts
 * - Professional "A" glyph icon matching React version
 * - Keyboard shortcut (Mod-Shift-f)
 */
export const FontFamilyPlugin = (): Plugin => {
  return {
    name: 'fontFamily',
    
    marks: {
      fontFamily: {
        attrs: {
          family: { default: null }
        },
        parseDOM: [
          {
            tag: 'span[style*="font-family"]',
            getAttrs: (dom) => {
              const element = dom as HTMLElement;
              const family = element.style.fontFamily;
              return family ? { family } : false;
            }
          },
          {
            tag: 'font[face]',
            getAttrs: (dom) => {
              const element = dom as HTMLElement;
              const family = element.getAttribute('face');
              return family ? { family } : false;
            }
          }
        ],
        toDOM: (mark) => {
          return ['span', { style: `font-family: ${mark.attrs?.family}` }, 0];
        }
      }
    },

    toolbar: [
      {
        label: 'Font Family',
        command: 'setFontFamily',
        type: 'inline-menu',
        options: [
          { label: 'Arial', value: 'Arial, sans-serif' },
          { label: 'Times New Roman', value: 'Times New Roman, serif' },
          { label: 'Courier New', value: 'Courier New, monospace' },
          { label: 'Georgia', value: 'Georgia, serif' },
          { label: 'Verdana', value: 'Verdana, sans-serif' },
          { label: 'Helvetica', value: 'Helvetica, Arial, sans-serif' },
          { label: 'Trebuchet MS', value: 'Trebuchet MS, sans-serif' },
          { label: 'Impact', value: 'Impact, sans-serif' },
        ],
        icon: '<svg fill="#000000" width="24px" height="24px" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><g stroke-width="0"></g><g stroke-linecap="round" stroke-linejoin="round"></g><g><path d="M15 4h7v2h-7zm1 4h6v2h-6zm2 4h4v2h-4zM9.307 4l-6 16h2.137l1.875-5h6.363l1.875 5h2.137l-6-16H9.307zm-1.239 9L10.5 6.515 12.932 13H8.068z"></path></g></svg>'
      }
    ],

    commands: {
      setFontFamily: (family?: string) => {
        if (!family) return false;
        
        try {
          return applyInlineStyle('font-family', family);
        } catch (error) {
          console.error('Failed to set font family:', error);
          return false;
        }
      }
    },

    keymap: {
      'Mod-Shift-f': 'setFontFamily'
    }
  };
};
