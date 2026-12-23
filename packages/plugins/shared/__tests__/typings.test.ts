// @vitest-environment node
//
// `index.d.ts` is written by hand, and it is what TypeScript users get for every entry of the package. This compares it
// with the source, so that a plugin or an option added to one cannot be missing from the other.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const typings = path.join(root, 'index.d.ts');
const entries = ['index', 'lite', 'enterprise'].map((name) => path.join(root, 'src', `${name}.ts`));

/** Members of the source that are marked @internal, and so are left out of the typings. */
const isInternal = (symbol: ts.Symbol) => symbol.getJsDocTags().some((tag) => tag.name === 'internal');

let checker: ts.TypeChecker;
let program: ts.Program;
const exportsOf = (file: string) => {
  const module = checker.getSymbolAtLocation(program.getSourceFile(file)!)!;
  return new Map(
    checker.getExportsOfModule(module).map((symbol) => [
      symbol.name,
      symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol,
    ]),
  );
};
const members = (type: ts.Type) =>
  checker.getPropertiesOfType(checker.getNonNullableType(type)).filter((member) => !isInternal(member)).map((member) => member.name);
const signature = (symbol: ts.Symbol) => checker.getSignaturesOfType(checker.getTypeOfSymbol(symbol), ts.SignatureKind.Call)[0];

beforeAll(() => {
  program = ts.createProgram([...entries, typings, path.join(root, 'math/src/katex-css.d.ts')], {
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    types: [],
  });
  checker = program.getTypeChecker();
}, 60_000);

describe('index.d.ts', () => {
  it('declares everything the entries export', () => {
    const declared = exportsOf(typings);
    const missing = entries.flatMap((entry) => [...exportsOf(entry).keys()].filter((name) => !declared.has(name)));
    expect([...new Set(missing)]).toEqual([]);
  });

  it('has the options of every plugin and the members of every exported interface', () => {
    const declared = exportsOf(typings);
    const problems: string[] = [];
    const compare = (name: string, source: ts.Type, typed: ts.Type) => {
      const inSource = members(source);
      const inTypings = members(typed);
      for (const member of inSource) if (!inTypings.includes(member)) problems.push(`${name}.${member} is missing`);
      for (const member of inTypings) if (!inSource.includes(member)) problems.push(`${name}.${member} does not exist`);
    };
    for (const [name, symbol] of exportsOf(entries[0])) {
      const typed = declared.get(name);
      if (!typed) continue;
      if (symbol.flags & ts.SymbolFlags.Interface) {
        compare(name, checker.getDeclaredTypeOfSymbol(symbol), checker.getDeclaredTypeOfSymbol(typed));
      } else if (name.endsWith('Plugin') && symbol.flags & ts.SymbolFlags.Value) {
        const source = signature(symbol)?.parameters ?? [];
        const target = signature(typed)?.parameters ?? [];
        if (source.length !== target.length) problems.push(`${name} takes ${source.length} argument(s), not ${target.length}`);
        else if (source.length) compare(`${name} options`, checker.getTypeOfSymbol(source[0]), checker.getTypeOfSymbol(target[0]));
      }
    }
    expect(problems).toEqual([]);
  });
});
