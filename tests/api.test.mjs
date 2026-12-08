import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { createServer } from '../server/index.mjs';

async function start(dbPath) {
  const server = createServer({ dbPath, env: { MUSE_DEMO: '1' } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    async request(path, { method = 'GET', body, cookie } = {}) {
      return fetch(`${origin}${path}`, {
        method,
        headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    },
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

test('conversation uses saved default difficulty, preserves turns across restart and isolates other visitors', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'muse-api-'));
  let app;
  t.after(async () => {
    if (app) await app.close();
    await rm(temp, { recursive: true, force: true });
  });
  const location = join(temp, 'test.sqlite');
  app = await start(location);
  const config = await app.request('/api/config');
  const cookie = config.headers.get('set-cookie').split(';')[0];
  assert.equal((await config.json()).mode, 'demo');
  const save = await app.request('/api/preferences', { cookie, method: 'PUT', body: { name: '小宇', difficulty: '高级' } });
  assert.equal(save.status, 200);
  const startConversation = await app.request('/api/sessions', { cookie, method: 'POST', body: { sceneId: 'coffee' } });
  const { session } = await startConversation.json();
  assert.equal(session.difficulty, '高级');
  const path = `/api/sessions/${session.id}`;
  const request = { cookie, method: 'POST', body: { content: '昨天我刚去过一家店，你喜欢哪种口味？', requestId: 'first-turn' } };
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await app.request(`${path}/messages`, request);
    assert.equal(result.status, 200);
    assert.equal((await result.json()).session.messages.length, 3);
  }
  const finish = await app.request(`${path}/finish`, { cookie, method: 'POST', body: {} });
  assert.equal(finish.status, 200);
  await app.close();
  app = null;
  app = await start(location);
  const persisted = await app.request(path, { cookie });
  assert.equal(persisted.status, 200);
  const restored = (await persisted.json()).session;
  assert.equal(restored.messages[1].content, request.body.content);
  assert.equal(restored.report.dimensions.length, 8);
  assert.equal((await app.request(path)).status, 404);
});
