const assert = require('node:assert/strict');
const { test } = require('node:test');
const { appIs, disk, lib, Shelf, until, wait } = require('./setup.cjs');
const { createDrafts, createMemoryStorage } = lib;
const long = (char, length = 450_000) => char.repeat(length);

test('a text is as it was before or as it is now, whenever the app is killed', async () => {
  // Every pair of short and long, killed after each single write.
  for (const [before, after] of [['old', 'new'], ['old', long('n')], [long('o'), 'new'], [long('o'), long('n', 650_000)], [long('o', 850_000), long('n')]]) {
    for (let kill = 0; ; kill += 1) {
      const storage = disk();
      await new Shelf(storage, 'k', 'n').write('a/b #1', { n: 1 }, before);
      storage.writes = 0;
      storage.killAfter = kill;
      const done = await Promise.race([new Shelf(storage, 'k', 'n').write('a/b #1', { n: 2 }, after).then(() => true), wait(3).then(() => false)]);
      const again = disk(storage.all);
      const shelf = new Shelf(again, 'k', 'n');
      const { text, meta } = await shelf.read('a/b #1');
      assert.ok((text === before && meta.n === 1) || (text === after && meta.n === 2), `killed after ${kill}`);
      if (done) assert.equal(meta.n, 2);
      // And nothing is left behind once it is removed.
      await shelf.remove('a/b #1');
      assert.deepEqual(Array.from(again.all.keys()), ['editora:k:n:#list'], `killed after ${kill}`);
      if (done) break;
    }
  }
});

test('a long text there is no room for leaves nothing behind but the one before', async () => {
  const storage = disk();
  const shelf = new Shelf(storage, 'k', 'n');
  await shelf.write('n', {}, long('o'));
  const before = new Map(storage.all);
  storage.room = 900_000;
  await assert.rejects(shelf.write('n', {}, long('n', 600_000)), /full/);
  assert.deepEqual(storage.all, before);
  await shelf.write('other', {}, long('x', 150_000));
  assert.equal((await shelf.read('n')).text, long('o'));
});

test('emoji are never cut in two, and a damaged list is made again', async () => {
  const storage = createMemoryStorage();
  const text = `x${'😀'.repeat(300_000)}`;
  await new Shelf(storage, 'k', 'n').write('é/ü', {}, text);
  for (const key of storage.getAllKeys()) assert.doesNotMatch(storage.getItem(key), /[\ud800-\udbff]$|^[\udc00-\udfff]/);
  storage.setItem('editora:k:n:#list', '["é/');
  const shelf = new Shelf(storage, 'k', 'n');
  assert.deepEqual(await shelf.ids(), ['é/ü']);
  assert.equal((await shelf.read('é/ü')).text, text);
});

test('writes after a pause, at the latest after maxWait, and comes back with it', async () => {
  const storage = disk();
  const drafts = createDrafts({ storage, delay: 40, maxWait: 120 });
  const draft = drafts.open('n');
  await draft.ready;
  assert.equal(draft.getState().status, 'clean');
  const start = Date.now();
  while (Date.now() - start < 300) {
    draft.save(`text ${Date.now() - start}`);
    await wait(10);
  }
  const heads = storage.writes;
  assert.ok(heads >= 2 && heads <= 6, `${heads} writes`);
  await until(() => draft.getState().status === 'saved');
  const found = createDrafts({ storage }).open('n');
  assert.equal(found.getState().status, 'loading');
  await found.ready;
  assert.match(found.getState().found.value, /^text 2\d\d$/);
  assert.equal(found.restore(), found.getState().found?.value ?? (await drafts.read('n')).value);
  assert.equal(found.getState().found, null);
  await draft.close();
});

test('writes at once in the background, on closing, and when typed before it was read', async () => {
  const storage = disk();
  const drafts = createDrafts({ storage, delay: 60_000, maxWait: 60_000 });
  const draft = drafts.open('n');
  draft.save('early');
  appIs('background');
  await until(async () => (await drafts.read('n'))?.value === 'early');
  draft.save('later');
  await draft.close();
  assert.equal((await drafts.read('n')).value, 'later');
  assert.notEqual(drafts.open('n'), draft);
});

test('what was found is not written over before the user decides', async () => {
  const storage = disk();
  const first = createDrafts({ storage, delay: 1 });
  await first.open('n', { saved: 'server', revision: 1 }).submit('x', async () => {}).catch(() => {});
  const old = first.open('n', { saved: 'server', revision: 1 });
  old.save('from yesterday');
  await old.close();

  const drafts = createDrafts({ storage, delay: 1 });
  const draft = drafts.open('n', { saved: 'server', revision: 2 });
  await draft.ready;
  assert.equal(draft.getState().conflict, true);
  // The editor reports the text it was opened with, or an empty one.
  for (const same of ['server', '']) {
    draft.save(same);
    await draft.flush();
    assert.equal((await drafts.read('n')).value, 'from yesterday');
  }
  draft.save('from today');
  await draft.flush();
  assert.equal((await drafts.read('n')).value, 'from today');
  assert.equal(draft.getState().found.value, 'from yesterday');
  assert.deepEqual((await draft.versions()).map(({ value }) => value), ['from yesterday']);
  await draft.dismiss();
  assert.equal(draft.getState().found, null);
  assert.deepEqual(await draft.versions(), []);
  assert.equal((await drafts.read('n')).value, 'from today');
  await draft.discard();
  assert.equal(await drafts.read('n'), null);
});

