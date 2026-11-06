# Raya MCP

A local, allowlisted MCP bridge for Windows development workspaces.

## Install and run

Use Node.js 22 or later. From this directory:

    npm install
    npm test
    npm start

Configure workspace roots and capabilities through the documented environment/configuration mechanism for the target host. Do not commit local configuration, credentials or user-specific paths.

## Security status

Filesystem confinement Phase 1 is NOT ACCEPTED. Path-based production handlers are not certified race-free. The .native-probe directory contains research and test material, not a production security boundary. Native experiments and privileged setup scripts must be reviewed individually and are not part of the default runtime.
