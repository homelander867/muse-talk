import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const SKILLS = ['topic', 'listen', 'emotion', 'natural', 'humor', 'logic', 'boundary', 'adapt'];

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const MAX_SECONDS_BETWEEN_ACTIONS = 5 * 60;
const now = () => new Date().toISOString();
const parse = (value) => value === null ? null : JSON.parse(value);
const messageColumns = 'role, content, created_at AS createdAt';

function summarize(row) {
  return {
    id: row.id, scene: parse(row.scene_json), difficulty: row.difficulty,
    status: row.status, startedAt: row.started_at, endedAt: row.ended_at,
    report: parse(row.report_json),
  };
}

function elapsedSeconds(from, until) {
  if (!from) return 0;
  const elapsed = Math.floor((Date.parse(until) - Date.parse(from)) / 1000);
  return Math.min(MAX_SECONDS_BETWEEN_ACTIONS, Math.max(0, elapsed));
}

function mastery(recent) {
  if (!recent.length) return '尚未掌握';
  const successful = recent.filter(({ rating }) => rating >= 3);
  const contexts = new Set(successful.map(({ context_id }) => context_id)).size;
  const successRatio = successful.length / recent.length;
  if (recent.length >= 4 && contexts >= 2 && successRatio >= 0.8 && recent.slice(0, 2).every(({ rating }) => rating === 4)) {
    return '能够独立运用';
  }
  if (recent.length >= 3 && contexts >= 2 && successRatio >= 0.6) return '基本掌握';
  return '正在练习';
}

