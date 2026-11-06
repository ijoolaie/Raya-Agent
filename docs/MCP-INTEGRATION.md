# MCP integration milestone

## Current implementation (development adapter)

- MCP stdio initialize, initialized notification and tools/list.
- Bounded JSONL framing, stderr capture, request timeouts, cancellation and late-response handling.
- Bounded client shutdown: close stdin, wait for process exit, then terminate after a finite grace period and await exit.
- McpRuntimeSupervisor serializes concurrent start/stop transitions, initializes audit storage before spawning MCP, validates the live catalog, and cleans up failed starts.
- A local exclusive-create single-instance lock prevents two supervisors from owning the same configured runtime. It is retained through unexpected MCP exit and released only after confirmed shutdown. A pre-existing lock is treated as potentially active; stale locks are never removed automatically.
- DurableAuditStore serializes writes, fsyncs each JSONL record, enforces size bounds and rotation, redacts to a strict event schema, and verifies the active log and all retained rotated archives on startup.
- Per-record SHA-256 checksums detect accidental corruption; they are not keyed signatures and do not prevent a local attacker from rewriting records and checksums.
- ReadOnlyToolExecutor enforces an explicit allowlist, live inputSchema validation, policy checks, bounded timeout and a 1 MiB result limit. The supervisor keeps its executor private and exposes no tool invocation method.
- CLI commands: `start`, `stop`, `status`, and `inspect`. The current `start` path supervises a child MCP process and is retained only as a development/compatibility adapter during migration.
- Audit storage requires an explicit directory; the CLI default is the ignored project-local `.raya-agent/audit` directory. Windows Node mode bits are best-effort and do not replace a reviewed NTFS ACL.

## Accepted target architecture

Production Raya Agent will connect as an independent MCP client to the independently running Raya MCP service over authenticated Streamable HTTP. ChatGPT and Raya Agent will use the same service but distinct credentials, identities, MCP sessions, authorization profiles and audit identities.

Raya Agent must not manage the shared MCP service process. The MCP service owns its startup, shutdown, restart, health and tool execution lifecycle. Agent owns its own connection lifecycle, bounded reconnect behavior and cancellation. Agent shutdown must not stop the shared MCP service.

The architectural decision and migration requirements are recorded in [ADR 0002](adr/0002-independent-raya-mcp-service.md).

## Current CLI behavior and limitations

- `npm start` currently starts the development stdio-supervised child. This is not the intended production topology.
- `npm run status` inspects the local development lock file without starting MCP. A present lock is reported as owner-unverified; it is not proof that a process is alive.
- `npm run stop` is intentionally non-destructive. It does not signal an unverified PID or remove a lock.
- `npm run inspect` connects to the local development MCP child, lists its advertised tools, then closes the child. It does not invoke tools.

These commands must be revised when the remote-service client is introduced so that production `start/stop` never control the shared MCP service. The old child supervisor can remain behind an explicit development-only command until removal.

## Runtime and execution boundary

The CLI does not expose any tool invocation or orchestration route. Both `toolExecutionEnabled` and `orchestrationEnabled` remain false. No operational tool was invoked through Raya Agent; the MCP child is used only for initialize and tools/list during startup/inspection.

The audit store is connected to the supervisor-created read-only executor, but that executor remains private and cannot be invoked through the current public supervisor API. Audit storage has not undergone NTFS ACL or independent privacy/security review. No automatic restart is performed. MCP filesystem confinement Phase 1 remains unaccepted; this is not a security sandbox.

## Independent MCP HTTP service: current gap

The imported MCP snapshot has an HTTP mode, but it is not accepted as production-ready:
- one configured bearer token is shared by all HTTP clients;
- one StreamableHTTPServerTransport is created with session ID generation disabled, rather than explicit per-client session isolation;
- it defaults to loopback binding, so cloud ChatGPT requires a separately secured ingress/tunnel;
- origin checks are not authentication or authorization;
- tool/workspace grants are not yet scoped by client identity.

Do not connect ChatGPT or production Raya Agent to this endpoint until the independent Raya MCP repository implements distinct client identities, scoped/revocable credentials, server-side authorization, per-client sessions, request/body limits, ingress controls, health/shutdown semantics and security tests.

## Local control channel

See `docs/LOCAL-CONTROL-CHANNEL.md`. The protocol helper is only a bounded authentication primitive. It does not create a named pipe, deliver a secret to another process, verify Windows pipe ACLs, or enable the `stop` command. Cross-process control remains disabled. The test suite invocation timed out in the current tool session, so these tests are not yet reported as passing.

The local control channel is not a mechanism for stopping the shared MCP service. Any future MCP service administration endpoint must be separately authenticated, authorized and restricted to service administrators.

## Remaining gates

1. Independent Raya MCP service auth, client identities, per-client authorization and session isolation.
2. Authenticated Streamable HTTP client in Raya Agent with secret-store integration.
3. Compatibility checks and integration tests against the independently running service.
4. Reconnect, session expiry, restart, cancellation and ambiguous-completion semantics.
5. OS-level ACL review and independent privacy/security review of Agent audit storage.
6. Authenticated/tamper-evident audit chain and multi-process writer coordination.
7. Security acceptance of production filesystem confinement in Raya MCP.

Operational tool execution and orchestration remain disabled until these gates are resolved.
