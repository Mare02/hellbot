const express = require('express');
const { z } = require('zod');

const MAX_MESSAGE_LENGTH = 8000;
const messageSchema = z.strictObject({
  content: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
});

function createChatRoutes(liveChats) {
  const router = express.Router();

  // The shared error handler hides messages and turns 409 and 503 into 500.
  function route(handler) {
    return async (request, response, next) => {
      try {
        await handler(request, response);
      } catch (error) {
        if (!error.chatError) return next(error);
        response.status(error.status).json({ error: error.message });
      }
    };
  }

  router.get('/', route((request, response) => response.json({ chats: liveChats.list() })));
  router.post('/', route(async (request, response) => {
    const { content } = messageSchema.parse(request.body);
    response.status(202).json(await liveChats.sendMessage(null, content));
  }));
  router.delete('/:id', route((request, response) => {
    liveChats.remove(request.params.id);
    response.json({});
  }));
  router.get('/:id/events', route((request, response) => liveChats.watch(request.params.id, response)));
  router.post('/:id/messages', route(async (request, response) => {
    const { content } = messageSchema.parse(request.body);
    response.status(202).json(await liveChats.sendMessage(request.params.id, content));
  }));
  router.post('/:id/messages/:messageId/stop', route(async (request, response) => {
    await liveChats.stop(request.params.id, request.params.messageId);
    response.status(202).json({});
  }));

  return router;
}

module.exports = { createChatRoutes };
