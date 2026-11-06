const readline = require('node:readline');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') send(msg.id, { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } });
  else if (msg.method === 'tools/list') send(msg.id, { tools: [{ name: 'probe', inputSchema: { type: 'object' } }] });
  else if (msg.method === 'tools/call') setTimeout(() => send(msg.id, { content: [{ type: 'text', text: 'called' }] }), 80);
});
function send(id, result) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n'); }
