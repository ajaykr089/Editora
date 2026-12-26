// A place to store photos, videos and files while you try the example: `npm run storage`, and in another window
// `EXPO_PUBLIC_UPLOAD_URL=http://localhost:4100 npm start`. For a phone, use this computer's address in your network.
// Not for anything else: it stores whatever it is sent, in a temporary folder.
import { createReadStream, createWriteStream, mkdtempSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

const PORT = Number(process.env.PORT ?? 4100);
const folder = mkdtempSync(join(tmpdir(), 'editora-storage-'));
const types = new Map();
let next = 1;

createServer(async (request, response) => {
  try {
    if (request.method === 'POST') {
      const name = decodeURIComponent(request.url.slice(1)).replace(/[^\w.-]+/g, '-').slice(-80) || 'file';
      const id = `${next++}-${name}`;
      await pipeline(request, createWriteStream(join(folder, id)));
      types.set(id, request.headers['content-type'] ?? 'application/octet-stream');
      console.log(`stored ${id}: ${statSync(join(folder, id)).size} bytes`);
      response.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({ url: `http://${request.headers.host}/${id}` }));
      return;
    }
    const id = request.url.slice(1).split('?')[0];
    if (!types.has(id)) return void response.writeHead(404).end();
    const file = join(folder, id);
    const { size } = statSync(file);
    const headers = { 'content-type': types.get(id), 'accept-ranges': 'bytes', 'access-control-allow-origin': '*' };
    // An iPhone plays a video only from a server that answers for parts of it.
    const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '') ?? [];
    if (from === undefined) {
      response.writeHead(200, { ...headers, 'content-length': size });
      createReadStream(file).pipe(response);
      return;
    }
    const start = Number(from);
    const end = Math.min(to ? Number(to) : size - 1, size - 1);
    if (start > end) return void response.writeHead(416, { 'content-range': `bytes */${size}` }).end();
    response.writeHead(206, { ...headers, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}` });
    createReadStream(file, { start, end }).pipe(response);
  } catch (error) {
    console.error(error.message);
    if (!response.headersSent) response.writeHead(500);
    response.end();
  }
}).listen(PORT, () => console.log(`Storing in ${folder}, at http://localhost:${PORT}`));
