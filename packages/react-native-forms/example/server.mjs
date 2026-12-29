// A small server for forms, with nothing but Node: it gives out a form and its options, takes photos and checks the answers again.
// node example/server.mjs, then http://localhost:4000/form. example/FromServer.js is the app for it.
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkAnswersWithOptions, filesIn } from '@editora/react-native-forms/engine';

const CITIES = { de: [{ id: 'ber', name: 'Berlin' }, { id: 'ham', name: 'Hamburg' }], fr: [{ id: 'par', name: 'Paris' }, { id: 'lyo', name: 'Lyon' }] };

const formFor = (address) => ({
  version: 3,
  language: 'en',
  title: { en: 'Vehicle return', de: 'Fahrzeugrückgabe' },
  pages: [{
    fields: [
      { name: 'plate', type: 'text', label: { en: 'Number plate', de: 'Kennzeichen' }, required: true, maxLength: 12 },
      { name: 'country', type: 'choice', label: { en: 'Country', de: 'Land' }, required: true, options: [{ value: 'de', label: { en: 'Germany', de: 'Deutschland' } }, { value: 'fr', label: { en: 'France', de: 'Frankreich' } }] },
      { name: 'city', type: 'choice', label: { en: 'City', de: 'Stadt' }, required: true, optionsFrom: { url: `${address}/cities?country={country}`, value: 'id', label: 'name' } },
      { name: 'photos', type: 'photo', label: 'Photos', max: 5 },
    ],
  }],
});

class Refused extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Reads what was sent, but never more than is allowed. */
async function read(request, most) {
  const parts = [];
  let size = 0;
  // Without `destroyOnReturn: false` the connection would be gone before the phone hears why.
  for await (const part of request.iterator({ destroyOnReturn: false })) {
    size += part.length;
    if (size > most) throw new Refused(413, 'This is too large.');
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** `address` is what phones call this server. `folder` keeps the photos and answers. */
export async function startServer({ port = 4000, address = `http://localhost:${port}`, folder = 'received' } = {}) {
  await mkdir(join(folder, 'photos'), { recursive: true });
  await mkdir(join(folder, 'answers'), { recursive: true });
  let form = formFor(address);

  const routes = {
    'GET /form': () => form,
    'GET /cities': (request, url) => CITIES[url.searchParams.get('country')] ?? [],

    'POST /photos': async (request) => {
      if (!/^image\/(jpeg|png)$/.test(request.headers['content-type'] ?? '')) throw new Refused(415, 'Only JPEG and PNG.');
      const name = randomUUID();
      await writeFile(join(folder, 'photos', name), await read(request, 15e6));
      return { url: `${address}/photos/${name}` };
    },

    'POST /answers': async (request) => {
      let sent;
      try { sent = JSON.parse(await read(request, 1e6)); } catch (error) { throw error instanceof Refused ? error : new Refused(400, 'This is not JSON.'); }
      // Made by the phone. It becomes the name of a file, so it may not lead anywhere else.
      if (typeof sent?.id !== 'string' || !/^[\w-]{1,80}$/.test(sent.id)) throw new Refused(400, 'An id is missing.');
      const place = join(folder, 'answers', `${sent.id}.json`);
      // The phone did not hear that it had worked, and sends it again.
      if (await readFile(place).catch(() => null)) return { saved: true };
      if (sent.version !== form.version) throw new Refused(409, 'The form has changed. Please open it again.');

      const { answers, errors, unchecked } = await checkAnswersWithOptions(form, sent.answers, {
        // From our own data, not over the network.
        loadOptions: async ({ url }) => CITIES[new URL(url).searchParams.get('country')] ?? [],
      });
      const found = Object.fromEntries(errors.map(({ at, message }) => [at, message]));
      for (const at of unchecked) found[at] = 'This could not be checked.';
      // The address of a photo comes from the phone: only those that were sent here count.
      for (const { at, file } of filesIn(form, answers)) {
        const name = file.uri.startsWith(`${address}/photos/`) ? file.uri.slice(`${address}/photos/`.length) : '';
        const there = /^[\w-]{36}$/.test(name) && await readFile(join(folder, 'photos', name)).catch(() => null);
        if (!there) found[at.replace(/\[\d+\]$/, '')] = 'A photo is missing.';
      }
      if (Object.keys(found).length) return [422, { errors: found }];
      await writeFile(place, JSON.stringify({ at: new Date().toISOString(), version: form.version, answers }, null, 2));
      return { saved: true };
    },
  };

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://server');
    let status = 200, body;
    try {
      const route = Object.hasOwn(routes, `${request.method} ${url.pathname}`) && routes[`${request.method} ${url.pathname}`];
      if (!route) throw new Refused(404, 'There is nothing here.');
      const result = await route(request, url);
      [status, body] = Array.isArray(result) && Number.isInteger(result[0]) ? result : [200, result];
    } catch (error) {
      if (!(error instanceof Refused)) console.error(error);
      [status, body] = [error.status ?? 500, { error: error instanceof Refused ? error.message : 'This did not work.' }];
    }
    // What was not read is thrown away, so that the phone can finish and read the answer.
    request.resume();
    response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));
  });
  await new Promise((ready, failed) => server.once('error', failed).listen(port, ready));
  if (!port) form = formFor(address = `http://localhost:${server.address().port}`);
  return { address, close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // A phone does not reach "localhost": ADDRESS=http://192.168.1.20:4000 node example/server.mjs
  const { address } = await startServer({ address: process.env.ADDRESS });
  console.log(`Forms are at ${address}/form. This example has no login: do not put it on the internet like this.`);
}
