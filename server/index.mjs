import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AIError, createAI } from './ai.mjs';
import { HttpError, ensureSameOrigin, getCookie, json, requestJson, requestPath, setSecurityHeaders, staticAsset, textField } from './http.mjs';
import { openStore, SKILLS } from './store.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIFFICULTIES = ['初级', '中级', '高级'];
const CATEGORIES = ['职场沟通', '校园生活', '异性交流与恋爱', '朋友与日常社交', '家庭沟通', '陌生人与公共场合', '高情商与复杂沟通', '特殊沟通能力'];
const ASSIST_LEVELS = ['hints', 'suggestions', 'analysis'];
const MAX_TURNS = 40;
const VISITOR_COOKIE = 'muse_visitor';
const AI_WINDOW = 60_000;
const MAX_ASSIST_CONTEXT = 28;

function publicSession({ revision, ...session }) {
  return session;
}

function verifyChoice(value, choices, error) {
  if (!choices.includes(value)) throw new HttpError(400, error);
  return value;
}

function getRequestId(body) {
  const id = body.requestId;
  if (typeof id !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(id)) throw new HttpError(400, '请求标识无效，请重新操作。');
  return id;
}

function customScene(body) {
  const title = textField(body, 'title', '场景名称', 80);
  const category = verifyChoice(body.category, CATEGORIES, '请选择有效的场景分类。');
  const description = textField(body, 'description', '场景简介', 500, title);
  const skills = body.skills ?? ['natural'];
  if (!Array.isArray(skills) || !skills.length || skills.length > SKILLS.length || !skills.every((item) => SKILLS.includes(item))) {
    throw new HttpError(400, '请选择有效的练习能力。');
  }
  return {
    id: `custom-${randomUUID()}`, title, category, description,
    difficulty: verifyChoice(body.difficulty ?? '初级', DIFFICULTIES, '请选择有效的难度。'),
    person: textField(body, 'person', '人物名称', 60, '对话对象'),
    personality: textField(body, 'personality', '人物性格', 160, '自然真诚'),
    relationship: textField(body, 'relationship', '人物关系', 160, '视场景而定'),
    background: textField(body, 'background', '场景背景', 500, description),
    goal: textField(body, 'goal', '沟通目标', 240, '自然、清楚地交流。'),
    task: textField(body, 'task', '对话任务', 300, '回应开场，并尝试延续对话。'),
    opening: textField(body, 'opening', '对方的开场白', 600),
    skills: [...new Set(skills)],
  };
}

