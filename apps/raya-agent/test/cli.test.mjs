import test from 'node:test';
import assert from 'node:assert/strict';
import { getAgentStatus, runCli } from '../src/index.mjs';

test('CLI status metadata keeps operational execution disabled', () => {
  const status = getAgentStatus();
  assert.equal(status.orchestrationEnabled, false);
  assert.equal(status.toolExecutionEnabled, false);
  assert.equal(status.lifecycle, 'policy-ready');
});

test('CLI rejects unknown commands without starting MCP', async () => {
  assert.equal(await runCli(['not-a-command']), 2);
});

test('CLI rejects extra arguments without starting MCP', async () => {
  assert.equal(await runCli(['status', 'unexpected']), 2);
});