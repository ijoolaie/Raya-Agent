import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectAndListTools } from './mcp-stdio-client.mjs';

const appDir=dirname(fileURLToPath(import.meta.url));
const repoRoot=resolve(appDir,'../../..');
const mcpDir=resolve(repoRoot,'packages/raya-mcp');
const serverFile=resolve(mcpDir,'server.mjs');
const {client,serverInfo,tools}=await connectAndListTools({
  command:process.execPath,
  args:[serverFile],
  cwd:mcpDir,
  env:{...process.env,MCP_ALLOWED_ROOTS:repoRoot},
  requestTimeoutMs:15000,
});
try {
  process.stdout.write(JSON.stringify({
    connected:true,
    serverInfo,
    toolCount:tools.length,
    tools:tools.map(tool=>({name:tool.name,description:tool.description || ''})),
    toolExecutionEnabled:false,
    allowedRoots:[repoRoot],
  },null,2)+'\n');
} finally { await client.close(); }
