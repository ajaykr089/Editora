const assert = require('node:assert/strict');
const { test } = require('node:test');
const { appIs, disk, lib, until, wait } = require('./setup.cjs');
const { checkResponse, createOutbox, isNetworkError, permanent } = lib;
const offline = () => new TypeError('Network request failed');
const quick = { backoff: () => 5 };

test('sends, says so, and forgets', async () => {
  const storage = disk();
  const done = [];
  const outbox = createOutbox({ storage, handlers: { note: async (text, { id, attempt }) => ({ text, id, attempt }) }, onDone: (job, result) => done.push([job.type, result]) });
  const id = await outbox.add('note', 'a');
  await until(() => done.length);
  assert.deepEqual(done, [['note', { text: 'a', id, attempt: 1 }]]);
  assert.deepEqual(outbox.getState().jobs, []);
  assert.deepEqual(Array.from(storage.all.keys()), ['editora:outbox:outbox:#list']);
  await assert.rejects(outbox.add('other', 1), /no handler/);
  storage.fail = () => true;
  await assert.rejects(outbox.add('note', 'b'), /full/);
  assert.deepEqual(outbox.getState().jobs, []);
  outbox.close();
});

test('waits for a connection, also after the app was closed, and keeps the order in a group', async () => {
  const storage = disk();
  const sent = [];
  let tell;
  const make = (online) => createOutbox({ storage, ...quick, concurrency: 5, network: (listener) => (listener(online), (tell = listener), () => {}), handlers: { say: async (text) => { await wait(text === 'a' ? 20 : 1); sent.push(text); } } });
  const first = make(false);
  for (const text of ['a', 'b', 'c']) await first.add('say', text, { group: 'chat' });
  await first.add('say', 'free');
  await wait(20);
  assert.equal(first.getState().online, false);
  assert.deepEqual(sent, []);
  first.close();
  const second = make(false);
  await second.ready;
  assert.deepEqual(second.getState().jobs.map(({ payload, state }) => [payload, state]), [['a', 'waiting'], ['b', 'waiting'], ['c', 'waiting'], ['free', 'waiting']]);
  tell(true);
  await until(() => sent.length === 4);
  assert.deepEqual(sent, ['free', 'a', 'b', 'c']);
  second.close();
});

test('no connection does not use up attempts; other errors do, until the user tries again', async () => {
  let answer = offline;
  let calls = 0;
  const failed = [];
  const outbox = createOutbox({ storage: disk(), ...quick, attempts: 3, handlers: { x: async () => { calls += 1; const error = answer(); if (error) throw error; } }, onFailed: (job, error) => failed.push([job.attempts, error.message]) });
  await outbox.add('x');
  await until(() => calls > 6);
  assert.equal(outbox.getState().jobs[0].attempts, 0);
  answer = () => new Error('broken');
  await until(() => failed.length);
  assert.deepEqual(failed, [[3, 'broken']]);
  assert.deepEqual([outbox.getState().jobs[0].state, outbox.getState().jobs[0].error], ['failed', 'broken']);
  answer = () => permanent('never');
  await outbox.retry();
  await until(() => failed.length === 2);
  assert.deepEqual(failed[1], [1, 'never']);
  answer = () => null;
  await outbox.retry(outbox.getState().jobs[0].id);
  await until(() => !outbox.getState().jobs.length);
  outbox.close();
});

test('waits longer each time without a connection, and not at all when the app comes back', async () => {
  const waits = [];
  let calls = 0;
  const outbox = createOutbox({ storage: disk(), backoff: (time) => (waits.push(time), time < 3 ? 1 : 60_000), handlers: { x: async () => { calls += 1; throw offline(); } } });
  await outbox.add('x');
  await until(() => waits.length === 3);
  assert.deepEqual(waits, [1, 2, 3]);
  await wait(20);
  assert.equal(calls, 3);
  assert.ok(outbox.getState().jobs[0].nextAt > Date.now());
  appIs('active');
  await until(() => calls === 4);
  outbox.close();
});

