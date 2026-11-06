# Raya Agent architecture

## Product boundary

Raya Agent and Raya MCP are independent products with separate repositories, runtimes, release decisions and security responsibilities.

### Raya Agent

Owns task understanding, planning, decomposition, context selection, tool selection/orchestration, user interaction, per-client approval policy, cancellation coordination, recovery and Agent UX.

### Raya MCP

Owns the shared MCP service, transport/protocol, tool catalog and schemas, local capability adapters, server-side authorization, bounded execution, per-client MCP sessions, service lifecycle and diagnostics.

## Target production topology

The production target is one independently operated Raya MCP service on the user's Windows host. ChatGPT and Raya Agent connect to that same service through authenticated MCP Streamable HTTP, using distinct client identities, credentials, sessions, audit identities and authorization policies.

Sharing the service does not mean sharing a connection, session, token, approval or privilege. Each client is isolated. The MCP service is the final enforcement point for local workspace roots, tool availability, quotas and server-side capability policy. Raya Agent applies an additional local policy and approval gate; it cannot grant capabilities the service has denied.

Raya Agent must not spawn, install, upgrade or stop the production MCP service during normal operation. MCP owns its independent Windows service/host lifecycle. Agent owns only its own client connection, reconnect behavior, request cancellation and orchestration lifecycle.

See [ADR 0002](adr/0002-independent-raya-mcp-service.md) for the accepted target decision, authentication model, session/lifecycle contract, security requirements and migration gates.

## Integration contract

- Agent communicates with MCP only through its public, versioned MCP interface. No private server imports.
- MCP must not depend on Agent.
- Production transport target: authenticated Streamable HTTP to the independently running service.
- Stdio remains a development/test adapter and explicit migration fallback, not the production default.
- The pinned source snapshot under `packages/raya-mcp/` is temporary development/contract-test material. Remove it in a separate reviewed change only after remote-service integration and rollback criteria are met.
- Agent validates initialize metadata and the live tools/list schemas on every connection. Unknown tools and incompatible schemas fail closed.
- MCP upgrades independently within a declared compatibility range. Breaking catalog/schema changes require staged rollout and compatibility review.

## Authentication, authorization and session isolation

- Distinct revocable credentials for ChatGPT and Raya Agent; never share a static bearer token between clients.
- Prefer the supported MCP HTTP authorization/OAuth model. Any gateway/token fallback must be reviewed, scoped, rotatable and revocable.
- Protect secrets with supported credential stores; never put them in source control, URLs, command lines, logs, tool arguments or audit records.
- TLS is mandatory across host boundaries. A tunnel is an ingress boundary, not an authorization system.
- Each client receives a separate MCP session and request/cancellation state.
- Server-side policy enforces client identity, workspace roots, tool grants, capability flags and quotas.
- Agent-side approval is not a substitute for server-side authorization. High-risk operations require both an eligible server grant and explicit client-side approval.
- PowerShell remains disabled by default and separately authorized.

## Execution and approval policy

The current Agent milestone remains deliberately non-autonomous: connection, status and catalog compatibility only. Before enabling tools, implement explicit tool allowlists, risk classification, approval prompts, deny paths, cancellation, bounded timeouts, partial-failure handling, reconnect behavior and audit events. Destructive, privileged, external-facing or irreversible actions require explicit user approval and server-side authorization.

## Security constraints

- Raya MCP filesystem confinement Phase 1 is NOT ACCEPTED.
- Existing path-based file handlers are not considered race-free.
- Native broker code is research-only; no service installation, ACL/owner migration or privileged setup during normal development.
- The current snapshot HTTP mode is not production-ready: it has one shared bearer token, one transport with session ID generation disabled, and no per-client authorization profile. Do not expose it to ChatGPT or production Agent until the independent MCP project addresses these gaps.
- PowerShell capability is host-privileged and not sandboxed; it must not be exposed by Agent without a separate policy and approval gate.
- Credentials, tunnel profiles, local user data and machine-specific configuration are excluded from source control.

## Migration milestones

1. Bootstrap and preserve the current stdio adapter for deterministic tests.
2. Specify and validate independent MCP service authentication, per-client authorization, session isolation and ingress.
3. Implement Agent's configurable Streamable HTTP client and compatibility checks.
4. Add integration tests against a separately running Raya MCP service: client isolation, auth failures, session expiry, service restart, cancellation, schema drift and outage recovery.
5. Verify ChatGPT and Agent connect independently to the same service with distinct credentials and policies.
6. Run a staged dual-mode period; stdio remains explicit development fallback only.
7. Remove the embedded source snapshot and child-process production supervisor in a separate reviewed PR.
8. Enable tool execution/orchestration only after policy, approval, audit, cancellation and MCP filesystem security gates are accepted.

Mobile and background operation follow only after Windows lifecycle, consent and security boundaries are validated.
