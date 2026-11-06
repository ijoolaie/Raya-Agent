# Raya Shared Control Plane Architecture

**Status:** Proposed architecture; implementation has not started.  
**Owner:** Raya-Agent (control-plane authority), with a Raya-MCP adapter.  
**Scope:** Coordinate explicitly registered work across Raya-Agent workers and ChatGPT sessions that opt in through connected MCP tools.

## 1. Problem and non-goals

Today, separate ChatGPT conversations and local workers do not share a reliable, live task inventory. GitHub or filesystem changes can sometimes reveal outcomes, but they do not reveal ownership, intent, progress, blockers, or whether a task is still active.

The control plane will provide a shared, durable task ledger and narrow control channel. It will **not** introspect ChatGPT's private conversation state, hidden reasoning, internal tool execution, or generation lifecycle. A ChatGPT session is visible only after it explicitly registers and publishes updates. External cancellation is a request to the registered worker, not a promise that ChatGPT can be interrupted.

## 2. Architecture decision

Raya-Agent owns the control plane and its authoritative task state. Raya-MCP exposes a small, authenticated MCP adapter for clients such as ChatGPT. Agent workers use the same control-plane application/service directly; they must not create parallel task stores.

- **Raya-Agent:** task registry, state machine, leases, worker heartbeats, cancellation requests, authorization, event log, local control API and operator-facing status.
- **Raya-MCP:** MCP tools that proxy the narrow control-plane API. It does not own task state, schedule work, or become an orchestration authority.
- **ChatGPT sessions:** opt-in participants. Each session registers a session/worker identity, creates or claims tasks, and reports progress through MCP. They cannot see conversation content from other sessions.
- **Local workers:** register as workers, claim tasks, heartbeat, append progress, and cooperatively observe cancellation requests.
- **Persistence:** transactional local store (SQLite with WAL is the initial target); repository interface keeps the storage implementation replaceable.
- **UI:** later operator dashboard/CLI reads the same API. It is not a separate source of truth.

## 3. Component view

```text
 ChatGPT Session A ─┐
 ChatGPT Session B ─┼─ MCP tools ─ Raya-MCP adapter ─┐
 Other MCP clients ─┘                               │ authenticated loopback API
                                                    ▼
 Local Worker 1 ────────────────┐          Raya-Agent Control Plane
 Local Worker 2 ────────────────┼────────►  API + policy + task state machine
 Agent orchestrator ────────────┘                  │
                                                   ▼
                                      SQLite/WAL + append-only events
                                                   │
                                                   ▼
                                      CLI / future dashboard / reports
```

The existing ChatGPT-facing MCP HTTP endpoint remains the external ingress. The new Agent control API must bind to loopback only. Do not expose the Agent API or database directly through a tunnel.

## 4. Identity and visibility

A **participant** is a registered ChatGPT session, local worker, or operator client. Use a random opaque participant ID and a human-readable label such as `chatgpt-session-2026-11-06-a`; never assume ChatGPT exposes a stable conversation ID.

Each participant receives a scoped capability token. Store only a verifier/hash, never the raw token. Permissions are least-privilege:
- session: create tasks, update tasks it owns, heartbeat, list only tasks visible to its configured scope;
- worker: claim eligible tasks, heartbeat, append events, report completion/failure, observe cancellation;
- operator: list/get all tasks and request pause/cancel; destructive actions still require explicit confirmation;
- administrator: manage participants, revoke credentials and change policy.

A session may share a task with another participant by explicitly assigning a team/project scope. Default visibility is private to owner and operator.

## 5. Task lifecycle

Canonical states: `queued`, `claimed`, `running`, `waiting_approval`, `blocked`, `cancellation_requested`, `succeeded`, `failed`, `cancelled`, `expired`.