export function openStore(path, { timeZone = 'Asia/Shanghai' } = {}) {
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path);
  database.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  database.exec(schema);

  function transaction(action) {
    database.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      database.exec('COMMIT');
      return result;
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }

  const get = (sql, ...params) => database.prepare(sql).get(...params);
  const all = (sql, ...params) => database.prepare(sql).all(...params);
  const run = (sql, ...params) => database.prepare(sql).run(...params);

  function receipt(owner, scope, requestId) {
    const row = get('SELECT input, result_json FROM request_receipts WHERE owner_id = ? AND scope = ? AND request_id = ?', owner, scope, requestId);
    return row ? { input: row.input, result: parse(row.result_json) } : null;
  }

  function saveReceipt(owner, scope, requestId, input, result = null) {
    run('INSERT INTO request_receipts (owner_id, scope, request_id, input, result_json) VALUES (?, ?, ?, ?, ?)',
      owner, scope, requestId, input, result === null ? null : JSON.stringify(result));
  }

  function sessionRow(owner, id) {
    return get('SELECT * FROM sessions WHERE owner_id = ? AND id = ?', owner, id);
  }

  function session(owner, id) {
    const row = sessionRow(owner, id);
    if (!row) return null;
    const messages = all(`SELECT ${messageColumns} FROM messages WHERE session_id = ? ORDER BY id`, id);
    return { ...summarize(row), messages, revision: row.revision };
  }

  function listSessions(owner) {
    return all('SELECT * FROM sessions WHERE owner_id = ? ORDER BY started_at DESC, rowid DESC', owner).map(summarize);
  }

  function appendMessage(id, role, content, createdAt) {
    run('INSERT INTO messages (session_id, role, content, created_at) VALUES (?, ?, ?, ?)', id, role, content, createdAt);
  }

  function addObservation(owner, skill, rating, contextId, timestamp) {
    if (!SKILLS.includes(skill) || ![1, 2, 3, 4].includes(rating)) return;
    run('INSERT INTO observations (owner_id, skill, rating, context_id, created_at) VALUES (?, ?, ?, ?, ?)',
      owner, skill, rating, contextId, timestamp);
  }

  function addIssue(owner, { skill, issue, evidence, advice }, createdAt) {
    if (!SKILLS.includes(skill) || ![issue, evidence, advice].every((field) => typeof field === 'string' && field.trim())) return;
    run('INSERT INTO issues (owner_id, skill, issue, evidence, advice, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      owner, skill, issue, evidence, advice, createdAt);
  }

  function drillProgress(owner, skill) {
    const counts = get('SELECT COUNT(*) AS attempts, COALESCE(SUM(passed), 0) AS passed FROM drill_attempts WHERE owner_id = ? AND skill = ?', owner, skill);
    return { attempts: counts.attempts, passed: counts.passed };
  }

  function coachMessages(owner) {
    return all(`SELECT ${messageColumns} FROM coach_messages WHERE owner_id = ? ORDER BY id`, owner);
  }

  function preferences(owner) {
    const row = get('SELECT name, difficulty FROM visitors WHERE id = ?', owner);
    return row ? { name: row.name, difficulty: row.difficulty } : null;
  }

  function customScenes(owner) {
    return all('SELECT scene_json FROM custom_scenes WHERE owner_id = ? ORDER BY created_at DESC, rowid DESC', owner)
      .map(({ scene_json }) => parse(scene_json));
  }

  function favorites(owner) {
    return all('SELECT scene_id FROM favorites WHERE owner_id = ? ORDER BY rowid', owner).map(({ scene_id }) => scene_id);
  }

  function growth(owner, timestamp = now()) {
    const today = localDate.format(new Date(timestamp));
    const completed = all("SELECT ended_at, active_seconds FROM sessions WHERE owner_id = ? AND status = 'completed'", owner);
    const drills = all('SELECT created_at FROM drill_attempts WHERE owner_id = ?', owner);
    const expressions = all('SELECT created_at FROM expression_attempts WHERE owner_id = ?', owner);
    const dailyCount = [...completed.map(({ ended_at }) => ended_at), ...drills.map(({ created_at }) => created_at), ...expressions.map(({ created_at }) => created_at)]
      .filter((date) => localDate.format(new Date(date)) === today).length;
    const summarizedSkills = SKILLS.map((skill) => {
      const history = all('SELECT rating, created_at AS createdAt, context_id FROM observations WHERE owner_id = ? AND skill = ? ORDER BY id DESC LIMIT 30', owner, skill);
      return { skill, level: mastery(history.slice(0, 6)), history: history.map(({ rating, createdAt }) => ({ rating, createdAt })).reverse() };
    });
    const issues = all(`SELECT latest.skill, counts.count, latest.issue, latest.evidence, latest.advice
      FROM (SELECT skill, COUNT(*) AS count, MAX(id) AS latest_id FROM issues WHERE owner_id = ? GROUP BY skill) counts
      JOIN issues latest ON latest.id = counts.latest_id ORDER BY counts.count DESC, latest.id DESC`, owner);
    const recentWeakness = summarizedSkills.flatMap(({ skill, history }) => {
      const recent = history.slice(-4);
      if (!recent.length) return [];
      const rating = recent.reduce((sum, item) => sum + item.rating, 0) / recent.length;
      const count = issues.find((issue) => issue.skill === skill)?.count ?? 0;
      return [{ skill, rating, count }];
    }).sort((left, right) => left.rating - right.rating || right.count - left.count);
    const recommendedSkill = recentWeakness.find(({ rating }) => rating < 3)?.skill
      ?? issues.find(({ skill }) => (recentWeakness.find((item) => item.skill === skill)?.rating ?? 0) < 3)?.skill
      ?? summarizedSkills.find(({ history }) => !history.length)?.skill
      ?? recentWeakness[0]?.skill ?? SKILLS[0];

    return {
      dailyCount, totalMinutes: Math.round(completed.reduce((sum, row) => sum + row.active_seconds, 0) / 60),
      completedCount: completed.length, skills: summarizedSkills, issues, sessions: listSessions(owner), recommendedSkill,
    };
  }

  return {
    close: () => database.close(),
    hasVisitor: (owner) => Boolean(get('SELECT 1 FROM visitors WHERE id = ?', owner)),
    createVisitor: (owner) => run('INSERT INTO visitors (id, created_at) VALUES (?, ?)', owner, now()),
    deleteVisitor: (owner) => run('DELETE FROM visitors WHERE id = ?', owner),
    session, listSessions, preferences, customScenes, favorites, receipt, coachMessages, drillProgress, growth,

    updatePreferences(owner, { name, difficulty }) {
      run('UPDATE visitors SET name = ?, difficulty = ? WHERE id = ?', name, difficulty, owner);
      return preferences(owner);
    },

    addCustomScene(owner, scene) {
      run('INSERT INTO custom_scenes (owner_id, id, scene_json, created_at) VALUES (?, ?, ?, ?)', owner, scene.id, JSON.stringify(scene), now());
      return scene;
    },

    setFavorite(owner, id, saved) {
      if (saved) run('INSERT OR IGNORE INTO favorites (owner_id, scene_id) VALUES (?, ?)', owner, id);
      else run('DELETE FROM favorites WHERE owner_id = ? AND scene_id = ?', owner, id);
      return favorites(owner);
    },

    startSession(owner, scene, difficulty, startedAt = now()) {
      const id = randomUUID();
      return transaction(() => {
        run(`INSERT INTO sessions (id, owner_id, scene_json, difficulty, status, started_at, active_since)
          VALUES (?, ?, ?, ?, 'active', ?, ?)`, id, owner, JSON.stringify(scene), difficulty, startedAt, startedAt);
        appendMessage(id, 'assistant', scene.opening, startedAt);
        return session(owner, id);
      });
    },

    setSessionStatus(owner, id, status, timestamp = now()) {
      return transaction(() => {
        const row = sessionRow(owner, id);
        if (!row || row.status === 'completed') return null;
        if (row.status !== status) {
          const activeSince = status === 'active' ? timestamp : null;
          const activeSeconds = row.active_seconds + elapsedSeconds(row.active_since, timestamp);
          run('UPDATE sessions SET status = ?, active_since = ?, active_seconds = ?, revision = revision + 1 WHERE id = ?',
            status, activeSince, activeSeconds, id);
        }
        return session(owner, id);
      });
    },

    markAssisted(owner, id) {
      run(`INSERT OR IGNORE INTO assisted_sessions (session_id)
        SELECT id FROM sessions WHERE id = ? AND owner_id = ? AND status != 'completed'`, id, owner);
    },

    commitTurn({ owner, id, revision, content, reply, requestId, createdAt = now() }) {
      return transaction(() => {
        const scope = `session:${id}`;
        if (receipt(owner, scope, requestId)) return false;
        const row = sessionRow(owner, id);
        if (!row || row.revision !== revision || row.status !== 'active') return false;
        const activeSeconds = row.active_seconds + elapsedSeconds(row.active_since, createdAt);
        run('UPDATE sessions SET revision = revision + 1, active_since = ?, active_seconds = ? WHERE id = ?', createdAt, activeSeconds, id);
        appendMessage(id, 'user', content, createdAt);
        appendMessage(id, 'assistant', reply, createdAt);
        saveReceipt(owner, scope, requestId, content);
        return true;
      });
    },

    completeSession({ owner, id, revision, report, endedAt = now() }) {
      return transaction(() => {
        const row = sessionRow(owner, id);
        if (!row || row.revision !== revision || row.status === 'completed') return false;
        const activeSeconds = row.active_seconds + elapsedSeconds(row.active_since, endedAt);
        run(`UPDATE sessions SET status = 'completed', ended_at = ?, active_since = NULL, active_seconds = ?, report_json = ?, revision = revision + 1 WHERE id = ?`,
          endedAt, activeSeconds, JSON.stringify(report), id);
        const sceneId = parse(row.scene_json).id;
        const assisted = Boolean(get('SELECT session_id FROM assisted_sessions WHERE session_id = ?', id));
        for (const { skill, rating } of report.dimensions) {
          addObservation(owner, skill, assisted && rating === 4 ? 3 : rating, `scene:${sceneId}`, endedAt);
        }
        for (const issue of report.issues) addIssue(owner, issue, endedAt);
        return true;
      });
    },

    commitCoach({ owner, content, reply, requestId, expectedLength, createdAt = now() }) {
      return transaction(() => {
        if (receipt(owner, 'coach', requestId)) return false;
        const { count } = get('SELECT COUNT(*) AS count FROM coach_messages WHERE owner_id = ?', owner);
        if (count !== expectedLength) return false;
        run("INSERT INTO coach_messages (owner_id, role, content, created_at) VALUES (?, 'user', ?, ?), (?, 'assistant', ?, ?)",
          owner, content, createdAt, owner, reply, createdAt);
        saveReceipt(owner, 'coach', requestId, content);
        return true;
      });
    },

    recordExpression(owner, exerciseId, answer, result, createdAt = now()) {
      run('INSERT INTO expression_attempts (owner_id, exercise_id, answer, result_json, created_at) VALUES (?, ?, ?, ?, ?)',
        owner, exerciseId, answer, JSON.stringify(result), createdAt);
    },

    commitDrill({ owner, requestId, skill, exerciseId, answer, hintLevel, result, expectedAttempts, createdAt = now() }) {
      return transaction(() => {
        const scope = `drill:${skill}`;
        const prior = receipt(owner, scope, requestId);
        if (prior) return prior.result;
        if (expectedAttempts !== undefined && drillProgress(owner, skill).attempts !== expectedAttempts) return null;
        run(`INSERT INTO drill_attempts (owner_id, skill, exercise_id, answer, passed, hint_level, result_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, owner, skill, exerciseId, answer, Number(result.passed), hintLevel, JSON.stringify(result), createdAt);
        const rating = result.passed ? 4 - hintLevel : 1;
        addObservation(owner, skill, rating, `drill:${exerciseId}`, createdAt);
        if (!result.passed) {
          addIssue(owner, {
            skill, issue: result.feedback, evidence: answer,
            advice: result.hint || '带着这条反馈修改回应，再尝试一次。',
          }, createdAt);
        }
        const storedResult = { ...result, progress: drillProgress(owner, skill) };
        saveReceipt(owner, scope, requestId, JSON.stringify([exerciseId, answer]), storedResult);
        return storedResult;
      });
    },

    export(owner) {
      const expressionAttempts = all(`SELECT exercise_id AS exerciseId, answer, result_json, created_at AS createdAt
        FROM expression_attempts WHERE owner_id = ? ORDER BY id`, owner).map(({ result_json, ...row }) => ({ ...row, result: parse(result_json) }));
      const drillAttempts = all(`SELECT exercise_id AS exerciseId, skill, answer, passed, hint_level AS hintLevel, result_json, created_at AS createdAt
        FROM drill_attempts WHERE owner_id = ? ORDER BY id`, owner).map(({ result_json, passed, ...row }) => ({ ...row, passed: Boolean(passed), result: parse(result_json) }));
      return {
        exportedAt: now(), preferences: preferences(owner), customScenes: customScenes(owner), favorites: favorites(owner),
        sessions: listSessions(owner).map(({ id }) => {
          const { revision, ...data } = session(owner, id);
          return data;
        }),
        coach: coachMessages(owner), expressionAttempts, drillAttempts, growth: growth(owner),
      };
    },
  };
}
