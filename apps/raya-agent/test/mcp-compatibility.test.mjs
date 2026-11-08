import test from 'node:test';
import assert from 'node:assert/strict';
import { assessMcpCompatibility } from '../src/mcp-compatibility.mjs';
import { ToolPolicy } from '../src/tool-policy.mjs';

const policy = new ToolPolicy({ rules: { file_read: { risk: 'low', approval: 'not-required', effect: 'read-only' } } });
const initializeResult = { protocolVersion: '2025-06-18', serverInfo: { name: 'raya-mcp', version: '1.2.3' } };
const schema = { type: 'object', properties: { path: { type: 'string', minLength: 1 } }, required: ['path'], additionalProperties: false };

test('accepts supported protocol and reports eligible tools without enabling execution', () => {
  const result = assessMcpCompatibility({ initializeResult, tools: [{ name: 'file_read', inputSchema: schema }], policy });
  assert.equal(result.compatible, true);
  assert.equal(result.eligibleReadOnlyCount, 1);
  assert.equal(result.tools[0].schemaState, 'supported');
  assert.equal(result.tools[0].policyState, 'classified');
});

test('accepts the protocol version observed in the Raya MCP stability baseline', () => {
  const result = assessMcpCompatibility({
    initializeResult: { protocolVersion: '2025-11-25', serverInfo: { name: 'raya-mcp', version: '0.1.0' } },
    tools: [],
    policy
  });
  assert.equal(result.compatible, true);
  assert.equal(result.protocolVersion, '2025-11-25');
});

test('rejects unsupported protocol and malformed server identity', () => {
  const result = assessMcpCompatibility({ initializeResult: { protocolVersion: '2099-01-01', serverInfo: { name: '', version: 2 } }, tools: [], policy });
  assert.equal(result.compatible, false);
  assert.ok(result.errors.includes('unsupported-protocol-version'));
  assert.ok(result.errors.includes('invalid-server-info'));
});

test('fails closed on duplicate or malformed catalog entries', () => {
  const result = assessMcpCompatibility({ initializeResult, tools: [{ name: 'file_read', inputSchema: schema }, { name: 'file_read', inputSchema: schema }, { name: '../powershell', inputSchema: schema }], policy });
  assert.equal(result.compatible, false);
  assert.ok(result.errors.some(error => error.startsWith('duplicate-tool-name:')));
  assert.ok(result.errors.includes('invalid-tool-entry'));
});

test('keeps unknown tools and unsupported schemas disabled without granting execution', () => {
  const result = assessMcpCompatibility({ initializeResult, tools: [{ name: 'file_read', inputSchema: { type: 'object', unevaluatedProperties: false } }, { name: 'unreviewed_tool', inputSchema: schema }], policy });
  assert.equal(result.compatible, true);
  assert.equal(result.eligibleReadOnlyCount, 0);
  assert.equal(result.disabledToolCount, 2);
  assert.equal(result.tools[0].schemaState, 'unsupported');
  assert.equal(result.tools[1].policyState, 'denied');
});

test('rejects oversized tool catalogs', () => {
  const result = assessMcpCompatibility({ initializeResult, tools: Array.from({ length: 501 }, (_, index) => ({ name: 'tool_' + index, inputSchema: schema })), policy });
  assert.equal(result.compatible, false);
  assert.ok(result.errors.includes('invalid-tool-catalog'));
});

test('counts allowlisted tools as disabled when approval or effect is not read-only', () => {
  const restrictedPolicy = new ToolPolicy({ rules: { file_read: { risk: 'medium', approval: 'required', effect: 'read-only' } } });
  const result = assessMcpCompatibility({ initializeResult, tools: [{ name: 'file_read', inputSchema: schema }], policy: restrictedPolicy });
  assert.equal(result.eligibleReadOnlyCount, 0);
  assert.equal(result.disabledToolCount, 1);
});
