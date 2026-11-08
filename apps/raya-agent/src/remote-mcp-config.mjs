const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_ENDPOINT_LENGTH = 2048;
const MAX_CREDENTIAL_REF_LENGTH = 256;
const SUPPORTED_PROTOCOL_VERSIONS = Object.freeze(['2025-06-18', '2025-11-25']);

export function parseRemoteMcpConfig(env = process.env) {
  const endpointValue = env.RAYA_MCP_ENDPOINT;
  const credentialRef = env.RAYA_MCP_CREDENTIAL_REF;

  if (typeof endpointValue !== 'string' || !endpointValue.trim() || endpointValue.length > MAX_ENDPOINT_LENGTH) {
    throw new TypeError('RAYA_MCP_ENDPOINT must be a non-empty URL no longer than 2048 characters');
  }
  if (typeof credentialRef !== 'string' || !credentialRef.trim() || credentialRef.length > MAX_CREDENTIAL_REF_LENGTH || /[\\r\\n\\0]/.test(credentialRef)) {
    throw new TypeError('RAYA_MCP_CREDENTIAL_REF must be a non-empty secret-store reference, not a credential value');
  }

  let endpoint;
  try {
    endpoint = new URL(endpointValue);
  } catch {
    throw new TypeError('RAYA_MCP_ENDPOINT must be an absolute URL');
  }

  if (endpoint.username || endpoint.password) throw new TypeError('MCP endpoint must not contain URL credentials');
  if (endpoint.search || endpoint.hash) throw new TypeError('MCP endpoint must not contain a query string or fragment');

  const secure = endpoint.protocol === 'https:';
  const localHttp = endpoint.protocol === 'http:' && LOOPBACK_HOSTS.has(endpoint.hostname);
  if (!secure && !localHttp) {
    throw new TypeError('MCP endpoint must use HTTPS; HTTP is allowed only for an explicit loopback endpoint');
  }

  return Object.freeze({
    endpoint: endpoint.href.replace(/\\/$/, '') || endpoint.origin,
    credentialRef: credentialRef.trim(),
    transport: 'streamable-http',
    secure,
    protocolVersions: SUPPORTED_PROTOCOL_VERSIONS
  });
}
