import { soleEditor } from '../../shared/editorPlugins';
import type { UiDialog } from '../../shared/uiDialog';
import { openPicker } from '../../shared/uiPicker';
import { recordDomHistory } from '../../shared/historyHelpers';
import type { Plugin } from '@editora/core';
import { emojisSets, descriptions, type EmojiCategory } from './Constants';
import { activeSelection } from '../../shared/shadowSelection';

/**
 * EmojisPlugin - Native implementation for emoji insertion
 * 
 * Features:
 * - Full-featured emoji picker dialog
 * - Categorized emojis (All, Symbols, People, Animals & Nature, Food & Drink, Activity, Travel & Places, Objects, Flags)
 * - Search/filter emojis by name or description
 * - Click to insert
 * - Responsive design
 * - Keyboard shortcut (Mod-Shift-;)
 * 
 * Commands:
 * - openEmojiDialog: Opens the emoji picker dialog
 * - insertEmoji: Inserts a specific emoji
 */

let openEmojis: UiDialog | null = null;
// Store the selection range before opening the dialog
let savedSelectionRange: Range | null = null;

export const EmojisPlugin = (): Plugin => {
  return {
    name: "emojis",

    toolbar: [
      {
        label: "Insert Emoji",
        command: "openEmojiDialog",
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M9 11c.6 0 1-.4 1-1s-.4-1-1-1a1 1 0 0 0-1 1c0 .6.4 1 1 1Zm6 0c.6 0 1-.4 1-1s-.4-1-1-1a1 1 0 0 0-1 1c0 .6.4 1 1 1Zm-3 5.5c2.1 0 4-1.5 4.4-3.5H7.6c.5 2 2.3 3.5 4.4 3.5ZM12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 14.5a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13Z" fill-rule="nonzero"></path></svg>',
        shortcut: "Mod-Shift-;",
        type: "button",
      },
    ],

    commands: {
      openEmojiDialog: (_args, context) => {
        // Try to get the correct editor content element from context
        const editorContent = context?.contentElement || getActiveEditorContent();
        if (editorContent && !isEditorReadonly(editorContent)) {
          createEmojiDialog(editorContent);
          return true;
        }
        return false;
      },

      insertEmoji: (emoji?: string, context?) => {
        if (!emoji) return false;
        const editorContent = context?.contentElement || getActiveEditorContent();
        if (!editorContent || isEditorReadonly(editorContent)) return false;
        try {
          insertEmoji(emoji, editorContent);
          return true;
        } catch (error) {
          // No console log in production
          return false;
        }
      },
    },

    // Mod+Shift+J is Justify (text alignment), as in Google Docs.
    keymap: {
      "Mod-Shift-;": "openEmojiDialog",
    },
  };
};

function createEmojiDialog(editorContent: HTMLElement): void {
  openEmojis?.close();

  // Save the current selection range before opening the dialog
  const selection = activeSelection();
  savedSelectionRange = null;
  if (selection && selection.rangeCount > 0 && editorContent.contains(selection.anchorNode)) {
    savedSelectionRange = selection.getRangeAt(0).cloneRange();
  }

  openEmojis = openPicker({
    source: editorContent,
    title: 'Insert Emoji',
    name: 'emojis',
    categories: (Object.keys(emojisSets) as EmojiCategory[]).map((id) => ({ id, name: emojisSets[id].name, items: emojisSets[id].emojis })),
    describe: (emoji) => descriptions[emoji] || '',
    searchLabel: 'Search emoji',
    itemData: 'emoji',
    itemSize: 22,
    onPick: (emoji) => insertEmoji(emoji, editorContent),
    onClosed: () => {
      openEmojis = null;
    },
  });
}

// Helper function to insert emoji at cursor
function isEditorReadonly(editorContent: HTMLElement): boolean {
  return (
    editorContent.getAttribute('contenteditable') === 'false' ||
    editorContent.getAttribute('data-readonly') === 'true'
  );
}

function insertEmoji(emoji: string, editorContent: HTMLElement): void {
  if (isEditorReadonly(editorContent)) return;

  const beforeHTML = editorContent.innerHTML;
  editorContent.focus();
  let selection = activeSelection();
  // Restore the saved selection range if available
  if (savedSelectionRange) {
    selection?.removeAllRanges();
    selection?.addRange(savedSelectionRange);
    savedSelectionRange = null;
  }
  selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const textNode = document.createTextNode(emoji);
    range.insertNode(textNode);
    range.setStartAfter(textNode);
    range.setEndAfter(textNode);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  // Direct DOM insertion: make it undoable and tell the host the content changed.
  recordDomHistory(editorContent, beforeHTML);
  editorContent.dispatchEvent(new Event('input', { bubbles: true }));
}
// Helper to get the currently focused editor content element (fallback)
function getActiveEditorContent(): HTMLElement | null {
  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const anchor = selection.anchorNode;
    const anchorElement = anchor instanceof HTMLElement ? anchor : anchor?.parentElement;
    const fromSelection = anchorElement?.closest('.editora-content, .rte-content') as HTMLElement | null;
    if (fromSelection) return fromSelection;
  }

  // Try to find the focused .editora-content or .rte-content
  const active = document.activeElement as HTMLElement | null;
  if (active && (active.classList.contains('editora-content') || active.classList.contains('rte-content'))) {
    return active;
  }
  // Fallback: first editor content in DOM
  return soleEditor('.rte-content, .editora-content');
}
