const { ChannelType } = require('discord.js');
const config = require('../utils/config');
const { ownerDmPrompt } = require('../utils/aiPrompts');
const { sendDiscordContent } = require('../utils/discordMessages');
const { isGuildEnabled } = require('../utils/guildAccess');
const { isPlanMessage } = require('./agent/discordUi');
const { getTargetGuildId } = require('./ai-tools/guild/access');
const { formatMessageContext } = require('./chatContext');

const HISTORY_LENGTH = 10;
const HISTORY_FETCH_LIMIT = 50;
const TYPING_INTERVAL_MS = 8000;
const TOOL_TRACE_PREFIX = '-# tool call:';
const CONFIRMATION_HEADING = '**Waiting for your confirmation to delete:**';

let lastAnswer = Promise.resolve();
let deletionQuestion = null;

function isOwnerDirectMessage(message) {
  return (
    config.features.ownerDirectMessages &&
    message.channel.type === ChannelType.DM &&
    message.author.id === config.owner.id
  );
}

async function fetchManagedGuild(client) {
  const guildId = getTargetGuildId();
  if (!isGuildEnabled(guildId)) return null;
  try {
    return await client.guilds.fetch(guildId);
  } catch (error) {
    console.error('Could not load the server for an owner direct message:', error);
    return null;
  }
}

// Newest first, without owner messages that are still waiting for their own answer.
async function fetchEarlierMessages(message) {
  const isWaiting = (other) =>
    other.author.id === message.author.id && BigInt(other.id) > BigInt(message.id);
  const messages = await message.channel.messages.fetch({ limit: HISTORY_FETCH_LIMIT });
  return [...messages.values()].filter((other) => other.id !== message.id && !isWaiting(other));
}

function toHistory(messages, ownerId) {
  return messages
    .filter(({ author, content }) =>
      author.id === ownerId || !(content.startsWith(TOOL_TRACE_PREFIX) || isPlanMessage(content)))
    .map((message) => ({ message, context: formatMessageContext(message) }))
    .filter(({ context }) => context)
    .slice(0, HISTORY_LENGTH)
    .reverse()
    .map(({ message, context: { messageId, createdAt, content, attachments } }) => ({
      messageId,
      author: message.author.id === ownerId ? 'owner' : 'you',
      createdAt,
      content,
      ...(attachments.length ? { attachments: attachments.map(({ id, name }) => ({ id, name })) } : {}),
    }));
}

// The model decides whether the owner agreed, but only targets listed in the reply right before the
// current message can be deleted.
function createDeletionGuard(message, earlierMessages) {
  const previousMessage = earlierMessages.find((other) => BigInt(other.id) < BigInt(message.id));
  const isAnswer = deletionQuestion && previousMessage?.id === deletionQuestion.messageId;
  const askedIds = isAnswer ? deletionQuestion.targetIds : [];
  if (isAnswer) deletionQuestion = null;
  const requested = new Map();

  return {
    confirmDeletion({ id, label }) {
      if (askedIds.includes(id)) return;
      requested.set(id, label);
      throw new Error(`Not deleted: ${label} needs the owner's confirmation. Do not retry now; ask in your reply.`);
    },
    addQuestion(reply) {
      if (!requested.size) return reply;
      const targets = [...requested.values()].map((label) => `- ${label}`).join('\n');
      // The model sometimes copies the list from an earlier reply.
      const text = reply.split(CONFIRMATION_HEADING)[0].trimEnd();
      return `${text}\n\n${CONFIRMATION_HEADING}\n${targets}`;
    },
    rememberQuestion(sentReply) {
      if (requested.size && sentReply?.id) {
        deletionQuestion = { messageId: sentReply.id, targetIds: [...requested.keys()] };
      }
    },
  };
}

function showTyping(channel) {
  const send = () => channel.sendTyping().catch(() => {});
  send();
  const timer = setInterval(send, TYPING_INTERVAL_MS);
  return () => clearInterval(timer);
}

async function answer(message, generateReply) {
  const stopTyping = showTyping(message.channel);
  try {
    const [guild, earlierMessages] = await Promise.all([
      fetchManagedGuild(message.client),
      fetchEarlierMessages(message),
    ]);
    const deletions = createDeletionGuard(message, earlierMessages);
    const reply = await generateReply({
      instructions: ownerDmPrompt({ guild, history: toHistory(earlierMessages, message.author.id) }),
      toolOptions: {
        guild,
        confirmDeletion: deletions.confirmDeletion,
        chatContextBefore: message.id,
      },
    });
    const sentReply = await sendDiscordContent(message.channel, deletions.addQuestion(reply));
    deletions.rememberQuestion(sentReply);
  } catch (error) {
    console.error('Failed to answer an owner direct message:', error);
    await message.channel.send(`I couldn't answer: ${error.message}`).catch(() => {});
  } finally {
    stopTyping();
  }
}

// Messages sent in quick succession are answered one by one, so each answer knows the previous one.
function answerOwnerDirectMessage(message, generateReply) {
  lastAnswer = lastAnswer.then(() => answer(message, generateReply));
  return lastAnswer;
}

module.exports = { isOwnerDirectMessage, answerOwnerDirectMessage };
