import test from 'node:test';
import assert from 'node:assert/strict';
import { ToolPolicy } from '../src/tool-policy.mjs';
import { ApprovalLedger } from '../src/approval-ledger.mjs';
import { ExecutionGate } from '../src/execution-gate.mjs';
test('tool catalog policy is explicit and unknown tools are denied',()=>{
 const p=new ToolPolicy();
 assert.equal(p.evaluate('file_read').allowed,true);
 assert.equal(p.evaluate('unlisted_tool').allowed,false);
});
test('approval is exact, single-use and expires',()=>{
 let now=1000;
 const ledger=new ApprovalLedger({ttlMs:1000,clock:()=>now});
 const req=ledger.create({toolName:'file_write',args:{path:'x'}});
 const grant=ledger.approve(req.id);
 assert.equal(ledger.consume({approvalId:req.id,token:grant.token,toolName:'file_write',args:{path:'x'}}),true);
 assert.equal(ledger.consume({approvalId:req.id,token:grant.token,toolName:'file_write',args:{path:'x'}}),false);
 const next=ledger.create({toolName:'file_write'}); now=2001;
 assert.throws(()=>ledger.approve(next.id),/expired/);
});
test('execution gate continues to require explicit approval for writes',()=>{
 const gate=new ExecutionGate();
 assert.equal(gate.inspect('file_write').status,'approval-required');
 assert.equal(gate.inspect('powershell_execute').status,'approval-required');
});
