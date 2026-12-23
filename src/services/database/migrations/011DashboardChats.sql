CREATE TABLE chats (
  id TEXT PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX chats_profile_date_idx ON chats(profile_id, updated_at DESC);

CREATE TABLE chat_messages (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'bot')),
  content TEXT,
  status TEXT CHECK (
    status IN ('queued', 'running', 'completed', 'stopped', 'failed', 'interrupted')
  ),
  error TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX chat_messages_chat_idx ON chat_messages(chat_id, id);
CREATE INDEX chat_messages_active_idx ON chat_messages(status)
  WHERE status IN ('queued', 'running');
