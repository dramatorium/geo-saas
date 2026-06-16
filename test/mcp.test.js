import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleRpc, mcpMeta } from '../services/mcp/server.js';

test('MCP initialize → protocolVersion + serverInfo + tools capability', async () => {
  const r = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(r.jsonrpc, '2.0');
  assert.equal(r.id, 1);
  assert.equal(r.result.protocolVersion, mcpMeta.PROTOCOL_VERSION);
  assert.equal(r.result.serverInfo.name, 'geo-saas');
  assert.ok(r.result.capabilities.tools, 'tools capability advertised');
});

test('MCP tools/list exposes geo_audit requiring url', async () => {
  const r = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const tool = r.result.tools.find((t) => t.name === 'geo_audit');
  assert.ok(tool, 'geo_audit tool present');
  assert.ok(tool.inputSchema.required.includes('url'), 'url is required');
});

test('MCP notifications/initialized is a no-response notification', async () => {
  const r = await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(r, null);
});

test('MCP ping → empty result', async () => {
  const r = await handleRpc({ jsonrpc: '2.0', id: 3, method: 'ping' });
  assert.deepEqual(r.result, {});
});

test('MCP unknown method → -32601; bad envelope → -32600', async () => {
  const r = await handleRpc({ jsonrpc: '2.0', id: 9, method: 'nope/nope' });
  assert.equal(r.error.code, -32601);
  const bad = await handleRpc({ method: 'x' });
  assert.equal(bad.error.code, -32600);
});

test('MCP unknown tool → -32602', async () => {
  const r = await handleRpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'nope', arguments: {} } });
  assert.equal(r.error.code, -32602);
});
