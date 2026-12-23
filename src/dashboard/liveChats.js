const { createChatStore, chatError } = require('../services/dashboardChat/store');
const { createAgentTaskStore } = require('../services/agent/taskStore');
const { openChatRun, requestBot } = require('../services/ipc');

const KEEP_ALIVE_MS = 20000;
const RECONNECT_MS = 3000;

// Connects open browsers to the chats: starts and stops answers in the bot, and sends every change
// to the browsers that show the chat. The database holds the state; events only carry a copy of it.
function createLiveChats(database, profile) {
  const chats = createChatStore(database);
  const agentTasks = createAgentTaskStore(database);
  const viewers = new Map();
  let run = null;
  let isClosed = false;

  // The bot answers only messages that it has accepted, so older queued ones were never delivered.
  chats.interruptAll(profile, { queuedOnly: true });

  function withProgress(message) {
    if (message.role !== 'bot') return message;
    const steps = agentTasks.steps(message.id);
    const { tools } = message;
    return { ...message, progress: steps.length || tools.length ? { steps, tools } : null };
  }

  function send(response, event, data) {
    response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  function publish(chatId, ...messageIds) {
    const responses = viewers.get(chatId);
    if (isClosed || !responses) return;
    const messages = messageIds.map((id) => chats.message(id)).filter(Boolean).map(withProgress);
    for (const response of responses) {
      messages.forEach((message) => send(response, 'message', message));
    }
  }

  async function startRun(chatId, messageId) {
    const currentRun = openChatRun(profile, messageId, {
      onChange: () => publish(chatId, messageId),
      onClose() {
        if (run === currentRun) run = null;
        if (isClosed) return;
        // The bot saves the result before it closes the connection, so an open answer was cut off.
        if (chats.message(messageId)?.status === 'running') chats.interrupt(messageId);
        publish(chatId, messageId);
      },
    });
    run = currentRun;
    const response = await currentRun.response;
    if (isClosed) return;
    if (response !== 'accepted' && chats.fail(messageId, 'Hellbot did not accept this message. Try again.')) {
      currentRun.close();
    }
    publish(chatId, messageId);
  }

  async function assertBotReady() {
    const bot = await requestBot(profile);
    if (bot.ready === true) return;
    throw chatError(
      503,
      bot.status === 'offline'
        ? 'Hellbot is offline. Your message was not sent.'
        : 'Hellbot is not ready yet. Your message was not sent. Try again in a moment.'
    );
  }

  return {
    list: () => chats.list(profile),

    image: (chatId, imageId) => chats.image(profile, chatId, imageId),

    async sendMessage(chatId, content, images) {
      await assertBotReady();
      const { chatId: id, requestId, replyId } = chats.start(profile, chatId, content, images);
      publish(id, requestId, replyId);
      await startRun(id, replyId);
      return { chatId: id };
    },

    async stop(chatId, messageId) {
      if (chats.message(messageId)?.chatId !== chatId) throw chatError(404, 'This message was not found.');
      const bot = await requestBot(profile, 'chat_stop', { id: messageId });
      if (bot.status === 'stopping') return;
      if (!['unknown', 'offline'].includes(bot.status)) {
        throw chatError(503, 'Hellbot did not respond. Try again.');
      }
      // The reply may have finished unseen after a dashboard restart, so its state is always sent.
      chats.interrupt(messageId);
      publish(chatId, messageId);
    },

    remove(chatId) {
      chats.remove(profile, chatId);
      viewers.get(chatId)?.forEach((response) => send(response, 'deleted', {}));
    },

    watch(chatId, response) {
      let chat = null;
      try {
        chat = chats.read(profile, chatId);
      } catch (error) {
        if (!error.chatError) throw error;
      }
      response.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform' });
      response.flushHeaders();
      response.write(`retry: ${RECONNECT_MS}\n\n`);
      if (!chat) {
        send(response, 'deleted', {});
        return response.end();
      }
      const responses = viewers.get(chatId) || new Set();
      viewers.set(chatId, responses.add(response));
      const keepAlive = setInterval(() => response.write(':\n\n'), KEEP_ALIVE_MS);
      response.on('close', () => {
        clearInterval(keepAlive);
        responses.delete(response);
        if (!responses.size && viewers.get(chatId) === responses) viewers.delete(chatId);
      });
      send(response, 'state', { ...chat, messages: chat.messages.map(withProgress) });
    },

    // Open event streams and the bot connection would keep the server from closing.
    close() {
      isClosed = true;
      run?.close();
      viewers.forEach((responses) => responses.forEach((response) => response.end()));
    },
  };
}

module.exports = { createLiveChats };
