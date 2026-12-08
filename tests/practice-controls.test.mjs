import assert from 'node:assert/strict';
import test from 'node:test';

async function draftFactory() {
  let factory;
  try {
    ({ createDraft: factory } = await import('../public/practice.js'));
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  }
  assert.equal(typeof factory, 'function', 'the practice page should manage persistent drafts');
  return factory;
}

function memoryStorage() {
  const records = new Map();
  return {
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
  };
}

test('a displayed recommendation is an editable draft before sending, and successful send clears it', async () => {
  const createDraft = await draftFactory();
  const storage = memoryStorage();
  const draft = createDraft('chat-1', { storage, createId: () => 'send-1' });
  draft.set('那这周末好好休息吧。');
  assert.equal(draft.value, '那这周末好好休息吧。');
  draft.set('那这周末好好休息吧。我也想给自己放一天假。');
  assert.deepEqual(draft.submit(), {
    content: '那这周末好好休息吧。我也想给自己放一天假。', requestId: 'send-1',
  });
  draft.clear();
  assert.equal(createDraft('chat-1', { storage }).value, '');
});

test('a retry reuses the same request id after reload until the draft changes', async () => {
  const createDraft = await draftFactory();
  const storage = memoryStorage();
  let sequence = 0;
  const createId = () => `message-${++sequence}`;
  const first = createDraft('chat-2', { storage, createId });
  first.set(' 天气很舒服。 ');
  assert.deepEqual(first.submit(), { content: '天气很舒服。', requestId: 'message-1' });
  const retry = createDraft('chat-2', { storage, createId });
  assert.deepEqual(retry.submit(), { content: '天气很舒服。', requestId: 'message-1' });
  retry.set('想出去走走吗？');
  assert.deepEqual(retry.submit(), { content: '想出去走走吗？', requestId: 'message-2' });
  assert.equal(createDraft('chat-3', { storage }).value, '');
});

test('a slow send completion preserves a newer draft created after navigation', async () => {
  const createDraft = await draftFactory();
  const storage = memoryStorage();
  const oldView = createDraft('chat-1', { storage, createId: () => 'send-1' });
  oldView.set('上一次的回复');
  const submitted = oldView.submit();
  const newView = createDraft('chat-1', { storage });
  newView.set('新的草稿');
  oldView.clear(submitted);
  assert.equal(createDraft('chat-1', { storage }).value, '新的草稿');
});
