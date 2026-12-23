CREATE TABLE agent_tasks (
  id TEXT PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  guild_id TEXT,
  channel_id TEXT,
  channel_name TEXT,
  user_id TEXT NOT NULL,
  user_name TEXT,
  request TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('running', 'completed', 'incomplete', 'stopped', 'failed', 'interrupted')
  ),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  duration_ms INTEGER,
  steps_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(steps_json)),
  reply TEXT,
  error TEXT
);

CREATE INDEX agent_tasks_profile_date_idx ON agent_tasks(profile_id, started_at DESC, id DESC);
CREATE INDEX agent_tasks_date_idx ON agent_tasks(started_at);

CREATE TABLE agent_task_events (
  id INTEGER PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('tool', 'approval', 'reminder', 'wait', 'stop')),
  name TEXT,
  outcome TEXT,
  occurred_at TEXT NOT NULL,
  duration_ms INTEGER,
  detail_json TEXT CHECK (detail_json IS NULL OR json_valid(detail_json))
);

CREATE INDEX agent_task_events_task_idx ON agent_task_events(task_id, id);
CREATE INDEX ai_api_calls_run_idx ON ai_api_calls(run_id);
