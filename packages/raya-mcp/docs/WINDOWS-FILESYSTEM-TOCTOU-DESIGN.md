# Windows filesystem TOCTOU design

Date: 2026-10-26
Scope: Windows filesystem operations exposed by Raya MCP.

This design document describes threat boundaries and candidate mitigations. It is not evidence that production handlers have passed race-free filesystem confinement acceptance.
