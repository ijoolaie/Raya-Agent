# Raya Agent architecture

## Product boundary

Raya Agent and Raya MCP are separate products with separate responsibilities and release decisions.

### Raya Agent

Owns task understanding, planning, decomposition, context selection, tool selection/orchestration, user interaction, approval policy, cancellation coordination, recovery, Agent UX and (per the proposed shared control plane) authoritative participant/task state.

### Raya MCP

Owns MCP transport/protocol, tool catalog and schemas, local capability adapters, bounded execution, MCP session/search lifecycle and MCP diagnostics. Under ADR-0001, Raya-MCP will also provide a narrow MCP adapter to the Agent-owned control API; it will not own task state or orchestration.

## Integration contract

Agent communicates with MCP through its public, versioned MCP interface. Agent must not import MCP private server modules as a shortcut. MCP must not depend on Agent internals. The imported source under packages/raya-mcp/ is a pinned source snapshot for development and provenance; it is not permission to couple Agent runtime to MCP internals.

The current Agent runtime launches the bundled snapshot as a child process over stdio. The proposed shared control-plane path is separate: Raya-Agent owns a loopback-only control API and task store; the ChatGPT-facing Raya-MCP instance forwards explicitly authorized control operations to that API. Do not expose the Agent API or database directly through a tunnel.

## Shared control-plane boundary

- Raya-Agent is the sole authority for participant identity, task state, leases, authorization and event history.
- Raya-MCP is a transport adapter only; it must not maintain a second task registry.
- ChatGPT sessions are visible only after explicit enrollment and publication of heartbeat/task metadata.
- No automatic cross-chat introspection, hidden-reasoning access or external interruption of ChatGPT generation is supported.
- Cancellation is a cooperative request; the task is cancelled only after owner acknowledgement or verified worker shutdown.
- The first MVP is local-first with a transactional local store; SQLite/WAL is the proposed target.

See [control-plane architecture](CONTROL-PLANE-ARCHITECTURE.md), [roadmap](CONTROL-PLANE-ROADMAP.md), [data model](CONTROL-PLANE-DATA-MODEL.md) and [ADR-0001](ADR-0001-CONTROL-PLANE-OWNERSHIP.md).

## Execution and approval policy

The repository contains a bounded read-only executor, live-schema argument validation, approval policy and terminal approval prompt. The executor is currently held privately by the runtime supervisor and is not connected to the Agent CLI or planner. Status continues to report tool execution and orchestration disabled. Do not interpret the presence of a transport `tools/call` method or executor library as an enabled Agent execution path.

Before operational execution is enabled, implement explicit tool allowlists, risk classification, approval prompts, deny paths, cancellation, bounded timeouts, partial-failure handling, reconnect behavior and audit events. Destructive, privileged, external-facing or irreversible actions must require explicit user approval.

## Security constraints

- MCP filesystem confinement Phase 1 is NOT ACCEPTED.
- Existing path-based file handlers are not considered race-free.
- Native broker code is research-only; no service installation, ACL/owner migration or privileged setup during normal development.
- PowerShell capability is host-privileged and not sandboxed; it must not be exposed by Agent without a separate policy and approval gate.
- Credentials, tunnel profiles, local user data and machine-specific configuration are excluded from source control.
- Control-plane credentials must be scoped, revocable and stored as verifiers; API must bind to loopback only.
- Never persist full prompts, transcripts, hidden reasoning, raw tool arguments or secrets in the task registry.

## Milestones

1. Bootstrap and provenance.
2. MCP transport, live tool/schema discovery and bounded runtime supervision.
3. Policy, approval, read-only executor and durable redacted audit components (library-level; not yet connected to CLI/planner).
4. Shared control-plane registry and state machine.
5. Authenticated loopback API and Raya-MCP adapter.
6. Agent worker integration, operator CLI and reliability/security acceptance.
7. Background operation and mobile only after Windows lifecycle, consent and security boundaries are validated.
