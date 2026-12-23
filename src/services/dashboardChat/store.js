const { SnowflakeUtil } = require('discord.js');
const { profileEnvSchema } = require('../config/schema');

const TITLE_LENGTH = 60;
const ACTIVE = "status IN ('queued', 'running')";
const MESSAGE_FIELDS = `m.id, m.chat_id AS chatId, m.role, m.content, m.status, m.error,
  m.created_at AS createdAt, m.completed_at AS completedAt, m.tools_json AS tools,
  (SELECT json_group_array(i.id) FROM chat_images i WHERE i.message_id = m.id) AS images`;

function toTitle(content) {
  const line = content.replace(/\s+/g, ' ').trim();
  return line.length > TITLE_LENGTH ? `${line.slice(0, TITLE_LENGTH - 1).toWellFormed()}…` : line;
}

// Memory notes need message IDs in Discord format. The increment keeps a reply after its request.
function createId(timestamp, increment) {
  return SnowflakeUtil.generate({ timestamp, increment }).toString();
}

function chatError(status, message) {
  return Object.assign(new Error(message), { status, chatError: true });
}

const toMessage = (row) =>
  row && { ...row, images: JSON.parse(row.images), tools: JSON.parse(row.tools) };

// Shared by the dashboard, which starts messages, and the bot, which answers them.
function createChatStore(database) {
  const profileId = database.prepare('SELECT id FROM profiles WHERE env = ?').pluck();
  const findChat = database.prepare(`
    SELECT c.id, c.title FROM chats c JOIN profiles p ON p.id = c.profile_id
    WHERE p.env = ? AND c.id = ?
  `);
  const listChats = database.prepare(`
    SELECT c.id, c.title, c.updated_at AS updatedAt FROM chats c
    JOIN profiles p ON p.id = c.profile_id WHERE p.env = ? ORDER BY c.updated_at DESC, c.id DESC
  `);
  const findMessage = database.prepare(`SELECT ${MESSAGE_FIELDS} FROM chat_messages m WHERE m.id = ?`);
  const listMessages = database.prepare(
    `SELECT ${MESSAGE_FIELDS} FROM chat_messages m WHERE m.chat_id = ? ORDER BY m.id`
  );
  const listEarlier = database.prepare(`
    SELECT ${MESSAGE_FIELDS} FROM chat_messages m
    WHERE m.chat_id = ? AND m.id < ? ORDER BY m.id DESC LIMIT ?
  `);
  const findActive = database.prepare(`
    SELECT m.chat_id AS chatId FROM chat_messages m
    JOIN chats c ON c.id = m.chat_id JOIN profiles p ON p.id = c.profile_id
    WHERE p.env = ? AND m.${ACTIVE} LIMIT 1
  `);
  const insertChat = database.prepare(`
    INSERT INTO chats (id, profile_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
  `);
  const touchChat = database.prepare('UPDATE chats SET updated_at = ? WHERE id = ?');
  const deleteChat = database.prepare('DELETE FROM chats WHERE id = ?');
  const insertMessage = database.prepare(`
    INSERT INTO chat_messages (id, chat_id, role, content, status, created_at)
    VALUES (@id, @chatId, @role, @content, @status, @createdAt)
  `);
  const insertImage = database.prepare(
    'INSERT INTO chat_images (message_id, type, data) VALUES (?, ?, ?)'
  );
  const listImages = database.prepare(
    'SELECT id, type, data FROM chat_images WHERE message_id = ? ORDER BY id'
  );
  const findImage = database.prepare(`
    SELECT i.type, i.data FROM chat_images i JOIN chat_messages m ON m.id = i.message_id
    WHERE m.chat_id = ? AND i.id = ?
  `);
  const insertTool = database.prepare(
    "UPDATE chat_messages SET tools_json = json_insert(tools_json, '$[#]', json(?)) WHERE id = ?"
  );
  const claimMessage = database.prepare(
    "UPDATE chat_messages SET status = 'running' WHERE id = ? AND status = 'queued'"
  );
  const finishMessage = database.prepare(`
    UPDATE chat_messages SET status = @status, content = @content, error = @error,
      completed_at = @completedAt WHERE id = @id AND status = 'running'
  `);
  const failMessage = database.prepare(`
    UPDATE chat_messages SET status = 'failed', error = ?, completed_at = ?
    WHERE id = ? AND status = 'queued'
  `);
  const interruptMessage = database.prepare(
    `UPDATE chat_messages SET status = 'interrupted', completed_at = ? WHERE id = ? AND ${ACTIVE}`
  );
  const interruptMessages = database.prepare(`
    UPDATE chat_messages SET status = 'interrupted', completed_at = @completedAt
    WHERE ${ACTIVE} AND (@queuedOnly = 0 OR status = 'queued') AND chat_id IN (
      SELECT c.id FROM chats c JOIN profiles p ON p.id = c.profile_id WHERE p.env = @env
    )
  `);

  const now = () => new Date().toISOString();

  function requireChat(profile, chatId) {
    const chat = findChat.get(profileEnvSchema.parse(profile), String(chatId));
    if (!chat) throw chatError(404, 'This chat was not found. It may have been deleted.');
    return chat;
  }

  const start = database.transaction((profile, chatId, content, images) => {
    const env = profileEnvSchema.parse(profile);
    const chat = chatId ? requireChat(env, chatId) : null;
    const active = findActive.get(env);
    if (active) {
      throw chatError(409, active.chatId === chat?.id
        ? 'Hellbot is still answering your last message.'
        : 'Hellbot is already answering in another chat.');
    }
    const timestamp = Date.now();
    const createdAt = new Date(timestamp).toISOString();
    const requestId = createId(timestamp, 0n);
    const replyId = createId(timestamp, 1n);
    const id = chat?.id || requestId;
    if (chat) touchChat.run(createdAt, id);
    else insertChat.run(id, profileId.get(env), toTitle(content) || 'Image', createdAt, createdAt);
    insertMessage.run({ id: requestId, chatId: id, role: 'owner', content, status: null, createdAt });
    insertMessage.run({ id: replyId, chatId: id, role: 'bot', content: null, status: 'queued', createdAt });
    for (const { type, data } of images) insertImage.run(requestId, type, data);
    return { chatId: id, requestId, replyId };
  });

  const remove = database.transaction((profile, chatId) => {
    const { id } = requireChat(profile, chatId);
    if (findActive.get(profile)?.chatId === id) {
      throw chatError(409, 'Stop the current answer before deleting this chat.');
    }
    deleteChat.run(id);
  });

  return {
    list: (profile) => listChats.all(profileEnvSchema.parse(profile)),
    read(profile, chatId) {
      const chat = requireChat(profile, chatId);
      return { ...chat, messages: listMessages.all(chat.id).map(toMessage) };
    },
    message: (id) => toMessage(findMessage.get(String(id))) || null,
    // Newest first.
    earlier: (chatId, beforeId, limit) => listEarlier.all(chatId, beforeId, limit).map(toMessage),
    images: (messageId) => listImages.all(messageId),
    addTool: (id, tool) => insertTool.run(JSON.stringify(tool), id),
    image(profile, chatId, imageId) {
      const image = findImage.get(requireChat(profile, chatId).id, imageId);
      if (!image) throw chatError(404, 'This image was not found.');
      return image;
    },
    // The dashboard and bot write at the same time, so both reads and writes need the write lock.
    start: (profile, chatId, content, images = []) => start.immediate(profile, chatId, content, images),
    remove: (profile, chatId) => remove.immediate(profile, chatId),
    claim: (id) => claimMessage.run(id).changes > 0,
    finish(id, { status, content = null, error = null }) {
      finishMessage.run({ id, status, content, error, completedAt: now() });
    },
    fail: (id, error) => failMessage.run(error, now(), id).changes > 0,
    interrupt: (id) => interruptMessage.run(now(), id).changes > 0,
    interruptAll(profile, { queuedOnly = false } = {}) {
      interruptMessages.run({
        completedAt: now(),
        queuedOnly: queuedOnly ? 1 : 0,
        env: profileEnvSchema.parse(profile),
      });
    },
  };
}

module.exports = { createChatStore, chatError };
