import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Interview, SystemOneClient } from '../index.js';

const steps = [
  { id: 'goal', title: 'Goal', question: { type: 'choice', instructions: 'Goal?', criteria: {} }, options: [
    { id: 'spend', label: 'Spend', description: '', metadata: {} },
    { id: 'status', label: 'Status', description: '', metadata: {} },
  ] },
  { id: 'filter', title: 'Filter', question: { type: 'choice', instructions: 'Filter?', criteria: {} }, options: [
    { id: 'open', label: 'Open', description: '', metadata: {} },
    { id: 'pending', label: 'Pending', description: '', metadata: {} },
  ] },
];

async function mockSystemOne() {
  const seen = [];
  const server = http.createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => {
      const payload = body ? JSON.parse(body) : null;
      seen.push({ path: request.url, authorization: request.headers.authorization, tenant: request.headers['x-tenant'], payload });
      response.setHeader('Content-Type', 'application/json');
      if (request.url === '/v1/models') {
        response.end(JSON.stringify({ data: [{ id: 'any-model', capabilities: ['decisions'] }] }));
        return;
      }
      const stepId = Object.keys(payload.questions)[0];
      const options = payload.state.options;
      const selected = options[options.length - 1];
      response.end(JSON.stringify({
        id: 'decision-node', model: 'any-model',
        answers: { [stepId]: { type: 'choice', choice: selected.id, probabilities: { [selected.id]: 1.0 }, confidence: 1.0 } },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, seen, endpoint: `http://127.0.0.1:${server.address().port}/v1/systemone` };
}

test('node client and interview complete an HTTP-backed flow', async () => {
  const mock = await mockSystemOne();
  try {
    const client = new SystemOneClient({ endpoint: mock.endpoint, model: 'any-model', token: 'dummy', headers: { 'X-Tenant': 'example' } });
    assert.equal((await client.capabilities()).available, true);
    const interview = new Interview(steps, { client });
    const created = await interview.create('demo', { source: 'test' });
    const sessionId = created.session.id;
    assert.equal(created.question.suggestion.option_id, 'status');
    await interview.answer(sessionId, 'status');
    const backed = await interview.back(sessionId, 'goal');
    assert.deepEqual(backed.session.answers, {});
    await interview.answer(sessionId, 'spend');
    await interview.answer(sessionId, 'open');
    const first = await interview.complete(sessionId, { executed: false });
    const second = await interview.complete(sessionId, { executed: true });
    assert.deepEqual(first.result, second.result);
    assert.equal(first.session.status, 'completed');
    assert.deepEqual(first.session.answers, { goal: 'spend', filter: 'open' });
    assert.equal(first.session.events.length, 5);
    assert.ok(mock.seen.every((request) => request.authorization === 'Bearer dummy'));
    assert.ok(mock.seen.every((request) => request.tenant === 'example'));
  } finally {
    await new Promise((resolve) => mock.server.close(resolve));
  }
});

test('dynamic options and explicit rules mode', async () => {
  const mock = await mockSystemOne();
  try {
    const client = new SystemOneClient({ endpoint: mock.endpoint, model: 'any-model' });
    const interview = new Interview(steps, { client });
    const created = await interview.create('demo');
    const sessionId = created.session.id;
    const dynamic = await interview.askWithOptions(sessionId, [{ id: 'dynamic', label: 'Dynamic', description: '', metadata: {} }]);
    assert.equal(dynamic.question.options[0].id, 'dynamic');
    await interview.answer(sessionId, 'dynamic', [{ id: 'dynamic', label: 'Dynamic', description: '', metadata: {} }]);
    await interview.answer(sessionId, 'pending');
    const completed = await interview.complete(sessionId);
    assert.deepEqual(completed.session.answers, { goal: 'dynamic', filter: 'pending' });
  } finally {
    await new Promise((resolve) => mock.server.close(resolve));
  }
  const rules = new Interview(steps, { allowRules: true });
  const created = await rules.create('demo');
  assert.equal(created.question.suggestion.source, 'rules');
  const unavailable = new Interview(steps);
  await assert.rejects(() => unavailable.create('demo'), /HTTP 503/);
});
