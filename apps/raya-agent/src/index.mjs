import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { McpRuntimeSupervisor } from './mcp-runtime-supervisor.mjs';
import { ToolPolicy } from './tool-policy.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(appDir, '../../..');
const mcpDir = path.join(repoRoot, 'packages', 'raya-mcp');
const serverFile = path.join(mcpDir, 'server.mjs');
const stateDir = path.join(repoRoot, '.raya-agent');
const auditDirectory = path.join(stateDir, 'audit');
const lockFile = path.join(stateDir, 'runtime.lock');

export function getAgentStatus() {
  return Object.freeze({
    name: 'Raya Agent',
    version: '0.1.0',
    lifecycle: 'policy-ready',
    orchestrationEnabled: false,
    toolExecutionEnabled: false,
    approvalPolicy: 'implemented-in-memory; interactive-terminal-prompt-available',
    mcpTransport: 'stdio-client-available'
  });
}

async function inspectLock() {
  try {
    const info = await lstat(lockFile);
    if (!info.isFile()) return { state: 'lock-path-not-regular-file', owner: 'unknown' };
    return { state: 'lock-present-owner-unverified', owner: 'unknown' };
  } catch (error) {
    if (error?.code === 'ENOENT') return { state: 'stopped', owner: null };
    throw error;
  }
}

async function statusCommand() {
  const status = { ...getAgentStatus(), runtime: await inspectLock() };
  process.stdout.write(JSON.stringify(status, null, 2) + '\n');
  return status.runtime.state === 'stopped' ? 0 : 2;
}

async function inspectCommand() {
  const { connectAndListTools } = await import('./mcp-stdio-client.mjs');
  const connection = await connectAndListTools({
    command: process.execPath,
    args: [serverFile],
    cwd: mcpDir,
    env: { ...process.env, MCP_ALLOWED_ROOTS: repoRoot },
    requestTimeoutMs: 15000
  });
  try {
    process.stdout.write(JSON.stringify({
      connected: true,
      serverInfo: connection.serverInfo,
      toolCount: connection.tools.length,
      tools: connection.tools.map(tool => ({ name: tool.name, description: tool.description || '' })),
      allowedRoots: [repoRoot],
      toolExecutionEnabled: false,
      orchestrationEnabled: false
    }, null, 2) + '\n');
  } finally {
    const closed = await connection.client.close();
    if (closed?.terminationUnconfirmed) throw new Error('MCP inspection process termination is unconfirmed');
  }
  return 0;
}

async function startCommand() {
  const supervisor = new McpRuntimeSupervisor({
    mcp: {
      command: process.execPath,
      args: [serverFile],
      cwd: mcpDir,
      env: { ...process.env, MCP_ALLOWED_ROOTS: repoRoot }
    },
    auditDirectory,
    lockFile,
    policy: new ToolPolicy(),
    onLifecycle: event => process.stderr.write(JSON.stringify({ component: 'raya-agent', ...event }) + '\n')
  });

  let resolveSignal;
  const signalReceived = new Promise(resolve => { resolveSignal = resolve; });
  const onSigint = () => resolveSignal('SIGINT');
  const onSigterm = () => resolveSignal('SIGTERM');
  process.once('SIGINT', onSigint);
  process.once('SIGTERM', onSigterm);

  try {
    const started = await supervisor.start();
    process.stdout.write(JSON.stringify({
      ...started,
      serverInfo: supervisor.serverInfo,
      toolExecutionEnabled: false,
      orchestrationEnabled: false,
      message: 'Runtime is supervised in this foreground process. Press Ctrl+C to stop.'
    }, null, 2) + '\n');

    const signal = await signalReceived;
    process.stderr.write(JSON.stringify({ component: 'raya-agent', event: 'shutdown-requested', signal }) + '\n');
    const stopped = await supervisor.stop();
    process.stdout.write(JSON.stringify(stopped, null, 2) + '\n');
    return stopped.state === 'stopped' ? 0 : 1;
  } finally {
    process.removeListener('SIGINT', onSigint);
    process.removeListener('SIGTERM', onSigterm);
  }
}

export async function runCli(argv = process.argv.slice(2)) {
  const [command = 'status', ...rest] = argv;
  if (rest.length || !['start', 'stop', 'status', 'inspect'].includes(command)) {
    process.stderr.write('Usage: node src/index.mjs <start|stop|status|inspect>\n');
    return 2;
  }
  if (command === 'status') return statusCommand();
  if (command === 'inspect') return inspectCommand();
  if (command === 'start') return startCommand();
  if (command === 'stop') {
    const runtime = await inspectLock();
    if (runtime.state === 'stopped') {
      process.stdout.write('Raya Agent is already stopped.\n');
      return 0;
    }
    process.stderr.write('A lock is present, but this command cannot authenticate or control its owner. Stop the foreground start process with Ctrl+C; do not remove the lock manually while its owner may be running.\n');
    return 2;
  }
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runCli().then(code => { process.exitCode = code; }).catch(error => {
    process.stderr.write(JSON.stringify({ error: error?.message || 'Raya Agent command failed', errorClass: error?.name || 'Error' }) + '\n');
    process.exitCode = 1;
  });
}