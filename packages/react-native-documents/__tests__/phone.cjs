// What a phone's engine lacks is taken away before the package is loaded, so nothing can lean on it by accident.
const kept = { CompressionStream, DecompressionStream, TextDecoder, TextEncoder, URL, Blob };
const lacking = ['CompressionStream', 'DecompressionStream', 'TextDecoder', 'TextEncoder', 'URL', 'URLSearchParams', 'Blob', 'btoa', 'atob', 'Buffer', 'structuredClone'];

/** Runs `work` as a phone would, and gives Node its own back afterwards. */
async function onPhone(work) {
  const own = lacking.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  for (const name of lacking) Object.defineProperty(globalThis, name, { configurable: true, get: () => undefined, set: () => { throw new Error(`${name} was put in the app's globals`); } });
  try {
    return await work();
  } finally {
    for (const [name, value] of own) Object.defineProperty(globalThis, name, value);
  }
}
module.exports = { kept, onPhone };
