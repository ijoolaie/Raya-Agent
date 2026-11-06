# MCP integration milestone

## Implemented

- MCP stdio initialize, initialized notification and tools/list.
- Bounded JSONL framing, stderr capture, request timeouts, cancellation and late-response handling.
- Bounded client shutdown: close stdin, wait for process exit, then terminate after a finite grace period and await exit.
- McpRuntimeSupervisor serializes concurrent start/stop transitions, initializes audit storage before spawning MCP, validates the live catalog, and cleans up failed starts.
- A local exclusive-create single-instance lock prevents two supervisors from owning the same configured runtime. It is retained through unexpected MCP exit and released only after confirmed shutdown. A pre-existing lock is treated as potentially active; stale locks are never removed automatically.
- DurableAuditStore serializes writes, fsyncs each JSONL record, enforces size bounds and rotation, redacts to a strict event schema, and verifies the active log and all retained rotated archives on startup.
- Per-record SHA-256 checksums detect accidental corruption; they are not keyed signatures and do not prevent a local attacker from rewriting records and checksums.
- ReadOnlyToolExecutor enforces an explicit allowlist, live inputSchema validation, policy checks, bounded timeout and a 1 MiB result limit. The supervisor keeps its executor private and exposes no tool invocation method.
- CLI commands: `start`, `stop`, `status`, and `inspect`. `start` owns a foreground supervisor and handles SIGINT/SIGTERM with bounded shutdown. `status` reports a lock as owner-unverified rather than asserting a live process. `inspect` only performs MCP initialize and tools/list.
- Audit storage requires an explicit directory; the CLI default is the ignored project-local `.raya-agent/audit` directory. Windows Node mode bits are best-effort and do not replace a reviewed NTFS ACL.

## CLI lifecycle

Run from `apps/raya-agent`:

- `npm start` starts the supervised foreground runtime. Press Ctrl+C to stop it.
- `npm run status` inspects the local lock file without starting MCP. A present lock is reported as owner-unverified; it is not proof that a process is alive.
- `npm run stop` is intentionally non-destructive. It reports whether a lock exists and instructs the operator to stop the foreground process with Ctrl+C. It does not signal an unverified PID or remove a lock.
- `npm run inspect` connects to MCP, lists its advertised tools, then closes the child. It does not invoke tools.

## Runtime boundary

The supervisor is now connected to the Agent CLI lifecycle, but not to a planner. The CLI does not expose any tool invocation or orchestration route. Both `toolExecutionEnabled` and `orchestrationEnabled` remain false. No operational tool was invoked through Raya Agent; the MCP child is used only for initialize and tools/list during startup/inspection.

The audit store is connected to the supervisor-created read-only executor, but that executor remains private and cannot be invoked through the current public supervisor API. Audit storage has not undergone NTFS ACL or independent privacy/security review. No automatic restart is performed: a caller must explicitly stop/reconcile a failed runtime before starting again. A crash may leave a stale lock; this is deliberately fail-closed and requires manual inspection/removal rather than PID-only stale-lock recovery. The lock is a local coordination mechanism, not an OS security boundary, and its directory should be user-private. No automatic retry occurs after a timed-out/cancelled operation because the remote operation may have completed before its response was lost. MCP filesystem confinement Phase 1 remains unaccepted; this is not a security sandbox.

## Local control channel

See `docs/LOCAL-CONTROL-CHANNEL.md` for the design and security gates. The pure protocol module `apps/raya-agent/src/local-control-protocol.mjs` provides bounded newline-delimited JSON framing, per-instance challenge issuance, HMAC-SHA256 proof verification, constant-time proof comparison, one-time challenge consumption, and bounded replay-cache state. Unit tests were added for valid proofs, replay, wrong instance/operation/proof, expiry, frame bounds, and constructor validation.

This is only a protocol primitive. It does not create a named pipe, deliver a secret to another process, verify Windows pipe ACLs, or enable the `stop` command. Cross-process control remains disabled. The test suite invocation timed out in the current tool session, so these new tests are not yet reported as passing.

## Remaining gates

- Authenticated cross-process stop/control channel and process identity verification.
- OS-level ACL review and independent privacy/security review of audit storage.
- Authenticated/tamper-evident audit chain and multi-process writer coordination.
- Reconnect/restart policy, health monitoring and Windows lifecycle policy.
- Retry/idempotency semantics and partial-failure recovery.
- Security acceptance of production filesystem confinement in Raya MCP.

Operational tool execution remains disabled until these gates are resolved.