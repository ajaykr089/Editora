import type { Plugin } from '@editora/core';

function runHook(plugin: Plugin, hook: 'initialize' | 'init' | 'destroy', argument: unknown): void {
  const report = (error: unknown) => console.error(`Failed to run ${hook} hook for plugin "${plugin.name}":`, error);
  try {
    const result = (plugin[hook] as ((argument: unknown) => unknown) | undefined)?.(argument);
    if (hook === 'destroy' && result instanceof Promise) result.catch(report);
  } catch (error) {
    report(error);
  }
}

/**
 * Bring the plugins an editor runs in line with the ones it is given now: end those it no longer has, then start the
 * new ones. A plugin object in both lists is left alone, since a list written in the JSX is a new array on every render.
 */
export function syncPluginHooks(running: Plugin[], wanted: Plugin[], editorElement: HTMLElement | null): Plugin[] {
  const added = wanted.slice();
  running.forEach((plugin) => {
    const index = added.indexOf(plugin);
    if (index === -1) runHook(plugin, 'destroy', { editorElement });
    else added.splice(index, 1);
  });
  added.forEach((plugin) => {
    runHook(plugin, 'initialize', plugin.config);
    if (plugin.init !== plugin.initialize) runHook(plugin, 'init', plugin.config);
  });
  return wanted;
}