function configLimit(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function modelLimits(env) {
  const visitorLimit = configLimit(env.MUSE_AI_PER_VISITOR_PER_MINUTE, 30);
  const totalLimit = configLimit(env.MUSE_AI_TOTAL_PER_MINUTE, 180);
  const concurrencyLimit = configLimit(env.MUSE_AI_CONCURRENCY, 16);
  const visitors = new Map();
  let windowStart = 0;
  let total = 0;
  let pending = 0;
  return async function limited(owner, fn) {
    const time = Date.now();
    if (time - windowStart >= AI_WINDOW) {
      windowStart = time;
      total = 0;
      visitors.clear();
    }
    const count = visitors.get(owner) ?? 0;
    if (count >= visitorLimit || total >= totalLimit || pending >= concurrencyLimit) {
      throw new HttpError(429, '模型调用较频繁，请稍等再试。');
    }
    visitors.set(owner, count + 1);
    total += 1;
    pending += 1;
    try {
      return await fn();
    } finally {
      pending -= 1;
    }
  };
}

function cookieHeader(owner, secure, maxAge = 60 * 60 * 24 * 365) {
  return `${VISITOR_COOKIE}=${owner}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

function loadContent() {
  const read = (file) => JSON.parse(readFileSync(new URL(`../content/${file}.json`, import.meta.url), 'utf8'));
  return { scenes: read('scenes'), exercises: read('exercises') };
}

export function createServer({ env = process.env, dbPath = resolve(env.DATA_DIR || resolve(ROOT, 'data'), 'muse.sqlite'), ai = createAI(env) } = {}) {
  const { scenes, exercises } = loadContent();
  const scenesById = new Map(scenes.map((scene) => [scene.id, scene]));
  const store = openStore(dbPath, { timeZone: env.MUSE_TIME_ZONE || 'Asia/Shanghai' });
  const secureCookie = env.MUSE_SECURE_COOKIE === '1';
  const publicOrigin = env.MUSE_PUBLIC_ORIGIN ? new URL(env.MUSE_PUBLIC_ORIGIN).origin : undefined;
  const limitModel = modelLimits(env);
  const pending = new Set();

  const allScenes = (owner) => [...scenes, ...store.customScenes(owner)];
  const findScene = (owner, id) => scenesById.get(id) ?? store.customScenes(owner).find((scene) => scene.id === id);

  function visitor(request, response) {
    let owner = getCookie(request, VISITOR_COOKIE);
    if (!owner || !/^[a-z0-9_-]{43}$/i.test(owner) || !store.hasVisitor(owner)) {
      owner = randomBytes(32).toString('base64url');
      store.createVisitor(owner);
      response.setHeader('Set-Cookie', cookieHeader(owner, secureCookie || request.socket.encrypted));
    }
    return owner;
  }

  async function runModel(owner, kind, context) {
    return limitModel(owner, () => ai.run(kind, context));
  }

  async function exclusive(owner, key, fn) {
    const operation = `${owner}:${key}`;
    if (pending.has(operation)) throw new HttpError(409, '正在处理这项练习，请等当前操作结束。');
    pending.add(operation);
    try {
      return await fn();
    } finally {
      pending.delete(operation);
    }
  }

  function liveSession(owner, id) {
    const session = store.session(owner, id);
    if (!session) throw new HttpError(404, '找不到这段练习。');
    return session;
  }

  function drillState(owner, skill) {
    const catalog = exercises.drills.filter((item) => item.skill === skill);
    if (!catalog.length) throw new HttpError(404, '找不到这项专项训练。');
    const progress = store.drillProgress(owner, skill);
    return { exercise: catalog[progress.passed % catalog.length], hintLevel: Math.max(0, 2 - progress.passed), progress };
  }

  function repeat(owner, scope, requestId, input) {
    const prior = store.receipt(owner, scope, requestId);
    if (prior && prior.input !== input) throw new HttpError(409, '请求内容已变更，请重新提交。');
    return prior;
  }

  async function sessionAction(owner, id, action, body) {
    const session = liveSession(owner, id);
    if (action === 'status') {
      const status = verifyChoice(body.status, ['active', 'paused'], '请选择有效的练习状态。');
      if (session.status === 'completed') throw new HttpError(409, '练习已完成。');
      return { session: publicSession(store.setSessionStatus(owner, id, status)) };
    }
    const context = { scene: session.scene, difficulty: session.difficulty, messages: session.messages };
    if (action === 'assist') {
      const level = verifyChoice(body.level, ASSIST_LEVELS, '请选择有效的辅助层级。');
      if (session.status === 'completed') throw new HttpError(409, '请在对话练习中使用辅助。');
      const result = await runModel(owner, level, { ...context, messages: context.messages.slice(-MAX_ASSIST_CONTEXT) });
      store.markAssisted(owner, id);
      return { result };
    }
    if (action === 'finish') {
      if (session.status === 'completed') return { session: publicSession(session) };
      if (!session.messages.some(({ role }) => role === 'user')) throw new HttpError(409, '回复至少一轮后即可复盘。');
      return exclusive(owner, `session:${id}`, async () => {
        const endedAt = new Date().toISOString();
        const report = await runModel(owner, 'report', context);
        const stored = store.completeSession({ owner, id, revision: session.revision, report, endedAt });
        const latest = liveSession(owner, id);
        if (!stored && latest.status !== 'completed') throw new HttpError(409, '练习内容已有变化，请重新生成复盘。');
        return { session: publicSession(latest) };
      });
    }
    const content = textField(body, 'content', '消息内容', 2000);
    const requestId = getRequestId(body);
    if (repeat(owner, `session:${id}`, requestId, content)) return { session: publicSession(session) };
    if (session.status !== 'active') throw new HttpError(409, '请先恢复练习再发送消息。');
    if (session.messages.length >= MAX_TURNS * 2 + 1) throw new HttpError(409, '本次对话已达 40 轮，可以结束练习并查看复盘。');
    return exclusive(owner, `session:${id}`, async () => {
      const messages = [...context.messages, { role: 'user', content }];
      const { reply } = await runModel(owner, 'role', { ...context, messages });
      const stored = store.commitTurn({ owner, id, revision: session.revision, content, reply, requestId });
      if (!stored && !repeat(owner, `session:${id}`, requestId, content)) throw new HttpError(409, '练习状态已有变化，请重新打开练习。');
      return { session: publicSession(liveSession(owner, id)) };
    });
  }

  async function coachTurn(owner, body) {
    const content = textField(body, 'content', '消息内容', 2000);
    const requestId = getRequestId(body);
    const history = store.coachMessages(owner);
    if (repeat(owner, 'coach', requestId, content)) return { messages: history };
    return exclusive(owner, 'coach', async () => {
      const growth = store.growth(owner);
      const profile = {
        recommendedSkill: growth.recommendedSkill,
        skills: growth.skills.filter(({ history }) => history.length).map(({ skill, level }) => ({ skill, level })),
        issues: growth.issues.slice(0, 5),
        recentScenes: growth.sessions.filter(({ status }) => status === 'completed').slice(0, 3).map(({ scene, report }) => ({ title: scene.title, summary: report.summary, nextGoal: report.nextGoal })),
      };
      const messages = [...history.slice(-MAX_ASSIST_CONTEXT), { role: 'user', content }];
      const { reply } = await runModel(owner, 'coach', { messages, profile });
      if (!store.hasVisitor(owner)) throw new HttpError(409, '当前访客的数据已删除，请刷新页面。');
      const stored = store.commitCoach({ owner, content, reply, requestId, expectedLength: history.length });
      if (!stored && !repeat(owner, 'coach', requestId, content)) throw new HttpError(409, '教练对话已有变化，请刷新后重试。');
      return { messages: store.coachMessages(owner) };
    });
  }

  async function drillAttempt(owner, skill, body) {
    const requestId = getRequestId(body);
    const answer = textField(body, 'answer', '改写内容', 2000);
    const exerciseId = textField(body, 'exerciseId', '练习编号', 128);
    const scope = `drill:${skill}`;
    const input = JSON.stringify([exerciseId, answer]);
    const prior = repeat(owner, scope, requestId, input);
    if (prior) return { result: prior.result };
    const current = drillState(owner, skill);
    if (current.exercise.id !== exerciseId) throw new HttpError(409, '训练题目已更新，请刷新页面。');
    return exclusive(owner, scope, async () => {
      const result = await runModel(owner, 'drill', { exercise: current.exercise, answer, hintLevel: 2 - current.hintLevel });
      if (!store.hasVisitor(owner)) throw new HttpError(409, '当前访客的数据已删除，请刷新页面。');
      const saved = store.commitDrill({ owner, requestId, skill, exerciseId, answer, hintLevel: current.hintLevel, result, expectedAttempts: current.progress.attempts });
      if (!saved) throw new HttpError(409, '训练进度已更新，请刷新页面。');
      return { result: saved };
    });
  }

  async function api(request, response, pathname) {
    const method = request.method;
    if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) {
      response.setHeader('Allow', 'GET, POST, PUT, DELETE');
      throw new HttpError(405, '请求方法不受支持。');
    }
    if (method !== 'GET') ensureSameOrigin(request, publicOrigin, secureCookie);
    const body = ['POST', 'PUT'].includes(method) ? await requestJson(request) : null;
    const owner = visitor(request, response);
    const [, section, id, action, ...extra] = pathname.slice(1).split('/');
    if (extra.length || id === '' || action === '' || !section) throw new HttpError(404, '找不到该接口。');

    if (method === 'GET' && !id) {
      if (section === 'config') return { mode: ai.mode, model: ai.model };
      if (section === 'scenes') return { scenes: allScenes(owner), favorites: store.favorites(owner) };
      if (section === 'sessions') return { sessions: store.listSessions(owner) };
      if (section === 'exercises') return exercises;
      if (section === 'coach') return { messages: store.coachMessages(owner) };
      if (section === 'growth') return store.growth(owner);
      if (section === 'preferences') return { preferences: store.preferences(owner) };
      if (section === 'export') return store.export(owner);
    }
    if (method === 'GET' && id && !action) {
      if (section === 'sessions') return { session: publicSession(liveSession(owner, id)) };
      if (section === 'drills') return drillState(owner, id);
    }
    if (method === 'POST' && !id) {
      if (section === 'scenes') {
        if (store.customScenes(owner).length >= 100) throw new HttpError(409, '最多保存 100 个自定义场景。');
        return { scene: store.addCustomScene(owner, customScene(body)) };
      }
      if (section === 'sessions') {
        const scene = findScene(owner, textField(body, 'sceneId', '场景编号', 128));
        if (!scene) throw new HttpError(404, '找不到该场景。');
        const difficulty = verifyChoice(body.difficulty ?? store.preferences(owner).difficulty, DIFFICULTIES, '请选择有效的练习难度。');
        return { session: publicSession(store.startSession(owner, scene, difficulty)) };
      }
      if (section === 'coach') return coachTurn(owner, body);
    }
    if (method === 'POST' && id && !action) {
      if (section === 'expressions') {
        const exercise = exercises.expressions.find((item) => item.id === id);
        if (!exercise) throw new HttpError(404, '找不到这项表达训练。');
        const answer = textField(body, 'answer', '改写内容', 2000);
        const result = await runModel(owner, 'expression', { exercise, answer });
        if (!store.hasVisitor(owner)) throw new HttpError(409, '当前访客的数据已删除，请刷新页面。');
        store.recordExpression(owner, id, answer, result);
        return { result };
      }
      if (section === 'drills') return drillAttempt(owner, id, body);
    }
    if (method === 'POST' && section === 'sessions' && id && ['messages', 'assist', 'status', 'finish'].includes(action)) {
      return sessionAction(owner, id, action, body);
    }
    if (method === 'PUT' && section === 'favorites' && id && !action) {
      if (!findScene(owner, id)) throw new HttpError(404, '找不到该场景。');
      if (typeof body.saved !== 'boolean') throw new HttpError(400, '收藏状态无效。');
      return { favorites: store.setFavorite(owner, id, body.saved) };
    }
    if (method === 'PUT' && section === 'preferences' && !id) {
      const current = store.preferences(owner);
      const name = textField(body, 'name', '称呼', 32, '');
      const difficulty = verifyChoice(body.difficulty ?? current.difficulty, DIFFICULTIES, '请选择有效的练习难度。');
      return { preferences: store.updatePreferences(owner, { name: body.name === undefined ? current.name : name, difficulty }) };
    }
    if (method === 'DELETE' && section === 'data' && !id) {
      request.resume();
      store.deleteVisitor(owner);
      response.setHeader('Set-Cookie', cookieHeader('', secureCookie || request.socket.encrypted, 0));
      return { ok: true };
    }
    throw new HttpError(404, '找不到该接口。');
  }

  const server = createHttpServer({ requestTimeout: 65_000, headersTimeout: 15_000 }, async (request, response) => {
    setSecurityHeaders(response);
    try {
      const pathname = requestPath(request);
      if (pathname === '/healthz' && (request.method === 'GET' || request.method === 'HEAD')) {
        return json(response, 200, { ok: true });
      }
      if (pathname.startsWith('/api/')) {
        const result = await api(request, response, pathname);
        return json(response, 200, result);
      }
      if (await staticAsset(request, response, pathname)) return;
      throw new HttpError(404, '找不到该页面。');
    } catch (error) {
      if (response.destroyed) return;
      request.resume();
      if (error instanceof HttpError || error instanceof AIError) return json(response, error.status, { error: error.message });
      console.error('Muse Talk request failed:', error.code ?? error.name);
      return json(response, 500, { error: '操作暂时无法完成，请稍后再试。' });
    }
  });
  server.once('close', () => store.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || '3000');
  const server = createServer();
  server.listen(port, host, () => {
    const address = server.address();
    const displayHost = host.includes(':') ? `[${host}]` : host;
    console.log(`Muse Talk listening at http://${displayHost}:${address.port}`);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close());
  }
}
