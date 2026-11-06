import test from 'node:test';
import assert from 'node:assert/strict';
import { getAgentStatus } from '../src/index.mjs';

test('policy milestone reports implemented approval while execution stays disabled', () => {
  const status=getAgentStatus();
  assert.equal(status.name,'Raya Agent');
  assert.equal(status.lifecycle,'policy-ready');
  assert.equal(status.approvalPolicy,'implemented-in-memory; interactive-terminal-prompt-available');
  assert.equal(status.orchestrationEnabled,false);
  assert.equal(status.toolExecutionEnabled,false);
  assert.equal(status.mcpTransport,'stdio-client-available');
});
