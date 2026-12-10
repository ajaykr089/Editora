/*
 * Stands in for lib0's browser `lib0/webcrypto` (used by Yjs) in our bundles. The original reads the global
 * `crypto` as soon as it loads, and Node before 19 has no such global, so importing @editora/plugins on
 * Node 16 or 18 threw "crypto is not defined" even where collaboration was never used. This uses Web Crypto
 * whenever it exists (every browser, Node 19+); only where it does not, it falls back to Math.random,
 * which is enough for what lib0 needs it for here: Yjs client ids and document ids, not secrets.
 */
const webCrypto = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

export const subtle = webCrypto && webCrypto.subtle;

export const getRandomValues = webCrypto && typeof webCrypto.getRandomValues === 'function'
  ? webCrypto.getRandomValues.bind(webCrypto)
  : (array) => {
      for (let i = 0; i < array.length; i += 1) array[i] = Math.floor(Math.random() * 2 ** (8 * array.BYTES_PER_ELEMENT));
      return array;
    };
