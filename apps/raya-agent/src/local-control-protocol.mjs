import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const CONTROL_PROTOCOL_VERSION = 1;
export const CONTROL_MAX_FRAME_BYTES = 4096;
const TOKEN_RE = /^[a-f0-9]{64}$/i;
const INSTANCE_RE = /^[a-f0-9]{32,64}$/i;
const REQUEST_RE = /^[a-f0-9]{16,80}$/i;

function stablePayload({ version, instanceId, challenge, requestId, operation }) {
  return JSON.stringify({ version, instanceId, challenge, requestId, operation });
}

function assertTimestamp(now) {
  if (typeof now !== 'number' || !Number.isFinite(now)) {
    throw new TypeError('Timestamp must be a finite number');
  }
}

export function createControlChallenge() {
  return randomBytes(32).toString('hex');
}

export function createControlProof(secret, request) {
  if (!Buffer.isBuffer(secret) || secret.length !== 32) throw new TypeError('Control secret must be 32 random bytes');
  return createHmac('sha256', secret).update(stablePayload(request), 'utf8').digest('hex');
}

export function encodeControlFrame(message) {
  const frame = Buffer.from(JSON.stringify(message) + '\n', 'utf8');
  if (frame.length > CONTROL_MAX_FRAME_BYTES) throw new RangeError('Control frame exceeds the size limit');
  return frame;
}

export function parseControlFrame(buffer) {
  if (!Buffer.isBuffer(buffer)) throw new TypeError('Control frame must be a Buffer');
  if (buffer.length > CONTROL_MAX_FRAME_BYTES) throw new RangeError('Control frame exceeds the size limit');
  const text = buffer.toString('utf8');
  if (!text.endsWith('\n') || text.indexOf('\n') !== text.length - 1) throw new Error('Control frame must contain exactly one terminating newline');
  const value = JSON.parse(text.slice(0, -1));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Control frame must be a JSON object');
  return value;
}

export class ControlAuthenticator {
  #secret;
  #instanceId;
  #challengeTtlMs;
  #maxEntries;
  #challenges = new Map();
  #usedRequests = new Map();
  #disposed = false;

  constructor({ secret, instanceId, challengeTtlMs = 15_000, maxEntries = 256 } = {}) {
    if (!Buffer.isBuffer(secret) || secret.length !== 32) throw new TypeError('Control secret must be 32 random bytes');
    if (typeof instanceId !== 'string' || !INSTANCE_RE.test(instanceId)) throw new TypeError('Invalid instance identifier');
    if (!Number.isInteger(challengeTtlMs) || challengeTtlMs < 1000 || challengeTtlMs > 60_000) throw new RangeError('Invalid challenge TTL');
    if (!Number.isInteger(maxEntries) || maxEntries < 8 || maxEntries > 4096) throw new RangeError('Invalid replay cache capacity');
    this.#secret = Buffer.from(secret);
    this.#instanceId = instanceId;
    this.#challengeTtlMs = challengeTtlMs;
    this.#maxEntries = maxEntries;
  }

  issueChallenge(now = Date.now()) {
    this.#assertActive();
    assertTimestamp(now);
    this.#prune(now);
    if (this.#challenges.size >= this.#maxEntries) throw new Error('Challenge capacity reached');
    const challenge = createControlChallenge();
    this.#challenges.set(challenge, now + this.#challengeTtlMs);
    return challenge;
  }

  verify(message, now = Date.now()) {
    this.#assertActive();
    assertTimestamp(now);
    this.#prune(now);
    if (!message || typeof message !== 'object' || Array.isArray(message)) return false;
    const { version, instanceId, challenge, requestId, operation, proof } = message;
    if (version !== CONTROL_PROTOCOL_VERSION || instanceId !== this.#instanceId) return false;
    if (operation !== 'status' && operation !== 'stop') return false;
    if (typeof challenge !== 'string' || !TOKEN_RE.test(challenge)) return false;
    if (typeof requestId !== 'string' || !REQUEST_RE.test(requestId)) return false;
    if (typeof proof !== 'string' || !TOKEN_RE.test(proof)) return false;
    const expiresAt = this.#challenges.get(challenge);
    if (expiresAt === undefined || expiresAt <= now || this.#usedRequests.has(requestId)) return false;
    if (this.#usedRequests.size >= this.#maxEntries) return false;
    const expected = Buffer.from(createControlProof(this.#secret, { version, instanceId, challenge, requestId, operation }), 'hex');
    const supplied = Buffer.from(proof, 'hex');
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return false;
    this.#challenges.delete(challenge);
    this.#usedRequests.set(requestId, now + this.#challengeTtlMs);
    return true;
  }

  dispose() {
    if (this.#disposed) return;
    this.#secret.fill(0);
    this.#challenges.clear();
    this.#usedRequests.clear();
    this.#disposed = true;
  }

  #assertActive() {
    if (this.#disposed) throw new Error('Control authenticator has been disposed');
  }

  #prune(now) {
    for (const [key, expiry] of this.#challenges) if (expiry <= now) this.#challenges.delete(key);
    for (const [key, expiry] of this.#usedRequests) if (expiry <= now) this.#usedRequests.delete(key);
  }
}
