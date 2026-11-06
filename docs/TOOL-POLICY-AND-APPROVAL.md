# Tool policy and approval milestone

Every advertised MCP tool has an explicit classification. Unknown tools are denied. The live catalog is pinned in a policy test so a server-side tool addition causes a test failure until reviewed.

Low/read-only tools are classified as not requiring per-call approval by policy, but execution is not enabled in this milestone. Medium-risk tools require explicit approval for predefined commands, external network reads, session-state changes and local feedback writes. High-risk tools require approval for workspace mutations, process lifecycle and runtime configuration. Critical-risk tools include host shell and OS process termination.

Approval requests are short-lived, bounded in-memory records. The terminal approval presenter shows the tool, risk, effect, expiry and exact canonicalized arguments. Only an explicit y/yes approves; n, any other input, EOF and cancellation deny. Approval produces a high-entropy one-time token bound to the exact tool name and canonical argument digest. It cannot be used for another tool, changed arguments, after expiry, or more than once. Non-JSON, cyclic and oversized arguments are rejected. Restart loses pending approvals and grants; this is fail-closed.

Tool arguments are validated against the live MCP `inputSchema` before an approval record is created. The validator covers the bounded JSON Schema subset used by the current catalog (including object/array constraints, enums/constants, `anyOf`, schema-valued `additionalProperties`, UUID/URI formats and the catalog's constrained cell-reference patterns). Unsupported keywords or malformed schemas fail closed. A live-catalog regression test checks all 45 advertised schemas; this is structural coverage, not proof that every semantic edge case of JSON Schema is implemented.

This milestone implements policy evaluation, live-schema argument validation and a terminal approval prompt only. There is no MCP tools/call method, no graphical approval surface, no operating-system identity attestation, and no operational tool execution. A future approval surface must bind approval to the trusted interactive user and show the exact operation before invocation is implemented.

These risk labels are first-pass classifications, not a claim that all reads are harmless. Raya MCP filesystem confinement Phase 1 remains NOT ACCEPTED.