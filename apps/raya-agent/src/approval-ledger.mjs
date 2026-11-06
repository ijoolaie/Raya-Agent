import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

function canonicalJson(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) {
    if (seen.has(value)) throw new TypeError('approval arguments must be acyclic JSON');
    seen.add(value); const result='['+value.map(v=>canonicalJson(v,seen)).join(',')+']'; seen.delete(value); return result;
  }
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    if (seen.has(value)) throw new TypeError('approval arguments must be acyclic JSON');
    seen.add(value);
    const keys=Object.keys(value).sort();
    const result='{'+keys.map(k=>JSON.stringify(k)+':'+canonicalJson(value[k],seen)).join(',')+'}';
    seen.delete(value); return result;
  }
  throw new TypeError('approval arguments must be plain JSON values');
}
function digest(toolName, canonicalArgs) { return createHash('sha256').update(toolName).update('\0').update(canonicalArgs).digest('hex'); }

export class ApprovalLedger {
  #requests = new Map();
  constructor({ ttlMs = 60000, maxPending = 100, clock = () => Date.now() } = {}) {
    if (!Number.isInteger(ttlMs) || ttlMs < 1000 || ttlMs > 10 * 60 * 1000) throw new RangeError('ttlMs must be between 1 second and 10 minutes');
    if (!Number.isInteger(maxPending) || maxPending < 1 || maxPending > 1000) throw new RangeError('maxPending must be between 1 and 1000');
    this.ttlMs=ttlMs; this.maxPending=maxPending; this.clock=clock;
  }
  create({ toolName, args = {}, risk = 'high', summary }) {
    this.#prune();
    if(this.#requests.size>=this.maxPending) throw new Error('approval queue is full');
    if(typeof toolName!=='string'||!toolName.trim()) throw new TypeError('toolName is required');
    const canonicalArgs=canonicalJson(args);
    if(Buffer.byteLength(canonicalArgs,'utf8')>32768) throw new RangeError('approval arguments exceed 32 KiB');
    const now=this.clock(), id=randomBytes(16).toString('hex');
    const record={id,toolName,canonicalArgs,argsDigest:digest(toolName,canonicalArgs),risk,summary:String(summary??toolName).slice(0,500),createdAt:now,expiresAt:now+this.ttlMs,state:'pending'};
    this.#requests.set(id,record);
    return this.#public(record);
  }
  approve(id) {
    const r=this.#getPending(id); r.state='approved'; r.approvedAt=this.clock(); r.nonce=randomBytes(32).toString('hex');
    return Object.freeze({approvalId:r.id,token:r.nonce,expiresAt:r.expiresAt});
  }
  deny(id) { const r=this.#getPending(id); r.state='denied'; return true; }
  consume({approvalId,token,toolName,args={}}) {
    const r=this.#requests.get(approvalId);
    if(!r||r.state!=='approved'||r.expiresAt<=this.clock()) return false;
    let canonicalArgs; try { canonicalArgs=canonicalJson(args); } catch { return false; }
    if(r.toolName!==toolName||r.argsDigest!==digest(toolName,canonicalArgs)) return false;
    if(typeof token!=='string'||token.length!==r.nonce.length) return false;
    if(!timingSafeEqual(Buffer.from(token),Buffer.from(r.nonce))) return false;
    r.state='consumed'; r.nonce=null; return true;
  }
  get(id) { const r=this.#requests.get(id); return r?this.#public(r):null; }
  #public(r) { return Object.freeze({id:r.id,toolName:r.toolName,args:JSON.parse(r.canonicalArgs),risk:r.risk,summary:r.summary,createdAt:r.createdAt,expiresAt:r.expiresAt,state:r.state}); }
  #getPending(id) { const r=this.#requests.get(id); if(!r||r.state!=='pending'||r.expiresAt<=this.clock()) throw new Error('approval request is missing, expired, or not pending'); return r; }
  #prune() { const now=this.clock(); for(const [id,r] of this.#requests) if(r.expiresAt<=now||r.state==='consumed'||r.state==='denied') this.#requests.delete(id); }
}
