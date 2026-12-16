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
