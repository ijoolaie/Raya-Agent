import path from 'node:path';
import { DurableAuditStore } from './audit-store.mjs';
import { McpStdioClient } from './mcp-stdio-client.mjs';
import { ReadOnlyToolExecutor } from './read-only-executor.mjs';
import { SingleInstanceLock } from './single-instance-lock.mjs';
import { assessMcpCompatibility } from './mcp-compatibility.mjs';

export class McpRuntimeSupervisor {
  #executor = null;
  #generation = 0;
  #lock = null;

  constructor({ mcp, auditDirectory, lockFile = path.join(auditDirectory || '.', 'runtime.lock'), policy, auditOptions = {}, clientFactory = options => McpStdioClient.start(options), onLifecycle = () => {} } = {}) {
    if (!mcp || typeof mcp.command !== 'string' || !Array.isArray(mcp.args) || typeof mcp.cwd !== 'string') throw new TypeError('MCP process configuration is required');
    if (!auditDirectory) throw new TypeError('Audit directory is required');
    if (!policy || typeof policy.evaluate !== 'function') throw new TypeError('Tool policy is required');
    if (typeof clientFactory !== 'function' || typeof onLifecycle !== 'function') throw new TypeError('Invalid supervisor callbacks');
    this.mcp = mcp;
    this.auditDirectory = auditDirectory;
    this.lockFile = lockFile;
    this.policy = policy;
    this.auditOptions = auditOptions;
    this.clientFactory = clientFactory;
    this.onLifecycle = onLifecycle;
    this.state = 'stopped';
    this.client = null;
    this.serverInfo = null;
    this.tools = [];
    this.compatibility = null;
    this.lastExit = null;
    this.transition = Promise.resolve();
  }

  #emit(event) {
    try { this.onLifecycle(Object.freeze(event)); } catch { /* Observability must not break lifecycle safety. */ }
  }

  start() {
    const operation = this.transition.then(() => this.#start());
    this.transition = operation.catch(() => {});
    return operation;
  }

  async #start() {
    if (this.state === 'running') return this.status();
    if (this.state !== 'stopped') throw new Error('Supervisor is not in a startable state: ' + this.state);
    const generation = ++this.#generation;
    this.state = 'starting';
    this.#emit({ state: this.state, timestamp: new Date().toISOString() });
    let client;
    let lock;
    try {
      const auditStore = new DurableAuditStore({ directory: this.auditDirectory, ...this.auditOptions });
      await auditStore.initialize();
      lock = await SingleInstanceLock.acquire(this.lockFile);
      client = this.clientFactory(this.mcp);
      const exitWatch = client.waitForExit?.();
      const initializeResult = await client.initialize();
      const tools = await client.listTools();
      if (client.exited || this.#generation !== generation) throw new Error('MCP process exited during startup');
      const compatibility = assessMcpCompatibility({ initializeResult, tools, policy: this.policy });
      if (!compatibility.compatible) throw new Error('MCP service is incompatible: ' + compatibility.errors.join(', '));

      this.#lock = lock;
      this.client = client;
      this.serverInfo = initializeResult;
      this.tools = tools;
      this.compatibility = compatibility;
      this.auditStore = auditStore;
      this.#executor = new ReadOnlyToolExecutor({ client, tools, policy: this.policy, audit: event => auditStore.append(event) });
      this.state = 'running';
      this.#emit({ state: this.state, timestamp: new Date().toISOString(), pid: client.pid, toolCount: tools.length, eligibleReadOnlyCount: compatibility.eligibleReadOnlyCount });

      if (exitWatch) exitWatch.then(result => this.#handleUnexpectedExit(client, generation, result)).catch(() => {});
      return this.status();
    } catch (error) {
      let cleanup = null;
      if (client) cleanup = await client.close().catch(closeError => ({ terminationUnconfirmed: true, errorClass: closeError?.name || 'Error' }));
      if (cleanup?.terminationUnconfirmed) {
        this.#lock = lock;
        this.client = client;
      } else if (lock) {
        try { await lock.release(); }
        catch (releaseError) {
          this.#lock = lock;
          cleanup = { terminationUnconfirmed: true, errorClass: releaseError?.name || 'Error' };
        }
      }
      if (this.#generation === generation) {
        this.#executor = null;
        this.lastExit = cleanup?.terminationUnconfirmed ? cleanup : this.lastExit;
        this.serverInfo = null;
        this.tools = [];
        this.compatibility = null;
        this.state = cleanup?.terminationUnconfirmed ? 'failed' : 'stopped';
      }
      this.#emit({ state: 'start-failed', timestamp: new Date().toISOString(), errorClass: error?.name || 'Error' });
      throw error;
    }
  }

  #handleUnexpectedExit(client, generation, result) {
    if (this.#generation !== generation || this.client !== client || this.state !== 'running') return;
    this.lastExit = result;
    this.#executor = null;
    this.client = null;
    this.serverInfo = null;
    this.tools = [];
    this.compatibility = null;
    this.state = 'failed';
    this.#emit({ state: 'failed', timestamp: new Date().toISOString(), exitCode: result?.code ?? null, signal: result?.signal ?? null, errorClass: result?.error?.name });
  }

  stop() {
    const operation = this.transition.then(() => this.#stop());
    this.transition = operation.catch(() => {});
    return operation;
  }

  async #stop() {
    if (this.state === 'stopped') return this.status();
    this.state = 'stopping';
    this.#emit({ state: this.state, timestamp: new Date().toISOString() });
    const client = this.client;
    ++this.#generation;
    this.#executor = null;
    this.tools = [];
    this.serverInfo = null;
    this.compatibility = null;
    try {
      if (client) {
        const result = await client.close();
        if (result?.terminationUnconfirmed) {
          this.state = 'failed';
          this.lastExit = result;
          this.#emit({ state: 'failed', timestamp: new Date().toISOString(), errorClass: 'TerminationUnconfirmed' });
          throw new Error('MCP process termination could not be confirmed');
        }
        this.lastExit = result;
      }
      if (this.#lock) {
        await this.#lock.release();
        this.#lock = null;
      }
      this.client = null;
      this.state = 'stopped';
      this.#emit({ state: this.state, timestamp: new Date().toISOString() });
      return this.status();
    } catch (error) {
      this.client = client;
      if (this.state !== 'failed') this.state = 'failed';
      throw error;
    }
  }

  status() {
    return Object.freeze({
      state: this.state,
      pid: this.client?.pid ?? null,
      toolCount: this.tools.length,
      compatibility: this.compatibility ? Object.freeze({ compatible: this.compatibility.compatible, protocolVersion: this.compatibility.protocolVersion, serverInfo: this.compatibility.serverInfo, eligibleReadOnlyCount: this.compatibility.eligibleReadOnlyCount, disabledToolCount: this.compatibility.disabledToolCount }) : null,
      instanceLockHeld: this.#lock !== null,
      lastExit: this.lastExit,
      toolExecutionEnabled: false,
      orchestrationEnabled: false
    });
  }
}
