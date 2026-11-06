# ADR 0002: Connect Raya Agent to the independent Raya MCP service

- Status: Accepted as the target architecture; implementation pending security and compatibility gates
- Date: 2026-11-06
- Decision owners: Raya project

## Context

Raya Agent currently launches a pinned copy of Raya MCP through a child-process stdio transport. This was useful for bootstrapping and deterministic development, but it should not become the production topology.

The product direction is one independently operated Raya MCP service shared by multiple authorized clients, including ChatGPT and Raya Agent. The service owns local capabilities and tool execution; clients own their own sessions, credentials, policy and user interaction.

## Decision

The production topology is:

- One independently installed and supervised Raya MCP service on the user's Windows machine.
- ChatGPT and Raya Agent connect to that service over the public MCP Streamable HTTP transport.
- Each client has its own authenticated identity/credential, MCP session, audit identity, and authorization policy. Sharing the service does not mean sharing a bearer token or MCP session.
- Raya Agent does not spawn, install, upgrade, or stop the production MCP service. MCP service lifecycle is managed independently by its own Windows service/host supervisor.
- Raya Agent may retain a stdio adapter for unit tests, local development, and isolated compatibility checks. It is not the production default.
- The pinned `packages/raya-mcp/` source snapshot remains temporary migration/test material. Once remote integration is validated and provenance/tests no longer need it, remove it in a separate reviewed change; do not silently keep it as a second production copy.

## Target topology

```text
ChatGPT ── authenticated MCP/Streamable HTTP ─┐
                                              ├── Raya MCP service ── local tools/workspaces
Raya Agent ─ authenticated MCP/Streamable HTTP┘
       │
       ├── task planning, memory, orchestration
       ├── per-user approval and risk policy
       └── client-side audit / correlation
```

The service may bind to loopback for local clients and expose a separately secured HTTPS ingress/tunnel for ChatGPT. Do not assume that a loopback endpoint is reachable from ChatGPT's cloud. The ingress/tunnel is a distinct trust boundary and must not expose an unauthenticated local port.

## Authentication

1. Use the MCP HTTP authorization model appropriate to the deployment (OAuth 2.1 authorization/resource-server flow where supported); otherwise use a reviewed gateway that issues independently revocable, high-entropy client credentials.
2. Never reuse one static bearer token between ChatGPT and Raya Agent. Issue separate credentials with explicit client identity, audience, expiry/rotation and revocation.
3. Keep credentials out of source control, command lines, URLs, logs, MCP tool arguments and audit records. Store local Agent credentials using Windows Credential Manager or DPAPI-backed storage; ChatGPT's credential must be configured through its supported secure connection settings.
4. Require TLS for any traffic crossing the host boundary. Loopback-only local connections may use HTTP only when binding and access are verified; do not treat a tunnel as trusted merely because it is encrypted.
5. Constant-time token comparison is necessary but not sufficient. Add rate limits, bounded request bodies, origin/host validation, connection limits, and safe error handling.
6. Authentication identifies a client; it does not grant every tool.

## Authorization and capability isolation

- The MCP service is the final enforcement point for workspace roots, enabled capabilities, tool-specific policy and server-side quotas.
- Give each client a separate principal and policy profile. Start with least privilege.
- Raya Agent's local policy remains an additional gate, not a replacement for server-side authorization.
- ChatGPT and Agent must not inherit each other's grants or pending approvals.
- High-risk, destructive, privileged and irreversible actions require explicit approval at the appropriate client boundary and must be denied server-side when the principal lacks the capability.
- PowerShell remains disabled by default and must be separately authorized for a principal.
- Do not expose the service's full host capability set to every client merely because the MCP catalog advertises those tools.

## Session and lifecycle model

- Each client gets its own MCP session and request correlation space. Do not share session IDs, transports, pending requests, cancellation state, or mutable server session state across clients.
- The service owns MCP initialization, session creation/expiry, health, restart, graceful shutdown and tool execution.
- Agent owns only its client connection, reconnect/backoff policy, cancellation of its requests, and local orchestration lifecycle.
- A service restart invalidates affected sessions. Clients reconnect and reinitialize; they do not assume a timed-out tool did not execute.
- Do not let Agent stop or restart the shared MCP service as part of ordinary Agent shutdown. Service maintenance is a separately authorized administrative operation.
- Health checks must not execute tools or leak workspace information.

## Compatibility and upgrades

- Publish and pin a supported MCP protocol version range and a versioned capability/tool catalog contract.
- Agent performs initialize and tools/list on connect, validates schemas, and checks a compatibility policy before enabling any invocation.
- Detect removed/renamed tools, schema changes, server version changes and capability downgrades. Fail closed for unknown tools or incompatible schemas.
- MCP can be upgraded independently. Agent source changes are not required for compatible server releases; breaking changes require a staged rollout and explicit compatibility update.
- Maintain contract tests against the actual independently running service, not only the pinned source snapshot.

## Migration plan

1. Keep the current stdio path working as a development/test adapter. Do not merge it as the production topology.
2. Specify and validate the service's HTTP transport, per-client identity, session isolation, server-side policy and deployment ingress.
3. Implement a configurable Streamable HTTP client in Raya Agent; do not embed credentials in config files committed to the repository.
4. Add integration tests using a separately launched Raya MCP service: auth failures, client isolation, session expiry, server restart, cancellation, schema drift and service unavailability.
5. Verify ChatGPT and Agent can connect independently to the same service with distinct credentials and policies.
6. Run a staged dual-mode period. Keep stdio fallback explicit and disabled by default in production.
7. Remove the embedded MCP source snapshot and child-process supervisor from the production Agent distribution in a separate reviewed PR after parity and rollback criteria are met.

## Current implementation caveats

The imported MCP snapshot's current HTTP mode is not yet accepted as production-ready:
- it uses one configured bearer token rather than distinct client identities;
- it creates one StreamableHTTPServerTransport with session ID generation disabled;
- it defaults to loopback binding, so a separately secured ingress is required for cloud clients;
- origin allowlisting is not authentication and does not replace authorization;
- the server's current capability and workspace-root policy is not yet per-client.

Do not point ChatGPT or production Agent at this HTTP mode until these issues are addressed and tested in the independent Raya MCP repository.

## Consequences

Positive:
- one source of truth and one running MCP service;
- independent MCP upgrades and lifecycle;
- no Agent/MCP source drift;
- separate client identities and policies;
- ChatGPT and Agent can share the same tool service without sharing sessions or approvals.

Trade-offs:
- the service becomes a critical shared dependency;
- authentication, ingress, session isolation and authorization must be robust;
- service downtime affects both clients;
- version compatibility and staged rollout become operational requirements.
