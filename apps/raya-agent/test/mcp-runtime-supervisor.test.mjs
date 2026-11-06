import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { McpRuntimeSupervisor } from '../src/mcp-runtime-supervisor.mjs';
import { ToolPolicy } from '../src/tool-policy.mjs';

const fixture = `const rl=require('node:readline').createInterface({input:process.stdin});rl.on('line',line=>{const m=JSON.parse(line);if(m.method==='initialize')process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{protocolVersion:'2025-06-18',capabilities:{},serverInfo:{name:'supervisor-fixture',version:'1'}}})+'\\n');else if(m.method==='tools/list')process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{tools:[{name:'file_read',inputSchema:{type:'object',properties:{path:{type:'string'}},required:['path'],additionalProperties:false}}]}})+'\\n');});`;
async function setup(t, overrides = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'raya-supervisor-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return new McpRuntimeSupervisor({
    mcp: { command: process.execPath, args: ['-e', fixture], cwd: process.cwd() },
    auditDirectory: directory,
    policy: new ToolPolicy({ rules: { file_read: { risk: 'low', approval: 'not-required', effect: 'read-only' } } }),
    ...overrides
  });
}

test('supervisor starts once, discovers catalog and stops after child exit', async t => {
  const events = [];
  const supervisor = await setup(t, { onLifecycle: event => events.push(event.state) });
  const started = await supervisor.start();
  assert.equal(started.state, 'running');
  assert.equal(started.toolCount, 1);
  assert.equal(started.toolExecutionEnabled, false);
  assert.equal((await supervisor.start()).state, 'running');
  const stopped = await supervisor.stop();
  assert.equal(stopped.state, 'stopped');
  assert.deepEqual(events, ['starting', 'running', 'stopping', 'stopped']);
});

test('supervisor fail-closes on failed handshake and can be started again', async t => {
  let count = 0;
  const supervisor = await setup(t, {
    clientFactory: () => {
      count++;
      return { initialize: async () => { throw new Error('handshake failed'); }, close: async () => ({ code: 0 }) };
    }
  });
  await assert.rejects(() => supervisor.start(), /handshake failed/);
  assert.equal(supervisor.status().state, 'stopped');
  await assert.rejects(() => supervisor.start(), /handshake failed/);
  assert.equal(count, 2);
});

test('supervisor serializes concurrent start and stop transitions', async t => {
  const supervisor = await setup(t);
  const [a, b] = await Promise.all([supervisor.start(), supervisor.start()]);
  assert.equal(a.state, 'running');
  assert.equal(b.state, 'running');
  const [c, d] = await Promise.all([supervisor.stop(), supervisor.stop()]);
  assert.equal(c.state, 'stopped');
  assert.equal(d.state, 'stopped');
});

test('unexpected MCP exit changes health to failed and requires explicit stop before restart', async t => {
  let reportExit;
  let starts = 0;
  const supervisor = await setup(t, {
    clientFactory: () => {
      starts++;
      let exited = false;
      return {
        pid: 4242,
        get exited() { return exited; },
        waitForExit: () => new Promise(resolve => { reportExit = result => { exited = true; resolve(result); }; }),
        initialize: async () => ({ protocolVersion: '2025-06-18' }),
        listTools: async () => [{ name: 'file_read', inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false } }],
        callTool: async () => ({ content: [] }),
        close: async () => ({ code: 0 })
      };
    }
  });
  await supervisor.start();
  reportExit({ code: 17, signal: null });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(supervisor.status().state, 'failed');
  assert.equal(supervisor.status().pid, null);
  assert.equal(supervisor.status().toolCount, 0);
  assert.equal(supervisor.status().lastExit.code, 17);
  await assert.rejects(() => supervisor.start(), /not in a startable state/);
  await supervisor.stop();
  assert.equal(supervisor.status().state, 'stopped');
  await supervisor.start();
  assert.equal(starts, 2);
  await supervisor.stop();
});

test('lifecycle observer failures cannot interrupt safe startup or shutdown', async t => {
  const supervisor = await setup(t, { onLifecycle: () => { throw new Error('observer failed'); } });
  assert.equal((await supervisor.start()).state, 'running');
  assert.equal((await supervisor.stop()).state, 'stopped');
});

test('single-instance lock excludes a second supervisor until clean shutdown', async t => {
  const first = await setup(t);
  const second = new McpRuntimeSupervisor({ mcp: first.mcp, auditDirectory: first.auditDirectory, policy: first.policy });
  await first.start();
  assert.equal(first.status().instanceLockHeld, true);
  await assert.rejects(() => second.start(), error => error.code === 'RAYA_INSTANCE_LOCKED');
  await first.stop();
  assert.equal(first.status().instanceLockHeld, false);
  assert.equal((await second.start()).state, 'running');
  await second.stop();
});

test('stale or malformed lock is never automatically removed', async t => {
  const supervisor = await setup(t);
  const { writeFile, readFile } = await import('node:fs/promises');
  const lockPath = path.join(supervisor.auditDirectory, 'runtime.lock');
  const stale = JSON.stringify({ version: 1, pid: 99999999, token: 'unknown', createdAt: '2000-01-01T00:00:00.000Z' }) + '\n';
  await writeFile(lockPath, stale, { flag: 'wx' });
  await assert.rejects(() => supervisor.start(), error => error.code === 'RAYA_INSTANCE_LOCKED');
  assert.equal(await readFile(lockPath, 'utf8'), stale);
  assert.equal(supervisor.status().state, 'stopped');
});
