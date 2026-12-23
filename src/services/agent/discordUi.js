const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType } = require('discord.js');

const APPROVAL_TIMEOUT_MS = 2 * 60 * 1000;

function buttonRow(...buttons) {
  return new ActionRowBuilder().addComponents(
    buttons.map(([id, label, style]) =>
      new ButtonBuilder().setCustomId(`agent:${id}`).setLabel(label).setStyle(style)
    )
  );
}

function collectButtons(message, user, onClick, options = {}) {
  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    ...options,
  });
  collector.on('collect', async (interaction) => {
    try {
      if (interaction.user.id !== user.id) {
        await interaction.reply({
          content: 'Only the person who started this task can use these buttons.',
          ephemeral: true,
        });
        return;
      }
      onClick(interaction.customId.replace('agent:', ''));
      await interaction.deferUpdate();
    } catch (error) {
      console.error('Failed to answer an agent button:', error);
    }
  });
  return collector;
}

// Shows the plan in the channel. Discord failures are logged and never interrupt the task.
function createProgressCard({ channel, user, messageIds, onStop }) {
  let message;
  let collector;
  let created = false;
  let lastEdit = Promise.resolve();

  function edit(payload) {
    lastEdit = lastEdit
      .then(() => message.edit(payload))
      .catch((error) => console.error('Failed to update the agent progress message:', error));
    return lastEdit;
  }

  return {
    async show(content) {
      if (created) {
        if (message) edit({ content });
        return;
      }
      created = true;
      try {
        message = await channel.send({
          content,
          components: [buttonRow(['stop', 'Stop', ButtonStyle.Secondary])],
          allowedMentions: { parse: [] },
        });
        messageIds.add(message.id);
        collector = collectButtons(message, user, onStop);
      } catch (error) {
        console.error('Failed to send the agent progress message:', error);
      }
    },
    async close(content) {
      collector?.stop();
      if (message) await edit({ content, components: [] });
    },
  };
}

const NAMED_TARGETS = {
  emoji_id: ['emoji', 'emojis'],
  sticker_id: ['sticker', 'stickers'],
  event_id: ['event', 'scheduledEvents'],
  rule_id: ['AutoMod rule', 'autoModerationRules'],
};

const asCode = (value) => `\`${String(value).replaceAll('`', '').slice(0, 100).toWellFormed()}\``;

async function describeArgument(guild, args, [key, value]) {
  if (key === 'channel_id') return `channel <#${value}>`;
  if (key === 'role_id') return `role <@&${value}>`;
  if (key === 'message_id') {
    return `message https://discord.com/channels/${guild.id}/${args.channel_id}/${value}`;
  }
  if (NAMED_TARGETS[key]) {
    const [label, manager] = NAMED_TARGETS[key];
    const target = await guild[manager].fetch(String(value)).catch(() => null);
    return `${label} ${asCode(target?.name || value)}`;
  }
  return `${key.replaceAll('_', ' ')} ${asCode(value)}`;
}

async function describeTarget(guild, args) {
  const parts = await Promise.all(
    Object.entries(args).map((entry) => describeArgument(guild, args, entry))
  );
  return parts.join(', ').slice(0, 1500);
}

// The answer is approve, approve_all, decline, or timeout.
async function askForApproval({ channel, user, messageIds, signal, toolName, args }) {
  const question = `**${toolName.replaceAll('_', ' ')}**: ${await describeTarget(channel.guild, args)}`;
  const message = await channel.send({
    content: `<@${user.id}> Approve this deletion? It cannot be undone.\n${question}`,
    components: [
      buttonRow(
        ['approve', 'Delete', ButtonStyle.Danger],
        ['approve_all', 'Allow all deletions in this task', ButtonStyle.Danger],
        ['decline', 'Keep', ButtonStyle.Secondary]
      ),
    ],
    allowedMentions: { users: [user.id] },
  }).catch((error) => {
    throw new Error(
      `The approval request could not be posted in the channel where the task started (${error.message}). Nothing was deleted. Mark the step blocked and explain this in the final reply.`
    );
  });
  messageIds.add(message.id);

  const answer = await new Promise((resolve) => {
    const collector = collectButtons(
      message,
      user,
      (choice) => {
        resolve(choice);
        collector.stop();
      },
      { time: APPROVAL_TIMEOUT_MS }
    );
    collector.on('end', () => resolve('timeout'));
    if (signal.aborted) collector.stop();
    else signal.addEventListener('abort', () => collector.stop(), { once: true });
  });

  const outcome = answer.startsWith('approve') ? 'Approved' : answer === 'decline' ? 'Declined' : 'Not approved';
  await message
    .edit({ content: `${outcome}: ${question}`, components: [], allowedMentions: { parse: [] } })
    .catch((error) => console.error('Failed to update the agent approval message:', error));
  return { answer, messageId: message.id };
}

module.exports = { createProgressCard, askForApproval };
