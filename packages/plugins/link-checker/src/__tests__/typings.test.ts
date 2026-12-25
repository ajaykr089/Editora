import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as server from '../server';

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');
/** One exported interface or type, without its comments. */
const declaration = (source: string, name: string) =>
  new RegExp(`export (?:interface|type) ${name}\\b[\\s\\S]*?(?:\\n}|;\\n(?=\\n|$))`).exec(source)?.[0].replace(/\/\*\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');

describe('server.d.ts', () => {
  const typings = read('server.d.ts');

  it.each([
    ['src/types.ts', 'LinkStatus'],
    ['src/types.ts', 'LinkReason'],
    ['src/types.ts', 'LinkCheckResult'],
    ['src/server.ts', 'CheckLinksOptions'],
  ])('has the same as %s for %s', (file, name) => {
    expect(declaration(read(file), name)).toBeTruthy();
    expect(declaration(typings, name)).toBe(declaration(read(file), name));
  });

  it('declares every function of the server part', () => {
    const declared = Array.from(typings.matchAll(/export function (\w+)/g), (match) => match[1]);
    expect(declared.sort()).toEqual(Object.keys(server).sort());
  });
});
