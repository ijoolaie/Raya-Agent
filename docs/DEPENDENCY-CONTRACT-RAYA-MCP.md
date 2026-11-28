# Raya Agent dependency contract: independent Raya MCP service

Status: request for the independently maintained Raya MCP project; no Raya MCP changes are made by this repository.

## Purpose

Raya Agent is an MCP client. It must connect to the independently running Raya MCP service and must never install, spawn, restart, upgrade or stop that shared production service. ChatGPT and Raya Agent may use the same service, but must have separate client identities, credentials, MCP sessions, authorization grants and audit identities.

## Required service contract

1. **Standard transport:** MCP Streamable HTTP using a mutually supported protocol version. The current Agent compatibility gate recognizes `2025-06-18` and `2025-11-25`; the inspected Raya MCP stability baseline identifies `2025-11-25` as the server version. The existing stdio development adapter still requests `2025-06-18`; that does not establish remote HTTP compatibility. Before production HTTP integration, explicitly negotiate and test `2025-11-25` against the independently running service, and fail closed if the negotiated version is not in the tested supported set. Do not introduce a proprietary JSON envelope or custom tool-call route.
2. **Authenticated endpoint:** one documented HTTPS MCP endpoint. Authenticate every transport request. Never accept credentials in URLs, query strings, tool arguments or logs. Reject missing, invalid, expired, revoked and wrong-audience credentials before dispatching MCP methods.
3. **Distinct principals:** issue a separate revocable credential for `raya-agent` and for the ChatGPT connection. Resolve the authenticated principal server-side; never trust a client-supplied identity header or session metadata as identity.
4. **Per-principal authorization:** enforce tool grants, workspace roots, capability flags, quotas and sensitive-operation permissions on the MCP server for every invocation. A global `tools/list` catalog is acceptable only if invocation authorization is still enforced per principal. Agent-side policy is an additional gate, not a substitute.
5. **Session isolation:** use standard Streamable HTTP session handling with independent server-generated session IDs. Bind every session to its authenticated principal; reject cross-principal session reuse. Bound session count, lifetime, request concurrency and pending work. Expired/restarted sessions must fail deterministically and require a fresh initialize.
6. **Protocol discovery:** `initialize` must return `protocolVersion`, `serverInfo.name`, `serverInfo.version` and capabilities. `tools/list` must return unique tool names and valid input schemas. Document supported protocol versions and compatibility/breaking-change policy.
7. **Request limits:** bound HTTP body size, connection count, concurrent requests, response size and timeouts. Validate Origin/Host as applicable, but do not treat Origin checks as authentication.
8. **Cancellation and errors:** support MCP cancellation semantics. Return standard MCP errors for unauthorized, forbidden, expired session, unknown method/tool and invalid arguments; do not leak secrets, filesystem paths or another principal's state.
9. **Service lifecycle:** MCP owns service health, restart, session invalidation and graceful shutdown. Agent disconnect/shutdown must not stop or alter the service. Any administrative control plane is separate and unavailable to ordinary MCP clients.
10. **Operational tests:** publish reproducible tests for invalid/revoked/wrong-audience credentials, principal/session cross-use, per-tool denial, session expiry, restart, cancellation, concurrency limits, oversized bodies, Origin/Host rejection and graceful shutdown.

## Agent-side expectations

- Endpoint URL and credential reference are configuration; secret bytes are retrieved from a protected local secret store and never committed.
- The Agent will create its own MCP client/transport/session, run `initialize` and `tools/list`, then apply its compatibility gate and local policy.
- The Agent will not assume a tool is authorized because it appears in `tools/list`.
- On authentication failure, incompatible protocol/schema, expired session or service restart, the Agent fails closed and reports a bounded diagnostic. It will not silently fall back to the embedded source snapshot in production.
- A timeout or lost response is an ambiguous completion. The Agent will not automatically retry a mutating operation.

## Separate ingress dependency

For a local Raya Agent client, a verified loopback endpoint may be sufficient. For cloud-hosted ChatGPT to reach the same Windows-hosted service, a separately operated authenticated HTTPS ingress/tunnel is required; loopback binding alone is not cloud-reachable. This ingress is infrastructure independent of Raya Agent and Raya MCP. It must preserve end-to-end client identity or securely authenticate at the gateway and convey a verifiable principal to MCP; a shared tunnel token is not a substitute for per-client authorization.

## Acceptance from the Agent side

Before implementing/enabling the production HTTP adapter, the Agent needs:

- the exact MCP endpoint URL and transport/protocol versions;
- the documented credential issuance/rotation/revocation process and the authentication flow supported by the service;
- the principal and scope model for `raya-agent`;
- session TTL, concurrency and restart/error semantics;
- a non-production test endpoint or repeatable integration-test harness with separate credentials for two principals;
- the expected server name/version and a sample `initialize` plus `tools/list` response;
- a successful compatibility test using the server's observed `2025-11-25` protocol version.

No credential values should be sent through this document or chat logs. Supply them only through the agreed secret-store provisioning process.

## Ownership boundary

Raya Agent implements its own HTTP client, credential retrieval, connection lifecycle, compatibility checks, local policy, audit and tests. Raya MCP implements its service-side authentication, authorization, session isolation and MCP HTTP endpoint. The HTTPS ingress is separately operated infrastructure. This document requests a contract; it does not authorize or perform changes in those external systems.
