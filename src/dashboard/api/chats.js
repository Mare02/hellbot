const express = require('express');
const { z } = require('zod');

const MAX_MESSAGE_LENGTH = 8000;
const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 750 * 1024;
const SIGNATURES = { 'image/jpeg': 'ffd8ff', 'image/png': '89504e470d0a1a0a' };

const imageSchema = z
  .strictObject({
    type: z.enum(Object.keys(SIGNATURES)),
    data: z.base64().max(Math.ceil(MAX_IMAGE_BYTES / 3) * 4),
  })
  .transform(({ type, data }) => ({ type, data: Buffer.from(data, 'base64') }))
  .refine(({ type, data }) => data.toString('hex', 0, 8).startsWith(SIGNATURES[type]), 'This is not an image.');

const messageSchema = z
  .strictObject({
    content: z.string().trim().max(MAX_MESSAGE_LENGTH),
    images: z.array(imageSchema).max(MAX_IMAGES).default([]),
  })
  .refine(({ content, images }) => content || images.length, 'Write a message or attach an image.');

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
    const { content, images } = messageSchema.parse(request.body);
    response.status(202).json(await liveChats.sendMessage(null, content, images));
  }));
  router.delete('/:id', route((request, response) => {
    liveChats.remove(request.params.id);
    response.json({});
  }));
  router.get('/:id/images/:imageId', route((request, response) => {
    const { type, data } = liveChats.image(request.params.id, request.params.imageId);
    response.set('Cache-Control', 'private, max-age=86400').type(type).send(data);
  }));
  router.get('/:id/events', route((request, response) => liveChats.watch(request.params.id, response)));
  router.post('/:id/messages', route(async (request, response) => {
    const { content, images } = messageSchema.parse(request.body);
    response.status(202).json(await liveChats.sendMessage(request.params.id, content, images));
  }));
  router.post('/:id/messages/:messageId/stop', route(async (request, response) => {
    await liveChats.stop(request.params.id, request.params.messageId);
    response.status(202).json({});
  }));

  return router;
}

module.exports = { createChatRoutes };
