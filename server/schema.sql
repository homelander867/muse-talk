CREATE TABLE IF NOT EXISTS visitors (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  difficulty TEXT NOT NULL DEFAULT '初级'
);

CREATE TABLE IF NOT EXISTS custom_scenes (
  owner_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  scene_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE IF NOT EXISTS favorites (
  owner_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  scene_id TEXT NOT NULL,
  PRIMARY KEY (owner_id, scene_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  scene_json TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'completed')),
  started_at TEXT NOT NULL,
  ended_at TEXT,
  active_since TEXT,
  active_seconds INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 0,
  report_json TEXT
);
CREATE INDEX IF NOT EXISTS sessions_owner_time ON sessions(owner_id, started_at);

CREATE TABLE IF NOT EXISTS assisted_sessions (
  session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_session ON messages(session_id, id);

CREATE TABLE IF NOT EXISTS coach_messages (
  id INTEGER PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS coach_owner ON coach_messages(owner_id, id);

CREATE TABLE IF NOT EXISTS expression_attempts (
  id INTEGER PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL,
  answer TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS expression_owner ON expression_attempts(owner_id, id);

CREATE TABLE IF NOT EXISTS drill_attempts (
  id INTEGER PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  skill TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  answer TEXT NOT NULL,
  passed INTEGER NOT NULL CHECK (passed IN (0, 1)),
  hint_level INTEGER NOT NULL CHECK (hint_level BETWEEN 0 AND 2),
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS drills_owner_skill ON drill_attempts(owner_id, skill, id);

CREATE TABLE IF NOT EXISTS observations (
  id INTEGER PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  skill TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 4),
  created_at TEXT NOT NULL,
  context_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS observations_owner_skill ON observations(owner_id, skill, id);

CREATE TABLE IF NOT EXISTS issues (
  id INTEGER PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  skill TEXT NOT NULL,
  issue TEXT NOT NULL,
  evidence TEXT NOT NULL,
  advice TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS issues_owner_skill ON issues(owner_id, skill, id);

CREATE TABLE IF NOT EXISTS request_receipts (
  owner_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  request_id TEXT NOT NULL,
  input TEXT NOT NULL,
  result_json TEXT,
  PRIMARY KEY(owner_id, scope, request_id)
);
