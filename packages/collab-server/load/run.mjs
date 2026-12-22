#!/usr/bin/env node
// Load test for the Editora sync server. Starts worker processes (client.mjs) that run real clients, reports what
// they see while it runs, then checks that no change was lost or wrongly refused. See load/README.md.
//
//   node load/run.mjs --url ws://127.0.0.1:1234 --secret $EDITORA_COLLAB_SECRET --rooms 50 --editors 2 --reviewers 1 --viewers 2
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Histogram } from './histogram.mjs';
import { seedLength } from './document.mjs';

const defaults = {
  url: 'ws://127.0.0.1:1234',
  secret: process.env.EDITORA_COLLAB_SECRET ?? '',
  rooms: 10,
  editors: 2,
  reviewers: 1,
  viewers: 2,
  paragraphs: 100,
  duration: 60,
  rate: 5,
  reviewRate: 2,
  churn: 0,
  ownPresence: 0,
  workers: Math.max(1, Math.min(8, cpus().length - 2)),
  ramp: 10,
  settle: 60_000,
  metrics: '',
  metricsToken: process.env.METRICS_TOKEN ?? '',
  out: '',
  label: ''
};
const options = { ...defaults };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const key = argv[i].replace(/^--/, '').replace(/-(\w)/g, (_, c) => c.toUpperCase());
  if (!(key in defaults)) throw new Error(`unknown option ${argv[i]}`);
  const value = argv[++i];
  options[key] = typeof defaults[key] === 'number' ? Number(value) : value;
}
if (options.secret.length < 32) throw new Error('--secret (or EDITORA_COLLAB_SECRET): the server\'s signing secret, 32+ characters');
if (options.editors < 1) throw new Error('every room needs an editor, to write its starting document');

const run = Date.now().toString(36);
const roomName = (i) => `load-${run}-${i}`;
const specs = [];
let id = 0;
for (let r = 0; r < options.rooms; r++) {
  const room = roomName(r);
  const roles = [
    ...Array(options.editors).fill('editor'),
    ...Array(options.reviewers).fill('reviewer'),
    ...Array(options.viewers).fill('viewer')
  ];
  roles.forEach((role, i) => specs.push({ id: id++, room, role, seeds: i === 0, order: i * options.rooms + r }));
}
// Every room's first editor joins first, then the rest, so rooms fill side by side.
specs.sort((a, b) => a.order - b.order);
const perWorker = Array.from({ length: options.workers }, () => []);
specs.forEach((spec, i) => perWorker[i % options.workers].push(spec));

