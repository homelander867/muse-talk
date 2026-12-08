import { runDemo } from './ai-demo.mjs';
import { promptMessages, skills, styles } from './prompts.mjs';

const OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_TIMEOUT_MS = 45_000;
const TEXT_TASKS = new Set(['role', 'coach']);

export class AIError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.statusCode = status;
    this.code = code;
  }
}

function invalidResponse() {
  return new AIError(502, 'AI_INVALID_RESPONSE', '模型返回的内容无法解析，请再试一次。');
}

function upstreamError(status) {
  const reason = {
    400: '请检查模型和供应商是否支持 Chat Completions 接口。',
    401: '请检查服务端配置的 API Key。',
    403: '请检查 API Key 是否拥有该模型的访问权限。',
    404: '请检查服务端的接口地址和模型名称。',
    429: '模型服务暂时达到调用限额，请稍后重试。',
  };
  return new AIError(502, 'AI_UPSTREAM_ERROR', reason[status] ?? '暂时无法连接模型服务，请稍后重试。');
}

function resolveEndpoint(input) {
  try {
    const url = new URL(input);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
    url.pathname = `${url.pathname.replace(/\/+$/u, '')}/chat/completions`;
    return url;
  } catch {
    return null;
  }
}

function expect(value, predicate) {
  if (!predicate(value)) throw invalidResponse();
  return value;
}

const object = value => expect(value, item => item && typeof item === 'object' && !Array.isArray(item));
const text = value => expect(value, item => typeof item === 'string' && !!item.trim()).trim();
const array = (value, mapper, max = 8) => expect(value, Array.isArray).slice(0, max).map(mapper);
const skill = value => expect(value, item => Object.hasOwn(skills, item));
const quote = value => text(value).replace(/^[“「『"]|[”」』"]$/gu, '').trim();

function fields(input, keys) {
  const value = object(input);
  return Object.fromEntries(keys.map(key => [key, text(value[key])]));
}

function quotesFrom(context, userOnly) {
  const turns = (context.messages ?? []).filter(message => !userOnly || message.role === 'user');
  return {
    length: turns.length,
    matches: excerpt => !!excerpt && turns.some(turn => turn.content.includes(excerpt)),
  };
}

function validateReport(value, context) {
  const evidence = quotesFrom(context, true);
  const issues = array(value.issues, item => ({ ...fields(item, ['issue', 'advice']), skill: skill(item.skill), evidence: quote(item.evidence) }), 3);
  const examples = array(value.examples, item => ({ ...fields(item, ['comment', 'rewrite']), quote: quote(item.quote) }), 3);
  const dimensions = new Map(array(value.dimensions, item => {
    object(item);
    const rating = expect(item.rating, score => score === null || (Number.isInteger(score) && score >= 1 && score <= 4));
    return [skill(item.skill), { skill: item.skill, rating, note: text(item.note) }];
  }));
  return {
    ...fields(value, ['summary', 'nextGoal']),
    strengths: array(value.strengths, text, 3),
    issues: issues.filter(item => evidence.matches(item.evidence)),
    examples: examples.filter(item => evidence.matches(item.quote)),
    missed: array(value.missed, text, 3),
    techniques: array(value.techniques, text, 3),
    dimensions: Object.keys(skills).map(key => {
      if (evidence.length < 2) return { skill: key, rating: null, note: '本次用户发言较少，继续练习后再观察。' };
      return dimensions.get(key) ?? { skill: key, rating: null, note: '本次练习中的依据不足。' };
    }),
  };
}

function validateSuggestions(value) {
  const parsed = array(value.items, item => fields(item, ['style', 'text', 'why', 'effect', 'possibleReply', 'suitable']));
  const byStyle = new Map(parsed.map(item => [item.style, item]));
  if (parsed.length !== styles.length || !styles.every(style => byStyle.has(style)) || new Set(parsed.map(item => item.text)).size !== styles.length) {
    throw invalidResponse();
  }
  return { items: styles.map(style => byStyle.get(style)) };
}

