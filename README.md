# Raya Agent

Raya Agent is a separate Windows-first personal-agent project. It communicates with Raya MCP through the public MCP protocol.

## Repository layout

- `apps/raya-agent/` — Agent application, runtime supervision and orchestration components.
- `packages/raya-mcp/` — clean, provenance-pinned Raya MCP source snapshot for development and provenance; not a runtime shortcut for importing MCP internals.
- `docs/` — architecture, security gates, implementation decisions and control-plane design.

## Current implementation status

The repository now contains an MCP stdio client, live tool/schema discovery, per-tool risk policy, short-lived approval ledger and terminal approval presenter. It also contains a bounded read-only executor, durable redacted audit store, supervised MCP process lifecycle and a single-instance lock.

**Important runtime boundary:** these are currently library components. The runtime supervisor keeps the read-only executor private; the Agent CLI/status entrypoint still reports `orchestrationEnabled=false` and `toolExecutionEnabled=false`. No operational MCP tool invocation is enabled through the Agent CLI/planner. The current runtime launches the bundled Raya-MCP snapshot as a child process over stdio; the optional standalone Raya-MCP HTTP service is not yet the Agent's shared control-plane backend.

## Run

Requires Node.js 22 or later.

    cd apps/raya-agent
    npm test
    npm start
    npm run inspect-mcp

`inspect-mcp` launches the sibling `packages/raya-mcp/server.mjs`, scopes its allowed root to this repository, completes MCP initialization and lists the tool catalog. It does not invoke any tool.

## Shared control plane — planning baseline

The proposed shared control plane is owned by Raya-Agent. Raya-MCP will expose a narrow MCP adapter; ChatGPT sessions and local workers must explicitly register and publish task/heartbeat updates. This does **not** provide automatic access to other ChatGPT conversations, hidden reasoning or the ability to interrupt ChatGPT generation.

- [Control-plane architecture](docs/CONTROL-PLANE-ARCHITECTURE.md)
- [Phased roadmap and exit gates](docs/CONTROL-PLANE-ROADMAP.md)
- [Data model and API contract](docs/CONTROL-PLANE-DATA-MODEL.md)
- [ADR-0001: control-plane ownership](docs/ADR-0001-CONTROL-PLANE-OWNERSHIP.md)

These documents describe a proposed system; the registry, API and MCP adapter have not yet been implemented.

## Safety defaults

- Unknown tools are denied by policy.
- Approval is bound to one tool and exact arguments, expires, and can be consumed once.
- Approval state is in-memory and is lost on restart.
- The read-only executor is allowlisted and bounded, but is not connected to the Agent CLI/planner.
- MCP filesystem confinement Phase 1 remains NOT ACCEPTED.
- Native filesystem broker experiments are research-only and are not installed or run by default.
- PowerShell capability is host-privileged and not sandboxed.
- Never commit credentials, tunnel profiles, user workspace data or machine-specific configuration.

See [tool policy and approval](docs/TOOL-POLICY-AND-APPROVAL.md) and [MCP integration](docs/MCP-INTEGRATION.md).
