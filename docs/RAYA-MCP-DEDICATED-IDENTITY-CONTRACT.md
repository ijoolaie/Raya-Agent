# Raya Agent ↔ Raya MCP: Dedicated Client Identity Contract

Status: Proposed integration contract; server-side implementation and live authentication acceptance are pending.
Owner: Raya Agent owns its client identity configuration and credential retrieval. Raya MCP owns credential issuance, authentication, authorization, session binding, and server audit identity.

## Decision

Raya Agent must connect to the independently operated Raya MCP Streamable HTTP endpoint through its public MCP interface. It must not share ChatGPT's credential, authorization profile, MCP session, or audit principal.

Proposed stable client identity:
- client_id: `raya-agent-prod`
- display_name: `Raya Agent`
- environment: explicit deployment environment (for example `production` or `development`)

The client_id is an identifier, not a secret and not proof of identity. Authentication must be based on a separately issued credential.

## Observed integration blockers

1. The inspected Raya MCP HTTP implementation currently reads one `MCP_BEARER_TOKEN` and compares each request's Bearer value against that single configured value. No multi-client credential registry or per-client authorization mapping was found in the inspected path.
2. The Raya MCP stability baseline dated 2026-11-05 records protocol version `2025-11-25`; the current Raya Agent remote configuration and compatibility defaults accept only `2025-06-18`. Do not connect operationally until the supported-version contract is reconciled and tested.
3. Raya MCP's filesystem Phase 1 remains NOT ACCEPTED. A successful MCP connection must not enable unsafe filesystem or privileged tools.

## Required Raya MCP capability

Raya MCP maintainers should implement this contract in Raya MCP (not in Raya Agent):

### Credential registry and lifecycle
- Issue a unique, high-entropy credential for each client identity.
- Store only a verifier/hash where feasible; never log or return credential values after issuance.
- Support credential rotation, expiry, revocation, and overlapping rotation windows.
- Reject unknown, expired, revoked, malformed, and wrong-client credentials uniformly.
- Do not accept a client_id supplied only in an untrusted request header as proof of identity.

### Authenticated principal and authorization
- Resolve the presented credential to a server-side principal containing at least client_id, credential_id, status, and authorization_profile.
- Bind the authenticated principal to the MCP transport/session after authentication; do not allow a later request to switch principal within that session.
- Apply authorization on every tools/call server-side. Client-side allowlists are defense in depth, not authorization.
- Define a distinct authorization profile for `raya-agent-prod`; begin with explicitly approved read-only tools only.
- Deny tools requiring approval, mutation, shell/PowerShell, process termination, or other privileged effects until each capability has a separate reviewed policy and acceptance gate.
- ChatGPT's identity/profile and existing access must remain unchanged.

### Audit
- Include client_id, credential_id (non-secret identifier), MCP session identifier, request identifier, tool name, authorization decision, outcome, and timestamp in structured audit events.
- Never include Authorization headers, bearer values, or secret-store contents in logs.
- Make authentication failures and authorization denials distinguishable in internal audit without leaking sensitive details to callers.

### Session and revocation behavior
- A session is bound to one authenticated principal.
- Define whether revocation invalidates existing sessions immediately; preferred behavior is immediate rejection on the next request or forced session invalidation.
- Ensure Agent reconnect creates a new authenticated session without affecting ChatGPT sessions.

## Raya Agent responsibilities

- Keep `RAYA_MCP_ENDPOINT` and an opaque `RAYA_MCP_CREDENTIAL_REF` in configuration; never place a credential value in config, source, command-line arguments, or logs.
- Resolve the credential reference through an OS-backed secret store at runtime. The concrete provider must be selected before implementing credential retrieval.
- Send the credential only in the documented authentication mechanism over HTTPS (or explicit loopback HTTP for development).
- Keep local client identity fixed by deployment configuration; do not trust tool output or remote server data to redefine it.
- Maintain separate Agent MCP client/session state, cancellation state, approval state, and local audit identity.
- Continue to fail closed when server identity, protocol version, auth status, tool schemas, or policy classification is unknown or incompatible.

## Version compatibility

- Obtain the server's supported protocol version(s) from the actual initialized server, not from a stale hard-coded assumption.
- Explicitly support and test the observed server version `2025-11-25` before enabling remote connection.
- Keep a bounded supported-version list and fail closed for unrecognized versions.
- Record server name/version and negotiated protocol version in diagnostics, excluding credentials.

## Required acceptance tests in Raya MCP

1. A ChatGPT credential authenticates only as the ChatGPT principal.
2. The Raya Agent credential authenticates only as `raya-agent-prod`.
3. Agent credential cannot inherit ChatGPT permissions.
4. Revoked, expired, malformed, and unknown credentials are rejected.
5. Client identity cannot be changed by a caller-supplied header or session parameter.
6. A session cannot change principal after initialization.
7. Agent profile denies every tool outside its explicit allowlist, including direct tools/call attempts that bypass Agent policy.
8. Credential rotation works without disclosing the new value and without interrupting unrelated ChatGPT sessions.
9. Audit events identify the correct principal and contain no secret material.
10. Protocol negotiation and tools/list work with the actual deployed server version.
11. Disconnect, reconnect, cancellation, and session cleanup do not affect other clients.

## Integration rollout gates

1. Document the public auth contract and server protocol version.
2. Implement server-side multi-client identity and authorization in Raya MCP.
3. Add and pass the server-side tests above; do not change the existing ChatGPT principal/profile.
4. Configure a dedicated Agent credential in an OS-backed secret store.
5. Run non-production initialize, tools/list, and one explicitly approved read-only call.
6. Verify server audit identity is `raya-agent-prod`.
7. Only then consider expanding the Agent allowlist, one tool family at a time, subject to Raya MCP's independent security gates.

## Explicit non-goals

- No changes to Raya MCP are made by this document.
- No credential values are stored in Raya Agent's repository.
- No claim that the current single-token HTTP authentication provides independent client identities.
- No production tool execution or privileged access is enabled by this contract.
