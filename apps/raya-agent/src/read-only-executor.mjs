import { assertValidToolArguments } from './tool-arguments.mjs';
const SAFE_READ_ONLY_TOOLS=new Set(['workspace_roots','workspace_list','get_config','get_usage_stats','get_recent_tool_calls','get_file_info','file_read','read_multiple_files','list_directory','start_search','get_more_search_results','list_searches','get_prompts','read_file_tail','excel_read_workbook','docx_read','pdf_extract_text','pdf_info','excel_read_range','excel_search_workbook','docx_search']);
function safeSummary(result){const text=JSON.stringify(result);if(typeof text!=='string')throw new TypeError('Tool result is not JSON serializable');if(Buffer.byteLength(text,'utf8')>1048576)throw new RangeError('Tool result exceeds 1 MiB');return result;}
export class ReadOnlyToolExecutor{
 constructor({client,tools,policy,audit,maxTimeoutMs=30000}={}){if(!client||typeof client.callTool!=='function')throw new TypeError('MCP client with callTool is required');if(!Array.isArray(tools))throw new TypeError('Live MCP tool catalog is required');if(typeof audit!=='function')throw new TypeError('An audit event sink is required');if(!Number.isInteger(maxTimeoutMs)||maxTimeoutMs<1000||maxTimeoutMs>120000)throw new RangeError('Invalid maximum tool timeout');this.client=client;this.catalog=new Map(tools.map(t=>[t.name,t]));this.policy=policy;this.audit=audit;this.maxTimeoutMs=maxTimeoutMs;}
 async execute({toolName,args,signal,timeoutMs=10000}={}){
  if(!SAFE_READ_ONLY_TOOLS.has(toolName))throw new Error('Tool is not in the restricted read-only allowlist');
  const decision=this.policy?.evaluate(toolName);if(!decision?.allowed||decision.approval!=='not-required'||decision.effect!=='read-only')throw new Error('Tool policy does not permit unattended read-only execution');
  const tool=this.catalog.get(toolName);if(!tool?.inputSchema)throw new Error('Tool is missing from the live MCP catalog');
  assertValidToolArguments(tool.inputSchema,args);
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>this.maxTimeoutMs)throw new RangeError('Tool timeout exceeds configured limit');
  if(signal?.aborted)throw signal.reason||new Error('Operation aborted');
  const started=Date.now();const base={tool:toolName,risk:decision.risk,argumentKeys:Object.keys(args).sort(),timestamp:new Date(started).toISOString()};
  await this.audit(Object.freeze({...base,event:'started'}));
  let bounded;
  try{
   const result=await this.client.callTool(toolName,args,{signal,timeoutMs});
   if(result.isError)throw new Error('MCP tool reported an execution error');
   bounded=safeSummary(result);
  }catch(error){
   try{await this.audit(Object.freeze({...base,event:signal?.aborted?'cancelled':'failed',durationMs:Date.now()-started,errorClass:error?.name||'Error'}));}
   catch(auditError){error.auditError=auditError;}
   throw error;
  }
  await this.audit(Object.freeze({...base,event:'completed',durationMs:Date.now()-started,resultBytes:Buffer.byteLength(JSON.stringify(bounded),'utf8')}));
  return bounded;
 }
}
export { SAFE_READ_ONLY_TOOLS };
