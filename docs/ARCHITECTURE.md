# Raya Agent architecture

## Product boundary

Raya Agent and Raya MCP are separate products with separate responsibilities and release decisions.

### Raya Agent

Owns task understanding, planning, decomposition, context selection, tool selection/orchestration, user interaction, approval policy, cancellation coordination, recovery and Agent UX.

### Raya MCP

Owns MCP transport/protocol, tool catalog and schemas, local capability adapters, bounded execution, MCP session/search lifecycle and MCP diagnostics.

## Integration contract

Agent communicates with MCP through its public, versioned MCP interface. Agent must not import MCP private server modules as a shortcut. MCP must not depend on Agent. The imported source under packages/raya-mcp/ is a pinned source snapshot for development and provenance; it is not permission to couple Agent runtime to MCP internals.

## Execution and approval policy

The first Agent milestone is deliberately non-autonomous: status and configuration validation only. Before enabling tools, implement explicit tool allowlists, risk classification, approval prompts, deny paths, cancellation, bounded timeouts, partial-failure handling, reconnect behavior and audit events. Destructive, privileged, external-facing or irreversible actions must require explicit user approval.

## Security constraints

- MCP filesystem confinement Phase 1 is NOT ACCEPTED.
- Existing path-based file handlers are not considered race-free.
- Native broker code is research-only; no service installation, ACL/owner migration or privileged setup during normal development.
- PowerShell capability is host-privileged and not sandboxed; it must not be exposed by Agent without a separate policy and approval gate.
- Credentials, tunnel profiles, local user data and machine-specific configuration are excluded from source control.

## Milestones

1. Bootstrap: separate repository layout, provenance, safe Agent status entrypoint and baseline tests.
2. MCP client: connect to a configured MCP endpoint using the public protocol; no tool invocation until policy/approval is in place.
3. Policy and orchestration: allowlists, approvals, cancellation, timeout and audit behavior with tests.
4. Windows user experience: foreground lifecycle, explicit start/stop, restart recovery and diagnostics.
5. Background operation and mobile: only after Windows lifecycle, consent and security boundaries are validated.
