// Colors for code: comments, strings, numbers, keywords and names. It reads words, not grammar, which is enough for
// the short pieces of code people read on a phone, and keeps up with code that is still being written.

export type TokenKind = 'comment' | 'string' | 'number' | 'keyword' | 'function' | 'type' | 'property' | 'tag' | 'inserted' | 'deleted';
export interface Token {
  text: string;
  kind?: TokenKind;
}
/** What is open at the end of a piece of code: the text that ends it, and its color. */
export interface OpenToken {
  end: string;
  kind: TokenKind;
}

const words = (text: string) => new Set(text.split(' '));
const SCRIPT = 'as async await break case catch class const continue debugger declare default delete do else enum export extends false finally for from function get if implements import in infer instanceof interface keyof let namespace new null of private protected public readonly return satisfies set static super switch this throw true try type typeof undefined var void while yield';
const C = 'abstract alignas auto bool boolean break byte case catch char class const constexpr continue decimal default defer delete do double dynamic else enum explicit extends extern false final finally float for foreach friend func fun fn go goto guard if impl implements import in init inline int interface internal is let lock long loop match mod module mut namespace native new nil null nullptr object open operator out override package params private protected pub public range readonly ref register return sealed select self short signed sizeof static string struct super switch synchronized template this throw throws trait true try type typedef typename union unsafe unsigned use using val var virtual void volatile when where while with yield async await chan map echo elseif endif require include global function';
const PYTHON = 'and as assert async await break case class continue def del elif else except False finally for from global if import in is lambda match None nonlocal not or pass raise return self True try while with yield';
const RUBY = 'alias and begin break case class def do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield require attr_accessor attr_reader';
const SHELL = 'if then else elif fi for while until do done case esac in function select return exit export local readonly declare unset source alias set shift trap echo cd sudo';
const SQL = 'add all alter and any as asc auto_increment begin between by cascade case cast check column commit constraint create cross database default delete desc distinct drop else end exists false foreign from full function grant group having if in index inner insert into is join key left like limit not null offset on or order outer over partition primary references returning revoke right rollback select set table then transaction trigger true truncate union unique update using values view when where with bigint boolean char date decimal float int integer json jsonb numeric serial smallint text timestamp uuid varchar';

interface Language {
  /** What a comment starts with, up to the end of its line. */
  line?: string[];
  /** Texts that go over lines: their start and end. */
  spans?: Array<[string, string, TokenKind]>;
  quotes?: string;
  keywords?: Set<string>;
  anyCase?: boolean;
  /** `name:` is a name being given a value. */
  keys?: boolean;
  mode?: 'markup' | 'diff';
}

const BLOCK: [string, string, TokenKind] = ['/*', '*/', 'comment'];
const script: Language = { line: ['//'], spans: [BLOCK, ['`', '`', 'string']], quotes: `"'`, keywords: words(SCRIPT) };
const c: Language = { line: ['//'], spans: [BLOCK, ['"""', '"""', 'string'], ['`', '`', 'string']], quotes: `"'`, keywords: words(C) };
const markup: Language = { mode: 'markup' };
const LANGUAGES: Record<string, Language> = {
  js: script,
  c,
  rust: { ...c, spans: [BLOCK], quotes: '"' },
  php: { ...c, line: ['//', '#'], spans: [BLOCK] },
  python: { line: ['#'], spans: [['"""', '"""', 'string'], ["'''", "'''", 'string']], quotes: `"'`, keywords: words(PYTHON) },
  ruby: { line: ['#'], quotes: `"'`, keywords: words(RUBY) },
  shell: { line: ['#'], quotes: `"'`, keywords: words(SHELL) },
  sql: { line: ['--'], spans: [BLOCK], quotes: `"'`, keywords: words(SQL), anyCase: true },
  json: { line: ['//'], spans: [BLOCK], quotes: '"', keywords: words('true false null'), keys: true },
  yaml: { line: ['#'], quotes: `"'`, keywords: words('true false null yes no on off'), keys: true },
  css: { spans: [BLOCK], line: [], quotes: `"'`, keys: true, keywords: words('important') },
  scss: { spans: [BLOCK], line: ['//'], quotes: `"'`, keys: true, keywords: words('important') },
  docker: { line: ['#'], quotes: `"'`, anyCase: true, keywords: words('from run cmd label expose env add copy entrypoint volume user workdir arg onbuild healthcheck shell as') },
  html: markup,
  diff: { mode: 'diff' },
};
const NAMES: Record<string, string> = {};
for (const [language, names] of Object.entries({
  js: 'javascript jsx ts tsx typescript mjs cjs node',
  c: 'cpp c++ h hpp objc objective-c java cs csharp c# go golang swift kotlin kt dart scala groovy zig solidity proto graphql',
  rust: 'rs',
  python: 'py python3 r',
  ruby: 'rb',
  shell: 'bash sh zsh fish console shell-session powershell ps1 makefile make',
  sql: 'mysql postgres postgresql sqlite plsql tsql',
  json: 'json5 jsonc',
  yaml: 'yml toml ini env properties conf nginx hcl terraform tf',
  scss: 'sass less',
  docker: 'dockerfile',
  html: 'xml svg vue svelte astro xhtml',
  diff: 'patch',
})) {
  for (const name of names.split(' ')) NAMES[name] = language;
}

export function languageOf(name: string | undefined): string | undefined {
  const key = name?.toLowerCase() ?? '';
  const language = Object.prototype.hasOwnProperty.call(NAMES, key) ? NAMES[key] : key;
  return Object.prototype.hasOwnProperty.call(LANGUAGES, language) ? language : undefined;
}

