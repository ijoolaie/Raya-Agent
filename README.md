# Raya Agent

Raya Agent is a separate Windows-first personal-agent project. It orchestrates work through Raya MCP's public MCP protocol.

## Repository layout

- `apps/raya-agent/` — Agent application and orchestration layer.
- `packages/raya-mcp/` — clean, provenance-pinned Raya MCP source snapshot.
- `docs/` — architecture, import provenance, security gates and implementation decisions.

## Current status

The bootstrap exposes a safe status command, stdio MCP client, live tool discovery, explicit per-tool risk policy and a short-lived approval ledger. The Agent still has no tool-invocation method. Tool execution, persistent memory, background autonomy, desktop control and mobile support remain disabled.

## Run

Requires Node.js 22 or later.

    cd apps/raya-agent
    npm test
    npm start
    npm run inspect-mcp

`inspect-mcp` launches the sibling Raya MCP package, scopes its allowed root to this repository, completes the MCP handshake and lists the tool catalog. It does not invoke any tool.

## Safety defaults

- Unknown tools are denied by policy.
- Approval is bound to one tool and exact arguments, expires, and can be consumed once.
- Approval state is in-memory and is lost on restart.
- No MCP tool can be invoked through the Agent at this milestone.
- MCP filesystem confinement Phase 1 remains NOT ACCEPTED.
- Native filesystem broker experiments are research-only and are not installed or run by default.
- Never commit credentials, tunnel profiles, user workspace data or machine-specific configuration.

See `docs/TOOL-POLICY-AND-APPROVAL.md`.
