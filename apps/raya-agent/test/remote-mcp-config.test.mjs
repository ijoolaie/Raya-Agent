import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRemoteMcpConfig } from '../src/remote-mcp-config.mjs';

test('accepts HTTPS MCP endpoint with an opaque credential reference and supported protocol versions', () => {
  const config = parseRemoteMcpConfig({
    RAYA_MCP_ENDPOINT: 'https://mcp.example.test/mcp',
    RAYA_MCP_CREDENTIAL_REF: 'windows-credential-manager:raya-agent'
  });
  assert.equal(config.endpoint, 'https://mcp.example.test/mcp');
  assert.equal(config.credentialRef, 'windows-credential-manager:raya-agent');
  assert.equal(config.transport, 'streamable-http');
  assert.equal(config.secure, true);
  assert.deepEqual(config.protocolVersions, ['2025-06-18', '2025-11-25']);
  assert.equal(Object.isFrozen(config), true);
});

test('allows plain HTTP only for explicit loopback development endpoints', () => {
  const config = parseRemoteMcpConfig({
    RAYA_MCP_ENDPOINT: 'http://127.0.0.1:8765/mcp',
    RAYA_MCP_CREDENTIAL_REF: 'dev-secret-ref'
  });
  assert.equal(config.secure, false);
});

test('rejects non-loopback HTTP and unsupported URL schemes', () => {
  for (const endpoint of ['http://mcp.example.test/mcp', 'tcp://127.0.0.1:8765', 'file:///tmp/mcp']) {
    assert.throws(() => parseRemoteMcpConfig({
      RAYA_MCP_ENDPOINT: endpoint,
      RAYA_MCP_CREDENTIAL_REF: 'secret-ref'
    }), /HTTPS|loopback/);
  }
});

test('rejects embedded credentials, query strings and fragments', () => {
  for (const endpoint of [
    'https://user:pass@mcp.example.test/mcp',
    'https://mcp.example.test/mcp?token=secret',
    'https://mcp.example.test/mcp#fragment'
  ]) {
    assert.throws(() => parseRemoteMcpConfig({
      RAYA_MCP_ENDPOINT: endpoint,
      RAYA_MCP_CREDENTIAL_REF: 'secret-ref'
    }));
  }
});

test('requires a non-empty credential reference and rejects line breaks', () => {
  for (const credentialRef of ['', '   ', 'ref\\nforged']) {
    assert.throws(() => parseRemoteMcpConfig({
      RAYA_MCP_ENDPOINT: 'https://mcp.example.test/mcp',
      RAYA_MCP_CREDENTIAL_REF: credentialRef
    }));
  }
});
