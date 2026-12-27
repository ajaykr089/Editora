import { Schema, NodeSpec } from '../schema/Node';
import { EditorState } from '../EditorState';
import React from 'react';

export interface ToolbarItem {
  id?: string;
  label: string;
  /** The control's name when `label` is the text it shows rather than its name (a menu showing the current value). */
  ariaLabel?: string;
  command?: string;
  icon?: string;
  type?:
    | "button"
    | "dropdown"
    | "input"
    | "inline-menu"
    | "separator"
    | "group";
  options?: Array<{ label: string; value: string }>;
  placeholder?: string;
  shortcut?: string;
  items?: ToolbarItem[]; // For groups and dropdowns
}

export interface PluginContext {
  provider?: React.FC<{ children: React.ReactNode }>;
  initialize?: () => void;
  destroy?: () => void;
  onEditorReady?: (editor: any) => void;
}

/**
 * Plugin operation modes
 * - local: All operations happen client-side only
 * - api: All operations require API calls
 * - hybrid: Tries API first, falls back to local
 */
export type PluginMode = 'local' | 'api' | 'hybrid';

/**
 * Plugin configuration
 */
export interface PluginConfig {
  mode?: PluginMode;
  apiUrl?: string;
  apiKey?: string;
  timeout?: number;
  fallbackToLocal?: boolean;
  retryAttempts?: number;
  offline?: {
    enabled?: boolean;
    cacheStrategy?: 'memory' | 'indexeddb' | 'localstorage';
  };
  [key: string]: any;
}

export interface Plugin {
  name: string;
  nodes?: Record<string, NodeSpec>;
  marks?: Record<string, NodeSpec>;
  commands?: Record<string, PluginCommand>;
  toolbar?: ToolbarItem[];
  /**
   * Keyboard shortcuts, run by the editor while this plugin is loaded: `{ 'Mod-Shift-x': 'toggleStrikethrough' }`.
   * A value is a command name, `{ command, params }`, or a function called with the key event and the editor's
   * context (return `false` when it did nothing, so the key is left to the browser). `Mod` is Cmd on a Mac and Ctrl
   * elsewhere. These replace the editor's built-in list.
   */
  keymap?: Record<string, string | { command: string; params?: unknown } | ((...args: any[]) => any)>;
  context?: PluginContext;
  config?: PluginConfig;
  /**
   * Runs once each time an editor starts using the plugin. `<editora-editor>` passes `{ editorElement }`, before the
   * text element is made; the React editor passes the plugin's `config`, with the editor on the page.
   */
  init?: (...args: any[]) => void | Promise<void>;
  
  // Lifecycle hooks
  initialize?: (config?: PluginConfig) => void | Promise<void>;
  /**
   * Runs once for every `init`: when the editor is removed, before it is built again with other settings, or when it
   * stops using the plugin. Both editors pass `{ editorElement }`, the editor that is going away, whose text is still
   * in place. A plugin object can be shared by several editors and used again afterwards, so undo only what was done
   * for this editor.
   */
  destroy?: (...args: any[]) => void | Promise<void>;
  
  // Mode-specific operations
  executeLocal?: (command: string, ...args: any[]) => any;
  executeAPI?: (command: string, ...args: any[]) => Promise<any>;
  executeHybrid?: (command: string, ...args: any[]) => Promise<any>;
}

export type PluginCommandResult = EditorState | null | boolean | void | Promise<EditorState | null | boolean | void>;
export type PluginCommand = (...args: any[]) => PluginCommandResult;

/** Run a plugin's start hooks. A hook that throws is reported and does not stop the editor. */
export function startPlugin(plugin: Plugin, config: PluginConfig | undefined, initArgument: unknown): void {
  if (plugin.initialize) {
    try {
      plugin.initialize(config);
    } catch (error) {
      console.error(`Failed to initialize plugin "${plugin.name}":`, error);
    }
  }

  if (plugin.init && plugin.init !== plugin.initialize) {
    try {
      plugin.init(initArgument);
    } catch (error) {
      console.error(`Failed to run init hook for plugin "${plugin.name}":`, error);
    }
  }
}

