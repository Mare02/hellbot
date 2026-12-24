const config = require('../../utils/config');
const { characterPrompt, dashboardChatPrompt } = require('../../utils/aiPrompts');
const { usePrompt } = require('../AIservice');
const { initializeRuntimeConfig } = require('../config/runtime');
const { withLogContext } = require('../logging');
const { fetchManagedGuild } = require('../managedGuild');
const { INTERRUPTED } = require('../agent');
const { CHANNEL_NAME } = require('./constants');

const HISTORY_LENGTH = 20;
const HISTORY_TEXT_LIMIT = 20000;
const ENTRY_TEXT_LIMIT = 4000;
const CONTEXT_ENTRY_LIMIT = 2000;
const DEFAULT_CONTEXT_LENGTH = 15;
const MAX_CONTEXT_LENGTH = 50;

let active = null;

const chats = () => initializeRuntimeConfig().chats;

function toEntry({ id, role, content, status, error, createdAt, images }, textLimit) {
  const isCut = content?.length > textLimit;
  return {
    messageId: id,
    author: role === 'owner' ? 'owner' : 'you',
    createdAt,
    content: isCut ? `${content.slice(0, textLimit).toWellFormed()}…` : content,
    ...(isCut ? { cut: true } : {}),
    ...(status && status !== 'completed' ? { status } : {}),
    ...(error ? { error } : {}),
    ...(images.length ? { images: images.length } : {}),
  };
}

const toDataUrl = ({ type, data }) => `data:${type};base64,${data.toString('base64')}`;

// Takes messages from newest to oldest until the shared limit is used, and returns them oldest first.
function toEntries(messages, textLimit) {
  const entries = [];
  let used = 0;
  for (const message of messages) {
    const entry = toEntry(message, textLimit);
    used += entry.content?.length || 0;
    if (used > HISTORY_TEXT_LIMIT) break;
    entries.unshift(entry);
  }
  return entries;
}

function createContextHandler(chatId, beforeId) {
  return async ({ limit, message_id: messageId } = {}) => {
    if (messageId) {
      const message = chats().message(messageId);
      if (message?.chatId !== chatId) throw new Error('This message was not found in the current chat.');
      return {
        success: true,
        messages: [toEntry(message, HISTORY_TEXT_LIMIT)],
        __aiVisionImages: chats()
          .images(message.id)
          .map((image) => ({ messageId: message.id, attachmentId: String(image.id), url: toDataUrl(image) })),
      };
    }
    const requested = Number.parseInt(limit, 10) || DEFAULT_CONTEXT_LENGTH;
    const length = Math.min(MAX_CONTEXT_LENGTH, Math.max(1, requested));
    const messages = chats().earlier(chatId, beforeId, length);
    return { success: true, messages: toEntries(messages, CONTEXT_ENTRY_LIMIT) };
  };
}

// Lets a tool use an image from an earlier message of the same chat.
function createImageLookup(chatId) {
  return (messageId, imageId) => {
    const image =
      chats().message(messageId)?.chatId === chatId &&
      chats().images(messageId).find(({ id }) => String(id) === String(imageId));
    if (!image) throw new Error('This image was not found in the current chat.');
    return toDataUrl(image);
  };
}

async function generateReply({ id, chatId }, { client, signal, onChange, getJobStatus }) {
  const [request, ...earlier] = chats().earlier(chatId, id, HISTORY_LENGTH + 1);
  const history = toEntries(earlier, ENTRY_TEXT_LIMIT);
  const guild = await fetchManagedGuild(client);
  const images = chats().images(request.id).map(toDataUrl);
  let failure = null;
  const content = await usePrompt(
    request.content || '(Image without text.)',
    [characterPrompt(), dashboardChatPrompt({ guild, history })].join('\n\n'),
    images.length ? images : undefined,
    undefined,
    {
      channel: { id: chatId, name: CHANNEL_NAME },
      guild,
      user: { id: config.owner.id, username: config.owner.name },
      messageId: request.id,
      enableAgent: true,
      runId: id,
      signal,
      onProgress: onChange,
      onTool: (tool) => {
        try {
          chats().addTool(id, tool);
          onChange();
        } catch (error) {
          console.error('Failed to save a dashboard chat tool:', error);
        }
      },
      chatImage: createImageLookup(chatId),
      botDiagnostics: { client, getJobStatus },
      onError: (error) => {
        failure = error;
      },
      chatContextHandler: createContextHandler(chatId, history[0]?.messageId || request.id),
    }
  );
  return { content, error: failure?.message, status: failure ? 'failed' : 'completed' };
}

async function answer(message, run) {
  let result;
  try {
    result = await generateReply(message, run);
  } catch (error) {
    console.error('Failed to answer a dashboard chat message:', error);
    result = { status: 'failed', error: error.message };
  }
  chats().finish(message.id, { ...result, ...(run.signal.aborted ? { status: 'stopped' } : {}) });
}

// Claims a queued reply and answers it in the background. Returns null when it cannot be claimed.
function startReply(id, { client, onChange, getJobStatus }) {
  if (active || !chats().claim(id)) return null;
  const controller = new AbortController();
  active = { id, controller };
  return withLogContext({ component: 'ai', command: 'dashboardChat' }, () =>
    answer(chats().message(id), { client, signal: controller.signal, onChange, getJobStatus })
      .catch((error) => console.error('Failed to save a dashboard chat reply:', error))
      .finally(() => {
        active = null;
      })
  );
}

function stopReply(id) {
  if (active?.id !== id) return false;
  active.controller.abort();
  return true;
}

// Called before the bot exits, because the answer cannot continue in the next process.
function interruptReply() {
  if (!active) return;
  chats().interrupt(active.id);
  active.controller.abort(INTERRUPTED);
}

module.exports = { startReply, stopReply, interruptReply };
