/**
 * Web Component layer exports
 */

export { RichTextEditorElement, initWebComponent } from './RichTextEditor';
export { setStyleNonce, getStyleNonce, shareStylesWithRootOf } from '../ui/injectedStyles';
export type { EditorAPI } from './RichTextEditor';

// Re-export for convenience
export type { EditorConfigDefaults } from '../config/ConfigResolver';
