import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { McpRuntimeSupervisor } from '../src/mcp-runtime-supervisor.mjs';
import { ToolPolicy } from '../src/tool-policy.mjs';

test('supervisor refuses incompatible service before becoming ready and releases its lock', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'raya-compat-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const supervisor = new McpRuntimeSupervisor({
    mcp: { command: 'unused', args: [], cwd: process.cwd() },
    auditDirectory: directory,
    policy: new ToolPolicy(),
    clientFactory: () => ({
      initialize: async () => ({ protocolVersion: '2099-01-01', serverInfo: { name: 'future-server', version: '1' } }),
      listTools: async () => [],
      close: async () => ({ code: 0 })
    })
  });
  await assert.rejects(() => supervisor.start(), /MCP service is incompatible/);
  assert.equal(supervisor.status().state, 'stopped');
  assert.equal(supervisor.status().instanceLockHeld, false);
  assert.equal(supervisor.status().compatibility, null);
});

test('supervisor exposes a bounded compatibility summary after successful discovery', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'raya-compat-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const supervisor = new McpRuntimeSupervisor({
    mcp: { command: 'unused', args: [], cwd: process.cwd() },
    auditDirectory: directory,
    policy: new ToolPolicy({ rules: { file_read: { risk: 'low', approval: 'not-required', effect: 'read-only' } } }),
    clientFactory: () => ({
      initialize: async () => ({ protocolVersion: '2025-06-18', serverInfo: { name: 'fixture', version: '1' } }),
      listTools: async () => [{ name: 'file_read', inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false } }],
      waitForExit: () => new Promise(() => {}),
      callTool: async () => ({ content: [] }),
      close: async () => ({ code: 0 })
    })
  });
  const status = await supervisor.start();
  assert.equal(status.compatibility.compatible, true);
  assert.equal(status.compatibility.protocolVersion, '2025-06-18');
  assert.equal(status.compatibility.eligibleReadOnlyCount, 1);
  assert.equal(status.toolExecutionEnabled, false);
  await supervisor.stop();
});
