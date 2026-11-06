import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';

const DEFAULT_PROTOCOL_VERSION = '2025-06-18';

export class McpStdioClient {
  #child;
  #decoder = new StringDecoder('utf8');
  #buffer = '';
  #nextId = 1;
  #pending = new Map();
  #closed = false;
  #stderr = '';
  #exitPromise;
  #exitResult = null;

  constructor(child, { requestTimeoutMs = 10000, closeTimeoutMs = 2000 } = {}) {
    this.#child = child;
    this.requestTimeoutMs = requestTimeoutMs;
    this.closeTimeoutMs = closeTimeoutMs;
    this.#exitPromise = new Promise(resolve => {
      const finish = result => {
        if (this.#exitResult) return;
        this.#exitResult = Object.freeze(result);
        resolve(this.#exitResult);
      };
      child.once('exit', (code, signal) => finish({ code, signal }));
      child.once('error', error => finish({ error }));
    });
    child.stdout.on('data', chunk => this.#onStdout(chunk));
    child.stderr.on('data', chunk => {
      this.#stderr = (this.#stderr + chunk.toString('utf8')).slice(-8192);
    });
    child.on('error', error => this.#failAll(error));
    child.on('exit', (code, signal) => {
      this.#failAll(new Error('MCP server exited (code=' + code + ', signal=' + signal + ')'));
    });
  }

  static start({ command, args = [], cwd, env = process.env, requestTimeoutMs, closeTimeoutMs } = {}) {
    if (typeof command !== 'string' || !command.trim()) throw new TypeError('A non-empty MCP command is required');
    if (!Array.isArray(args) || args.some(value => typeof value !== 'string')) throw new TypeError('MCP args must be an array of strings');
    const safeEnv = {};
    for (const key of ['PATH', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'MCP_ALLOWED_ROOTS']) {
      if (typeof env[key] === 'string') safeEnv[key] = env[key];
    }
    const child = spawn(command, args, { cwd, env: safeEnv, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    return new McpStdioClient(child, { requestTimeoutMs, closeTimeoutMs });
  }

  get stderrTail() { return this.#stderr; }
  get pid() { return this.#child.pid; }
  get exited() { return this.#exitResult !== null; }
  waitForExit() { return this.#exitPromise; }

  async initialize({ protocolVersion = DEFAULT_PROTOCOL_VERSION } = {}) {
    const result = await this.#request('initialize', {
      protocolVersion, capabilities: {}, clientInfo: { name: 'Raya Agent', version: '0.1.0' }
    });
    if (!result || typeof result !== 'object' || typeof result.protocolVersion !== 'string') {
      throw new Error('MCP initialize returned an invalid result');
    }
    await this.#notify('notifications/initialized');
    return Object.freeze(result);
  }

  async listTools() {
    const result = await this.#request('tools/list', {});
    if (!result || !Array.isArray(result.tools)) throw new Error('MCP tools/list returned an invalid result');
    return result.tools;
  }

  async callTool(name, args, { signal, timeoutMs = this.requestTimeoutMs } = {}) {
    if (typeof name !== 'string' || !name.trim()) throw new TypeError('Tool name is required');
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) {
      throw new RangeError('Tool timeout must be between 1 and 120000 ms');
    }
    const result = await this.#request('tools/call', { name, arguments: args }, { signal, timeoutMs });
    if (!result || typeof result !== 'object') throw new Error('MCP tools/call returned an invalid result');
    return result;
  }

  async close() {
    if (this.#exitResult) return this.#exitResult;
    if (!this.#closed) {
      this.#closed = true;
      this.#failAll(new Error('MCP client closed'));
      if (this.#child.stdin.writable) this.#child.stdin.end();
    }

    let exit = await this.#waitForExit(this.closeTimeoutMs);
    if (exit) return exit;

    try { this.#child.kill(); } catch {}
    exit = await this.#waitForExit(this.closeTimeoutMs);
    if (exit) return exit;

    return Object.freeze({ terminationUnconfirmed: true, pid: this.#child.pid ?? null });
  }

  async #waitForExit(timeoutMs) {
    let timer;
    const timeout = new Promise(resolve => {
      timer = setTimeout(() => resolve(null), timeoutMs);
      timer.unref?.();
    });
    const result = await Promise.race([this.#exitPromise, timeout]);
    clearTimeout(timer);
    return result;
  }

  #request(method, params, { signal, timeoutMs = this.requestTimeoutMs } = {}) {
    if (this.#closed) return Promise.reject(new Error('MCP client is closed'));
    if (signal?.aborted) return Promise.reject(signal.reason || new Error('Operation aborted'));
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      };
      const finish = (callback, value) => {
        if (!this.#pending.has(id)) return;
        this.#pending.delete(id);
        cleanup();
        callback(value);
      };
      const onAbort = () => {
        finish(reject, signal.reason || new Error('Operation aborted'));
        this.#notify('notifications/cancelled', { requestId: id, reason: 'client cancellation' }).catch(() => {});
      };
      const timer = setTimeout(() => finish(reject, new Error('MCP request timed out: ' + method)), timeoutMs);
      timer.unref?.();
      this.#pending.set(id, { resolve: value => finish(resolve, value), reject: error => finish(reject, error), cleanup, method });
      signal?.addEventListener('abort', onAbort, { once: true });
      this.#send({ jsonrpc: '2.0', id, method, params }).catch(error => finish(reject, error));
    });
  }

  #notify(method, params) {
    if (this.#closed) return Promise.reject(new Error('MCP client is closed'));
    return this.#send({ jsonrpc: '2.0', method, params });
  }

  #send(message) {
    return new Promise((resolve, reject) => {
      if (!this.#child.stdin.writable) return reject(new Error('MCP server stdin is not writable'));
      this.#child.stdin.write(JSON.stringify(message) + '\n', error => error ? reject(error) : resolve());
    });
  }

  #onStdout(chunk) {
    this.#buffer += this.#decoder.write(chunk);
    if (this.#buffer.length > 1048576) {
      this.#failAll(new Error('MCP stdout frame buffer exceeded 1 MiB'));
      this.#child.kill();
      return;
    }
    for (;;) {
      const newline = this.#buffer.indexOf('\n');
      if (newline < 0) break;
      const line = this.#buffer.slice(0, newline).trim();
      this.#buffer = this.#buffer.slice(newline + 1);
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); }
      catch {
        this.#failAll(new Error('MCP server emitted invalid JSON on stdout'));
        this.#child.kill();
        return;
      }
      if (message?.id === undefined || message?.id === null) continue;
      const pending = this.#pending.get(message.id);
      if (!pending) continue;
      if (message.error) pending.reject(new Error('MCP ' + pending.method + ' failed: ' + (message.error.message || 'unknown error')));
      else pending.resolve(message.result);
    }
  }

  #failAll(error) {
    for (const [id, pending] of this.#pending) {
      pending.cleanup();
      pending.reject(error);
      this.#pending.delete(id);
    }
  }
}

export async function connectAndListTools(options) {
  const client = McpStdioClient.start(options);
  try {
    const serverInfo = await client.initialize();
    const tools = await client.listTools();
    return { client, serverInfo, tools };
  } catch (error) {
    await client.close();
    throw error;
  }
}
