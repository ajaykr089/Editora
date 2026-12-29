// The example server with real requests.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, readdir, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

test('the example server gives out a form and takes only right answers', async () => {
  const { startServer } = await import('../example/server.mjs');
  const folder = await mkdtemp(join(tmpdir(), 'forms-'));
  const { address, close } = await startServer({ port: 0, folder });
  const post = async (path, body, type = 'application/json') => { const answer = await fetch(address + path, { method: 'POST', headers: { 'content-type': type }, body }); return [answer.status, await answer.json()]; };
  const send = (answers, more) => post('/answers', JSON.stringify({ id: 'one', version: 3, answers, ...more }));
  try {
    const form = await (await fetch(`${address}/form`)).json();
    const cities = form.pages[0].fields[2].optionsFrom.url.replace('{country}', 'fr');
    assert.deepEqual((await (await fetch(cities)).json()).map(({ id }) => id), ['par', 'lyo']);
    const right = { plate: 'B-1', country: 'de', city: 'ber' };
    assert.deepEqual(await send({ ...right, plate: undefined, city: 'par' }), [422, { errors: { plate: 'Please fill this in.', city: 'Please choose one of the options.' } }]);
    assert.deepEqual((await send(right, { version: 2 }))[0], 409);
    assert.deepEqual((await send(right, { id: '../../x' }))[0], 400);
    assert.deepEqual([(await post('/answers', '{'))[0], (await post('/answers', 'null'))[0], (await send(right, { id: undefined }))[0], (await post('/nothing', ''))[0], (await post('/photos', 'x', 'text/html'))[0]], [400, 400, 400, 404, 415]);
    assert.equal((await post('/answers', ' '.repeat(1.1e6)))[0], 413);
    const [, { url }] = await post('/photos', Buffer.from([1, 2, 3]), 'image/jpeg');
    const photo = (uri) => ({ ...right, photos: [{ uri, name: 'a.jpg', type: 'image/jpeg' }] });
    for (const uri of ['https://evil.org/a.jpg', `${address}/photos/../answers/one.json`, `${url.slice(0, -1)}${url.endsWith('0') ? 1 : 0}`]) assert.deepEqual(await send(photo(uri)), [422, { errors: { photos: 'A photo is missing.' } }], uri);
    assert.deepEqual(await send({ ...photo(url), extra: 'x' }), [200, { saved: true }]);
    // The same once more, as a phone does that did not hear back.
    assert.deepEqual(await send(photo(url)), [200, { saved: true }]);
    assert.deepEqual(await readdir(join(folder, 'answers')), ['one.json']);
    assert.deepEqual(JSON.parse(await readFile(join(folder, 'answers', 'one.json'))).answers, photo(url));
  } finally {
    await close();
    await rm(folder, { recursive: true });
  }
});
