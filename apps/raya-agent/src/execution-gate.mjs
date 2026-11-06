import { defaultToolPolicy } from './tool-policy.mjs';
import { ApprovalLedger } from './approval-ledger.mjs';
import { askForApproval } from './approval-console.mjs';
import { assertValidToolArguments } from './tool-arguments.mjs';
export class ExecutionGate {
 constructor({policy=defaultToolPolicy,approvals=new ApprovalLedger()}={}){this.policy=policy;this.approvals=approvals;}
 inspect(toolName){const d=this.policy.evaluate(toolName);if(!d.allowed)return Object.freeze({status:'denied',reason:d.reason});if(d.approval==='not-required')return Object.freeze({status:'permitted-by-policy',tool:toolName,risk:d.risk});return Object.freeze({status:'approval-required',tool:toolName,risk:d.risk,effect:d.effect});}
 validateArguments({toolName,schema,args}){const d=this.policy.evaluate(toolName);if(!d.allowed)throw new Error('tool is denied by policy');if(!schema)throw new TypeError('live MCP inputSchema is required');assertValidToolArguments(schema,args);return true;}
 requestApproval({toolName,args,schema,summary}){const d=this.policy.evaluate(toolName);if(!d.allowed)throw new Error('tool is denied by policy');if(d.approval!=='required')throw new Error('approval is not required for this tool');this.validateArguments({toolName,schema,args});return this.approvals.create({toolName,args,risk:d.risk,summary});}
 async requestInteractiveApproval({toolName,args,schema,summary},{input,output}={}){const d=this.policy.evaluate(toolName);if(!d.allowed)throw new Error('tool is denied by policy');if(d.approval!=='required')throw new Error('approval is not required for this tool');this.validateArguments({toolName,schema,args});const request=this.approvals.create({toolName,args,risk:d.risk,summary});const decision=await askForApproval({...request,effect:d.effect},{input,output});if(decision!=='approve'){this.approvals.deny(request.id);return Object.freeze({approved:false,reason:'user-denied-or-cancelled'});}const grant=this.approvals.approve(request.id);return Object.freeze({approved:true,...grant});}
 approve(id){return this.approvals.approve(id);} deny(id){return this.approvals.deny(id);} consumeApproval(args){return this.approvals.consume(args);}
}
