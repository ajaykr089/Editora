#!/usr/bin/env node
/**
 * Every <button> the editor creates must say what it is.
 *
 * A <button> without a `type` attribute is a submit button. When an editor sits inside a page's
 * <form>, clicking such a button (Bold, Undo, a comment panel's Close...) submits that form.
 * This scans the source of @editora/core, @editora/react and every plugin for buttons made with
 *
 *   - `<button ...>` in a template string or JSX: the tag must carry `type=...`, and
 *   - `x = document.createElement('button')`: the code must set `x.type = ...` or
 *     `x.setAttribute('type', ...)` before the variable is declared again,
 *
 * and fails, listing file:line, for any that does not. A button that really should submit a form
 * the editor owns says `type="submit"`, which passes.
 *
 *   node scripts/check-button-types.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const sourceRoots = [
  'packages/core/src',
  'packages/react/src',
  'packages/plugins/src',
  ...readdirSync(path.join(root, 'packages/plugins'))
    .map((name) => `packages/plugins/${name}/src`)
    .filter((dir) => {
      try {
        return statSync(path.join(root, dir)).isDirectory();
      } catch {
        return false;
      }
    }),
];

const isTestFile = (file) => /(__tests__|\.test\.|\.spec\.)/.test(file);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      walk(full, out);
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts') && !isTestFile(full)) {
      out.push(full);
    }
  }
  return out;
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/** The text of the tag that starts at `start` (`<button`), up to its closing `>`. */
function readTag(text, start) {
  let depth = 0;
  let quote = null;
  for (let i = start + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    else if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    else if (ch === '>' && depth <= 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}

function check(file) {
  // Comment-only lines are blanked (keeping line numbers) so prose such as `a default <button>` is not read as code.
  const text = readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => (/^\s*(\/\/|\/\*|\*)/.test(line) ? '' : line))
    .join('\n');
  const problems = [];

  for (const match of text.matchAll(/<button(?=[\s>/])/g)) {
    const tag = readTag(text, match.index);
    if (!/\stype\s*=/.test(tag)) {
      problems.push({ line: lineOf(text, match.index), what: '`<button>` without a type attribute' });
    }
  }

  const createRe = /createElement\(\s*(['"])button\1\s*\)/g;
  for (const match of text.matchAll(createRe)) {
    const before = text.slice(Math.max(0, match.index - 200), match.index);
    const assigned = before.match(/(?:\b(?:const|let|var)\s+)?([\w$.]+)\s*=\s*[\w$.]*\.?$/);
    const line = lineOf(text, match.index);
    if (!assigned) {
      problems.push({ line, what: '`createElement("button")` that is not kept in a variable, so its type is never set' });
      continue;
    }
    const name = assigned[1].replace(/[.$]/g, (c) => `\\${c}`);
    const rest = text.slice(match.index + match[0].length);
    const redeclared = rest.search(new RegExp(`\\b(?:const|let|var)\\s+${name}\\b|(?<![\\w$.])${name}\\s*=\\s*[\\w$.]*createElement\\(`));
    const scope = redeclared === -1 ? rest : rest.slice(0, redeclared);
    const setsType = new RegExp(`(?<![\\w$])${name}\\.type\\s*=|(?<![\\w$])${name}\\.setAttribute\\(\\s*['"]type['"]`).test(scope);
    if (!setsType) {
      problems.push({ line, what: `\`${assigned[1]} = createElement("button")\` never sets ${assigned[1]}.type` });
    }
  }

  return problems.map((p) => `${path.relative(root, file)}:${p.line}  ${p.what}`);
}

const files = sourceRoots.flatMap((dir) => walk(path.join(root, dir)));
const failures = files.flatMap(check);

if (failures.length) {
  console.error(`check-button-types: ${failures.length} button(s) without a type (they submit a surrounding <form>):\n`);
  for (const failure of failures) console.error(`  ${failure}`);
  console.error('\nAdd type="button" (or type="submit" for a button that submits a form the editor itself renders).');
  process.exit(1);
}
console.log(`check-button-types: every button in ${files.length} source files has a type.`);