- Every state transition is validated by the Agent state machine and recorded as an event.
- A task has one active lease owner at a time. Lease acquisition/renewal is atomic.
- Heartbeats update participant health and lease expiry; they do not imply task progress.
- A missed heartbeat marks the participant/lease suspect, then expired after a bounded grace period. Do not automatically rerun a non-idempotent task.
- Cancellation is cooperative: record a request, notify/publish it to the owner, and wait for acknowledgement or lease expiry. Never report `cancelled` merely because a request was sent.
- Pause is a capability of workers that implement safe checkpoints. For unsupported workers, expose `pause_unsupported` rather than pretending to pause.
- A task may have child tasks, but dependencies and fan-out are deferred until the basic lifecycle is proven.

## 6. MCP adapter contract

Initial MCP tools (names are provisional; version the contract before implementation):

| Tool | Purpose | Default permission |
|---|---|---|
| `control_register_participant` | Register session/worker and obtain scoped identity | operator bootstrap or one-time enrollment |
| `control_heartbeat` | Publish liveness and capability summary | participant |
| `control_task_create` | Create task with title, goal, scope and optional deadline | participant |
| `control_task_claim` | Atomically claim a queued task | worker |
| `control_task_update` | Publish progress, status and blocker | task owner |
| `control_task_list` | List tasks visible to caller with filters | participant/operator |
| `control_task_get` | Read task metadata and redacted event history | authorized participant |
| `control_task_cancel_request` | Request cooperative cancellation | owner/operator |
| `control_task_cancel_ack` | Acknowledge cancellation and final state | task owner |
| `control_task_events` | Read cursor-paginated events | authorized participant |

Never expose arbitrary filesystem, shell, process-kill, token-read, database-query, or unrestricted administrative tools through this adapter.

## 7. API and event rules

- API prefix: `/control/v1`; bind to `127.0.0.1` only.
- Authenticate every request with a scoped bearer capability; compare secrets safely and redact headers from logs.
- Require request IDs and idempotency keys for task creation, claim and state-changing operations.
- Use optimistic version checks for updates and atomic transactions for claims/leases.
- Event cursor is monotonic and opaque to clients; paginate rather than returning unbounded histories.
- Enforce request/response size limits, rate limits, schema validation and bounded timeouts.
- Keep task descriptions and event text bounded; redact credentials and sensitive values before persistence.
- Do not store full prompts, conversation transcripts, tool arguments, or file contents. Store only operator-approved summaries and metadata.

## 8. Safety and failure semantics

- Fail closed when authentication, authorization, state validation or persistence fails.
- Separate task cancellation from process termination. A worker may terminate only its own managed child process under its own existing policy.
- No automatic retry after timeout, disconnect or ambiguous completion. First reconcile whether the side effect happened.
- A heartbeat timeout is not proof a worker is dead; use lease expiry and explicit reconciliation.
- Audit actor, action, task ID, timestamp, result, reason code and correlation ID. Do not log secrets or raw payloads.
- Use per-user private ACLs on the data directory. SQLite/WAL files and backups inherit the same protection.
- Existing MCP filesystem confinement Phase 1 remains NOT ACCEPTED. Control-plane access does not certify the underlying MCP filesystem or shell capabilities.

## 9. Explicit platform limitation

The system can coordinate **registered** ChatGPT sessions and workers. It cannot enumerate all ChatGPT tabs, obtain their private conversation IDs, inspect their messages automatically, inspect hidden reasoning, or interrupt model generation. For useful visibility, every participating session must register and send lifecycle updates. A disconnected session may leave a task stale until its lease expires.

## 10. Acceptance criteria

1. Two independent participants can register and see only authorized shared tasks.
2. Concurrent claims produce exactly one lease owner.
3. Progress, heartbeat and state changes survive Agent restart.
4. Cancellation request is distinct from cancellation acknowledgement.
5. Expired leases are visible and are never silently retried.
6. MCP adapter cannot access tasks outside the caller's scope.
7. Logs and database contain no bearer tokens, full prompts or raw secrets.
8. Agent API is loopback-only and MCP ingress remains separately authenticated.
9. State transitions and idempotency behavior have deterministic automated tests.
10. Operator can identify running, blocked, stale, failed and completed tasks with last update time and owner.
