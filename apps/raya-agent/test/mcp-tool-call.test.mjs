import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpStdioClient } from '../src/mcp-stdio-client.mjs';
const fixture=fileURLToPath(new URL('./fixtures/mcp-tool-server.cjs',import.meta.url));
test('MCP client invokes tools/call and returns result',async()=>{
 const client=McpStdioClient.start({command:process.execPath,args:[fixture],requestTimeoutMs:1000});
 try{await client.initialize();const result=await client.callTool('probe',{});assert.equal(result.content[0].text,'called');}finally{await client.close();}
});
test('MCP client aborts a pending call and remains usable',async()=>{
 const client=McpStdioClient.start({command:process.execPath,args:[fixture],requestTimeoutMs:1000});
 try{await client.initialize();const controller=new AbortController();const pending=client.callTool('probe',{}, {signal:controller.signal,timeoutMs:1000});controller.abort(new Error('cancel test'));await assert.rejects(pending,/cancel test/);const result=await client.callTool('probe',{});assert.equal(result.content[0].text,'called');}finally{await client.close();}
});
