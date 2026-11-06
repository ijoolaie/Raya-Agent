import { mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const MAX_RECORD_BYTES = 8 * 1024;
const DEFAULT_MAX_BYTES = 256 * 1024;
const DEFAULT_ROTATIONS = 4;
const EVENTS = new Set(['started', 'completed', 'cancelled', 'failed']);
const RISKS = new Set(['low', 'medium', 'high', 'critical']);

function validateEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) throw new TypeError('Audit event must be an object');
  const allowed = new Set(['event', 'tool', 'risk', 'argumentKeys', 'timestamp', 'durationMs', 'resultBytes', 'errorClass']);
  for (const key of Object.keys(event)) if (!allowed.has(key)) throw new TypeError(`Unsupported audit field: ${key}`);
  if (!EVENTS.has(event.event)) throw new TypeError('Invalid audit event type');
  if (typeof event.tool !== 'string' || !/^[a-z][a-z0-9_]{0,79}$/.test(event.tool)) throw new TypeError('Invalid audit tool name');
  if (!RISKS.has(event.risk)) throw new TypeError('Invalid audit risk');
  if (!Array.isArray(event.argumentKeys) || event.argumentKeys.length > 64 || event.argumentKeys.some(k => typeof k !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(k))) throw new TypeError('Invalid audit argument keys');
  if (typeof event.timestamp !== 'string' || !Number.isFinite(Date.parse(event.timestamp))) throw new TypeError('Invalid audit timestamp');
  for (const key of ['durationMs', 'resultBytes']) if (event[key] !== undefined && (!Number.isSafeInteger(event[key]) || event[key] < 0)) throw new TypeError(`Invalid audit ${key}`);
  if (event.errorClass !== undefined && (typeof event.errorClass !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(event.errorClass))) throw new TypeError('Invalid audit error class');
  return { event: event.event, tool: event.tool, risk: event.risk, argumentKeys: [...event.argumentKeys].sort(), timestamp: event.timestamp,
    ...(event.durationMs === undefined ? {} : { durationMs: event.durationMs }),
    ...(event.resultBytes === undefined ? {} : { resultBytes: event.resultBytes }),
    ...(event.errorClass === undefined ? {} : { errorClass: event.errorClass }) };
}
function verifyLog(content, maxBytes) {
  if (content.length && content[content.length - 1] !== 10) throw new Error('Audit log has an incomplete trailing record; refusing to append');
  if (content.length > maxBytes) throw new Error('Audit log exceeds configured size limit');
  for (const line of content.toString('utf8').split('\n').filter(Boolean)) {
    const record = JSON.parse(line);
    if (!record || typeof record !== 'object' || record.version !== 1 || typeof record.hash !== 'string') throw new Error('Audit log contains an invalid record');
    const { hash, version, ...event } = record;
    validateEvent(event);
    const expected = createHash('sha256').update(JSON.stringify({ version, ...event })).digest('hex');
    if (hash !== expected) throw new Error('Audit log integrity check failed');
  }
}
export class DurableAuditStore {
  constructor({ directory, fileName = 'events.jsonl', maxBytes = DEFAULT_MAX_BYTES, rotations = DEFAULT_ROTATIONS } = {}) {
    if (typeof directory !== 'string' || !directory.trim()) throw new TypeError('An explicit audit directory is required');
    if (path.basename(fileName) !== fileName || !/^[A-Za-z0-9._-]{1,80}$/.test(fileName)) throw new TypeError('Invalid audit file name');
    if (!Number.isSafeInteger(maxBytes) || maxBytes < MAX_RECORD_BYTES || maxBytes > 16 * 1024 * 1024) throw new RangeError('Invalid audit file size limit');
    if (!Number.isInteger(rotations) || rotations < 1 || rotations > 20) throw new RangeError('Invalid audit rotation count');
    this.directory = path.resolve(directory); this.filePath = path.join(this.directory, fileName);
    this.fileName = fileName; this.maxBytes = maxBytes; this.rotations = rotations; this.ready = false; this.queue = Promise.resolve();
  }
  async initialize() {
    if (this.ready) return this;
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    for (let i = 0; i <= this.rotations; i++) {
      const file = i === 0 ? this.filePath : `${this.filePath}.${i}`;
      try { verifyLog(await readFile(file), this.maxBytes); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    this.ready = true; return this;
  }
  append(event) {
    const operation = this.queue.then(() => this.#append(event));
    this.queue = operation.catch(() => {});
    return operation;
  }
  async #append(event) {
    if (!this.ready) throw new Error('Audit store is not initialized');
    const clean = validateEvent(event); const payload = { version: 1, ...clean };
    const record = { ...payload, hash: createHash('sha256').update(JSON.stringify(payload)).digest('hex') };
    const line = Buffer.from(JSON.stringify(record) + '\n', 'utf8');
    if (line.length > MAX_RECORD_BYTES || line.length > this.maxBytes) throw new RangeError('Audit record exceeds size limit');
    let currentSize = 0;
    try { currentSize = (await stat(this.filePath)).size; } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (currentSize + line.length > this.maxBytes) await this.#rotate();
    const handle = await open(this.filePath, 'a', 0o600);
    try { await handle.writeFile(line); await handle.sync(); } finally { await handle.close(); }
  }
  async #rotate() {
    await rm(`${this.filePath}.${this.rotations}`, { force: true });
    for (let i = this.rotations - 1; i >= 1; i--) {
      try { await rename(`${this.filePath}.${i}`, `${this.filePath}.${i + 1}`); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    try { await rename(this.filePath, `${this.filePath}.1`); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}