const NUMBER = /(?:0x[\da-f_]+|0b[01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:e[+-]?\d+)?)[a-z%]*/iy;
const NAME = /[A-Za-z_$\u00aa-\uffff][\w$\u00aa-\uffff]*/y;
const KEY = /[ \t]*:(?!:)/y;
const INI_KEY = /[ \t]*=/y;
const OTHER = /[^\w$"'`/#\-<\u00aa-\uffff]+/y;
const at = (pattern: RegExp, code: string, index: number): string | undefined => {
  pattern.lastIndex = index;
  return pattern.exec(code)?.[0];
};

/** Colors one piece of code. `state` is what was open at the end of the piece before it. */
export function highlight(code: string, name: string | undefined, state?: OpenToken): { tokens: Token[]; state?: OpenToken } {
  const key = languageOf(name);
  const tokens: Token[] = [];
  const add = (text: string, kind?: TokenKind) => {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    if (last && last.kind === kind) last.text += text;
    else tokens.push(kind ? { text, kind } : { text });
  };
  if (!key) return { tokens: code ? [{ text: code }] : [] };
  const language = LANGUAGES[key];

  if (language.mode === 'diff') {
    code.split('\n').forEach((line, index) => {
      if (index) add('\n');
      add(line, /^\+(?!\+\+ )/.test(line) ? 'inserted' : /^-(?!-- )/.test(line) ? 'deleted' : /^@@/.test(line) ? 'comment' : undefined);
    });
    return { tokens };
  }

  let index = 0;
  /** Takes the text up to and with `end`; false when it is not in this piece. */
  const upTo = (end: string, kind: TokenKind, from: number): boolean => {
    let close = code.indexOf(end, from);
    if (end === '`') while (close > 0 && code[close - 1] === '\\') close = code.indexOf(end, close + 1);
    add(close === -1 ? code.slice(index) : code.slice(index, close + end.length), kind);
    index = close === -1 ? code.length : close + end.length;
    return close !== -1;
  };
  if (state && !upTo(state.end, state.kind, 0)) return { tokens, state };

  if (language.mode === 'markup') {
    while (index < code.length) {
      const next = code.indexOf('<', index);
      if (next === -1) {
        add(code.slice(index));
        break;
      }
      add(code.slice(index, next));
      index = next;
      if (code.startsWith('<!--', index)) {
        if (!upTo('-->', 'comment', index)) return { tokens, state: { end: '-->', kind: 'comment' } };
        continue;
      }
      const tag = /^<[/!?]?[\w:.-]*/.exec(code.slice(index, index + 80))![0];
      add(tag, tag.length > 1 ? 'tag' : undefined);
      index += tag.length;
      if (tag.length === 1) continue;
      while (index < code.length && code[index] !== '>') {
        const text = at(/"[^"]*"?|'[^']*'?/y, code, index);
        const attribute = text ? undefined : at(/[^\s"'<>=/]+/y, code, index);
        add(text ?? attribute ?? code[index], text ? 'string' : attribute ? 'property' : undefined);
        index += (text ?? attribute ?? code[index]).length;
      }
      if (index < code.length) add(code[index++], 'tag');
    }
    return { tokens };
  }

  scan: while (index < code.length) {
    for (const [start, end, kind] of language.spans ?? []) {
      if (!code.startsWith(start, index)) continue;
      if (!upTo(end, kind, index + start.length)) return { tokens, state: { end, kind } };
      continue scan;
    }
    const comment = language.line?.find((start) => code.startsWith(start, index));
    // `#` in `$#` or `a#b`, and `//` in an address, start no comment.
    if (comment && (comment !== '#' || index === 0 || /\s/.test(code[index - 1])) && !(comment === '//' && code[index - 1] === ':')) {
      const end = code.indexOf('\n', index);
      add(code.slice(index, end === -1 ? undefined : end), 'comment');
      index = end === -1 ? code.length : end;
      continue;
    }
    const char = code[index];
    if (language.quotes?.includes(char)) {
      const text = at(char === '"' ? /"(?:\\[\s\S]|[^"\\\n])*"?/y : /'(?:\\[\s\S]|[^'\\\n])*'?/y, code, index)!;
      const isKey = language.keys && at(KEY, code, index + text.length) !== undefined;
      add(text, isKey ? 'property' : 'string');
      index += text.length;
      continue;
    }
    const number = /\d/.test(char) ? at(NUMBER, code, index) : undefined;
    if (number) {
      add(number, 'number');
      index += number.length;
      continue;
    }
    let word = at(NAME, code, index);
    if (word) {
      if (language.keys) word += at(/(?:[-.][\w$]+)+/y, code, index + word.length) ?? '';
      const after = index + word.length;
      let kind: TokenKind | undefined;
      if (language.keywords?.has(language.anyCase ? word.toLowerCase() : word) && code[index - 1] !== '.') kind = 'keyword';
      else if (language.keys && (at(KEY, code, after) !== undefined || (key === 'yaml' && at(INI_KEY, code, after) !== undefined))) kind = 'property';
      else if (code[after] === '(') kind = 'function';
      else if (!language.keys && /^[A-Z][A-Za-z0-9]*[a-z]/.test(word)) kind = 'type';
      add(word, kind);
      index = after;
      continue;
    }
    const other = at(OTHER, code, index) ?? char;
    add(other);
    index += other.length;
  }
  return { tokens };
}
