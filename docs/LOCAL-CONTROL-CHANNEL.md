# Raya Agent Local Control Channel — Design Gate

Status: protocol primitive implemented; transport and security certification remain unimplemented.

## Goal

Allow a separately launched CLI process to request a graceful stop of the foreground Raya Agent supervisor without signaling a PID, deleting a lock, or reaching into the owner process.

## Decision

Use a per-instance local IPC endpoint owned by the supervisor process. On Windows, the initial implementation candidate is a named pipe created by Node's `node:net` server. The endpoint name must be derived from a cryptographically random instance identifier and must not contain user-controlled path fragments. The owner process remains the only process allowed to call `supervisor.stop()`.

The protocol primitive in `apps/raya-agent/src/local-control-protocol.mjs` provides bounded newline-delimited JSON framing, a 32-byte in-memory secret, per-instance challenges, HMAC-SHA256 proofs, constant-time proof comparison, one-time challenge consumption, expiry checks, and bounded replay-cache state. Its TTL and cache-capacity configuration are held in private fields; timestamps must be finite; `dispose()` clears pending state and best-effort zeroes the in-memory secret buffer. This module is not connected to an IPC transport. Buffer zeroing is best-effort and is not a guarantee that all runtime copies of secret material are erased.

A client request is a bounded, newline-delimited JSON message with:
- protocol version;
- operation (`status` or `stop`);
- random request identifier;
- one-time challenge/response proof bound to the active instance.

Do not place the bearer secret in the lock file, status output, audit log, command line, or environment. The owner creates the secret in memory. If a separate CLI client needs to authenticate, the secret must be delivered through a protected per-user local channel/file whose Windows ACL is explicitly verified before enabling the feature. Until ACL verification exists, cross-process stop remains disabled.

## Security and lifecycle requirements

1. The lock remains an ownership marker, not a stop mechanism. Never infer permission to terminate from its PID.
2. The endpoint is created only after the audit store and single-instance lock are acquired, and before the MCP child is spawned.
3. The listener accepts a bounded number of clients and one bounded request per connection; enforce message size, parse timeout, idle timeout, and concurrent-connection cap.
4. Reject unknown protocol versions, unknown operations, malformed JSON, replayed request IDs, bad proofs, and requests for a different instance. Compare proof bytes with a constant-time comparison.
5. A valid stop request only signals the owner process's in-memory shutdown path. It does not invoke MCP tools and does not bypass approvals.
6. The owner replies that shutdown was accepted, then performs the existing bounded supervisor stop. A client must distinguish accepted from completed; completion is confirmed only after the owner reports stopped and releases the lock.
7. On startup failure, close the listener before releasing the lock. On shutdown, stop accepting clients, complete or reject in-flight requests, close the listener, stop MCP, then release the lock only after confirmed child exit.
8. If listener close, MCP termination, or lock release is unconfirmed, remain fail-closed and retain enough state for explicit cleanup. Never auto-delete stale lock/endpoint artifacts.
9. Do not claim named-pipe ACL isolation merely because the endpoint is a named pipe. Node's built-in API does not expose a portable explicit Windows security descriptor contract. Verify the effective DACL/owner in a separate reviewed native helper or keep cross-process control disabled.
10. Do not use an unauthenticated loopback TCP port as a fallback.

## Required tests before enabling

- second start is rejected while first owner is alive;
- status does not spawn MCP or alter lock state;
- valid stop request reaches the owner and produces confirmed graceful shutdown;
- invalid proof, wrong instance, replay, oversized frame, malformed frame, and timeout are rejected;
- simultaneous stop requests are serialized/idempotent;
- client disconnect at each protocol phase does not strand the owner;
- owner crash leaves a stale marker that is not automatically removed;
- listener startup failure releases the lock only when cleanup is confirmed;
- MCP child that refuses to exit causes bounded failure, not a false stopped result;
- endpoint and secret permissions are verified on supported Windows versions.

## Rollout gate

Until the tests above pass and the endpoint ACL is verified, `raya-agent stop` must continue to explain that the foreground owner should be stopped with Ctrl+C. Do not enable operational MCP tool invocation or orchestration as part of this work.
