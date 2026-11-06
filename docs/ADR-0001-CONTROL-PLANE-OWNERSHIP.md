# ADR-0001: Raya Control Plane Ownership

- **Status:** Proposed / accepted as planning baseline
- **Date:** 2026-11-06
- **Decision owners:** Raya-Agent and Raya-MCP maintainers

## Context

Raya-Agent already contains a stdio MCP client, runtime supervisor, restricted read-only executor, durable redacted audit store and single-instance runtime lock. The supervisor's executor is private and current Agent status still reports `orchestrationEnabled=false` and `toolExecutionEnabled=false`. The repository also contains a provenance-pinned Raya-MCP source snapshot.

Raya-MCP currently supports stdio and optional bearer-authenticated Streamable HTTP. HTTP mode defaults to loopback and the ChatGPT-facing tunnel is a separate ingress. It has no shared cross-session task registry.

A shared control plane needs one authoritative state store, while both Agent workers and explicitly registered ChatGPT sessions need access.

## Decision

1. Raya-Agent owns participant identity, task state, leases, event history, authorization and the local control API.
2. Raya-MCP owns only the MCP-facing adapter and forwards authenticated, bounded control operations to the Agent API.
3. Local Agent workers use the same Agent application/service and repository; they do not create another task database.
4. The control API binds to loopback only. The existing authenticated MCP HTTP ingress is the only planned remote/client ingress.
5. A local transactional database is the initial persistence target; SQLite/WAL is proposed, with driver choice deferred to a Windows compatibility spike.
6. ChatGPT sessions must explicitly enroll and publish heartbeats/task updates. No automatic conversation discovery or external generation interruption is assumed.

## Consequences

**Positive**
- One source of truth and consistent task state across sessions/workers.
- Raya-MCP remains transport/tool adapter rather than becoming a second orchestrator.
- The Agent can evolve its task lifecycle without coupling to MCP private internals.
- Local-first operation; no external cloud database required.

**Costs and constraints**
- Two-repository implementation and coordinated compatibility/versioning.
- Local API authentication and token enrollment become security-critical.
- Stale sessions and sleep/resume require lease reconciliation.
- ChatGPT visibility is opt-in and limited to published metadata, not conversation internals.

## Alternatives considered

- **Task registry inside Raya-MCP:** rejected because MCP is a transport/capability server and should not become the orchestration authority.
- **Separate cloud service/database:** rejected for the local-first MVP; adds network, hosting and data custody requirements.
- **Filesystem/JSONL as task database:** rejected for concurrent claims, transactional updates and queryable state.
- **Direct cross-session ChatGPT introspection:** unsupported by available interfaces and must not be promised.
- **Agent-only UI with no MCP adapter:** rejected because ChatGPT sessions need a supported way to publish state into the shared registry.
