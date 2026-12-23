CREATE TABLE chat_images (
  id INTEGER PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  data BLOB NOT NULL
);

CREATE INDEX chat_images_message_idx ON chat_images(message_id);
