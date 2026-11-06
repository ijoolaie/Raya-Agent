# Raya Agent

Raya Agent is a separate Windows-first personal-agent project. It is designed to orchestrate work through the public, versioned MCP interface exposed by Raya MCP.

## Repository layout

- apps/raya-agent/ — Agent application and orchestration layer.
- packages/raya-mcp/ — clean, provenance-pinned Raya MCP source snapshot used as the initial capability foundation. It remains independently runnable and testable; Agent code must not import its private server modules.
- docs/ — architecture, import provenance, security gates and implementation decisions.

## Current bootstrap status

This repository is an initial source bootstrap, not a production-ready autonomous agent. The Agent entrypoint currently exposes only a safe status command. Tool execution, persistent memory, background autonomy, desktop control and mobile support are not enabled.

## Safety defaults

- No tools are enabled by default in the Agent layer.
- Consequential actions require an explicit approval design before implementation.
- MCP filesystem confinement Phase 1 remains NOT ACCEPTED; do not describe path-based file tools as race-safe.
- Native filesystem broker experiments are research-only and must not be installed or run by default.
- Never copy local credentials, tunnel profiles, user workspace data, machine-specific launchers or generated artifacts into this repository.

## Run the Agent bootstrap

Requires Node.js 22 or later.

    cd apps/raya-agent
    npm test
    npm start

The status output intentionally reports that orchestration is not enabled yet.

## Raya MCP snapshot

The imported MCP source is pinned to commit ef99ccec39f3eb318573421322df5e10bdc4335e from the security/hardlink-alias-policy-probe branch. See docs/IMPORT-PROVENANCE.md. The original Raya MCP working directory was not modified by this bootstrap.
