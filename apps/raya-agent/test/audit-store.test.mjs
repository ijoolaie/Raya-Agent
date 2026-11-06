import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DurableAuditStore } from '../src/audit-store.mjs';

const event = (overrides = {}) => ({ event: 'started', tool: 'file_read', risk: 'low', argumentKeys: ['path'], timestamp: new Date().toISOString(), ...overrides });
async function fixture(t, options = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'raya-audit-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = new DurableAuditStore({ directory, ...options });
  await store.initialize();
  return { directory, store };
}

test('durable audit store appends redacted JSONL records and verifies on recovery', async t => {
  const { directory, store } = await fixture(t);
  await Promise.all(Array.from({ length: 20 }, (_, i) => store.append(event({ timestamp: new Date(Date.now() + i).toISOString() }))));
  const text = await readFile(path.join(directory, 'events.jsonl'), 'utf8');
  const records = text.trim().split('\n').map(JSON.parse);
  assert.equal(records.length, 20);
  assert.equal(records[0].version, 1);
  assert.equal(typeof records[0].hash, 'string');
  assert.equal(text.includes('secret-value'), false);
  const recovered = new DurableAuditStore({ directory });
  await recovered.initialize();
  await recovered.append(event({ event: 'completed', resultBytes: 10 }));
});

test('audit store fails closed on truncation and integrity mismatch', async t => {
  const { directory, store } = await fixture(t);
  await store.append(event());
  const file = path.join(directory, 'events.jsonl');
  const original = await readFile(file, 'utf8');
  await (await import('node:fs/promises')).writeFile(file, original.slice(0, -2));
  await assert.rejects(() => new DurableAuditStore({ directory }).initialize(), /incomplete trailing/);
  await (await import('node:fs/promises')).writeFile(file, original.replace('"risk":"low"', '"risk":"high"'));
  await assert.rejects(() => new DurableAuditStore({ directory }).initialize(), /integrity/);
});

test('audit store rotates bounded files and rejects unsafe fields', async t => {
  const { directory, store } = await fixture(t, { maxBytes: 8192, rotations: 2 });
  for (let i = 0; i < 80; i++) await store.append(event({ timestamp: new Date(Date.now() + i).toISOString() }));
  const names = await readdir(directory);
  assert.ok(names.includes('events.jsonl.1'));
  assert.ok(names.length <= 3);
  await assert.rejects(() => store.append({ ...event(), args: { password: 'no' } }), /Unsupported audit field/);
  await assert.rejects(() => store.append(event({ argumentKeys: ['password-value'] })), /argument keys/);
});

test('audit store requires explicit location and initialization', async t => {
  assert.throws(() => new DurableAuditStore(), /explicit audit directory/);
  const directory = await mkdtemp(path.join(os.tmpdir(), 'raya-audit-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = new DurableAuditStore({ directory });
  await assert.rejects(() => store.append(event()), /not initialized/);
});
test('audit store verifies rotated archives during recovery', async t => {
 const { directory, store } = await fixture(t, { maxBytes: 8192, rotations: 2 });
 for (let i = 0; i < 80; i++) await store.append(event({ timestamp: new Date(Date.now() + i).toISOString() }));
 const archive = path.join(directory, 'events.jsonl.1');
 const contents = await readFile(archive, 'utf8');
 await (await import('node:fs/promises')).writeFile(archive, contents.replace('"risk":"low"', '"risk":"high"'));
 await assert.rejects(() => new DurableAuditStore({ directory, maxBytes: 8192, rotations: 2 }).initialize(), /integrity/);
});
