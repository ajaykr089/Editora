import { activeSelection, deepActiveElement } from './shadowSelection';

// An editor root (the React wrapper's root element, <editora-editor>) lists the plugins it was given under this
// key. Symbol.for() gives the same key in every copy of Editora on the page, so a plugin bundled apart from the
// editor still finds it. Plugins with page-wide listeners use it to tell which of their instances serves an
// editor: with two editors on a page, each has its own instance and options.
export const EDITOR_PLUGINS = Symbol.for('editora.plugins');

/** The plugins of the editor `node` belongs to, or null on a page whose editor does not list them. */
export function findEditorPlugins(node: Node | null | undefined): unknown[] | null {
  let current: Node | null = node ?? null;
  while (current) {
    const plugins = (current as any)[EDITOR_PLUGINS];
    if (Array.isArray(plugins)) return plugins;
    current = current.parentNode || ((current as ShadowRoot).host ?? null);
  }
  return null;
}

/**
 * The instance (one of `instances`) that serves the editor `node` belongs to: the one in that editor's plugin
 * list, or none when the editor does not use the plugin. An editor that lists no plugins gets `fallback`.
 */
export function findOwnInstance<T extends object>(
  node: Node | null | undefined,
  isInstance: (plugin: unknown) => plugin is T,
  fallback: T | null,
): T | null {
  const plugins = findEditorPlugins(node);
  if (plugins) return (plugins.find(isInstance) as T | undefined) ?? null;
  return fallback;
}

/** The only editor on the page. With several, null: acting on a guess would change the wrong document. */
export function soleEditor(selector: string): HTMLElement | null {
  const editors = document.querySelectorAll<HTMLElement>(selector);
  return editors.length === 1 ? editors[0] : null;
}

/** The text area of the editor an init hook was given, or null when it is not built yet (or there is none). */
export function initEditor(context: { editorElement?: unknown } | undefined, selector: string): HTMLElement | null {
  const root = context?.editorElement;
  if (!(root instanceof HTMLElement)) return null;
  return root.matches(selector) ? root : root.querySelector<HTMLElement>(selector);
}

type DestroyContext = { editorElement?: unknown } | undefined;

/**
 * True when the editor a `destroy` hook was given stays, and now lists another instance of the same plugin: a React
 * list written in the JSX makes new plugins on every render. The new instance takes over what is open there.
 */
export function isReplaced(context: DestroyContext, plugin: { name: string }): boolean {
  const root = context?.editorElement;
  const plugins = root instanceof HTMLElement ? ((root as any)[EDITOR_PLUGINS] as Array<{ name?: string }> | undefined) : undefined;
  return Boolean(plugins?.some((other) => other !== plugin && other?.name === plugin.name));
}

/**
 * The text areas a `destroy` hook has to clean up: only those of the editor that goes away, since the other editors
 * on the page may use the same plugin object. When no editor is named, all of the instance's `own`.
 */
export function leavingEditors(context: DestroyContext, plugin: { name: string }, own: Iterable<HTMLElement>): HTMLElement[] {
  const root = context?.editorElement;
  if (!(root instanceof HTMLElement)) return Array.from(own);
  return isReplaced(context, plugin) ? [] : Array.from(root.querySelectorAll<HTMLElement>(EDITOR_CONTENT));
}

/** How many editors use each plugin instance: one instance can be given to several. */
export class PluginUses {
  private readonly counts = new Map<object, number>();

  add(plugin: object): void {
    this.counts.set(plugin, (this.counts.get(plugin) ?? 0) + 1);
  }

  /** Returns true when that was the instance's last editor. */
  remove(plugin: object): boolean {
    const left = (this.counts.get(plugin) ?? 0) - 1;
    if (left > 0) this.counts.set(plugin, left);
    else this.counts.delete(plugin);
    return left <= 0;
  }

  get size(): number {
    return this.counts.size;
  }

  /** The instance that has been in use the longest. */
  first(): object | null {
    return this.counts.keys().next().value ?? null;
  }
}

/**
 * The options that apply to each editor. An editor that has none of its own yet gets those of its own plugin
 * instance, never those of whichever editor was used first. Plugins that listen on the whole page ask `owns()`
 * before they touch an editor: another editor on the page may not use the plugin at all.
 */
export class EditorOptions<T> {
  private readonly byEditor = new WeakMap<HTMLElement, T>();
  private readonly byPlugin = new WeakMap<object, T>();

  /** Call when the plugin is made, and again when an editor hands it more options. Returns the plugin. */
  register<P extends object>(plugin: P, options: T): P {
    this.byPlugin.set(plugin, options);
    return plugin;
  }

  private instanceOf(editor: HTMLElement): object | null {
    return findOwnInstance(editor, (item): item is object => typeof item === 'object' && !!item && this.byPlugin.has(item), null);
  }

  get(editor: HTMLElement): T | undefined {
    const own = this.byEditor.get(editor);
    if (own !== undefined) return own;
    const instance = this.instanceOf(editor);
    return instance ? this.byPlugin.get(instance) : undefined;
  }

  has(editor: HTMLElement): boolean {
    return this.get(editor) !== undefined;
  }

  set(editor: HTMLElement, options: T): void {
    this.byEditor.set(editor, options);
  }

  delete(editor: HTMLElement): void {
    this.byEditor.delete(editor);
  }

  /** False when the editor lists its plugins and this one is not among them. */
  owns(editor: HTMLElement): boolean {
    return findEditorPlugins(editor) === null || this.instanceOf(editor) !== null;
  }
}

export const EDITOR_CONTENT = '.rte-content, .editora-content';
export const EDITOR_ROOT = '[data-editora-editor], .rte-editor, .editora-editor, editora-editor';

type CommandContext = { editorElement?: unknown; contentElement?: unknown } | undefined;

/**
 * The text area a command is for: the one its caller names, else the one being worked in, else the only one there
 * is. The whole text area, also when the cursor is in an editable part of it (a caption, a conditional block), and
 * also when it is read-only.
 */
export function commandContent(context?: CommandContext): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  if (context?.contentElement instanceof HTMLElement) return context.contentElement;
  const named = initEditor(context, EDITOR_CONTENT) ?? initEditor({ editorElement: (window as any).__editoraCommandEditorRoot }, EDITOR_CONTENT);
  if (named?.isConnected) return named;
  const selection = activeSelection();
  const at = selection?.rangeCount ? selection.getRangeAt(0).startContainer : null;
  const selected = (at instanceof Element ? at : at?.parentElement)?.closest<HTMLElement>(EDITOR_CONTENT);
  if (selected) return selected;
  const focused = deepActiveElement();
  return focused?.closest<HTMLElement>(EDITOR_CONTENT) ?? initEditor({ editorElement: focused?.closest(EDITOR_ROOT) }, EDITOR_CONTENT) ?? soleEditor(EDITOR_CONTENT);
}
