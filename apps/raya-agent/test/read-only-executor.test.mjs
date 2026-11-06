import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadOnlyToolExecutor } from '../src/read-only-executor.mjs';
import { ToolPolicy } from '../src/tool-policy.mjs';

const schema={type:'object',properties:{path:{type:'string'}},required:['path'],additionalProperties:false};
test('read-only executor validates schema, enforces allowlist and audits bounded execution',async()=>{
 const calls=[],events=[];
 const client={async callTool(name,args,options){calls.push({name,args,options});return {content:[{type:'text',text:'ok'}]};}};
 const policy=new ToolPolicy({rules:{file_read:{risk:'low',approval:'not-required',effect:'read-only'}}});
 const runner=new ReadOnlyToolExecutor({client,tools:[{name:'file_read',inputSchema:schema}],policy,audit:async e=>events.push(e)});
 const result=await runner.execute({toolName:'file_read',args:{path:'README.md'},timeoutMs:5000});
 assert.equal(result.content[0].text,'ok');assert.equal(calls.length,1);assert.equal(calls[0].options.timeoutMs,5000);
 assert.deepEqual(events.map(e=>e.event),['started','completed']);assert.deepEqual(events[0].argumentKeys,['path']);
 await assert.rejects(()=>runner.execute({toolName:'file_write',args:{path:'x'}}),/allowlist/);
 await assert.rejects(()=>runner.execute({toolName:'file_read',args:{path:4}}),/Invalid tool arguments/);
});
test('read-only executor refuses policy requiring approval and requires audit sink',async()=>{
 const client={callTool:async()=>({})};
 assert.throws(()=>new ReadOnlyToolExecutor({client,tools:[],policy:new ToolPolicy(),audit:null}),/audit event sink/);
 const policy=new ToolPolicy({rules:{read_url:{risk:'medium',approval:'required',effect:'external-network-read'}}});
 const runner=new ReadOnlyToolExecutor({client,tools:[{name:'read_url',inputSchema:schema}],policy,audit:async()=>{}});
 await assert.rejects(()=>runner.execute({toolName:'read_url',args:{path:'https://example.com'}}),/allowlist/);
});
test('read-only executor enforces cancellation and maximum timeout',async()=>{
 const events=[];const policy=new ToolPolicy({rules:{file_read:{risk:'low',approval:'not-required',effect:'read-only'}}});
 const client={callTool:(_n,_a,{signal})=>new Promise((resolve,reject)=>{if(signal.aborted)return reject(signal.reason);signal.addEventListener('abort',()=>reject(signal.reason),{once:true})})};
 const runner=new ReadOnlyToolExecutor({client,tools:[{name:'file_read',inputSchema:schema}],policy,audit:async e=>events.push(e)});
 const controller=new AbortController();const pending=runner.execute({toolName:'file_read',args:{path:'a'},signal:controller.signal});
 controller.abort(new Error('user cancelled'));await assert.rejects(pending,/user cancelled/);
 assert.equal(events.at(-1).event,'cancelled');
 await assert.rejects(()=>runner.execute({toolName:'file_read',args:{path:'a'},timeoutMs:31000}),/timeout/);
});test('audit start failure prevents invocation; completion audit failure is not mislabeled as tool failure',async()=>{
 const policy=new ToolPolicy({rules:{file_read:{risk:'low',approval:'not-required',effect:'read-only'}}});
 let calls=0;const client={callTool:async()=>{calls++;return {content:[]};}};
 const startFail=new ReadOnlyToolExecutor({client,tools:[{name:'file_read',inputSchema:schema}],policy,audit:async()=>{throw new Error('disk unavailable');}});
 await assert.rejects(()=>startFail.execute({toolName:'file_read',args:{path:'x'}}),/disk unavailable/);
 assert.equal(calls,0);
 const events=[];let writes=0;
 const completionFail=new ReadOnlyToolExecutor({client,tools:[{name:'file_read',inputSchema:schema}],policy,audit:async e=>{events.push(e.event);if(++writes===2)throw new Error('completion write failed');}});
 await assert.rejects(()=>completionFail.execute({toolName:'file_read',args:{path:'x'}}),/completion write failed/);
 assert.equal(calls,1);assert.deepEqual(events,['started','completed']);
});
