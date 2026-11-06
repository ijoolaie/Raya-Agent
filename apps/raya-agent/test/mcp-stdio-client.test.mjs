import test from 'node:test';
import assert from 'node:assert/strict';
import { McpStdioClient } from '../src/mcp-stdio-client.mjs';
const fixture = "const readline = require('node:readline');\nconst rl = readline.createInterface({ input: process.stdin });\nrl.on('line', line => {\n  const msg = JSON.parse(line);\n  if (msg.method === 'initialize') process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:msg.id,result:{protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'fixture',version:'1'}}})+'\\n');\n  else if (msg.method === 'tools/list') process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:msg.id,result:{tools:[{name:'read_only_probe',description:'fixture'}]}})+'\\n');\n});";
test('performs MCP initialize, initialized notification and tools/list', async () => {
  const client=McpStdioClient.start({command:process.execPath,args:['-e',fixture],requestTimeoutMs:2000});
  try { const info=await client.initialize(); assert.equal(info.serverInfo.name,'fixture'); const tools=await client.listTools(); assert.equal(tools.length,1); assert.equal(tools[0].name,'read_only_probe'); }
  finally { await client.close(); }
});
test('rejects unsafe command argument shape', () => {
  assert.throws(() => McpStdioClient.start({command:'node',args:'server.mjs'}),/array of strings/);
  assert.throws(() => McpStdioClient.start({command:'',args:[]}),/command is required/);
});
test('close waits for child exit and enforces bounded termination', async () => {
 const client=McpStdioClient.start({command:process.execPath,args:['-e','setInterval(()=>{},1000)'],closeTimeoutMs:100});
 const started=Date.now();const exit=await client.close();
 assert.ok(Date.now()-started<3000);assert.ok(exit.signal || exit.code!==null);
});