const config = { url: options.url, secret: options.secret, paragraphs: options.paragraphs, rate: options.rate, reviewRate: options.reviewRate, churn: options.churn, ownPresence: options.ownPresence === 1 };
const clientScript = fileURLToPath(new URL('./client.mjs', import.meta.url));
let finished = false;
const children = [];
const workers = perWorker
  .filter((list) => list.length)
  .map((list) => {
    const child = fork(clientScript, [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    child.send({ type: 'start', config, clients: list, spacing: (options.ramp * 1000) / list.length });
    child.on('exit', (code) => {
      if (code && !finished) {
        console.error(`A load worker exited with code ${code}: stopping (its clients' results would be missing).`);
        for (const other of children) other.kill();
        process.exit(2);
      }
    });
    children.push(child);
    return child;
  });

const total = { editor: new Histogram(), reviewer: new Histogram() };
const totals = { changes: 0, chars: 0, refused: 0, dropped: 0, reconnects: 0, errors: 0, closes: {} };
const samples = [];
const started = Date.now();
const ask = (child, type, extra = {}) =>
  new Promise((resolve) => {
    const onMessage = (message) => {
      if (message.type === type) {
        child.off('message', onMessage);
        resolve(message);
      }
    };
    child.on('message', onMessage);
    child.send({ type, ...extra });
  });

async function serverMetrics() {
  if (!options.metrics) return null;
  try {
    const response = await fetch(options.metrics, {
      headers: options.metricsToken ? { authorization: `Bearer ${options.metricsToken}` } : {},
      signal: AbortSignal.timeout(4000)
    });
    const values = {};
    for (const line of (await response.text()).split('\n')) {
      const match = /^(editora_collab_[a-z0-9_]+)(\{[^}]*\})?\s+([\d.e+-]+)$/.exec(line);
      if (match) values[match[1] + (match[2] ?? '')] = Number(match[3]);
    }
    return values;
  } catch {
    return null;
  }
}

const fmt = (ms) => (ms === null ? '-' : ms === Infinity ? '>10s' : `${ms}ms`);
let lastCpu = null;
let lastReport = null;
async function report() {
  const replies = await Promise.all(workers.map((child) => ask(child, 'report')));
  const window = { editor: new Histogram(), reviewer: new Histogram() };
  let connected = 0;
  let synced = 0;
  let changes = 0;
  const closes = {};
  let refused = 0;
  let reconnects = 0;
  let errors = 0;
  let dropped = 0;
  for (const reply of replies) {
    dropped += reply.counts.dropped;
    connected += reply.connected;
    synced += reply.synced;
    changes += reply.counts.changes;
    totals.chars += reply.counts.chars;
    window.editor.merge(reply.latency.editor);
    window.reviewer.merge(reply.latency.reviewer);
    total.editor.merge(reply.latency.editor);
    total.reviewer.merge(reply.latency.reviewer);
    refused += reply.counts.refused;
    reconnects += reply.counts.reconnects;
    errors += reply.counts.errors;
    for (const [code, n] of Object.entries(reply.counts.closes)) closes[code] = (closes[code] ?? 0) + n;
  }
  totals.changes += changes;
  Object.assign(totals, { refused, dropped, reconnects, errors, closes });
  const seconds = (Date.now() - started) / 1000;
  const metrics = await serverMetrics();
  let server = '';
  if (metrics) {
    const cpu = metrics.editora_collab_process_cpu_seconds_total;
    const cpuShare = lastCpu ? (cpu - lastCpu.cpu) / ((Date.now() - lastCpu.at) / 1000) : null;
    lastCpu = { cpu, at: Date.now() };
    server = ` | server cpu ${cpuShare === null ? '-' : `${Math.round(cpuShare * 100)}%`} rss ${Math.round(metrics.editora_collab_process_resident_memory_bytes / 2 ** 20)}MB loop p99 ${Math.round(metrics.editora_collab_event_loop_delay_p99_seconds * 1000)}ms max ${Math.round(metrics.editora_collab_event_loop_delay_max_seconds * 1000)}ms check max ${Math.round(metrics.editora_collab_check_max_seconds * 1000)}ms`;
  }
  const sample = {
    t: Math.round(seconds),
    connected,
    synced,
    changesPerSecond: Math.round(changes / ((Date.now() - (lastReport ?? started)) / 1000)),
    editor: { p50: window.editor.percentile(50), p95: window.editor.percentile(95), p99: window.editor.percentile(99) },
    reviewer: { p50: window.reviewer.percentile(50), p95: window.reviewer.percentile(95), p99: window.reviewer.percentile(99) },
    refused,
    reconnects,
    metrics
  };
  samples.push(sample);
  lastReport = Date.now();
  console.log(
    `${String(sample.t).padStart(4)}s ${synced}/${specs.length} synced (${connected} open), ${sample.changesPerSecond} changes/s | edit p50 ${fmt(sample.editor.p50)} p99 ${fmt(sample.editor.p99)} | suggest p50 ${fmt(sample.reviewer.p50)} p99 ${fmt(sample.reviewer.p99)} | refused ${refused} reconnects ${reconnects} closes ${JSON.stringify(closes)}${server}`
  );
}

console.log(`${options.label ? `${options.label}: ` : ''}${specs.length} clients in ${options.rooms} rooms (${options.editors} editors, ${options.reviewers} reviewers, ${options.viewers} viewers each), ${options.paragraphs} paragraphs, ${options.duration}s, ${workers.length} workers -> ${options.url}`);
// One report every 5 s, never two at once (a slow server makes a report slow).
const ends = started + options.duration * 1000;
while (Date.now() < ends) {
  await new Promise((resolve) => setTimeout(resolve, Math.min(5000, ends - Date.now())));
  await report();
}

console.log(`Stopping: typing ends, everyone reconnects (waiting up to ${options.settle / 1000}s)...`);
await Promise.all(workers.map((child) => ask(child, 'settle', { settle: options.settle })));
const rooms = [...new Set(specs.map((spec) => spec.room))];
// Changes made offline go out as clients reconnect, at different moments in different workers: wait until every
// room's clients agree with each other, or the time is up (then what still differs is a real difference).
let finals;
const settleBy = Date.now() + options.settle;
for (;;) {
  await new Promise((resolve) => setTimeout(resolve, 2000));
  finals = (await Promise.all(workers.map((child) => ask(child, 'snapshot')))).flatMap((reply) => reply.clients);
  const agreed = rooms.every((room) => new Set(finals.filter((c) => c.room === room && c.connected).map((c) => c.hash)).size <= 1);
  if (agreed || Date.now() > settleBy) break;
}
// Then everyone leaves, and a newcomer reads what the server holds (a full room would turn it away before).
finished = true;
await Promise.all(workers.map((child) => new Promise((resolve) => {
  child.once('exit', resolve);
  child.send({ type: 'exit' });
})));
const auditor = fork(clientScript, [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
auditor.on('exit', (code) => {
  if (code) {
    console.error(`The audit client exited with code ${code}.`);
    process.exit(2);
  }
});
const auditReply = await ask(auditor, 'audit', { config, rooms });
if (auditReply.error) {
  console.error(`Audit failed: ${auditReply.error}`);
  process.exit(2);
}
const audit = auditReply.results;
auditor.send({ type: 'exit' });

const startLength = seedLength(options.paragraphs);
const problems = [];
for (const room of rooms) {
  const away = finals.filter((c) => c.room === room && !c.connected);
  if (away.length) problems.push(`${room}: ${away.length} clients had not reconnected ${options.settle / 1000}s after typing stopped (${away.slice(0, 5).map((c) => `${c.name}: ${c.state}`).join(' | ')})`);
  const members = finals.filter((c) => c.room === room && c.connected);
  const truth = audit.find((a) => a.room === room);
  const typed = members.reduce((sum, c) => sum + c.typed, 0);
  const differing = members.filter((c) => c.hash !== truth.hash);
  if (differing.length) {
    problems.push(`${room}: ${differing.length}/${members.length} clients differ from the server (${differing.slice(0, 8).map((c) => c.name).join(', ')}${differing.length > 8 ? ', ...' : ''})`);
    // Which writers' items each side has that the other lacks (Yjs client id: client clock vs server clock).
    const ahead = new Map();
    const behind = new Map();
    for (const member of differing) {
      for (const [id, clock] of Object.entries(member.sv)) if (clock > (truth.sv[id] ?? 0)) ahead.set(id, `${truth.sv[id] ?? 0}->${clock}`);
      for (const [id, clock] of Object.entries(truth.sv)) if (clock > (member.sv[id] ?? 0)) behind.set(id, `${member.sv[id] ?? 0}->${clock}`);
    }
    const owner = (id) => finals.find((c) => String(c.clientID) === id)?.name ?? 'a reloaded copy';
    problems.push(`${room}: clients have items the server lacks from ${[...ahead].map(([id, range]) => `${owner(id)} (${range})`).join(', ') || 'nobody'}; the server has items clients lack from ${[...behind].map(([id, range]) => `${owner(id)} (${range})`).join(', ') || 'nobody'}${truth.pending ? '; the audit copy has pending items' : ''}`);
  }
  for (const member of members) {
    const held = truth.chars[member.char] ?? 0;
    if (held !== member.typed) problems.push(`${room}: ${member.name} typed ${member.typed} characters, the server holds ${held}`);
  }
  if (!away.length && truth.length !== startLength + typed) problems.push(`${room}: server holds ${truth.length} characters, expected ${startLength + typed} (${startLength} + ${typed} typed)`);
}
if (totals.refused) problems.push(`${totals.refused} legal changes were refused (4409); the editors reloaded and dropped ${totals.dropped} characters with them`);

const result = {
  label: options.label,
  options: { ...options, secret: undefined, metricsToken: undefined },
  clients: specs.length,
  changes: totals.changes,
  characters: finals.reduce((sum, c) => sum + c.typed, 0),
  latency: {
    editor: { count: total.editor.count, p50: total.editor.percentile(50), p95: total.editor.percentile(95), p99: total.editor.percentile(99), max: total.editor.percentile(100) },
    reviewer: { count: total.reviewer.count, p50: total.reviewer.percentile(50), p95: total.reviewer.percentile(95), p99: total.reviewer.percentile(99), max: total.reviewer.percentile(100) }
  },
  closes: totals.closes,
  reconnects: totals.reconnects,
  dropped: totals.dropped,
  errors: totals.errors,
  problems,
  samples,
  ...(process.env.LOAD_DETAIL ? { finals, audit } : {})
};
console.log(`\nEdits seen ${result.latency.editor.count}x: p50 ${fmt(result.latency.editor.p50)}, p95 ${fmt(result.latency.editor.p95)}, p99 ${fmt(result.latency.editor.p99)}, max ${fmt(result.latency.editor.max)}`);
console.log(`Suggestions seen ${result.latency.reviewer.count}x: p50 ${fmt(result.latency.reviewer.p50)}, p95 ${fmt(result.latency.reviewer.p95)}, p99 ${fmt(result.latency.reviewer.p99)}, max ${fmt(result.latency.reviewer.max)}`);
console.log(`Closes by code: ${JSON.stringify(result.closes)}, reconnects ${result.reconnects}, errors ${result.errors}`);
console.log(problems.length ? `PROBLEMS:\n  ${problems.join('\n  ')}` : `OK: all ${rooms.length} rooms converged, every typed character is on the server, no legal change refused.`);
if (options.out) writeFileSync(options.out, JSON.stringify(result, null, 2));
process.exit(problems.length ? 1 : 0);
