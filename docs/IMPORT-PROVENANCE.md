# Import provenance

- Imported component: Raya MCP source snapshot
- Source commit: ef99ccec39f3eb318573421322df5e10bdc4335e
- Source branch at export: security/hardlink-alias-policy-probe
- Source commit subject: test(security): verify live NTFS ACL denials
- Source commit date: 2026-11-01
- Export method: Git archive of the exact commit, not a copy of the dirty working directory
- Imported file count: 109 tracked files
- Destination: packages/raya-mcp/

## Deliberately not imported

- Uncommitted modifications from the source working tree
- Untracked working-tree experiments and broker-prototype additions
- Tunnel configuration and backups
- Credentials, environment files, local workspace data and machine-specific paths/configuration
- Logs, output captures, temporary files, compiled binaries and build artifacts

The source snapshot includes the tracked .native-probe/ research/test tree. It is not part of the Agent runtime and must remain quarantined. Native tests may have Windows/compiler prerequisites and must not be run indiscriminately.

## Known source review blockers

The working-tree changes were not imported because they contain unresolved issues identified during review, including: a 32-versus-64 session-limit mismatch; force_terminate ignoring its force argument; child-process environment overrides that can replace sensitive variables; asynchronous process-tree termination reported before exit verification; check-then-rename no-overwrite race in chunk upload; and incomplete interrupted-upload cleanup. These findings remain recorded against the source working tree and are not claims that the pinned commit has been remediated.

The source repository's filesystem confinement Phase 1 remains NOT ACCEPTED. The imported snapshot is a capability foundation for development, not a security certification.
