# Raya Shared Control Plane Roadmap

**Status:** Planning baseline, 2026-11-06. Phases are gated by evidence, not calendar estimates.  
**Current phase:** Phase 0 — architecture and contract definition.  
**Next phase:** Phase 1 — local registry vertical slice.

## Product outcome

One local control center that shows explicitly registered ChatGPT sessions and Raya workers, their owned tasks, progress, health, blockers and cooperative control requests. It must not claim visibility into unregistered ChatGPT conversations or private model internals.

## Phase gates

| Phase | Deliverable | Exit gate |
|---|---|---|
| 0. Architecture | Architecture, threat boundaries, data model, API/MCP contract, ADR | Owner/boundaries/limitations reviewed; no conflicting source of truth |
| 1. Durable registry | SQLite-backed task/participant/event repository, state machine, migrations | Restart persistence; concurrent claim test; transition tests |
| 2. Local control API | Loopback-only authenticated API, capability scopes, idempotency | Unauthorized/forbidden tests; API not reachable off-host |
| 3. Raya-MCP adapter | MCP registration, heartbeat, task CRUD/list/get/events and cancel-request tools | ChatGPT can register and report progress; scopes and redaction pass |
| 4. Agent worker integration | Agent runtime registers, claims, reports, renews leases, observes cancel | One real read-only worker completes a task; no hidden/unsafe auto-run |
| 5. Operator console | CLI first, dashboard only if justified; live status and controls | Accurate state/owner/heartbeat; cancellation semantics honest |
| 6. Reliability | Restart recovery, stale lease reconciliation, backup/restore, concurrency and fault injection | No duplicate claim; ambiguous work is reconciled, not retried |
| 7. Controlled actions | Approval-gated pause/cancel and selected task execution classes | Independent security review and explicit user approval |
| 8. Multi-machine (optional) | Remote agents, authenticated transport, device enrollment | Threat model and network/auth review; not required for local MVP |

## Phase 0 — completed by this planning change

- [x] Inspected Raya-Agent main branch and recent implementation commits.
- [x] Confirmed a durable audit store, runtime supervisor, read-only executor and single-instance lock exist as library components.
- [x] Confirmed the supervisor keeps its executor private; CLI/planner status still reports orchestration and tool execution disabled.
- [x] Confirmed the current Agent launches the bundled Raya-MCP source snapshot over stdio for inspection/runtime.
- [x] Inspected Raya-MCP: optional Streamable HTTP endpoint exists, bearer-authenticated, localhost-bound by default; it does not yet expose a shared task registry.
- [x] Defined Agent as control-plane authority and MCP as adapter.
- [x] Documented that ChatGPT sessions must opt in; there is no supported automatic cross-chat introspection or external generation cancellation.
- [ ] Implement and test local task registry.

## Phase 1 — durable registry vertical slice

1. Add a repository abstraction and SQLite implementation with WAL, foreign keys and explicit schema migrations.
2. Add tables for participants, scoped credentials/verifiers, tasks, leases and append-only task events.
3. Implement state transitions and atomic claim/lease operations.
4. Add bounded pagination, event cursors and idempotency keys.
5. Add tests for duplicate requests, concurrent claims, restart persistence, malformed state transitions and lease expiry.
6. Keep all control-plane code local to Raya-Agent; do not yet modify MCP tools or enable autonomous work.

**Exit:** repository tests pass on supported Windows Node runtime; data directory ACL and backup behavior are documented.

## Phase 2 — authenticated local API

1. Expose `/control/v1` on loopback only.
2. Enroll participants using one-time bootstrap; issue scoped opaque credentials and persist only hashes/verifiers.
3. Enforce owner/team/operator scopes, request limits, schema validation, idempotency and audit.
4. Add health/status endpoints that do not disclose task payloads.
5. Verify non-loopback bind is rejected and credentials are redacted.

**Exit:** security tests prove unauthorized requests cannot enumerate tasks or mutate state.

## Phase 3 — MCP adapter

1. Add a narrow adapter in Raya-MCP that calls the Agent loopback API.
2. Add participant registration and heartbeat tools, followed by task create/list/get/update/events.
3. Add cancellation request/acknowledgement; do not offer force-stop through the adapter.
4. Keep MCP HTTP ingress bearer-protected and externally tunneled only through the existing trusted tunnel.
5. Verify ChatGPT can create a task in one session and another explicitly authorized session can see it.

**Exit:** two separate ChatGPT sessions successfully publish distinct heartbeats and share only a deliberately shared task. No claim of automatic session discovery.

## Phase 4 — Agent integration

1. Connect Agent lifecycle to the registry.
2. Represent Agent and MCP runtime as workers with stable local IDs and changing process instance IDs.
3. Add task polling/claim with leases, heartbeat and cooperative cancellation.
4. Start with read-only tasks only; retain the current tool allowlist and approval policy.
5. Keep execution disabled by default until explicit operator enablement.

**Exit:** one controlled read-only task completes and all lifecycle events are visible after restart.

## Phase 5 — operator console

Start with a CLI command set: `tasks list`, `tasks get <id>`, `tasks events <id>`, `tasks cancel <id>`, `workers list`. A web dashboard is deferred until CLI/API behavior is stable.

**Exit:** operator can distinguish active, blocked, stale, cancellation-requested, failed and completed tasks without reading raw logs.

## Phase 6 — reliability and security acceptance

- Multi-process concurrency and crash-recovery tests.
- Database backup/restore and corruption handling.
- Clock-skew, missed heartbeat and stale lease tests.
- Capability rotation/revocation and authorization matrix.
- Redaction/privacy review and Windows ACL verification.
- No automatic replay of ambiguous tasks.
- Reconfirm Raya-MCP filesystem confinement status independently; it remains a separate security gate.

## Definition of done for the MVP

- One local registry is authoritative.
- At least two ChatGPT sessions can explicitly register and share selected tasks.
- Raya-Agent can register as a worker and report lifecycle events.
- User can see task owner, state, last heartbeat, progress, blocker and event history.
- User can request cooperative cancellation and see whether it was acknowledged.
- No raw conversation, hidden reasoning, credentials or arbitrary tool payloads are collected.
- Everything is local-first; no cloud database or external SaaS dependency is required.
