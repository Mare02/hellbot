const { PermissionFlagsBits } = require('discord.js');
const { generateImage } = require('../imageGeneration');

const MAX_PROMPT_LENGTH = 2000;
const MAX_ALT_TEXT_LENGTH = 1024;
// Image generation has a small daily limit, so one request cannot use much of it.
const MAX_ATTEMPTS = 2;

const definition = {
  type: 'function',
  function: {
    name: 'generate_image',
    description:
      'Generate one new image from a text description and post it in the current channel. Use it only when the user clearly asks you to make, draw, or generate an image. It cannot edit an existing image, and it makes at most one image per request.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          maxLength: MAX_PROMPT_LENGTH,
          description:
            'A detailed description of the image in English: subject, setting, style, lighting, and composition. Keep every detail the user gave, and quote exactly any text that must appear in the image.',
        },
      },
      required: ['prompt'],
      additionalProperties: false,
    },
  },
};

// Checked before generating, so an image that cannot be posted does not use the daily limit.
function assertCanAttachFiles(channel) {
  const me = channel.guild?.members.me;
  if (me && !channel.permissionsFor(me)?.has(PermissionFlagsBits.AttachFiles)) {
    throw new Error('Hellbot needs the Attach Files permission in this channel to post an image.');
  }
}

function createImageToolSet({ channel, interaction, allowImageGeneration = true } = {}) {
  // The dashboard chat has neither, because it cannot show images.
  if (!allowImageGeneration || !(interaction || typeof channel?.send === 'function')) {
    return { toolDefinitions: [], toolHandlers: {}, defaultReply: () => null };
  }
  let attempts = 0;
  let posted = false;

  async function handler({ prompt } = {}) {
    if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('An image prompt is required.');
    if (posted) throw new Error('An image was already posted for this request. Only one is allowed.');
    if (attempts >= MAX_ATTEMPTS) {
      throw new Error('The image could not be generated. Do not try again; tell the user why.');
    }
    if (!interaction) assertCanAttachFiles(channel);
    attempts += 1;
    const text = prompt.trim().slice(0, MAX_PROMPT_LENGTH);
    const image = await generateImage(text);
    const files = [
      { attachment: image, name: 'image.jpg', description: text.slice(0, MAX_ALT_TEXT_LENGTH) },
    ];
    // A slash command also works where the bot cannot send messages. The final answer edits the
    // same reply and keeps its image.
    await (interaction ? interaction.editReply({ files }) : channel.send({ files }));
    posted = true;
    return {
      success: true,
      note: 'The image is already posted in this channel. Always finish with a short text reply, without a link or the prompt.',
    };
  }

  return {
    toolDefinitions: [definition],
    toolHandlers: { [definition.function.name]: handler },
    // Models sometimes add no text after the image, which is not a failure.
    defaultReply: () => (posted ? 'Here is your image.' : null),
  };
}

module.exports = { createImageToolSet };
