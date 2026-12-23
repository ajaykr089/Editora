/**
 * Core Web Component Bundle - Minimal
 * Entry point for browser usage with only essential plugins
 *
 * Includes only core editing plugins for smaller bundle size
 */

// Import all styles for web components
import './index.css';

import { PluginLoader } from '../config/PluginLoader';

// Import RichTextEditor FIRST
import { RichTextEditorElement } from './RichTextEditor';

// Create global plugin loader instance
const globalPluginLoader = new PluginLoader();

// Set it on the class IMMEDIATELY before doing anything else
(RichTextEditorElement as any).__globalPluginLoader = globalPluginLoader;

/** Calls a plugin factory with its pluginConfig entry. Factories that take no options ignore it; calling them directly
 *  with an argument does not type-check. */
const withPluginConfig = (factory: (options?: any) => any, config?: any) => factory(config);

/**
 * Core plugin registry - only essential plugins
 */
const pluginRegistry: Record<string, (config?: any) => Promise<any>> = {
  // Core editing plugins (always loaded)
  'bold': (config?: any) => import("../../../plugins/bold/src/BoldPlugin.native").then(m => withPluginConfig(m.BoldPlugin, config)),
  'italic': (config?: any) => import("../../../plugins/italic/src/ItalicPlugin.native").then(m => withPluginConfig(m.ItalicPlugin, config)),
  'underline': (config?: any) => import("../../../plugins/underline/src/UnderlinePlugin.native").then(m => withPluginConfig(m.UnderlinePlugin, config)),
  'strikethrough': (config?: any) => import("../../../plugins/strikethrough/src/StrikethroughPlugin.native").then(m => withPluginConfig(m.StrikethroughPlugin, config)),
  'clearFormatting': (config?: any) => import("../../../plugins/clear-formatting/src/ClearFormattingPlugin.native").then(m => withPluginConfig(m.ClearFormattingPlugin, config)),
  'heading': (config?: any) => import("../../../plugins/heading/src/HeadingPlugin.native").then(m => withPluginConfig(m.HeadingPlugin, config)),
  'blockquote': (config?: any) => import("../../../plugins/blockquote/src/BlockquotePlugin.native").then(m => withPluginConfig(m.BlockquotePlugin, config)),
  'code': (config?: any) => import("../../../plugins/code/src/CodePlugin.native").then(m => withPluginConfig(m.CodePlugin, config)),
  'list': (config?: any) => import("../../../plugins/list/src/ListPlugin.native").then(m => withPluginConfig(m.ListPlugin, config)),
  'history': (config?: any) => import("../../../plugins/history/src/HistoryPlugin.native").then(m => withPluginConfig(m.HistoryPlugin, config)),
};

function registerPlugins() {
  Object.entries(pluginRegistry).forEach(([name, loader]) => {
    globalPluginLoader.register(name, loader);
  });
  return globalPluginLoader;
}

/**
 * Initialize the web component; plugins load when an editor asks for them
 */
export async function initWebComponent() {
  return registerPlugins();
}

// Auto-initialize when script loads
if (typeof window !== 'undefined') {
  // At once, not in a promise: a page that imports this and calls `editor.setConfig()` on the next line needs the
  // element to exist by then.
  const start = (pluginLoader: typeof globalPluginLoader) => {
    // Attach plugin loader to the element class
    (RichTextEditorElement as any).__globalPluginLoader = pluginLoader;

    // Register custom element AFTER plugins are loaded
    if (!customElements.get('editora-editor')) {
      customElements.define('editora-editor', RichTextEditorElement);
    }

    // Capture initial content for existing elements before upgrading
    const existingElements = document.querySelectorAll('editora-editor:not([data-initial-content])');
    const contents: string[] = [];
    existingElements.forEach((el) => {
      const content = el.innerHTML.trim();
      if (content) {
        contents.push(content);
        el.setAttribute('data-initial-content', content);
        el.innerHTML = '';
      }
    });

    // Upgrade existing elements
    existingElements.forEach((el, index) => {
      // Force upgrade
      if (el instanceof RichTextEditorElement) {
        // Element is already upgraded, just initialize if needed
        if (!(el as any).isInitialized && contents[index]) {
          el.setAttribute('content', contents[index]);
        }
      }
    });
  };
  start(registerPlugins());
}
