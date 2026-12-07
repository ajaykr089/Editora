import { ref, shallowRef, watch, type WatchSource } from "vue";

/**
 * Runs a request when the page opens and again when a source changes. An answer that arrives after a
 * newer request started is dropped, so a slow first search cannot overwrite a later one.
 * A data library (TanStack Query, Pinia Colada) does this and caching too; this keeps the starter small.
 */
export function useRequest<T>(load: () => Promise<T>, sources: WatchSource[] = []) {
  const data = shallowRef<T>();
  const error = shallowRef<Error>();
  const loading = ref(true);
  let latest = 0;

  async function run() {
    const id = ++latest;
    loading.value = true;
    error.value = undefined;
    try {
      const result = await load();
      if (id === latest) data.value = result;
    } catch (problem) {
      if (id === latest) error.value = problem as Error;
    } finally {
      if (id === latest) loading.value = false;
    }
  }

  watch(sources, run, { immediate: true });
  return { data, error, loading, reload: run };
}

/** Sets the tab's title for this page. */
export function setTitle(title: string): void {
  document.title = `${title} · Acme`;
}
