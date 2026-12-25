const fs = require('fs');
const messages = require('../utils/messages');
const { DISCORD_TEXT_LIMIT, sendDiscordContent, splitDiscordContent } = require('./discordMessages');
const { getMessageContent } = require('./messageContent');

require('dotenv').config();

const QUOTE_PREFIX = '>>> ';

// Quoted text may be split, so every following part starts its own quote.
const getQuotedParts = (header, text) =>
  splitDiscordContent(`${header}\n${QUOTE_PREFIX}${text}`, DISCORD_TEXT_LIMIT - QUOTE_PREFIX.length)
    .map((part, index) => (index ? `${QUOTE_PREFIX}${part}` : part));

const helpers = {
  validateUserPromptInput: (promptInput, channel) => {
    const prompt = promptInput.trim();
    if (prompt === '' || /^\s+$/.test(prompt)) {
      channel.send('Please provide a prompt!');
      return;
    }
    return prompt;
  },

  reply: async (interaction, args, content, options) => {
    await sendDiscordContent(interaction, content, options);
  },

  // With includeText, the text and a link to the message are forwarded too, and attachments are optional.
  forwardAttachmentsToChannel: async (message, args, channelId, { includeText = false } = {}) => {
    const emptyMessage = includeText
      ? messages.emptyState.noContentInReply
      : messages.emptyState.noAttachmentInReply;

    try {
      if (!message.reference) {
        message.channel.send(emptyMessage);
        return;
      }

      const repliedMessage = await message.channel.messages.fetch(message.reference.messageId);
      const { attachments, content } = getMessageContent(repliedMessage);
      const text = includeText ? content : '';

      if (!attachments.length && !text) {
        message.channel.send(emptyMessage, { reply: { messageReference: null } });
        return;
      }

      const authorText = args.join(' ') || repliedMessage.author.displayName;
      const header = includeText ? `${authorText} · [Jump to message](${repliedMessage.url})` : authorText;

      const channel = await message.guild.channels.fetch(channelId);
      const [firstPart, ...otherParts] = text ? getQuotedParts(header, text) : [header];
      // Forwarded text must not ping the people or roles it mentions.
      const mentionOptions = text ? { allowedMentions: { parse: [] } } : {};

      await channel.send({
        content: firstPart,
        files: attachments.map(a => a.url),
        reply: { messageReference: null },
        ...mentionOptions,
      });
      for (const part of otherParts) {
        await channel.send({ content: part, ...mentionOptions });
      }

      message.channel.send(`Added to <#${channelId}> ⭐`);
    } catch (error) {
      console.log(error);
      await message.channel.send(error.message);
    }
  },

  saveToEnv: async (name, value) => {
    const envFile = fs.readFileSync('.env', 'utf8');
    const envLines = envFile.split('\n');
    let nameUpperCase = name.toUpperCase();

    const index = envLines.findIndex(line => line.startsWith(`${nameUpperCase}=`));

    if (index !== -1) {
      envLines[index] = `${nameUpperCase}=${JSON.stringify(value)}`;
    } else {
      envLines.push(`${nameUpperCase}=${JSON.stringify(value)}`);
    }

    fs.writeFileSync('.env', envLines.join('\n'));
  },

  getFromEnv(name) {
    const envFile = fs.readFileSync('.env', 'utf8');
    const envLines = envFile.split('\n');

    const index = envLines.findIndex(line => line.startsWith(`${name.toUpperCase()}=`));
    return index !== -1 ? JSON.parse(envLines[index].split('=')[1]) : null;
  },

  formatDate: (day, month, year) => {
    const formattedMonth = new Date(year, month, day)
      .toLocaleString('default', { month: 'long' });

    const formattedDay = day.toString();

    return `${formattedMonth} ${formattedDay}${year ? `, ${year}` : ''}`;
  },

};

module.exports = helpers;
