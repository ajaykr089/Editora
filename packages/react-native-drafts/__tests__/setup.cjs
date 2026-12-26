const Module = require('node:module');
const { join } = require('node:path');
const app = new Set();
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request !== 'react-native') return load.call(this, request, ...rest);
  return { AppState: { addEventListener: (_event, handler) => (app.add(handler), { remove: () => app.delete(handler) }) } };
};
/** The app goes to the background, or comes back. */
exports.appIs = (state) => Array.from(app).forEach((handler) => handler(state));
exports.lib = require(join(__dirname, '..'));
exports.Shelf = require(join(__dirname, '../dist/cjs/shelf.js')).Shelf;
exports.wait = (time = 5) => new Promise((resolve) => setTimeout(resolve, time));
exports.until = async (check, what = check) => {
  for (let i = 0; i < 400; i += 1) {
    if (await check()) return;
    await exports.wait(5);
  }
  throw new Error(`Never happened: ${what}`);
};
/** A storage that answers a little later, can fail, and from which the app can be killed: then nothing more is written. */
exports.disk = (all = new Map()) => {
  const own = { all, writes: 0, fail: undefined, room: Infinity, killAfter: Infinity };
  const change = async (key, work) => {
    await Promise.resolve();
    if (own.writes >= own.killAfter) return new Promise(() => {});
    if (own.fail?.(key)) throw new Error('The disk is full');
    own.writes += 1;
    return work();
  };
  return Object.assign(own, {
    getItem: async (key) => all.get(key) ?? null,
    setItem: (key, value) => change(key, () => {
      const used = Array.from(all).reduce((sum, [other, text]) => sum + (other === key ? 0 : text.length), value.length);
      if (used > own.room) throw new Error('The disk is full');
      all.set(key, value);
    }),
    removeItem: (key) => change(key, () => void all.delete(key)),
  });
};
