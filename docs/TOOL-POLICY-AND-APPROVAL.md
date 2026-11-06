# Tool policy and approval milestone

Every advertised MCP tool has an explicit classification. Unknown tools are denied. The live catalog is pinned in a policy test so a server-side tool addition causes a test failure until reviewed.

Low/read-only tools are classified as not requiring per-call approval by policy, but execution is not enabled in this milestone. Medium-risk tools require explicit approval for predefined commands, external network reads, session-state changes and local feedback writes. High-risk tools require approval for workspace mutations, process lifecycle and runtime configuration. Critical-risk tools include host shell and OS process termination.

Approval requests are short-lived, bounded in-memory records. Approval produces a high-entropy one-time token bound to the exact tool name and canonicalized argument digest. The token cannot be used for another tool, changed arguments, after expiry, or more than once. Denial is terminal. Restart loses pending approvals and grants; this is fail-closed.

This milestone implements policy evaluation and approval primitives only. The Agent client has no tools/call method, no user approval UI and no trusted user-identity binding. A future approval surface must show the exact tool and arguments and make deny/cancel available before invocation is implemented.

These risk labels are first-pass classifications, not a claim that all reads are harmless. Raya MCP filesystem confinement Phase 1 remains NOT ACCEPTED.
