import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  ControlAuthenticator,
  CONTROL_PROTOCOL_VERSION,
  createControlProof,
  encodeControlFrame,
  parseControlFrame
} from '../src/local-control-protocol.mjs';

const secret = () => randomBytes(32);
const instanceId = '0123456789abcdef0123456789abcdef';

function signed(auth, key, secretValue, operation, requestId, now) {
  const challenge = auth.issueChallenge(now);
  const fields = { version: CONTROL_PROTOCOL_VERSION, instanceId: key, challenge, requestId, operation };
  return { ...fields, proof: createControlProof(secretValue, fields) };
}

test('accepts a valid one-time stop proof and rejects replay', () => {
  const secretValue = secret();
  const auth = new ControlAuthenticator({ secret: secretValue, instanceId });
  const message = signed(auth, instanceId, secretValue, 'stop', 'abcdef0123456789abcdef01');
  assert.equal(auth.verify(message), true);
  assert.equal(auth.verify(message), false);
});

test('rejects wrong instance, operation, and modified proof', () => {
  const secretValue = secret();
  const auth = new ControlAuthenticator({ secret: secretValue, instanceId });
  const challenge = auth.issueChallenge();
  const fields = { version: CONTROL_PROTOCOL_VERSION, instanceId, challenge, requestId: 'abcdef0123456789abcdef01', operation: 'stop' };
  const proof = createControlProof(secretValue, fields);
  assert.equal(auth.verify({ ...fields, instanceId: 'fedcba9876543210fedcba9876543210', proof }), false);
  assert.equal(auth.verify({ ...fields, operation: 'restart', proof }), false);
  assert.equal(auth.verify({ ...fields, proof: '0'.repeat(64) }), false);
});

test('challenge expires at the exact expiry boundary', () => {
  const secretValue = secret();
  const auth = new ControlAuthenticator({ secret: secretValue, instanceId, challengeTtlMs: 1000 });
  const message = signed(auth, instanceId, secretValue, 'status', 'abcdef0123456789abcdef01', 100);
  assert.equal(auth.verify(message, 1100), false);
});

test('bounds the replay cache and prunes expired request identifiers', () => {
  const secretValue = secret();
  const auth = new ControlAuthenticator({ secret: secretValue, instanceId, challengeTtlMs: 1000, maxEntries: 8 });
  for (let i = 0; i < 8; i++) {
    const id = i.toString(16).padStart(24, '0');
    assert.equal(auth.verify(signed(auth, instanceId, secretValue, 'status', id, 100), 101), true);
  }
  const ninth = signed(auth, instanceId, secretValue, 'status', 'ffffffffffffffffffffffff', 200);
  assert.equal(auth.verify(ninth, 200), false);
  assert.equal(auth.verify(ninth, 1200), false, 'challenge expires while replay cache is full');
  const afterExpiry = signed(auth, instanceId, secretValue, 'status', 'eeeeeeeeeeeeeeeeeeeeeeee', 1200);
  assert.equal(auth.verify(afterExpiry, 1201), true);
});

test('frames are bounded and require one newline-terminated JSON object', () => {
  const frame = encodeControlFrame({ version: 1, operation: 'status' });
  assert.deepEqual(parseControlFrame(frame), { version: 1, operation: 'status' });
  assert.throws(() => parseControlFrame(Buffer.from('{}\n{}\n')), /exactly one/);
  assert.throws(() => parseControlFrame(Buffer.from('{}')), /terminating newline/);
  assert.throws(() => parseControlFrame(Buffer.alloc(4097, 0x61)), /size limit/);
});

test('constructor rejects weak secrets, invalid identifiers, and invalid limits', () => {
  assert.throws(() => new ControlAuthenticator({ secret: Buffer.alloc(8), instanceId }), /32 random bytes/);
  assert.throws(() => new ControlAuthenticator({ secret: secret(), instanceId: 'bad' }), /identifier/);
  assert.throws(() => new ControlAuthenticator({ secret: secret(), instanceId, challengeTtlMs: 999 }), /TTL/);
  assert.throws(() => new ControlAuthenticator({ secret: secret(), instanceId, maxEntries: 7 }), /capacity/);
});

test('configuration mutation cannot change private TTL or cache capacity', () => {
  const secretValue = secret();
  const auth = new ControlAuthenticator({ secret: secretValue, instanceId, challengeTtlMs: 1000, maxEntries: 8 });
  auth.challengeTtlMs = 1;
  auth.maxEntries = 0;
  const message = signed(auth, instanceId, secretValue, 'status', 'abcdef0123456789abcdef01', 100);
  assert.equal(auth.verify(message, 1099), true, 'the configured one-second TTL remains in force');
  for (let i = 0; i < 8; i++) assert.doesNotThrow(() => auth.issueChallenge(200));
  assert.throws(() => auth.issueChallenge(200), /capacity reached/);
});

test('rejects non-finite timestamps', () => {
  const auth = new ControlAuthenticator({ secret: secret(), instanceId });
  assert.throws(() => auth.issueChallenge(Number.NaN), /finite number/);
  assert.throws(() => auth.verify({}, Number.POSITIVE_INFINITY), /finite number/);
});

test('dispose clears pending state and disables future authentication', () => {
  const auth = new ControlAuthenticator({ secret: secret(), instanceId });
  auth.issueChallenge(100);
  auth.dispose();
  auth.dispose();
  assert.throws(() => auth.issueChallenge(101), /disposed/);
  assert.throws(() => auth.verify({}, 101), /disposed/);
});