const validators = {
  hints(value) {
    const items = array(value.items, text, 4);
    if (!items.length) throw invalidResponse();
    return { title: text(value.title), items };
  },
  suggestions: validateSuggestions,
  analysis(value, context) {
    const evidence = quotesFrom(context, false);
    const observations = array(value.observations, item => ({ ...fields(item, ['issue', 'advice']), evidence: quote(item.evidence) }), 3)
      .filter(item => evidence.matches(item.evidence));
    if (!observations.length) throw invalidResponse();
    return { observations };
  },
  report: validateReport,
  expression: value => fields(value, ['feedback', 'strength', 'nextTry']),
  drill(value, context) {
    const passed = expect(value.passed, item => typeof item === 'boolean');
    const hint = expect(value.hint, item => typeof item === 'string').trim();
    return { passed, feedback: text(value.feedback), hint: passed || context.hintLevel >= 2 ? '' : hint };
  },
};

function normalizeResponse(kind, content, context) {
  const cleaned = text(content).replace(/^```(?:json|text)?\s*([\s\S]*?)\s*```$/iu, '$1').trim();
  if (TEXT_TASKS.has(kind) && !cleaned.startsWith('{')) return { reply: text(cleaned) };
  let parsed;
  try {
    parsed = object(JSON.parse(cleaned));
  } catch {
    throw invalidResponse();
  }
  if (TEXT_TASKS.has(kind)) return fields(parsed, ['reply']);
  return validators[kind](parsed, context);
}

async function providerContent(endpoint, key, request, timeout) {
  const signal = AbortSignal.timeout(timeout);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(request),
      redirect: 'error',
      signal,
    });
    if (!response.ok) {
      const error = upstreamError(response.status);
      if (response.body) void response.body.cancel().catch(() => {});
      throw error;
    }
    const result = await response.json();
    const choice = result?.choices?.[0];
    if (choice?.finish_reason === 'length') throw invalidResponse();
    const content = choice?.message?.content;
    if (Array.isArray(content)) return content.map(part => part?.type === 'text' ? part.text : '').join('');
    return content;
  } catch (error) {
    if (error instanceof AIError) throw error;
    if (signal.aborted) throw new AIError(504, 'AI_TIMEOUT', '模型等待超时，请再试一次。');
    if (error instanceof SyntaxError) throw invalidResponse();
    throw upstreamError();
  }
}

export function createAI(env = process.env) {
  const key = env.AI_API_KEY?.trim();
  const model = env.AI_MODEL?.trim();
  const reasoningEffort = env.AI_REASONING_EFFORT?.trim();
  const endpoint = resolveEndpoint(env.AI_BASE_URL?.trim() || OPENAI_BASE_URL);
  const configuredTimeout = Number(env.AI_TIMEOUT_MS);
  const timeout = Number.isInteger(configuredTimeout) && configuredTimeout >= 100 && configuredTimeout <= 300_000
    ? configuredTimeout
    : DEFAULT_TIMEOUT_MS;
  const mode = env.MUSE_DEMO === '1' ? 'demo' : key && model && endpoint ? 'live' : 'unconfigured';

  return {
    mode,
    model: mode === 'live' ? model : mode === 'demo' ? '本地演示' : '',
    async run(kind, context) {
      if (mode === 'unconfigured') {
        throw new AIError(503, 'AI_UNCONFIGURED', '请先在服务端配置 AI_API_KEY、AI_MODEL 和正确的模型接口地址。');
      }
      if (mode === 'demo') return runDemo(kind, context);
      const request = { model, messages: promptMessages(kind, context) };
      if (reasoningEffort) request.reasoning_effort = reasoningEffort;
      if (env.AI_JSON_MODE === '1' && !TEXT_TASKS.has(kind)) request.response_format = { type: 'json_object' };
      const content = await providerContent(endpoint, key, request, timeout);
      return normalizeResponse(kind, content, context);
    },
  };
}
