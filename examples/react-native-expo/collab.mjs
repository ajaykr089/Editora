// Tries writing together: `npm run collab`, and in another window `EXPO_PUBLIC_COLLAB_URL=http://localhost:4200 npm start`.
// For a phone, use this computer's address in your network. Not for anything else: it signs a token for whoever asks,
// where your backend looks at who is signed in first, and it forgets the document when it stops.
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { createToken } from '@editora/collab-server';
import { createCollabServer, memoryStorage } from '@editora/collab-server/node';

const PORT = Number(process.env.PORT ?? 4200);
const secret = randomBytes(32).toString('hex');

const server = createServer(async (request, response) => {
  const { pathname, searchParams } = new URL(request.url, 'http://localhost');
  const [name, room] = [searchParams.get('name'), searchParams.get('room')];
  if (pathname !== '/token' || !name || !room) return void response.writeHead(404).end();
  const role = searchParams.get('role') ?? 'editor';
  const token = await createToken(secret, { sub: name.toLowerCase(), name, room, role }, { expiresIn: 600 });
  response.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' }).end(token);
});
// Without one, a document is gone when the last person leaves it. Yours will want one that keeps it on a disk.
createCollabServer({ secret, server, storage: memoryStorage(), log: console.log });
server.listen(PORT, () => console.log(`Rooms and tokens on port ${PORT}`));
