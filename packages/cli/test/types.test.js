const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const packageDir = path.join(__dirname, "..");
const declarations = fs.readFileSync(path.join(packageDir, "index.d.ts"), "utf8");

test("index.d.ts declares exactly what the CLI exports", () => {
  const runtime = Object.keys(require("../bin/editora.js")).sort();
  const declared = [...declarations.matchAll(/^export (?:declare )?(?:function|const) (\w+)/gm)].map((match) => match[1]);
  assert.deepEqual([...new Set(declared)].sort(), runtime, "add a declaration for each helper in module.exports (and only those)");
});

// What a TypeScript user writes, from CommonJS and from an ES module, checked with --strict under NodeNext.
const USAGE = `
const status: number = await run(['add', 'button', '--dry-run'], { cwd: '.', log: (line) => void line, color: false });
const args = parseArgs(['add', 'editor', '--copy']);
const copying: boolean = args.copy;
const found = resolveTarget('DataTable');
const packages: string[] = found ? found.entry.packages : [];
const items = listTargets('picker').map((item) => item.name.toUpperCase());
const pm = findPackageManager({ cwd: '.' });
const named: 'npm' | 'pnpm' | 'yarn' | 'bun' = pm.name;
const [command, commandArgs] = installCommand(pm.name, ['@editora/ui-react'], { dev: true });
const project = findProject('.');
const entry: string | null = detectFramework(project).entry;
const names: string[] | null = parseInitAnswer('1 2', [['editor', 'The editor'], ['toast', 'Toasts']]);
const version: string = getVersion();
const registry = specialRegistry.editor.packages.length + uiReactComponents.length;
void [status, copying, packages, items, named, command, commandArgs, entry, names, version, registry, formatHelpText(), suggestTargets('tost'), normalizeTarget('ui-Button'), detectPackageManager()];

// @ts-expect-error run takes the words of a command line
run('add button');
// @ts-expect-error resolveTarget can return null
resolveTarget('button').entry;
// @ts-expect-error the package manager is one of four
const wrong: 'deno' = pm.name;
void wrong;
`;

test("the declarations type-check from CommonJS and from an ES module (strict, NodeNext)", (t) => {
  let tsc;
  try {
    tsc = require.resolve("typescript/bin/tsc", { paths: [packageDir] });
  } catch {
    return t.skip("typescript is not installed");
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editora-cli-types-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // The package as an app installs it: package.json (for exports) and the declarations.
  const installed = path.join(dir, "node_modules", "@editora", "cli");
  fs.mkdirSync(installed, { recursive: true });
  fs.copyFileSync(path.join(packageDir, "package.json"), path.join(installed, "package.json"));
  fs.copyFileSync(path.join(packageDir, "index.d.ts"), path.join(installed, "index.d.ts"));

  const names = "run, parseArgs, resolveTarget, listTargets, findPackageManager, installCommand, findProject, detectFramework, parseInitAnswer, getVersion, formatHelpText, suggestTargets, normalizeTarget, detectPackageManager, specialRegistry, uiReactComponents";
  fs.writeFileSync(path.join(dir, "esm.mts"), `import { ${names} } from '@editora/cli';\nimport cli from '@editora/cli';\nvoid cli.run;\n${USAGE}`);
  // CommonJS has no top-level await: the same code inside an async function.
  fs.writeFileSync(path.join(dir, "cjs.cts"), `import cli = require('@editora/cli');\nconst { ${names} } = cli;\nasync function main() {\n${USAGE}\n}\nvoid main;\n`);
  fs.writeFileSync(path.join(dir, "tsconfig.json"), JSON.stringify({
    compilerOptions: { strict: true, noEmit: true, module: "NodeNext", moduleResolution: "NodeNext", target: "ES2022", types: [], skipLibCheck: false },
    files: ["esm.mts", "cjs.cts"],
  }));
  const result = spawnSync(process.execPath, [tsc, "-p", dir, "--pretty", "false"], { encoding: "utf8" });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
});
