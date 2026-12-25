const { useImageGen } = require('../services/AIservice');
const { validateUserPromptInput, reply } = require('../utils/helpers');
const { splitDiscordContent } = require('../utils/discordMessages');
const messages = require('../utils/messages');

module.exports = {
  name: 'imagen',
  description: 'Prompts AI to generate an image.',
  slash: true,
  params: [
    {
      name: 'prompt',
      description: "The prompt for the image generation",
      required: true,
    },
  ],
  async execute(interaction, args) {
    try {
      if (!args) {
        await interaction.deferReply();
      }

      const userInput = args ? args.join(' ') : interaction.options.getString('prompt');
      if (!userInput) {
        return await reply(interaction, args, messages.inputError.noPrompt);
      }

      const prompt = validateUserPromptInput(userInput, interaction.channel);
      const image = await useImageGen(prompt);

      const userId = args ? interaction.author.id : interaction.user.id;
      const [content] = splitDiscordContent(`<@${userId}> ${prompt}`);
      await reply(interaction, args, {
        content,
        files: [{ attachment: image, name: 'image.jpg' }],
      });
    } catch (error) {
      console.error('Image generation failed:', error);
      await reply(interaction, args, error.message).catch((replyError) => {
        console.error('Image generation error could not be sent:', replyError);
      });
    }
  },
};
