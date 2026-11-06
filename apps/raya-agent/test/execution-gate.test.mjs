import test from 'node:test';
import assert from 'node:assert/strict';
import { ToolPolicy } from '../src/tool-policy.mjs';
import { ApprovalLedger } from '../src/approval-ledger.mjs';
import { ExecutionGate } from '../src/execution-gate.mjs';
const LIVE_TOOLS=['workspace_roots','workspace_list','file_read','file_write','run_check','powershell_execute','get_config','set_config_value','get_usage_stats','get_recent_tool_calls','create_directory','get_file_info','read_multiple_files','list_directory','move_file','edit_block','start_process','read_process_output','interact_with_process','list_sessions','force_terminate','list_processes','kill_process','start_search','get_more_search_results','list_searches','stop_search','get_prompts','give_feedback_to_desktop_commander','read_file_tail','excel_read_workbook','excel_write_cells','docx_read','docx_create','pdf_extract_text','pdf_info','pdf_create','excel_read_range','excel_search_workbook','docx_search','pdf_merge','docx_replace_text','excel_set_formula','pdf_add_text','read_url'];
test('every currently advertised MCP tool has an explicit policy',()=>{ const p=new ToolPolicy(); for(const name of LIVE_TOOLS) assert.equal(p.evaluate(name).allowed,true,'unclassified tool: '+name); assert.equal(p.listRules().length,LIVE_TOOLS.length); });
test('unknown tools are denied by default',()=>{ const p=new ToolPolicy(); assert.equal(p.evaluate('made_up_tool').allowed,false); });
test('read-only tools do not require approval while host commands do',()=>{ const p=new ToolPolicy(); assert.equal(p.evaluate('file_read').approval,'not-required'); assert.equal(p.evaluate('powershell_execute').approval,'required'); assert.equal(p.evaluate('read_url').approval,'required'); });
test('approval is bound to exact tool and canonical arguments and is one-time',()=>{ const gate=new ExecutionGate(); const args={path:'C:/work/a.txt',content:'hello'}; const req=gate.requestApproval({toolName:'file_write',args,schema:{type:'object'},summary:'Write one workspace file'}); const grant=gate.approve(req.id); assert.equal(gate.consumeApproval({approvalId:req.id,token:grant.token,toolName:'file_write',args:{content:'hello',path:'C:/work/a.txt'}}),true); assert.equal(gate.consumeApproval({approvalId:req.id,token:grant.token,toolName:'file_write',args}),false); });
test('approval cannot be reused for changed args or another tool',()=>{ const ledger=new ApprovalLedger(); const req=ledger.create({toolName:'file_delete',args:{path:'x'}}); const grant=ledger.approve(req.id); assert.equal(ledger.consume({approvalId:req.id,token:grant.token,toolName:'file_delete',args:{path:'y'}}),false); assert.equal(ledger.consume({approvalId:req.id,token:grant.token,toolName:'file_read',args:{path:'x'}}),false); });
test('expired and denied requests cannot be approved or consumed',()=>{ let now=1000; const ledger=new ApprovalLedger({ttlMs:1000,clock:()=>now}); const req=ledger.create({toolName:'process_start'}); now=2001; assert.throws(()=>ledger.approve(req.id),/expired/); const req2=ledger.create({toolName:'file_write'}); ledger.deny(req2.id); assert.throws(()=>ledger.approve(req2.id),/not pending/); });
test('queue has a bounded capacity',()=>{ const ledger=new ApprovalLedger({maxPending:1}); ledger.create({toolName:'file_write'}); assert.throws(()=>ledger.create({toolName:'file_write'}),/queue is full/); });
test('approval rejects non-JSON and cyclic argument values',()=>{
 const ledger=new ApprovalLedger(); const cyclic={}; cyclic.self=cyclic;
 assert.throws(()=>ledger.create({toolName:'file_write',args:{bad:undefined}}),/plain JSON/);
 assert.throws(()=>ledger.create({toolName:'file_write',args:cyclic}),/acyclic JSON/);
});
test('approval request exposes the exact canonical arguments for review',()=>{
 const ledger=new ApprovalLedger(); const req=ledger.create({toolName:'file_write',args:{z:1,a:'two'}});
 assert.deepEqual(req.args,{a:'two',z:1});
});
test('interactive approval denies on EOF/cancellation',async()=>{
 const { PassThrough }=await import('node:stream');
 const input=new PassThrough(); const output=new PassThrough(); let displayed='';
 output.on('data',chunk=>{displayed+=chunk.toString();});
 const gate=new ExecutionGate(); const pending=gate.requestInteractiveApproval({toolName:'file_write',args:{path:'C:/tmp/a.txt'},schema:{type:'object'},summary:'Write file'},{input,output});
 input.end();
 const result=await pending;
 assert.equal(result.approved,false);
 assert.match(displayed,/file_write/);
 assert.match(displayed,/C:\/tmp\/a.txt/);
});
