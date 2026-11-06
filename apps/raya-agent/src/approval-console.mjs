import { createInterface } from 'node:readline';

export function formatApprovalRequest(request) {
  if(!request||typeof request.toolName!=='string'||!request.args||typeof request.args!=='object') throw new TypeError('A complete approval request is required');
  return [
    '', 'RAYA AGENT — APPROVAL REQUIRED', '--------------------------------',
    'Tool: '+request.toolName, 'Risk: '+String(request.risk).toUpperCase(),
    'Effect: '+String(request.effect??'not specified'), 'Summary: '+String(request.summary??request.toolName),
    'Expires: '+new Date(request.expiresAt).toISOString(), '', 'Exact arguments:',
    JSON.stringify(request.args,null,2), '', 'Approve this single operation? [y/N] '
  ].join('\n');
}
export function askForApproval(request,{input=process.stdin,output=process.stdout}={}) {
  output.write(formatApprovalRequest(request));
  const rl=createInterface({input,output,terminal:Boolean(input.isTTY&&output.isTTY)});
  return new Promise(resolve=>{
    let settled=false;
    const finish=value=>{if(settled)return;settled=true;rl.close();resolve(value);};
    rl.once('line',line=>{const answer=line.trim().toLowerCase();finish(answer==='y'||answer==='yes'?'approve':'deny');});
    rl.once('close',()=>{if(!settled){settled=true;resolve('deny');}});
  });
}
