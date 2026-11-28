import { validateToolSchema } from './tool-arguments.mjs';
import { SAFE_READ_ONLY_TOOLS } from './read-only-executor.mjs';

const DEFAULT_PROTOCOL_VERSIONS = Object.freeze(['2025-06-18', '2025-11-25']);
const MAX_TOOLS = 500;

export function assessMcpCompatibility({ initializeResult, tools, policy, supportedProtocolVersions = DEFAULT_PROTOCOL_VERSIONS } = {}) {
  const errors = [];
  if (!initializeResult || typeof initializeResult !== 'object' || Array.isArray(initializeResult)) errors.push('invalid-initialize-result');
  const protocolVersion = initializeResult?.protocolVersion;
  if (typeof protocolVersion !== 'string' || !supportedProtocolVersions.includes(protocolVersion)) errors.push('unsupported-protocol-version');
  const serverInfo = initializeResult?.serverInfo;
  if (!serverInfo || typeof serverInfo !== 'object' || typeof serverInfo.name !== 'string' || !serverInfo.name.trim() || typeof serverInfo.version !== 'string' || !serverInfo.version.trim()) errors.push('invalid-server-info');
  if (!Array.isArray(tools) || tools.length > MAX_TOOLS) errors.push('invalid-tool-catalog');
  const seen = new Set();
  const assessments = [];
  if (Array.isArray(tools) && tools.length <= MAX_TOOLS) {
    for (const tool of tools) {
      if (!tool || typeof tool !== 'object' || Array.isArray(tool) || typeof tool.name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(tool.name)) { errors.push('invalid-tool-entry'); continue; }
      if (seen.has(tool.name)) { errors.push('duplicate-tool-name:' + tool.name); continue; }
      seen.add(tool.name);
      const schemaResult = validateToolSchema(tool.inputSchema);
      const decision = policy?.evaluate?.(tool.name);
      assessments.push(Object.freeze({ name: tool.name, schemaState: schemaResult.valid ? 'supported' : 'unsupported', policyState: decision?.allowed ? 'classified' : 'denied', risk: decision?.risk ?? 'critical', approval: decision?.approval ?? 'required', effect: decision?.effect ?? 'unknown', schemaError: schemaResult.valid ? null : schemaResult.message }));
    }
  }
  return Object.freeze({
    compatible: errors.length === 0,
    protocolVersion: typeof protocolVersion === 'string' ? protocolVersion : null,
    serverInfo: serverInfo && typeof serverInfo === 'object' ? Object.freeze({ name: serverInfo.name ?? null, version: serverInfo.version ?? null }) : null,
    toolCount: Array.isArray(tools) ? tools.length : 0,
    eligibleReadOnlyCount: assessments.filter(item => SAFE_READ_ONLY_TOOLS.has(item.name) && item.schemaState === 'supported' && item.policyState === 'classified' && item.approval === 'not-required' && item.effect === 'read-only').length,
    disabledToolCount: assessments.filter(item => !(SAFE_READ_ONLY_TOOLS.has(item.name) && item.schemaState === 'supported' && item.policyState === 'classified' && item.approval === 'not-required' && item.effect === 'read-only')).length,
    errors: Object.freeze(errors),
    tools: Object.freeze(assessments)
  });
}
