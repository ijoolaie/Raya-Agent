import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { connectAndListTools } from '../src/mcp-stdio-client.mjs';
import { validateToolArguments, validateToolSchema } from '../src/tool-arguments.mjs';
import { ExecutionGate } from '../src/execution-gate.mjs';

test('all live Raya MCP tool schemas are structurally supported', async t => {
 const repoRoot=resolve('../..');
 const mcpDir=resolve(repoRoot,'packages/raya-mcp');
 const {client,tools}=await connectAndListTools({command:process.execPath,args:[resolve(mcpDir,'server.mjs')],cwd:mcpDir,env:{...process.env,MCP_ALLOWED_ROOTS:repoRoot},requestTimeoutMs:15000});
 t.after(()=>client.close());
 assert.equal(tools.length,45);
 const names=new Set();
 for(const tool of tools){
  assert.equal(typeof tool.name,'string');
  assert.equal(names.has(tool.name),false,'duplicate tool '+tool.name); names.add(tool.name);
  assert.equal(tool.inputSchema?.type,'object',tool.name+' must expose object inputSchema');
  const result=validateToolSchema(tool.inputSchema);
  assert.equal(result.valid,true,tool.name+': '+result.path+' '+result.message);
 }
});

test('gate validates against live inputSchema before creating approval', async t => {
 const repoRoot=resolve('../..'),mcpDir=resolve(repoRoot,'packages/raya-mcp');
 const {client,tools}=await connectAndListTools({command:process.execPath,args:[resolve(mcpDir,'server.mjs')],cwd:mcpDir,env:{...process.env,MCP_ALLOWED_ROOTS:repoRoot},requestTimeoutMs:15000});
 t.after(()=>client.close());
 const tool=tools.find(x=>x.name==='file_write');
 const gate=new ExecutionGate();
 assert.throws(()=>gate.requestApproval({toolName:'file_write',args:{path:7,content:'x'},schema:tool.inputSchema}),/Invalid tool arguments/);
 assert.throws(()=>gate.requestApproval({toolName:'file_write',args:{path:'x',content:'x'},summary:'missing schema'}),/live MCP inputSchema is required/);
 const request=gate.requestApproval({toolName:'file_write',args:{path:'x',content:'x'},schema:tool.inputSchema});
 assert.equal(request.toolName,'file_write');
});
