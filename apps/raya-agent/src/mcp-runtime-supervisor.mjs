import { DurableAuditStore } from './audit-store.mjs';
import { McpStdioClient } from './mcp-stdio-client.mjs';
import { ReadOnlyToolExecutor } from './read-only-executor.mjs';

export class McpRuntimeSupervisor {
  #executor = null;
  constructor({ mcp, auditDirectory, policy, auditOptions = {}, clientFactory = options => McpStdioClient.start(options), onLifecycle = () => {} } = {}) {
    if (!mcp || typeof mcp.command !== 'string' || !Array.isArray(mcp.args) || typeof mcp.cwd !== 'string') throw new TypeError('MCP process configuration is required');
    if (!auditDirectory) throw new TypeError('Audit directory is required');
    if (!policy || typeof policy.evaluate !== 'function') throw new TypeError('Tool policy is required');
    if (typeof clientFactory !== 'function' || typeof onLifecycle !== 'function') throw new TypeError('Invalid supervisor callbacks');
    this.mcp = mcp; this.auditDirectory = auditDirectory; this.policy = policy;
    this.auditOptions = auditOptions; this.clientFactory = clientFactory; this.onLifecycle = onLifecycle;
    this.state = 'stopped'; this.client = null; this.serverInfo = null; this.tools = [];
    this.transition = Promise.resolve();
  }
  start() {
    const operation = this.transition.then(() => this.#start());
    this.transition = operation.catch(() => {});
    return operation;
  }
  async #start() {
    if (this.state === 'running') return this.status();
    if (this.state !== 'stopped') throw new Error('Supervisor is not in a startable state: ' + this.state);
    this.state = 'starting'; this.onLifecycle({ state: this.state, timestamp: new Date().toISOString() });
    let client;
    try {
      const auditStore = new DurableAuditStore({ directory: this.auditDirectory, ...this.auditOptions });
      await auditStore.initialize();
      client = this.clientFactory(this.mcp);
      const serverInfo = await client.initialize();
      const tools = await client.listTools();
      if (!Array.isArray(tools) || tools.some(t => !t || typeof t.name !== 'string')) throw new Error('MCP tool catalog is invalid');
      this.#executor = new ReadOnlyToolExecutor({ client, tools, policy: this.policy, audit: event => auditStore.append(event) });
      this.client = client; this.auditStore = auditStore; this.serverInfo = serverInfo; this.tools = tools;
      this.state = 'running'; this.onLifecycle({ state: this.state, timestamp: new Date().toISOString(), pid: client.pid, toolCount: tools.length });
      return this.status();
    } catch (error) {
      if (client) await client.close().catch(() => {});
      this.#executor = null; this.client = null; this.serverInfo = null; this.tools = [];
      this.state = 'stopped'; this.onLifecycle({ state: 'start-failed', timestamp: new Date().toISOString(), errorClass: error?.name || 'Error' });
      throw error;
    }
  }
  stop() {
    const operation = this.transition.then(() => this.#stop());
    this.transition = operation.catch(() => {});
    return operation;
  }
  async #stop() {
    if (this.state === 'stopped') return this.status();
    this.state = 'stopping'; this.onLifecycle({ state: this.state, timestamp: new Date().toISOString() });
    const client = this.client; this.client = null; this.#executor = null; this.tools = []; this.serverInfo = null;
    try { if (client) await client.close(); }
    finally { this.state = 'stopped'; this.onLifecycle({ state: this.state, timestamp: new Date().toISOString() }); }
    return this.status();
  }
  status() {
    return Object.freeze({ state: this.state, pid: this.client?.pid ?? null, toolCount: this.tools.length, toolExecutionEnabled: false, orchestrationEnabled: false });
  }
}
