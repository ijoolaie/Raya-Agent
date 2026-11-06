import test from 'node:test';
import assert from 'node:assert/strict';
import { getAgentStatus } from '../src/index.mjs';

test('bootstrap starts with execution and orchestration disabled', () => {
  const status = getAgentStatus();
  assert.equal(status.name, 'Raya Agent');
  assert.equal(status.lifecycle, 'bootstrap');
  assert.equal(status.orchestrationEnabled, false);
  assert.equal(status.toolExecutionEnabled, false);
  assert.equal(status.mcpTransport, 'not-connected');
});
