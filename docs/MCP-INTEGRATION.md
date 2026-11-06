# MCP integration milestone

## Implemented

- MCP stdio initialize, initialized notification and tools/list.
- Bounded JSONL framing, stderr capture and request timeouts.
- Transport-level tools/call with AbortSignal cancellation and late-response handling.
- ReadOnlyToolExecutor with an explicit tool allowlist, live inputSchema validation, policy checks, bounded timeout and 1 MiB result limit.
- Required injected audit sink. Events record tool, risk, argument key names, timestamp, duration and outcome, but not argument values or result contents.
- Tests cover tool invocation, cancellation, transport recovery, allowlist enforcement, schema validation and audit events.

## Runtime boundary

The executor and tools/call transport are testable library components only. They are not connected to the Agent CLI or planner. getAgentStatus() remains toolExecutionEnabled=false and orchestrationEnabled=false. No operational tool was invoked through Raya Agent; the live MCP server was used only for initialize and tools/list schema discovery.

The audit sink is injected and is not durable. No automatic retry occurs after timeout or cancellation because the remote operation may have completed before its response was lost. MCP filesystem confinement Phase 1 remains unaccepted; this executor is not a security sandbox.

## Inspection

From apps/raya-agent run npm run inspect-mcp. It launches packages/raya-mcp/server.mjs, scopes MCP_ALLOWED_ROOTS to the Raya-Agent repository and does not enable PowerShell.

## Remaining gates

- Graphical approval UX and OS identity attestation.
- Durable audit storage, rotation, integrity and redaction review.
- Retry/idempotency semantics and partial-failure recovery.
- Reconnect/restart and Windows lifecycle policy.
- Security acceptance of production filesystem confinement in Raya MCP.

Operational execution remains disabled until these gates are resolved.
