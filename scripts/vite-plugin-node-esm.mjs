/**
 * Writes a `.mjs` copy of every ES-module file a library build emits as `.js`, so plain Node can import it.
 *
 * Our packages ship CommonJS and ES builds side by side, so they cannot say `"type": "module"`, and Node
 * reads a typeless package's `.js` files as CommonJS. An ES module saved as `dist/index.esm.js` therefore
 * fails in Node 12-18 and 20.0-20.18 ("Named export 'x' not found. The requested module is a CommonJS
 * module"); newer Nodes only cope by sniffing the syntax. Bundlers sniff for themselves, which is why it
 * went unnoticed.
 *
 * The `.js` files stay exactly as they were, because bundlers (webpack 4 included, which reads `.mjs` far
 * more strictly), CDN links and import maps use them. Each `package.json` keeps `module` and adds a
 * `"module"` export condition ahead of `"import"`, so every bundler still resolves the `.js` file, while
 * Node, which ignores `"module"`, takes `"import"` and lands on the copy. The copies import each other
 * (`./chunks/x.mjs`), never the `.js` files, so Node never loads a `.js` ES module. Chunks that are already
 * `.mjs` (Vite names shared chunks that way) are shared by both sets unless they lead to a `.js` file, in
 * which case they get a `.node.mjs` copy as well.
 *
 * Register it in a library's vite config: `plugins: [nodeEsmCopies()]`.
 */
import path from 'node:path';

/** The specifier Rollup writes when `from` imports `to` (both bundle file names). */
export function importPath(from, to) {
  const relative = path.posix.relative(path.posix.dirname(from), to);
  return relative.startsWith('.') ? relative : `./${relative}`;
}

/**
 * `dist/x.esm.js` -> `dist/x.esm.mjs`. A chunk that is already `.mjs` but leads to a `.js` file (Vite's
 * shared chunks import entries such as `collection.esm.js`) needs a copy too: `x-1.mjs` -> `x-1.node.mjs`.
 */
export function copyName(fileName) {
  return fileName.endsWith('.mjs') ? fileName.replace(/\.mjs$/, '.node.mjs') : fileName.replace(/\.js$/, '.mjs');
}

/** Every chunk Node must not load as it is: the `.js` ones, and any chunk that imports one, transitively. */
export function chunksToCopy(chunks) {
  const copied = new Set(chunks.filter((chunk) => chunk.fileName.endsWith('.js')).map((chunk) => chunk.fileName));
  let grew = true;
  while (grew) {
    grew = false;
    for (const chunk of chunks) {
      if (copied.has(chunk.fileName)) continue;
      if ([...chunk.imports, ...chunk.dynamicImports].some((target) => copied.has(target))) {
        copied.add(chunk.fileName);
        grew = true;
      }
    }
  }
  return copied;
}

/**
 * Returns the `.mjs` copy of one chunk's code: every import of another bundle file that is being copied
 * points at that file's copy instead. Throws when an import Rollup recorded is not in the code, so a
 * change in how Rollup writes imports cannot quietly produce a copy that loads the `.js` files.
 */
export function rewriteImports(fileName, code, imports, copied) {
  let out = code;
  // A chunk can be both a static and a dynamic import of the same file: rewrite it once.
  for (const target of new Set(imports)) {
    if (!copied.has(target)) continue;
    const from = importPath(fileName, target);
    const to = importPath(fileName, copyName(target));
    let found = false;
    for (const quote of ['"', "'", '`']) {
      const needle = quote + from + quote;
      if (out.includes(needle)) {
        out = out.split(needle).join(quote + to + quote);
        found = true;
      }
    }
    if (!found) throw new Error(`node-esm-copies: ${fileName} imports ${target}, but "${from}" is not in its code`);
  }
  return out;
}

export function nodeEsmCopies() {
  return {
    name: 'editora:node-esm-copies',
    enforce: 'post',
    generateBundle(outputOptions, bundle) {
      if (outputOptions.format !== 'es' && outputOptions.format !== 'esm' && outputOptions.format !== 'module') return;
      const all = Object.values(bundle).filter((item) => item.type === 'chunk');
      const copied = chunksToCopy(all);
      for (const chunk of all.filter((item) => copied.has(item.fileName))) {
        const fileName = copyName(chunk.fileName);
        if (bundle[fileName]) throw new Error(`node-esm-copies: ${fileName} already exists in the bundle`);
        // Rollup may already have appended the `.js` file's sourceMappingURL comment; the copy gets its own.
        let code = rewriteImports(chunk.fileName, chunk.code, [...chunk.imports, ...chunk.dynamicImports], copied)
          .replace(/\n?\/\/# sourceMappingURL=[^\n]*\s*$/, '\n');
        if (chunk.map && outputOptions.sourcemap && outputOptions.sourcemap !== 'inline' && outputOptions.sourcemap !== 'hidden') {
          const map = { ...chunk.map, file: path.posix.basename(fileName) };
          this.emitFile({ type: 'asset', fileName: `${fileName}.map`, source: JSON.stringify(map) });
          code += `\n//# sourceMappingURL=${path.posix.basename(fileName)}.map\n`;
        }
        this.emitFile({ type: 'asset', fileName, source: code });
      }
    },
  };
}

export default nodeEsmCopies;