test('dismissing removes what was found', async () => {
  const drafts = createDrafts({ storage: disk(), delay: 1 });
  const one = drafts.open('n');
  one.save('a');
  await one.close();
  const two = drafts.open('n');
  await two.ready;
  await two.dismiss();
  assert.equal(two.getState().status, 'clean');
  assert.equal(await drafts.read('n'), null);
});

test('a text that is the same as the server has, or empty, is no draft', async () => {
  const drafts = createDrafts({ storage: disk(), delay: 1 });
  const draft = drafts.open('n', { saved: 'server' });
  draft.save('changed');
  await draft.flush();
  assert.equal((await drafts.list()).length, 1);
  draft.save('server');
  await draft.flush();
  assert.equal(draft.getState().status, 'clean');
  assert.deepEqual(await drafts.list(), []);
  draft.save('  ');
  await draft.flush();
  assert.deepEqual(await drafts.list(), []);
});

test('submit removes the draft, unless it fails or the user went on writing', async () => {
  const drafts = createDrafts({ storage: disk(), delay: 1 });
  const draft = drafts.open('n', { saved: '', revision: 1 });
  await assert.rejects(draft.submit('one', async () => { throw new Error('offline'); }), /offline/);
  assert.equal((await drafts.read('n')).value, 'one');
  assert.equal(await draft.submit('one', async (value) => `${value}!`), 'one!');
  assert.equal(await drafts.read('n'), null);

  await draft.submit('two', async () => {
    draft.save('two and more');
    await wait(20);
  });
  assert.equal((await drafts.read('n')).value, 'two and more');
  // The server now has "two" as revision 2, and the rest was written on top of that.
  draft.rebase({ saved: 'two', revision: 2 });
  await until(async () => (await drafts.read('n')).revision === 2);
  // Opened again while it is sent: the same draft.
  let answer;
  const sending = draft.submit('three', () => new Promise((resolve) => (answer = resolve)));
  await until(() => answer);
  await draft.close();
  const again = drafts.open('n');
  assert.equal(again, draft);
  answer();
  await sending;
  assert.equal(again.getState().status, 'clean');
  again.save('three');
  await again.flush();
  again.save('four');
  await again.flush();
  assert.equal((await drafts.read('n')).value, 'four');
});

test('a full storage is told, makes room from earlier versions, and is tried again', async () => {
  const storage = disk();
  const errors = [];
  const drafts = createDrafts({ storage, delay: 1, versions: 3, versionEvery: 0, onError: (error, key) => errors.push([error.message, key]) });
  const draft = drafts.open('n');
  for (const value of ['1', '2', '3', '4', '5', '6']) {
    draft.save(value);
    await draft.flush();
  }
  assert.deepEqual((await draft.versions()).map(({ value }) => value), ['5', '4', '3']);
  // Room for one of these, once the earlier versions are gone.
  storage.room = 5_000;
  const big = '7'.repeat(4_500);
  draft.save(big);
  assert.equal(await draft.flush(), true);
  assert.equal((await drafts.read('n')).value, big);
  storage.room = 4_900;
  draft.save(`${big}${'8'.repeat(1_000)}`);
  assert.equal(await draft.flush(), false);
  // The one before is still there.
  assert.equal((await drafts.read('n')).value, big);
  storage.fail = () => true;
  draft.save('8');
  assert.equal(await draft.flush(), false);
  assert.equal(draft.getState().status, 'failed');
  assert.deepEqual(errors.at(-1), ['The disk is full', 'n']);
  // Discarding wins over a write that failed.
  await assert.rejects(draft.discard(), /full/);
  storage.fail = undefined;
  await draft.discard();
  assert.equal(await drafts.read('n'), null);
  await wait(30);
  assert.equal(await drafts.read('n'), null);
});

test('lists, changes of shape, age and clearing', async () => {
  const storage = disk();
  const first = createDrafts({ storage, delay: 1, describe: ({ title }) => ({ title }) });
  let changes = 0;
  first.subscribe(() => (changes += 1));
  for (const key of ['a', 'b']) {
    const draft = first.open(key);
    draft.save({ title: key.toUpperCase() });
    await draft.close();
    await wait(3);
  }
  assert.equal(changes, 2);
  assert.deepEqual((await first.list()).map(({ key, about }) => [key, about.title]), [['b', 'B'], ['a', 'A']]);
  const second = createDrafts({ storage, schema: 2, migrate: (value, from) => ({ name: value.title, from }) });
  assert.deepEqual((await second.read('a')).value, { name: 'A', from: 1 });
  assert.equal(await createDrafts({ storage, maxAge: 1 }).read('a'), null);
  assert.deepEqual(await createDrafts({ storage, name: 'drafts-of-2' }).list(), []);
  await second.clear();
  assert.deepEqual(await first.list(), []);
});

test('a damaged draft is told and does not stop anything', async () => {
  const storage = disk();
  storage.all.set('editora:drafts:drafts:n', '{"length":10,"meta":{"at":1}}\nshort');
  const errors = [];
  const drafts = createDrafts({ storage, delay: 1, onError: (error) => errors.push(error.message) });
  const draft = drafts.open('n');
  await draft.ready;
  assert.match(errors[0], /damaged/);
  draft.save('new');
  assert.equal(await draft.flush(), true);
  assert.equal((await drafts.read('n')).value, 'new');
});
