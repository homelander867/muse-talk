import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openStore } from '../server/store.mjs';

const scene = { id: 'coffee', title: '午休闲聊', opening: '今天好累啊。' };
const startedAt = '2026-12-03T04:00:00.000Z';

test('an atomic conversation turn has one receipt and survives a stale retry', (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  store.createVisitor('alice');
  const session = store.startSession('alice', scene, '初级', startedAt);
  const turn = {
    owner: 'alice', id: session.id, revision: session.revision,
    content: '今天开会多吗？', reply: '下午还有一场。', requestId: 'retry-one',
  };

  assert.equal(store.commitTurn(turn), true);
  assert.equal(store.commitTurn(turn), false);
  assert.equal(store.receipt('alice', `session:${session.id}`, 'retry-one').input, turn.content);
  assert.deepEqual(store.session('alice', session.id).messages.map((message) => message.role), ['assistant', 'user', 'assistant']);
});

test('visitor ownership isolates sessions and deletion cascades to practice history', (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  store.createVisitor('alice');
  store.createVisitor('bob');
  const session = store.startSession('alice', scene, '初级', startedAt);

  assert.equal(store.session('bob', session.id), null);
  assert.deepEqual(store.listSessions('bob'), []);
  store.deleteVisitor('alice');
  store.createVisitor('alice');
  assert.deepEqual(store.listSessions('alice'), []);
  assert.equal(store.hasVisitor('bob'), true);
});

test('skill mastery uses evidence across contexts and previous attempts stay retryable', (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  store.createVisitor('alice');
  const result = { passed: true, feedback: '接住了对方的信息。', hint: '' };
  for (let index = 0; index < 3; index += 1) {
    store.commitDrill({ owner: 'alice', requestId: `r-${index}`, skill: 'topic', exerciseId: 'one', answer: '愿意多说一点吗？', hintLevel: 0, result });
  }
  assert.equal(store.growth('alice').skills.find((item) => item.skill === 'topic').level, '正在练习');
  const input = { owner: 'alice', requestId: 'r-3', skill: 'topic', exerciseId: 'two', answer: '那接下来怎么安排？', hintLevel: 0, result };
  store.commitDrill(input);
  store.commitDrill(input);
  const growth = store.growth('alice');
  assert.equal(growth.skills.find((item) => item.skill === 'topic').level, '能够独立运用');
  assert.equal(store.drillProgress('alice', 'topic').attempts, 4);
  assert.deepEqual(store.receipt('alice', 'drill:topic', 'r-3').result.progress, { attempts: 4, passed: 4 });
});

test('paused time does not enter completed practice totals', (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  store.createVisitor('alice');
  const session = store.startSession('alice', scene, '初级', startedAt);
  store.setSessionStatus('alice', session.id, 'paused', '2026-12-03T04:02:00.000Z');
  store.setSessionStatus('alice', session.id, 'active', '2026-12-03T04:12:00.000Z');
  const current = store.session('alice', session.id);
  store.completeSession({ owner: 'alice', id: session.id, revision: current.revision, report: { dimensions: [], issues: [] }, endedAt: '2026-12-03T04:14:00.000Z' });
  assert.equal(store.growth('alice', '2026-12-03T05:00:00.000Z').totalMinutes, 4);
  assert.equal(store.growth('alice', '2026-12-03T05:00:00.000Z').dailyCount, 1);
});

test('remaining active overnight does not turn idle time into practice minutes', (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  store.createVisitor('alice');
  const { id, revision } = store.startSession('alice', scene, '初级', startedAt);
  store.commitTurn({ owner: 'alice', id, revision, requestId: 'day-one', content: '要休息一下吗？', reply: '好呀。', createdAt: '2026-12-03T04:02:00.000Z' });
  const current = store.session('alice', id);
  store.completeSession({ owner: 'alice', id, revision: current.revision, report: { dimensions: [], issues: [] }, endedAt: '2026-12-04T04:00:00.000Z' });
  assert.equal(store.growth('alice', '2026-12-04T05:00:00.000Z').totalMinutes, 7);
});

test('an unsuccessful independent drill records the weakness even when it gives no hint', (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  store.createVisitor('alice');
  const answer = '嗯。';
  const result = { passed: false, feedback: '还没有回应对方提到的细节。', hint: '' };
  store.commitDrill({ owner: 'alice', requestId: 'independent', skill: 'topic', exerciseId: 'one', answer, hintLevel: 0, result });

  const [issue] = store.growth('alice').issues;
  assert.equal(issue.evidence, answer);
  assert.equal(issue.count, 1);
  assert.ok(issue.advice.length > 0);
});

test('AI-assisted conversations alone do not establish independent mastery', (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  store.createVisitor('alice');
  for (const sceneId of ['coffee', 'school', 'travel', 'decline']) {
    const session = store.startSession('alice', { ...scene, id: sceneId }, '初级');
    store.markAssisted('alice', session.id);
    store.completeSession({ owner: 'alice', id: session.id, revision: session.revision, report: { dimensions: [{ skill: 'topic', rating: 4 }], issues: [] } });
  }
  const skill = store.growth('alice').skills.find((item) => item.skill === 'topic');
  assert.equal(skill.level, '基本掌握');
});
