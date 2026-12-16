/**
 * Production-grade Rich Text Editor Types
 * Designed for enterprise-level configurability
 */

import { Plugin } from '@editora/core';

/**
 * Core EditorAPI - must be passed to onInit callback
 */
export interface EditorAPI {
  // Content manipulation
  getHTML(): string;
  setHTML(html: string): void;
  
  // Command execution
  execCommand(name: string, value?: any): void;
  registerCommand(name: string, fn: (params?: any) => void): void;
  
  // Focus management
  focus(): void;
  blur(): void;
  
  // Lifecycle
  destroy(): void;
  
  // Editor state
  onChange(fn: (html: string) => void): () => void;
  getState(): any;
  
  // Plugin-contributed APIs (extensible)
  toolbar?: {
    items?: any[];
  };
  menubar?: any;
  contextMenu?: any;
  media?: any;
  paste?: any;
  history?: any;
  language?: any;
  spellcheck?: any;
  autosave?: any;
  accessibility?: any;
  performance?: any;
  content?: any;
  security?: any;
  
  // Security
  secureInput?(html: string, opts: any): string;
}

/**
 * Main editor props - production-grade configuration surface
 */
export interface RichTextEditorProps {
  // Identity & styling
  id?: string;
  className?: string;

  // Content control
  value?: string;
  defaultValue?: string;
  readonly?: boolean;
  /** Focus the editing area when the editor mounts (and when it turns editable). Off by default: focusing also scrolls the page to the editor. */
  autofocus?: boolean;
  placeholder?: string;
  /** Accessible name of the editing area (what a screen reader announces). Without it, the placeholder or "Rich text editor" is used. */
  ariaLabel?: string;
  /** Id of a visible label for the editing area; wins over ariaLabel. */
  ariaLabelledBy?: string;
  /** Ids (space-separated) of text that describes the editing area, such as a hint or an error message. */
  ariaDescribedBy?: string;
  /** Marks the content as invalid (aria-invalid), for a form that found a problem with it. Pair it with ariaDescribedBy pointing at the message. */
  ariaInvalid?: boolean;
  /**
   * The nonce of the page's Content-Security-Policy, for the <style> elements the editor and its plugins add. Needed
   * when the policy has no 'unsafe-inline' for styles; a `<meta property="csp-nonce" nonce="...">` tag works too.
   */
  nonce?: string;
  onChange?: (html: string) => void;
  onInit?: (editor: EditorAPI) => void;
  onDestroy?: () => void;

  // Plugins
  plugins?: Plugin[] | string[];
  pluginConfig?: Record<string, unknown>;

  // Toolbar configuration
  toolbar?: {
    items?: string | string[] | any[]; // Support legacy string syntax and full item objects
    floating?: boolean;
    sticky?: boolean;
    showMoreOptions?: boolean;
  };

  // Status bar
  statusbar?: {
    enabled?: boolean;
    position?: 'top' | 'bottom';
  };

  // Menubar
  /**
   * @deprecated Has no effect: the editor renders no menu bar, whatever this is set to. It is still
   * accepted so existing code keeps compiling, logs a one-time warning when it is enabled, and will be
   * removed in a future major release.
   */
  menubar?: {
    enabled: boolean;
    items?: string[];
  };

  // Context menu
  /**
   * Whether the browser's own right-click menu may open inside the editor. `enabled: false` stops it;
   * `true` (the default) leaves it alone. The editor does not draw a context menu of its own, so `true`
   * adds none. A plugin that needs one, such as the spell-check suggestions, draws its own.
   */
  contextMenu?: {
    enabled?: boolean;
  };

  // Media upload & library
  media?: {
    uploadUrl?: string;
    libraryUrl?: string;
    maxFileSize?: number;
    allowedTypes?: string[];
    headers?: Record<string, string>;
    withCredentials?: boolean;
  };

  // Paste handling
  paste?: {
    clean?: boolean;
    keepFormatting?: boolean;
    convertWord?: boolean;
  };

  // History (undo/redo)
  history?: {
    maxSteps?: number;
    debounceMs?: number;
  };

  // Language & localization
  language?: {
    locale?: string;
    direction?: 'ltr' | 'rtl';
  };

  // Spell check
  spellcheck?: {
    enabled?: boolean;
    provider?: 'browser' | 'local' | 'api';
    apiUrl?: string;
    apiHeaders?: Record<string, string>;
  };

  // Autosave
  autosave?: {
    enabled?: boolean;
    intervalMs?: number;
    storageKey?: string;
    provider?: 'localStorage' | 'api';
    apiUrl?: string;
  };

  // Accessibility
  accessibility?: {
    enableARIA?: boolean;
    keyboardNavigation?: boolean;
    checker?: boolean;
  };

  // Performance tuning
  performance?: {
    debounceInputMs?: number;
    viewportOnlyScan?: boolean;
  };

  // Content filtering
  content?: {
    allowedTags?: string[];
    allowedAttributes?: Record<string, string[]>;
    sanitize?: boolean;
    autoHeight?: boolean;
    minHeight?: number;
    maxHeight?: number;
  };

  // Security
  security?: {
    sanitizeOnPaste?: boolean;
    sanitizeOnInput?: boolean;
  };

  // Legacy/compatibility - keep current prop support
  floatingToolbar?: boolean | {
    enabled?: boolean;
  };
  mediaConfig?: {
    uploadUrl?: string;
    libraryUrl?: string;
    maxFileSize?: number;
    allowedTypes?: string[];
    offline?: {
      enabled?: boolean;
      useBase64Permanently?: boolean;
      fallbackToBase64?: boolean;
      customUploadUrl?: string;
      customUploadHeaders?: Record<string, string>;
    };
  };
}

/**
 * Internal merged configuration (after defaults applied)
 */
export interface EditorConfig extends Required<Omit<RichTextEditorProps, 'id' | 'className' | 'autofocus' | 'ariaLabel' | 'ariaLabelledBy' | 'ariaDescribedBy' | 'ariaInvalid' | 'nonce' | 'value' | 'defaultValue' | 'onChange' | 'onInit' | 'onDestroy' | 'plugins' | 'pluginConfig' | 'floatingToolbar' | 'mediaConfig'>> {
  id?: string;
  className?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (html: string) => void;
  onInit?: (editor: EditorAPI) => void;
  onDestroy?: () => void;
  plugins: Plugin[];
  pluginConfig: Record<string, unknown>;
}
