/**
 * The names `npx @editora/cli add <name>` knows for @editora/ui-react components, taken from the CLI itself so a
 * docs page never shows a command the CLI would refuse, and which of them can be copied as source (the same rule as
 * `--copy` and the shadcn registry: not the ones whose files import the whole @editora/ui-core catalogue).
 */
import path from "path";
import { createRequire } from "module";

const requireCli = createRequire(path.resolve(__dirname, "../../../../packages/cli/package.json"));

export type CliName = { name: string; copy: boolean };

let cached: Map<string, CliName> | null = null;

export function cliNames(): Map<string, CliName> {
  if (cached) return cached;
  const { uiReactComponents, uiReactExportName } = requireCli("./lib/registry.js");
  const { buildIndex } = requireCli("./lib/copy-index.js");
  const { rootsFor, closure } = requireCli("./lib/copy.js");
  const index = buildIndex(path.resolve(__dirname, "../../../../packages"));
  cached = new Map();
  for (const name of uiReactComponents as string[]) {
    // Same rule as the shadcn registry (packages/cli/lib/shadcn.js): a React component file of its own, and no file
    // in its closure that imports the ui-core root. Components defined inside another file (OTPInput) are left out.
    const exportName = uiReactExportName(name);
    const { roots } = index.react[exportName] ? rootsFor(index, exportName, { react: true }) : { roots: [] };
    const files: string[] = roots.length ? closure(index, roots) : [];
    const copy = files.length > 0 && !files.some((file) => index.files[file].packages.includes("@editora/ui-core"));
    cached.set(name, { name, copy });
  }
  return cached;
}
