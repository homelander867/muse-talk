import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

// Dynamic import lets the initial red run report a missing implementation as a failed test.
const loadAdapter = () => import('../server/ai.mjs');

const context = {
  scene: { id: 'coffee', title: '午休闲聊', person: '林澈', personality: '慢热', opening: '今天想换一家咖啡店。' },
  difficulty: '中级',
  messages: [
    { role: 'assistant', content: '今天想换一家咖啡店。' },
    { role: 'user', content: '我也喜欢手冲。' },
  ],
};

async function provider(t, response, onRequest = () => {}, status = 200) {
  const service = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    onRequest(req, JSON.parse(body));
    res.writeHead(status, { 'content-type': 'application/json' });
    const result = status === 200 ? { choices: [{ message: { content: response }, finish_reason: 'stop' }] } : response;
    res.end(JSON.stringify(result));
  });
  service.listen(0, '127.0.0.1');
  await once(service, 'listening');
  t.after(() => new Promise(resolve => service.close(resolve)));
  return { AI_API_KEY: 'test-secret', AI_MODEL: 'local-stub', AI_BASE_URL: `http://127.0.0.1:${service.address().port}/v1/` };
}

test('configured adapter sends role history to Chat Completions with server credentials', async (t) => {
  const { createAI } = await loadAdapter();
  let request;
  const env = await provider(t, '你喜欢偏酸一点的豆子吗？', (req, body) => { request = { url: req.url, auth: req.headers.authorization, body }; });
  const ai = createAI(env);
  assert.equal(ai.mode, 'live');
  assert.deepEqual(await ai.run('role', context), { reply: '你喜欢偏酸一点的豆子吗？' });
  assert.equal(request.url, '/v1/chat/completions');
  assert.equal(request.auth, 'Bearer test-secret');
  assert.equal(request.body.model, 'local-stub');
  assert.equal(Object.hasOwn(request.body, 'reasoning_effort'), false);
  assert.match(request.body.messages[0].content, /林澈/);
  assert.deepEqual(request.body.messages.slice(1), context.messages);
});

test('configured reasoning effort is forwarded to Chat Completions', async (t) => {
  const { createAI } = await loadAdapter();
  let body;
  const env = await provider(t, '那下次试试这家。', (_request, payload) => { body = payload; });
  const ai = createAI({ ...env, AI_MODEL: 'gpt-6.1-terra', AI_REASONING_EFFORT: 'low' });
  await ai.run('role', context);
  assert.equal(body.model, 'gpt-6.1-terra');
  assert.equal(body.reasoning_effort, 'low');
});

test('provider rejects malformed structured output rather than returning a different mode', async (t) => {
  const { createAI } = await loadAdapter();
  const env = await provider(t, '{"title":"思考提示","items":[0]}');
  await assert.rejects(createAI(env).run('hints', context), { code: 'AI_INVALID_RESPONSE' });
});

test('upstream failure never echoes credentials or provider payload to client', async (t) => {
  const { createAI } = await loadAdapter();
  const env = await provider(t, { error: { message: 'blocked key test-secret' } }, undefined, 401);
  await assert.rejects(createAI(env).run('role', context), error => error.code === 'AI_UPSTREAM_ERROR' && !error.message.includes('test-secret'));
});

test('missing configuration remains explicit and demo exercises return usable local results', async () => {
  const { createAI } = await loadAdapter();
  const missing = createAI({});
  assert.equal(missing.mode, 'unconfigured');
  await assert.rejects(missing.run('role', context), { code: 'AI_UNCONFIGURED' });

  const demo = createAI({ MUSE_DEMO: '1' });
  assert.equal(demo.mode, 'demo');
  assert.equal((await demo.run('suggestions', context)).items.length, 4);
  assert.ok((await demo.run('role', context)).reply);
  const report = await demo.run('report', context);
  assert.equal(report.examples[0].quote, '我也喜欢手冲。');
  assert.equal(report.dimensions.length, 8);
});

test('report drops unsupported quotations and ratings without enough dialogue', async (t) => {
  const { createAI } = await loadAdapter();
  const report = {
    summary: '聊到了咖啡。', strengths: [], missed: [], techniques: [], nextGoal: '继续聊聊口味。',
    examples: [{ quote: '手冲', comment: '分享喜好。', rewrite: '我也喜欢手冲。' }, { quote: '我临时爽约', comment: '无关', rewrite: '无关' }],
    issues: [{ skill: 'topic', issue: '话题未展开', evidence: '虚构引用', advice: '继续聊聊口味。' }],
    dimensions: [{ skill: 'topic', rating: 2, note: '只分享自己的喜好。' }],
  };
  const env = await provider(t, `\`\`\`json\n${JSON.stringify(report)}\n\`\`\``);
  const result = await createAI(env).run('report', context);
  assert.deepEqual(result.examples.map(example => example.quote), ['手冲']);
  assert.deepEqual(result.issues, []);
  assert.equal(result.dimensions.length, 8);
  assert.ok(result.dimensions.every(item => item.rating === null));
});

test('catalog covers all eight scenario categories and rotates every drill skill across contexts', async () => {
  const scenes = JSON.parse(await readFile(new URL('../content/scenes.json', import.meta.url), 'utf8'));
  const exercises = JSON.parse(await readFile(new URL('../content/exercises.json', import.meta.url), 'utf8'));
  assert.equal(new Set(scenes.map(scene => scene.category)).size, 8);
  assert.equal(new Set(scenes.map(scene => scene.id)).size, scenes.length);
  assert.ok(scenes.every(scene => scene.personality && scene.relationship && scene.goal && scene.opening && scene.skills.length));
  for (const skill of ['topic', 'listen', 'emotion', 'natural', 'humor', 'logic', 'boundary', 'adapt']) {
    const options = exercises.drills.filter(drill => drill.skill === skill);
    assert.ok(new Set(options.map(drill => drill.scenario)).size >= 3, skill);
    assert.ok(options.every(drill => drill.hints.length === 2), skill);
  }
  assert.ok(exercises.expressions.every(exercise => exercise.variants.length >= 3));
});
