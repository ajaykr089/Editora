#!/usr/bin/env node
// Runs the Editora sync server. Settings come from the environment (or the flags below):
//   EDITORA_COLLAB_SECRET  signing secret your backend shares (32+ characters; comma-separate two while rotating)
//   PORT                   port to listen on (default 1234)
//   HOST                   address to listen on (default all)
//   DATA_DIR               folder to keep documents in (default: memory only, lost on restart)
//   DATABASE_URL           keep documents in Postgres instead (needs the `pg` package installed beside this one)
//   ALLOWED_ORIGINS        comma-separated browser origins allowed to connect (default: any)
//   METRICS_TOKEN          serve Prometheus metrics at /metrics to requests with "Authorization: Bearer <token>"
//   METRICS=on             serve them to anyone who can reach the port (for a private network)
//   EDITORA_COLLAB_API_KEY turn on the document API at /api/ for "Authorization: Bearer <key>" (32+ characters;
//                          comma-separate two while rotating)
//   WEBHOOK_URL            POST events about rooms here, signed with WEBHOOK_SECRET (16+ characters);
//   WEBHOOK_EVENTS         comma-separated events to send (default all: document.changed, document.saved,
//                          change.refused, room.empty)
import { createCollabServer, fileStorage, postgresStorage } from '../dist/node.js';

const args = process.argv.slice(2);
const flag = (name) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`editora-collab-server [--port 1234] [--host 0.0.0.0] [--data ./data | --database postgres://...] [--origins https://app.example.com]

Needs EDITORA_COLLAB_SECRET: the secret your backend signs tokens with (createToken from @editora/collab-server).`);
  process.exit(0);
}
const secret = (process.env.EDITORA_COLLAB_SECRET ?? '').split(',').map((s) => s.trim()).filter(Boolean);
if (!secret.length) {
  console.error('Set EDITORA_COLLAB_SECRET to the secret your backend signs tokens with (32+ characters).');
  process.exit(1);
}
const dataDir = flag('data') ?? process.env.DATA_DIR;
const databaseUrl = flag('database') ?? process.env.DATABASE_URL;
if (dataDir && databaseUrl) {
  console.error('Set DATA_DIR or DATABASE_URL, not both.');
  process.exit(1);
}
let pool = null;
if (databaseUrl) {
  let pg;
  try {
    pg = (await import('pg')).default;
  } catch {
    console.error('DATABASE_URL needs the pg package: npm install pg');
    process.exit(1);
  }
  pool = new pg.Pool({ connectionString: databaseUrl });
  pool.on('error', (error) => console.error(`[${new Date().toISOString()}] database: ${error.message}`));
}
const origins = (flag('origins') ?? process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const port = Number(flag('port') ?? process.env.PORT ?? 1234);
const host = flag('host') ?? process.env.HOST;

const apiKey = (process.env.EDITORA_COLLAB_API_KEY ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const webhookUrl = process.env.WEBHOOK_URL;
if (webhookUrl && !process.env.WEBHOOK_SECRET) {
  console.error('WEBHOOK_URL needs WEBHOOK_SECRET (16+ characters) to sign deliveries with.');
  process.exit(1);
}
const webhookEvents = (process.env.WEBHOOK_EVENTS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const server = createCollabServer({
  secret,
  apiKey: apiKey.length ? apiKey : undefined,
  webhooks: webhookUrl ? [{ url: webhookUrl, secret: process.env.WEBHOOK_SECRET, ...(webhookEvents.length && { events: webhookEvents }) }] : undefined,
  storage: pool ? postgresStorage(pool) : dataDir ? fileStorage(dataDir) : null,
  allowedOrigins: origins.length ? origins : undefined,
  metrics: process.env.METRICS_TOKEN ? { token: process.env.METRICS_TOKEN } : process.env.METRICS === 'on',
  log: (line) => console.log(`[${new Date().toISOString()}] ${line}`)
});
const actual = await server.listen(port, host);
const where = pool ? ', documents in Postgres' : dataDir ? `, documents in ${dataDir}` : ' (memory only: set DATA_DIR or DATABASE_URL to keep documents)';
console.log(`Editora sync server on ws://${host ?? 'localhost'}:${actual}/<room>${where}`);
if (apiKey.length) console.log(`Document API on http://${host ?? 'localhost'}:${actual}/api/rooms`);
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  console.log('Saving and closing...');
  await server.close();
  await pool?.end();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
