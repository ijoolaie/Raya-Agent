

## Agent-side remote endpoint configuration (scaffolding only)

```text
RAYA_MCP_ENDPOINT=https://<service-host>/<mcp-path>
RAYA_MCP_CREDENTIAL_REF=<opaque-reference-in-local-secret-store>
```

The Agent now has a fail-closed configuration parser for this boundary. It accepts HTTPS endpoints, or HTTP only for explicit loopback development endpoints; rejects embedded URL credentials, query strings and fragments; and requires an opaque secret-store reference rather than a bearer-token value. The parser does not retrieve secrets, open a network connection, implement Streamable HTTP, or enable tool execution. No endpoint or credential is configured by this change.

Before implementing the transport adapter, the service owner must provide the documented authentication exchange, credential-store integration contract, endpoint, supported protocol versions, and a non-production integration fixture.