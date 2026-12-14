/**
 * The programmatic API of @editora/cli: the helpers the `editora` command is built from.
 *
 *   import { run, resolveTarget, listTargets } from '@editora/cli';
 *
 *   const status = await run(['add', 'button', '--dry-run'], { cwd: '/path/to/app', log: (line) => lines.push(line) });
 */

/** A package manager the CLI can install with. */
export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

/** What `editora add <name>` installs and prints for a name. */
export interface RegistryEntry {
  /** The heading `editora list` files it under, such as "Editors" or "UI". */
  group?: string;
  /** The packages to install. */
  packages: string[];
  /** One line on what it is. */
  note: string;
  /** Packages the app must already have (react, react-dom). */
  requires?: string[];
  /** Stylesheets to import once, in the app's entry file. */
  styles?: string[];
  /** Lines of example code. */
  usage?: string[];
  /** Where its documentation lives. */
  docs?: string;
  /** Installed as a dev dependency. */
  dev?: boolean;
  /** For a ui-react component: its export name. */
  component?: string;
  /** For an alias (code-editor, web-components...): the name it stands for. */
  aliasOf?: string;
}

/** A name resolved to its entry: `canonicalName` is how the CLI spells it ("DataTable" becomes "data-table"). */
export interface ResolvedTarget {
  canonicalName: string;
  entry: RegistryEntry;
}

/** One row of `editora list --json`. */
export interface ListItem {
  name: string;
  group: string;
  description: string;
  packages: string[];
  dev: boolean;
  requires: string[];
  aliasOf: string | null;
}

/** The parsed command line. Options that were not given keep the defaults shown. */
export interface ParsedArgs {
  /** The first word: add, init, list, ls, mcp, diff, doctor, upgrade, update, theme or registry. null with no arguments. */
  command: string | null;
  /** The words after the command (names, or a search for list). */
  targets: string[];
  dryRun: boolean;
  packageManager: string | undefined;
  json: boolean;
  copy: boolean;
  elements: boolean;
  overwrite: boolean;
  noInstall: boolean;
  js: boolean | undefined;
  registry: string | undefined;
  check: boolean;
  out: string | undefined;
  baseUrl: string | undefined;
  name: string | undefined;
  dir: string | undefined;
  prefix: string | undefined;
  source: string | undefined;
  /** Set by --write. */
  write?: boolean;
  /** Set by --brand (theme). */
  brand?: string;
  /** Set by --format (theme): css or tokens. */
  format?: string;
  /** Set by --dark-selector (theme). */
  darkSelector?: string;
  help: boolean;
  version: boolean;
  /** Options the CLI does not know; run() prints them and exits with status 1. */
  unknownOptions: string[];
}

/** The nearest package.json above a folder: the project a package manager installs into. */
export interface Project {
  /** The folder that holds package.json. */
  dir: string;
  /** The package.json path. */
  file: string;
  /** Its contents ({} when it does not parse). */
  json: Record<string, unknown>;
  /** dependencies, devDependencies and peerDependencies together. */
  dependencies: Record<string, string>;
}

/** The framework a project uses and the file its global CSS is imported in (null when not found). */
export interface Framework {
  name: string | null;
  entry: string | null;
}

/** The package manager a project uses, and why the CLI chose it ("pnpm-lock.yaml", "no lock file found"...). */
export interface PackageManagerChoice {
  name: PackageManager;
  reason: string;
}

export interface PackageManagerOptions {
  /** Where to start looking for a packageManager field or lock file (default process.cwd()). */
  cwd?: string;
  /** Read for npm_config_user_agent (default process.env). */
  env?: Record<string, string | undefined>;
}

/** What a stand-in for child_process.spawnSync returns: run() reads the exit status and any error. */
export interface SpawnResult {
  status: number | null;
  error?: Error;
}

