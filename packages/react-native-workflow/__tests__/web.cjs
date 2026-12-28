// The web package as it is in the repository now, to compare with.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

const WEB = join(__dirname, '../../workflow/src');
/** A file of the web package, as it is in the repository now. */
const loaded = new Map();
function web(name) {
  if (loaded.has(name)) return loaded.get(name).exports;
  const own = { exports: {} };
  loaded.set(name, own);
  const code = ts.transpileModule(readFileSync(join(WEB, `${name}.ts`), 'utf8'), { compilerOptions: { module: 'CommonJS', target: 'ES2020' } }).outputText;
  new Function('exports', 'module', 'require', code)(own.exports, own, (request) => (request.startsWith('.') ? web(request.slice(2)) : require(request)));
  return own.exports;
}
module.exports = web;
