# Raya Agent

Raya Agent is a separate Windows-first personal-agent project. It orchestrates work through Raya MCP's public MCP protocol.

## Repository layout

- apps/raya-agent/ — Agent application and orchestration layer.
- packages/raya-mcp/ — clean, provenance-pinned Raya MCP source snapshot. It remains independently runnable and testable.
- docs/ — architecture, import provenance, security gates and implementation decisions.

## Current status

The bootstrap exposes a safe status command and a stdio MCP client. The MCP client can initialize a server and enumerate its tools. It does not expose a tool-invocation method. Orchestration, tool execution, persistent memory, background autonomy, desktop control and mobile support remain disabled.

## Run

Requires Node.js 22 or later.

    cd apps/raya-agent
    npm test
    npm start
    npm run inspect-mcp

inspect-mcp launches the sibling Raya MCP package with only the Raya-Agent repository as its allowed workspace root, completes the MCP handshake and lists tool names/descriptions. It does not invoke any tool. PowerShell capability is not enabled by the Agent launcher.

## Safety defaults

- No MCP tools can be invoked through the Agent client at this milestone.
- Consequential actions require an explicit approval design before implementation.
- MCP filesystem confinement Phase 1 remains NOT ACCEPTED; path-based file tools are not certified race-safe.
- Native filesystem broker experiments are research-only and must not be installed or run by default.
- Never copy local credentials, tunnel profiles, user workspace data, machine-specific launchers or generated artifacts into this repository.

## Raya MCP snapshot

The imported MCP source is pinned to commit ef99ccec39f3eb318573421322df5e10bdc4335e from security/hardlink-alias-policy-probe. See docs/IMPORT-PROVENANCE.md.