test('steps are done once, also when the app is closed between them', async () => {
  const storage = disk();
  const uploads = [];
  let stuck = true;
  const make = () => createOutbox({ storage, ...quick, handlers: { post: async ({ photos }, { step }) => {
    const urls = [];
    for (const photo of photos) urls.push(await step(photo, async () => { uploads.push(photo); return `https://x/${photo}`; }));
    if (stuck) await new Promise(() => {});
    return urls;
  } }, onDone: (_job, result) => (done = result) });
  let done;
  const first = make();
  await first.add('post', { photos: ['1', '2'] });
  await until(() => uploads.length === 2 && Array.from(storage.all.values()).some((value) => value.includes('https://x/2')));
  first.close();
  stuck = false;
  const second = make();
  await until(() => done);
  assert.deepEqual(done, ['https://x/1', 'https://x/2']);
  assert.deepEqual(uploads, ['1', '2']);
  second.close();
});

test('a newer job takes the place of an older one', async () => {
  const sent = [];
  let let_go;
  const storage = disk();
  const outbox = createOutbox({ storage, ...quick, concurrency: 4, handlers: { save: async (text) => { sent.push(text); if (text === '1') { await new Promise((resolve) => (let_go = resolve)); throw new Error('late'); } } } });
  await outbox.add('save', '1', { replace: 'n' });
  await until(() => let_go);
  await outbox.add('save', '2', { replace: 'n' });
  await outbox.add('save', '3', { replace: 'n' });
  await outbox.add('save', 'other', { replace: 'm' });
  assert.equal((await outbox.find('save', 'n')).payload, '3');
  await until(() => sent.includes('other'));
  assert.deepEqual(sent, ['1', 'other']);
  let_go();
  await until(() => !outbox.getState().jobs.length);
  assert.deepEqual(sent, ['1', 'other', '3']);
  await until(() => storage.all.size === 1);
  outbox.close();
});

test('killed at any moment, a replaced document is sent in its newest version that was kept', async () => {
  for (let kill = 0; kill < 9; kill += 1) {
    const storage = disk();
    const make = (own, online, handler) => createOutbox({ storage: own, network: (listener) => listener(online), handlers: { save: handler } });
    const first = make(storage, false, async () => {});
    await first.add('save', 'old', { replace: 'n' });
    storage.writes = 0;
    storage.killAfter = kill;
    const kept = await Promise.race([first.add('save', 'new', { replace: 'n' }).then(() => true), wait(5).then(() => false)]);
    first.close();
    const sent = [];
    const second = make(disk(storage.all), true, async (text) => void sent.push(text));
    await second.ready;
    await until(() => !second.getState().jobs.length);
    assert.equal(sent.length, 1, `killed after ${kill}: ${sent}`);
    if (kept) assert.equal(sent[0], 'new');
    second.close();
  }
});

test('progress, removing and taking too long', async () => {
  let context;
  const outbox = createOutbox({ storage: disk(), backoff: () => 60_000, timeout: 60, handlers: { up: (_payload, own) => ((context = own), new Promise(() => {})) } });
  const id = await outbox.add('up');
  await until(() => context);
  for (let part = 1; part <= 5; part += 1) {
    await wait(25);
    context.onProgress(part / 10);
  }
  // Longer than the timeout by now, but it moves.
  assert.deepEqual([outbox.getState().jobs[0].state, outbox.getState().jobs[0].progress], ['running', 0.5]);
  await until(() => context.signal.aborted);
  await until(() => outbox.getState().jobs[0].state === 'waiting');
  assert.equal(outbox.getState().jobs[0].error, 'It took too long.');
  context = undefined;
  await outbox.retry(id);
  await until(() => context);
  const { signal } = context;
  await outbox.remove(id);
  assert.equal(signal.aborted, true);
  assert.deepEqual(outbox.getState().jobs, []);
  outbox.close();
});

test('an attempt the system stopped in the background does not count', async () => {
  let stop;
  const outbox = createOutbox({ storage: disk(), backoff: () => 60_000, handlers: { up: () => new Promise((_resolve, reject) => (stop = reject)) } });
  await outbox.add('up');
  await until(() => stop);
  appIs('background');
  stop(new Error('Socket closed'));
  await until(() => outbox.getState().jobs[0].state === 'waiting');
  assert.equal(outbox.getState().jobs[0].attempts, 0);
  stop = undefined;
  appIs('active');
  await until(() => stop);
  outbox.close();
});

