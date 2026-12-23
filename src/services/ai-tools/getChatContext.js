const { getRecentChannelContext } = require('../chatContext');

const definition = {
  type: 'function',
  function: {
    name: 'get_chat_context',
    description: 'Fetch recent messages from the current channel, with text, embeds, and attachments. To look at an earlier image, call this again with its messageId and attachment ID.',
    parameters: {
      type: 'object',
      properties: {
        limit: {
          anyOf: [
            { type: 'integer' },
            { type: 'string', pattern: '^[0-9]+$' },
          ],
          description: 'How many recent messages to include. Defaults to 15.',
          minimum: 1,
          maximum: 50,
        },
        message_id: {
          type: 'string',
          pattern: '^[0-9]{17,20}$',
          description: 'Fetch one exact message from the current channel. Use a messageId returned by a previous get_chat_context call to inspect its attachments.',
        },
        attachment_id: {
          type: 'string',
          pattern: '^[0-9]{17,20}$',
          description: 'Optional exact attachment ID to inspect from message_id. When omitted, up to five supported images in that message are inspected.',
        },
      },
      additionalProperties: false,
    },
  },
};

function createHandler(channel, { before } = {}) {
  return async ({ limit, message_id: messageId, attachment_id: attachmentId } = {}) => {
    const parsedLimit = typeof limit === 'string' ? Number.parseInt(limit, 10) : limit;
    if (attachmentId !== undefined && !messageId) throw new Error('message_id is required when attachment_id is provided.');
    return getRecentChannelContext(channel, {
      limit: parsedLimit,
      before,
      messageId,
      attachmentId,
    });
  };
}

module.exports = {
  definition,
  createHandler,
};
