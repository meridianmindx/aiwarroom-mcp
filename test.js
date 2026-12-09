import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { agentCost, requestCost, findModel, TASKS } from './index.js';

const m = { id: 'x/model-a', name: 'Model A', in: 2, out: 10, cr: 0.2, cw: 2.5, bin: 1, bout: 5, created: 2 };

test('requestCost: plain, cached and batch', () => {
    assert.equal(requestCost(m, { input: 1e6, output: 1e6 }), 12);
    assert.equal(requestCost(m, { input: 1e6, output: 0, cached: 5e5 }), 1.1);
    assert.equal(requestCost(m, { input: 1e6, output: 1e6, batch: true }), 6);
    assert.equal(requestCost({ ...m, bin: null }, { input: 1, output: 1, batch: true }), null);
});

test('agentCost matches the site maths for a one-turn task', () => {
    // one turn: (S+u) at cache-write price, (o+r) at output price
    const c = agentCost(m, { S: 1000, u: 0, o: 100, r: 0, N: 1 });
    assert.ok(Math.abs(c - (1000 * 2.5 + 100 * 10) / 1e6) < 1e-12);
    assert.ok(agentCost(m, TASKS.bugfix, true) < agentCost(m, TASKS.bugfix, false));
});

test('findModel: exact id, then name substring, newest first', () => {
    const ms = [m, { ...m, id: 'x/model-a-mini', name: 'Model A Mini', created: 3 }];
    assert.equal(findModel(ms, 'x/model-a').model.id, 'x/model-a');
    assert.equal(findModel(ms, 'model a').model.id, 'x/model-a');
    assert.equal(findModel(ms, 'nothing'). model, null);
});

test('stdio server answers all three tools with live data', { skip: process.env.OFFLINE }, async () => {
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StdioClientTransport({ command: 'node', args: ['bin.js'] }));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(t => t.name).sort(), ['estimate_cost', 'get_model_price', 'search_models']);
    const p = await client.callTool({ name: 'get_model_price', arguments: { model: 'claude sonnet' } });
    assert.match(p.content[0].text, /Input: \$/);
    const s = await client.callTool({ name: 'search_models', arguments: { provider: 'openai', limit: 3 } });
    assert.equal(s.structuredContent.models.length, 3);
    const e = await client.callTool({ name: 'estimate_cost', arguments: { models: ['claude opus', 'gpt-6.2'], task: 'bugfix' } });
    assert.equal(e.structuredContent.results.length, 2);
    const bad = await client.callTool({ name: 'estimate_cost', arguments: { models: ['x'] } });
    assert.equal(bad.isError, true);
    await client.close();
});
