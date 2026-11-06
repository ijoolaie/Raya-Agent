import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

function stableJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
}
function digest(toolName, args) { return createHash('sha256').update(toolName).update('\0').update(stableJson(args ?? {})).digest('hex'); }

export class ApprovalLedger {
  #requests = new Map();
  constructor({ ttlMs = 60000, maxPending = 100, clock = () => Date.now() } = {}) {
    if (!Number.isInteger(ttlMs) || ttlMs < 1000 || ttlMs > 10 * 60 * 1000) throw new RangeError('ttlMs must be between 1 second and 10 minutes');
    if (!Number.isInteger(maxPending) || maxPending < 1 || maxPending > 1000) throw new RangeError('maxPending must be between 1 and 1000');
    this.ttlMs = ttlMs; this.maxPending = maxPending; this.clock = clock;
  }
  create({ toolName, args = {}, risk = 'high', summary }) {
    this.#prune();
    if (this.#requests.size >= this.maxPending) throw new Error('approval queue is full');
    if (typeof toolName !== 'string' || !toolName.trim()) throw new TypeError('toolName is required');
    const id = randomBytes(16).toString('hex');
    const record = { id, toolName, argsDigest: digest(toolName, args), risk, summary: String(summary ?? toolName).slice(0, 500), createdAt: this.clock(), expiresAt: this.clock() + this.ttlMs, state: 'pending' };
    this.#requests.set(id, record);
    return Object.freeze({ id, toolName, risk, summary: record.summary, createdAt: record.createdAt, expiresAt: record.expiresAt, state: record.state });
  }
  approve(id) {
    const record = this.#getPending(id);
    record.state = 'approved'; record.approvedAt = this.clock(); record.nonce = randomBytes(32).toString('hex');
    return Object.freeze({ approvalId: record.id, token: record.nonce, expiresAt: record.expiresAt });
  }
  deny(id) { const record = this.#getPending(id); record.state = 'denied'; return true; }
  consume({ approvalId, token, toolName, args = {} }) {
    const record = this.#requests.get(approvalId);
    if (!record || record.state !== 'approved' || record.expiresAt <= this.clock()) return false;
    if (record.toolName !== toolName || record.argsDigest !== digest(toolName, args)) return false;
    if (typeof token !== 'string' || token.length !== record.nonce.length) return false;
    const supplied = Buffer.from(token); const expected = Buffer.from(record.nonce);
    if (!timingSafeEqual(supplied, expected)) return false;
    record.state = 'consumed'; record.nonce = null; return true;
  }
  get(id) { const r=this.#requests.get(id); if(!r) return null; return Object.freeze({ id:r.id,toolName:r.toolName,risk:r.risk,summary:r.summary,createdAt:r.createdAt,expiresAt:r.expiresAt,state:r.state }); }
  #getPending(id) { const r=this.#requests.get(id); if(!r || r.state!=='pending' || r.expiresAt<=this.clock()) throw new Error('approval request is missing, expired, or not pending'); return r; }
  #prune() { const now=this.clock(); for(const [id,r] of this.#requests) if(r.expiresAt<=now || r.state==='consumed' || r.state==='denied') this.#requests.delete(id); }
}