test('a job the app crashes on five times is left alone', async () => {
  const storage = disk();
  let calls = 0;
  for (let start = 0; start < 7; start += 1) {
    const outbox = createOutbox({ storage: storage, handlers: { bad: () => { calls += 1; return new Promise(() => {}); } } });
    if (!start) await outbox.add('bad');
    await outbox.ready;
    const before = calls;
    if (start < 5) await until(() => calls > before || (start === 0 && calls));
    else assert.equal(outbox.getState().jobs[0].state, 'failed');
    outbox.close();
    await wait(5);
  }
  assert.equal(calls, 5);
});

test('files are copied, found again under a new address, and removed', async () => {
  const kept = new Set();
  let home = '/old';
  const files = { keep: async (uri) => { if (uri === 'gone') throw new Error('No such file'); const name = uri.split('/').pop(); kept.add(name); return name; }, uri: (name) => `${home}/${name}`, remove: (name) => kept.delete(name) };
  const storage = disk();
  let seen;
  const make = (online) => createOutbox({ storage, files, network: (listener) => listener(online), handlers: { up: async (_payload, context) => (seen = context.files) } });
  const first = make(false);
  await first.add('up', null, { files: ['/cache/1.jpg', '/cache/2.jpg'] });
  assert.deepEqual(first.getState().jobs[0].files, [`${home}/1.jpg`, `${home}/2.jpg`]);
  await assert.rejects(first.add('up', null, { files: ['/cache/3.jpg', 'gone'] }), /No such file/);
  assert.deepEqual(Array.from(kept), ['1.jpg', '2.jpg']);
  first.close();
  home = '/new';
  const second = make(true);
  await until(() => seen && !kept.size);
  assert.deepEqual(seen, ['/new/1.jpg', '/new/2.jpg']);
  second.close();
});

test('pausing, and trying everything now', async () => {
  let online = false;
  const sent = [];
  const outbox = createOutbox({ storage: disk(), backoff: () => 60_000, concurrency: 1, network: (listener) => listener(false), handlers: { x: async (value) => { if (!online) throw offline(); sent.push(value); } } });
  outbox.pause();
  for (const value of [1, 2, 3]) await outbox.add('x', value, { group: 'g' });
  await outbox.flush();
  assert.deepEqual(sent, []);
  outbox.resume();
  // The network says no, but it is tried: a wrong "offline" must not hold back what the user asks for.
  await outbox.flush();
  assert.deepEqual(outbox.getState().jobs.map(({ error }) => error), ['Network request failed', undefined, undefined]);
  online = true;
  await outbox.flush();
  assert.deepEqual(sent, [1, 2, 3]);
  await outbox.clear();
  outbox.close();
});

test('a storage that does not answer at first', async () => {
  const storage = disk();
  const get = storage.getItem;
  let broken = true;
  storage.getItem = async (key) => { if (broken) throw new Error('locked'); return get(key); };
  const errors = [];
  let sent;
  const outbox = createOutbox({ storage, handlers: { x: async (value) => (sent = value) }, onError: (error) => errors.push(error.message) });
  const adding = outbox.add('x', 1);
  await until(() => errors.length);
  broken = false;
  await adding;
  await until(() => sent);
  outbox.close();
});

test('answers of a server', async () => {
  const answer = (status, header) => ({ ok: status < 400, status, headers: { get: () => header ?? null } });
  const error = (...args) => { try { checkResponse(answer(...args)); } catch (caught) { return caught; } };
  assert.equal(checkResponse(answer(200)).status, 200);
  assert.deepEqual([400, 401, 404, 408, 413, 429, 500, 503].filter((status) => error(status).permanent), [400, 404, 413]);
  assert.equal(error(429, '7').retryAfter, 7000);
  assert.ok(Math.abs(error(503, new Date(Date.now() + 60_000).toUTCString()).retryAfter - 60_000) < 2000);
  assert.equal(error(500, 'soon').retryAfter, undefined);
  assert.equal(isNetworkError(offline()), true);
  assert.equal(isNetworkError(Object.assign(new Error('Network request failed'), { name: 'AbortError' })), false);
  assert.equal(isNetworkError(new Error('fetch failed: UnexpectedException: Connexion au serveur impossible.')), true);
  for (const other of [null, undefined, 'x', new Error('x'), error(500)]) assert.equal(isNetworkError(other), false);
});
