const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  MessageFlags,
} = require('discord.js');
const { renderSteps } = require('./plan');

const WORKING_TEXT = 'Working on it…';
const PLAN_BUTTON = { id: 'agent:plan', label: 'Show plan' };
const SAVED_PLAN_PREFIX = 'agent:plan:';
const STOP_BUTTON = { id: 'agent:stop', label: 'Stop' };
const NOT_REQUESTER_TEXT = 'Only the person who started this task can use these buttons.';

function buttonRow(...buttons) {
  return new ActionRowBuilder().addComponents(
    buttons.map(({ id, label }) =>
      new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(ButtonStyle.Secondary)
    )
  );
}

const planText = (steps) => `**Plan**\n${renderSteps(steps)}`;

const privatePayload = (content) => ({
  content,
  flags: MessageFlags.Ephemeral,
  allowedMentions: { parse: [] },
});

// Lets only the requester read the plan and stop the task. Private messages need an interaction:
// a slash command shows the plan right away, other requests show it after a click on Show plan.
// Discord failures are logged and never interrupt the task.
function createProgressCard({ taskId, channel, user, interaction, messageIds, onStop }) {
  let plan;
  let planView;
  let channelMessage;
  let collector;
  let created = false;
  let lastChange = Promise.resolve();

  function enqueue(change) {
    lastChange = lastChange
      .then(change)
      .catch((error) => console.error('Failed to update the agent progress message:', error));
    return lastChange;
  }

  const createView = (source, message) => ({
    update: (changes) => source.editReply({ content: plan, message, ...changes }),
    remove: () => source.deleteReply(message),
  });

  async function openPlan(click) {
    const shown = plan;
    await click.reply(privatePayload(shown));
    const previousView = planView;
    planView = createView(click);
    if (plan !== shown) enqueue(() => planView.update());
    if (previousView) enqueue(previousView.remove);
  }

  function collectButtons(message) {
    collector = message.createMessageComponentCollector({ componentType: ComponentType.Button });
    collector.on('collect', async (click) => {
      try {
        if (click.user.id !== user.id) {
          await click.reply(privatePayload(NOT_REQUESTER_TEXT));
        } else if (click.customId === PLAN_BUTTON.id) {
          await openPlan(click);
        } else {
          onStop();
          await click.deferUpdate();
        }
      } catch (error) {
        console.error('Failed to answer an agent button:', error);
      }
    });
  }

  async function showInChannel() {
    channelMessage = await channel.send({
      content: WORKING_TEXT,
      components: [buttonRow(PLAN_BUTTON, STOP_BUTTON)],
    });
    messageIds.add(channelMessage.id);
    collectButtons(channelMessage);
  }

  async function showPrivately() {
    // The first follow-up to a deferred reply replaces it publicly, so the reply is filled in first.
    const reply = await interaction.editReply(WORKING_TEXT);
    messageIds.add(reply.id);
    const message = await interaction.followUp({
      ...privatePayload(plan),
      components: [buttonRow(STOP_BUTTON)],
    });
    planView = createView(interaction, message);
    collectButtons(message);
  }

  return {
    async show(steps) {
      plan = planText(steps);
      if (created) {
        if (planView) enqueue(() => planView.update());
        return;
      }
      created = true;
      try {
        await (interaction ? showPrivately() : showInChannel());
      } catch (error) {
        console.error('Failed to send the agent progress message:', error);
      }
    },
    // The messages stay, without Stop. Show plan then reads the plan from the task log.
    async close(title) {
      collector?.stop();
      if (interaction && planView) enqueue(() => planView.update({ components: [] }));
      if (channelMessage) {
        const savedPlanButton = { ...PLAN_BUTTON, id: `${SAVED_PLAN_PREFIX}${taskId}` };
        enqueue(() => channelMessage.edit({ content: title, components: [buttonRow(savedPlanButton)] }));
      }
      await lastChange;
    },
  };
}

module.exports = {
  NOT_REQUESTER_TEXT,
  SAVED_PLAN_PREFIX,
  createProgressCard,
  planText,
  privatePayload,
};
