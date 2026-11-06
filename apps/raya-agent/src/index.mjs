import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function getAgentStatus() {
  return Object.freeze({
    name: 'Raya Agent',
    version: '0.1.0',
    lifecycle: 'bootstrap',
    orchestrationEnabled: false,
    toolExecutionEnabled: false,
    approvalPolicy: 'not-yet-implemented',
    mcpTransport: 'not-connected',
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.stdout.write(JSON.stringify(getAgentStatus(), null, 2) + '\n');
}
