import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';

const DEFAULT_PROTOCOL_VERSION = '2025-06-18';

export class McpStdioClient {
  #child; #decoder = new StringDecoder('utf8'); #buffer = ''; #nextId = 1; #pending = new Map(); #closed = false; #stderr = '';
  constructor(child, { requestTimeoutMs = 10000 } = {}) {
    this.#child = child; this.requestTimeoutMs = requestTimeoutMs;
    child.stdout.on('data', chunk => this.#onStdout(chunk));
    child.stderr.on('data', chunk => { this.#stderr = (this.#stderr + chunk.toString('utf8')).slice(-8192); });
    child.on('error', error => this.#failAll(error));
    child.on('exit', (code, signal) => this.#failAll(new Error('MCP server exited (code=' + code + ', signal=' + signal + ')')));
  }
  static start({ command, args = [], cwd, env = process.env, requestTimeoutMs } = {}) {
    if (typeof command !== 'string' || !command.trim()) throw new TypeError('A non-empty MCP command is required');
    if (!Array.isArray(args) || args.some(arg => typeof arg !== 'string')) throw new TypeError('MCP args must be an array of strings');
    const safeEnv = {};
    for (const key of ['PATH','SystemRoot','WINDIR','TEMP','TMP','HOME','USERPROFILE','MCP_ALLOWED_ROOTS']) if (typeof env[key] === 'string') safeEnv[key] = env[key];
    const child = spawn(command, args, { cwd, env: safeEnv, shell: false, windowsHide: true, stdio: ['pipe','pipe','pipe'] });
    return new McpStdioClient(child, { requestTimeoutMs });
  }
  get stderrTail() { return this.#stderr; }
  async initialize({ protocolVersion = DEFAULT_PROTOCOL_VERSION } = {}) {
    const result = await this.#request('initialize', { protocolVersion, capabilities: {}, clientInfo: { name: 'Raya Agent', version: '0.1.0' } });
    if (!result || typeof result !== 'object' || typeof result.protocolVersion !== 'string') throw new Error('MCP initialize returned an invalid result');
    await this.#notify('notifications/initialized');
    return Object.freeze(result);
  }
  async listTools() {
    const result = await this.#request('tools/list', {});
    if (!result || !Array.isArray(result.tools)) throw new Error('MCP tools/list returned an invalid result');
    return result.tools;
  }
  async close() {
    if (this.#closed) return; this.#closed = true; this.#failAll(new Error('MCP client closed'));
    if (this.#child.stdin.writable) this.#child.stdin.end();
    const child = this.#child;
    if (child.exitCode === null && child.signalCode === null) { const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill(); }, 1500); timer.unref?.(); }
  }
  #request(method, params) {
    if (this.#closed) return Promise.reject(new Error('MCP client is closed'));
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.#pending.delete(id); reject(new Error('MCP request timed out: ' + method)); }, this.requestTimeoutMs); timer.unref?.();
      this.#pending.set(id, { resolve, reject, timer, method });
      this.#send({ jsonrpc: '2.0', id, method, params }).catch(error => { const pending=this.#pending.get(id); if(pending){this.#pending.delete(id);clearTimeout(pending.timer);pending.reject(error);} });
    });
  }
  #notify(method, params) { if (this.#closed) return Promise.reject(new Error('MCP client is closed')); return this.#send({ jsonrpc: '2.0', method, ...(params ? { params } : {}) }); }
  #send(message) { return new Promise((resolve,reject) => { if(!this.#child.stdin.writable) return reject(new Error('MCP server stdin is not writable')); this.#child.stdin.write(JSON.stringify(message)+'\n', error => error ? reject(error) : resolve()); }); }
  #onStdout(chunk) {
    this.#buffer += this.#decoder.write(chunk);
    if (this.#buffer.length > 1048576) { this.#failAll(new Error('MCP stdout frame buffer exceeded 1 MiB')); this.#child.kill(); return; }
    for (;;) {
      const newline=this.#buffer.indexOf('\n'); if(newline<0) break;
      const line=this.#buffer.slice(0,newline).trim(); this.#buffer=this.#buffer.slice(newline+1); if(!line) continue;
      let message; try { message=JSON.parse(line); } catch { this.#failAll(new Error('MCP server emitted invalid JSON on stdout')); this.#child.kill(); return; }
      if(message?.id===undefined || message?.id===null) continue;
      const pending=this.#pending.get(message.id); if(!pending) continue;
      this.#pending.delete(message.id); clearTimeout(pending.timer);
      if(message.error) pending.reject(new Error('MCP '+pending.method+' failed: '+(message.error.message || 'unknown error'))); else pending.resolve(message.result);
    }
  }
  #failAll(error) { for(const [id,pending] of this.#pending){clearTimeout(pending.timer);pending.reject(error);this.#pending.delete(id);} }
}

export async function connectAndListTools(options) {
  const client=McpStdioClient.start(options);
  try { const serverInfo=await client.initialize(); const tools=await client.listTools(); return {client,serverInfo,tools}; }
  catch(error){await client.close();throw error;}
}