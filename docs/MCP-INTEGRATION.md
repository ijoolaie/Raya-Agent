# MCP integration milestone

## Implemented

- MCP stdio initialize, initialized notification and tools/list.
- Bounded JSONL framing, stderr capture, request timeouts, cancellation and late-response handling.
- Bounded client shutdown: close stdin, wait for process exit, then terminate after a finite grace period and await exit.
- McpRuntimeSupervisor serializes concurrent start/stop transitions, initializes audit storage before spawning MCP, validates the live catalog, and cleans up failed starts.
- A local exclusive-create single-instance lock prevents two supervisors from owning the same configured runtime. It is retained through unexpected MCP exit and released only after confirmed shutdown. A pre-existing lock is treated as potentially active; stale locks are never removed automatically and require manual inspection.
- DurableAuditStore serializes writes, fsyncs each JSONL record, enforces size bounds and rotation, redacts to a strict event schema, and verifies the active log and all retained rotated archives on startup.
- Per-record SHA-256 checksums detect accidental corruption; they are not keyed signatures and do not prevent a local attacker from rewriting records and checksums.
- ReadOnlyToolExecutor enforces an explicit allowlist, live inputSchema validation, policy checks, bounded timeout and a 1 MiB result limit. The supervisor keeps its executor private and exposes no tool invocation method.
- Audit storage requires an explicit directory; recommended local default is the ignored project-local `.raya-agent/audit` directory. Windows Node mode bits are best-effort and do not replace a reviewed NTFS ACL.

## Runtime boundary

The supervisor is a library component and is not connected to the Agent CLI or planner. getAgentStatus() remains toolExecutionEnabled=false and orchestrationEnabled=false. No operational tool was invoked through Raya Agent; the live MCP server was used only for initialize and tools/list schema discovery.

The audit store is connected to the supervisor-created read-only executor, but that executor remains private and cannot be invoked through the current public supervisor API. Audit storage has not undergone NTFS ACL or independent privacy/security review. No automatic restart is performed: a caller must explicitly stop/reconcile a failed runtime before starting again. A crash may leave a stale lock; this is deliberately fail-closed and requires manual inspection/removal rather than PID-only stale-lock recovery. The lock is a local coordination mechanism, not an OS security boundary, and its directory should be user-private. No automatic retry occurs after a timed-out/cancelled operation because the remote operation may have completed before its response was lost. MCP filesystem confinement Phase 1 remains unaccepted; this is not a security sandbox.

## Inspection

From apps/raya-agent run npm run inspect-mcp. It launches packages/raya-mcp/server.mjs, scopes MCP_ALLOWED_ROOTS to the Raya-Agent repository and does not enable PowerShell.

## Remaining gates

- Supervised runtime integration with CLI and explicit user lifecycle controls.
- OS-level ACL review and independent privacy/security review of audit storage.
- Authenticated/tamper-evident audit chain and multi-process writer coordination.
- Reconnect/restart policy, health monitoring and Windows lifecycle policy.
- Retry/idempotency semantics and partial-failure recovery.
- Security acceptance of production filesystem confinement in Raya MCP.

Operational execution remains disabled until these gates are resolved.
