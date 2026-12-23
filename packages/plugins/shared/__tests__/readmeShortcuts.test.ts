import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Shortcuts written in a plugin's README have to be in that plugin's source. */

const root = join(__dirname, '../..');

/** Keys a plugin handles itself, so they are not in a keymap. */
const handledElsewhere: Record<string, string[]> = {
  collaboration: ['Cmd/Ctrl+Z', 'Cmd/Ctrl+Shift+Z'],
  math: ['Mod-Enter'],
};

const normalize = (shortcut: string): string => {
  const keys = shortcut
    .replace(/Ctrl\/Cmd|Cmd\/Ctrl|Ctrl|Cmd/g, 'Mod')
    .replace(/\s/g, '')
    .replace(/\+(?=.)/g, '-')
    .split(/-(?=.)/)
    .map((key) => key.toLowerCase());
  const last = keys.pop();
  return [...keys.sort(), last].join('-');
};

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

const documented = (readme: string): string[] =>
  [...readme.matchAll(/`((?:Mod|Ctrl\/Cmd|Cmd\/Ctrl) ?[-+][^`]+)`/g)].map((match) => match[1]);

const plugins = readdirSync(root).filter(
  (name) => existsSync(join(root, name, 'README.md')) && existsSync(join(root, name, 'src')),
);

describe('shortcuts in the plugin READMEs', () => {
  it('finds shortcuts to check', () => {
    const count = plugins.flatMap((name) => documented(readFileSync(join(root, name, 'README.md'), 'utf8'))).length;
    expect(count).toBeGreaterThan(40);
  });

  it.each(plugins)('%s', (name) => {
    const code = sources(join(root, name, 'src')).map((path) => readFileSync(path, 'utf8')).join('\n');
    const known = new Set(
      [...code.matchAll(/['"](Mod-[^'"\s]+)['"]/g)].map((match) => normalize(match[1].replace('\\\\', '\\'))),
    );
    const wrong = documented(readFileSync(join(root, name, 'README.md'), 'utf8')).filter(
      (key) => !known.has(normalize(key)) && !handledElsewhere[name]?.includes(key),
    );
    expect(wrong).toEqual([]);
  });
});