/** Options for run(). Every one is optional: by default it works on process.cwd() and writes to the console. */
export interface RunOptions {
  /** The folder to run in (default process.cwd()). */
  cwd?: string;
  /** Environment variables (default process.env): the package manager, the npm registry, NO_COLOR, FORCE_COLOR. */
  env?: Record<string, string | undefined>;
  /** Receives each line of output (default console.log). */
  log?: (text?: string) => void;
  /** Receives each error line (default console.error). */
  error?: (text?: string) => void;
  /** Colour the output (default: when stdout is a terminal and NO_COLOR is not set). */
  color?: boolean;
  /** Whether stdout is a terminal, for the colour default. */
  isTTY?: boolean;
  /** Runs an install instead of child_process.spawnSync: return { status: 0 } to pretend it worked. */
  spawn?: (command: string, args: string[]) => SpawnResult | undefined | void;
  /** Whether `editora init` with no names may ask what to set up (default: when stdin and stdout are terminals). */
  interactive?: boolean;
  /** Asks `editora init`'s question and resolves to the answer (default: a readline prompt). */
  ask?: (question: string) => Promise<string>;
  /** Downloads a text file (component sources and copy indexes) instead of https. */
  fetch?: (url: string) => Promise<string>;
  /** Fetches the npm registry's package documents, for `editora upgrade`. */
  fetchJson?: (url: string) => Promise<unknown>;
  /** A copy index file to use instead of the one shipped with the CLI. */
  copyIndexFile?: string;
  /** The MCP server's input (default process.stdin): JSON-RPC messages, one per line, until it ends. */
  stdin?: { on(event: 'data' | 'end', listener: (chunk?: any) => void): unknown; setEncoding?(encoding: 'utf8'): unknown };
  /** The MCP server's output (default process.stdout). */
  stdout?: { write(text: string): unknown };
}

/**
 * Runs a command line, as `editora` would, and returns its exit status: 0 when it worked. Commands that wait on the
 * network or a question (add --copy, diff, upgrade, update, an interactive init) return a Promise of it; `await`
 * handles both.
 */
export function run(argv: string[], options?: RunOptions): number | Promise<number>;

/** Reads a command line into its command, names and options. */
export function parseArgs(argv: string[]): ParsedArgs;

/** The entry for a name, written loosely or exactly ("DataTable", "light_code_editor", "@editora/toast"); null when there is none. */
export function resolveTarget(name: string): ResolvedTarget | null;

/** Up to three names close to one that was not found ("datatabel" gives data-table). */
export function suggestTargets(name: string): string[];

/** Every name `editora add` knows, or those whose name, description or packages contain `query`. */
export function listTargets(query?: string): ListItem[];

/** A name in the form the CLI compares names in: lowercase, no ui- prefix, letters and digits only. */
export function normalizeTarget(name: string): string;

/** The package manager the project uses and why: its packageManager field or lock file, the tool that started the CLI, or npm. */
export function findPackageManager(options?: PackageManagerOptions): PackageManagerChoice;

/** findPackageManager(options).name. */
export function detectPackageManager(options?: PackageManagerOptions): PackageManager;

/** The nearest package.json at or above `cwd`, or null. */
export function findProject(cwd: string): Project | null;

/** The project's framework and its entry file, from its dependencies and files. */
export function detectFramework(project: Project | null): Framework;

/** The command and arguments that install `packages` with `pm`, such as ["pnpm", ["add", "-D", "x"]]. */
export function installCommand(
  pm: PackageManager | string,
  packages: string[],
  options?: { dev?: boolean; exact?: boolean },
): [command: string, args: string[]];

/** Reads an answer to `editora init`'s question ("1 3", "1,3", "editor toast") into names; null when part of it is not a choice. */
export function parseInitAnswer(answer: string, choices: ReadonlyArray<readonly [name: string, ...rest: unknown[]]>): string[] | null;

/** The CLI's version. */
export function getVersion(): string;

/** The text `editora --help` prints. */
export function formatHelpText(): string;

/** Every @editora/ui-react component name the CLI knows, in kebab case ("button", "data-table"). */
export const uiReactComponents: readonly string[];

/** The names that are not plain ui-react components (editor, toast, docx...), with what each installs. */
export const specialRegistry: Readonly<Record<string, RegistryEntry>>;
