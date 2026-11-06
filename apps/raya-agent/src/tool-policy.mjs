const RISK_ORDER = Object.freeze({ low:1, medium:2, high:3, critical:4 });
const READ = { risk:'low', approval:'not-required', effect:'read-only' };
const MUTATE = { risk:'high', approval:'required', effect:'workspace-write' };
const HOST = { risk:'critical', approval:'required', effect:'host-command' };
const DEFAULT_RULES = Object.freeze({
  workspace_roots: READ, workspace_list: READ, get_config: READ, get_usage_stats: READ, get_recent_tool_calls: READ,
  get_file_info: READ, file_read: READ, read_multiple_files: READ, list_directory: READ,
  read_process_output: READ, list_sessions: READ, list_processes: READ,
  start_search: READ, get_more_search_results: READ, list_searches: READ, get_prompts: READ,
  read_file_tail: READ, excel_read_workbook: READ, docx_read: READ, pdf_extract_text: READ, pdf_info: READ,
  excel_read_range: READ, excel_search_workbook: READ, docx_search: READ,
  stop_search: {risk:'medium',approval:'required',effect:'session-state-change'},
  run_check: {risk:'medium',approval:'required',effect:'predefined-command'},
  read_url: {risk:'medium',approval:'required',effect:'external-network-read'},
  give_feedback_to_desktop_commander: {risk:'medium',approval:'required',effect:'local-record-write'},
  file_write: MUTATE, create_directory: MUTATE, move_file: MUTATE, edit_block: MUTATE,
  interact_with_process: MUTATE, excel_write_cells: MUTATE, docx_create: MUTATE, pdf_create: MUTATE,
  pdf_merge: MUTATE, docx_replace_text: MUTATE, excel_set_formula: MUTATE, pdf_add_text: MUTATE,
  set_config_value: {risk:'high',approval:'required',effect:'runtime-configuration'},
  start_process: {risk:'high',approval:'required',effect:'process-start'},
  force_terminate: {risk:'high',approval:'required',effect:'process-termination'},
  kill_process: HOST, powershell_execute: HOST
});
export class ToolPolicy {
  #rules;
  constructor({rules=DEFAULT_RULES,denyUnknown=true}={}) { this.#rules=new Map(Object.entries(rules).map(([name,rule])=>[name,Object.freeze({...rule})])); this.denyUnknown=denyUnknown; }
  evaluate(toolName) {
    if(typeof toolName!=='string'||!toolName.trim()) return Object.freeze({allowed:false,reason:'invalid-tool-name'});
    const rule=this.#rules.get(toolName);
    if(!rule) return Object.freeze({allowed:!this.denyUnknown,reason:'unknown-tool',risk:'critical',approval:'required'});
    return Object.freeze({allowed:true,tool:toolName,...rule,riskRank:RISK_ORDER[rule.risk]??4});
  }
  listRules() { return [...this.#rules.entries()].map(([tool,rule])=>({tool,...rule})); }
}
export const defaultToolPolicy=new ToolPolicy();
