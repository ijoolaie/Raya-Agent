import { defaultToolPolicy } from './tool-policy.mjs';
import { ApprovalLedger } from './approval-ledger.mjs';

export class ExecutionGate {
  constructor({ policy = defaultToolPolicy, approvals = new ApprovalLedger() } = {}) { this.policy=policy; this.approvals=approvals; }
  inspect(toolName) {
    const decision=this.policy.evaluate(toolName);
    if(!decision.allowed) return Object.freeze({status:'denied',reason:decision.reason});
    if(decision.approval==='not-required') return Object.freeze({status:'permitted-by-policy',tool:toolName,risk:decision.risk});
    return Object.freeze({status:'approval-required',tool:toolName,risk:decision.risk,effect:decision.effect});
  }
  requestApproval({ toolName, args, summary }) {
    const decision=this.policy.evaluate(toolName);
    if(!decision.allowed) throw new Error('tool is denied by policy');
    if(decision.approval!=='required') throw new Error('approval is not required for this tool');
    return this.approvals.create({toolName,args,risk:decision.risk,summary});
  }
  approve(approvalId) { return this.approvals.approve(approvalId); }
  deny(approvalId) { return this.approvals.deny(approvalId); }
  consumeApproval({ approvalId, token, toolName, args }) { return this.approvals.consume({approvalId,token,toolName,args}); }
}
