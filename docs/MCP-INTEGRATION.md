# MCP integration milestone

## Implemented

- Spawn a configured executable with an argument array and shell disabled.
- Pass only a small OS environment allowlist plus the explicit MCP_ALLOWED_ROOTS setting.
- Enforce bounded JSON-line stdout framing and request timeouts.
- Perform initialize, send notifications/initialized, then call tools/list.
- Bound captured stderr to the most recent 8 KiB.
- Close stdin and request graceful process shutdown, with a bounded kill fallback.
- The Agent client intentionally has no tools/call method.

## Local inspection command

From apps/raya-agent:

    npm run inspect-mcp

The command launches the sibling packages/raya-mcp/server.mjs using the current Node executable. It scopes MCP_ALLOWED_ROOTS to the Raya-Agent repository, does not set MCP_ENABLE_POWERSHELL, and prints server metadata and the discovered tool catalog. Listing tools is not execution.

## Not yet implemented

- Tool risk classification and policy engine.
- User approval UI and approval-token lifecycle.
- Tool invocation, cancellation and idempotency behavior.
- Durable audit log and redaction policy.
- Reconnect/restart policy and Windows foreground/background lifecycle.

These are intentional omissions, not implicit permissions. Do not add tools/call until the policy and approval milestone has tests for allow, deny, timeout, cancellation, replay and partial failure.