/** Run a plugin's `destroy` hook, once for each startPlugin(). Resolves when it is done, also when it failed. */
export async function stopPlugin(plugin: Plugin, context?: { editorElement: HTMLElement }): Promise<void> {
  try {
    await plugin.destroy?.(context);
  } catch (error) {
    console.error(`Failed to run destroy hook for plugin "${plugin.name}":`, error);
  }
}

export class PluginManager {
  plugins: Plugin[] = [];
  private pluginConfigs: Map<string, PluginConfig> = new Map();

  register(plugin: Plugin, config?: PluginConfig): void {
    this.plugins.push(plugin);
    
    if (config) {
      this.pluginConfigs.set(plugin.name, config);
    }
    
    const pluginConfig = this.pluginConfigs.get(plugin.name) || plugin.config;

    startPlugin(plugin, pluginConfig, pluginConfig);
  }

  unregister(pluginName: string): void {
    const index = this.plugins.findIndex(p => p.name === pluginName);
    if (index > -1) {
      const plugin = this.plugins[index];
      
      this.plugins.splice(index, 1);
      this.pluginConfigs.delete(pluginName);
      void stopPlugin(plugin);
    }
  }

  getPlugin(name: string): Plugin | undefined {
    return this.plugins.find(p => p.name === name);
  }

  getPluginConfig(name: string): PluginConfig | undefined {
    return this.pluginConfigs.get(name);
  }

  buildSchema(): Schema {
    const nodes: Record<string, NodeSpec> = {};
    const marks: Record<string, NodeSpec> = {};

    this.plugins.forEach(plugin => {
      if (plugin.nodes) Object.assign(nodes, plugin.nodes);
      if (plugin.marks) Object.assign(marks, plugin.marks);
    });

    return new Schema(nodes, marks);
  }

  getCommands(): Record<string, PluginCommand> {
    const commands: Record<string, PluginCommand> = {};
    this.plugins.forEach(plugin => {
      if (plugin.commands) Object.assign(commands, plugin.commands);
    });
    return commands;
  }

  getToolbarItems(): ToolbarItem[] {
    return this.plugins.flatMap(p => p.toolbar || []);
  }

  /**
   * Execute plugin command with mode awareness
   */
  async executePluginCommand(
    pluginName: string,
    command: string,
    ...args: any[]
  ): Promise<any> {
    const plugin = this.getPlugin(pluginName);
    if (!plugin) {
      throw new Error(`Plugin not found: ${pluginName}`);
    }

    const config = this.getPluginConfig(pluginName) || plugin.config || {};
    const mode = config.mode || 'local';

    try {
      switch (mode) {
        case 'local':
          return plugin.executeLocal ? plugin.executeLocal(command, ...args) : null;

        case 'api':
          if (!plugin.executeAPI) {
            throw new Error(`Plugin ${pluginName} does not support API mode`);
          }
          return await plugin.executeAPI(command, ...args);

        case 'hybrid':
          if (plugin.executeHybrid) {
            return await plugin.executeHybrid(command, ...args);
          }
          
          // Default hybrid implementation: try API, fall back to local
          try {
            if (plugin.executeAPI) {
              return await plugin.executeAPI(command, ...args);
            }
          } catch (error) {
            console.warn(`API execution failed for ${pluginName}, falling back to local`, error);
            if (plugin.executeLocal && config.fallbackToLocal !== false) {
              return plugin.executeLocal(command, ...args);
            }
            throw error;
          }
          break;

        default:
          throw new Error(`Unknown plugin mode: ${mode}`);
      }
    } catch (error) {
      console.error(`Error executing command ${command} on plugin ${pluginName}:`, error);
      throw error;
    }
  }

  /**
   * Destroy all plugins
   */
  async destroyAll(): Promise<void> {
    const plugins = this.plugins;
    this.plugins = [];
    this.pluginConfigs.clear();
    await Promise.all(plugins.map((plugin) => stopPlugin(plugin)));
  }
}

/**
 * Create an empty PluginManager. Declared in index.d.ts but never implemented, so calling it
 * threw "createPluginManager is not a function".
 */
export function createPluginManager(): PluginManager {
  return new PluginManager();
}
