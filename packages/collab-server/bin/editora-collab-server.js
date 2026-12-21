#!/usr/bin/env node
// Runs the Editora sync server. Settings come from the environment (or the flags below):
//   EDITORA_COLLAB_SECRET  signing secret your backend shares (32+ characters; comma-separate two while rotating)
//   PORT                   port to listen on (default 1234)
//   HOST                   address to listen on (default all)
//   DATA_DIR               folder to keep documents in (default: memory only, lost on restart)
//   ALLOWED_ORIGINS        comma-separated browser origins allowed to connect (default: any)
import { createCollabServer, fileStorage } from '../dist/node.js';

const args = process.argv.slice(2);
const flag = (name) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`editora-collab-server [--port 1234] [--host 0.0.0.0] [--data ./data] [--origins https://app.example.com]

Needs EDITORA_COLLAB_SECRET: the secret your backend signs tokens with (createToken from @editora/collab-server).`);
  process.exit(0);
}
const secret = (process.env.EDITORA_COLLAB_SECRET ?? '').split(',').map((s) => s.trim()).filter(Boolean);
if (!secret.length) {
  console.error('Set EDITORA_COLLAB_SECRET to the secret your backend signs tokens with (32+ characters).');
  process.exit(1);
}
const dataDir = flag('data') ?? process.env.DATA_DIR;
const origins = (flag('origins') ?? process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const port = Number(flag('port') ?? process.env.PORT ?? 1234);
const host = flag('host') ?? process.env.HOST;

const server = createCollabServer({
  secret,
  storage: dataDir ? fileStorage(dataDir) : null,
  allowedOrigins: origins.length ? origins : undefined,
  log: (line) => console.log(`[${new Date().toISOString()}] ${line}`)
});
const actual = await server.listen(port, host);
console.log(`Editora sync server on ws://${host ?? 'localhost'}:${actual}/<room>${dataDir ? `, documents in ${dataDir}` : ' (memory only: set DATA_DIR to keep documents)'}`);
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  console.log('Saving and closing...');
  await server.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
