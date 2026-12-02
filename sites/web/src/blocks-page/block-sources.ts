// Each block's source file, as the CLI copies it into a project. Every file is its own small chunk,
// loaded only when someone opens that block's code.
const files = import.meta.glob<string>("../blocks/blocks/*.tsx", {
  query: "?raw",
  import: "default",
});

export function blockSource(id: string): Promise<string> {
  const load = files[`../blocks/blocks/${id}.tsx`];
  return load ? load() : Promise.reject(new Error(`No source for ${id}`));
}
