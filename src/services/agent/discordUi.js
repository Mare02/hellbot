const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const { initializeRuntimeConfig } = require('../config/runtime');
const { renderSteps } = require('./plan');

const WORKING_TEXT = 'Working on it…';
const NOT_REQUESTER_TEXT = 'Only the person who started this task can use these buttons.';
const BUTTON_LABELS = { plan: 'Show plan', stop: 'Stop' };
const BUTTON_ID = /^agent:(plan|stop):(.+)$/;

const runningCards = new Map();

function buttonRow(taskId, action) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`agent:${action}:${taskId}`)
      .setLabel(BUTTON_LABELS[action])
      .setStyle(ButtonStyle.Secondary)
  );
}

const PLAN_MESSAGE = /^\*\*Plan\*\*(\n\S+ \d+\. .*)+$/;
const planText = (steps) => `**Plan**\n${renderSteps(steps)}`;
const isPlanMessage = (content) => PLAN_MESSAGE.test(content);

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
  let created = false;
  let closed = false;
  let lastChange = Promise.resolve();

  function enqueue(change) {
    lastChange = lastChange
      .then(change)
      .catch((error) => console.error('Failed to update the agent progress message:', error));
    return lastChange;
  }

  const planPayload = () => ({
    ...privatePayload(plan),
    components: [buttonRow(taskId, 'stop')],
  });

  const createView = (source, message) => ({
    update: () =>
      source.editReply({ content: plan, message, ...(closed ? { components: [] } : {}) }),
    remove: () => source.deleteReply(message),
  });

  async function openPlan(click) {
    const shown = plan;
    await click.reply(planPayload());
    const previousView = planView;
    planView = createView(click);
    if (closed || plan !== shown) enqueue(() => planView.update());
    if (previousView) enqueue(previousView.remove);
  }

  async function handleClick(click, action) {
    if (click.user.id !== user.id) return click.reply(privatePayload(NOT_REQUESTER_TEXT));
    if (action === 'plan') return openPlan(click);
    onStop();
    return click.deferUpdate();
  }

  async function showInChannel() {
    const message = await channel.send({
      content: WORKING_TEXT,
      components: [buttonRow(taskId, 'plan')],
    });
    messageIds.add(message.id);
  }

  // Only the requester sees a direct message, so the plan is shown there without an extra click.
  async function showInDirectMessage() {
    const message = await channel.send({
      content: plan,
      components: [buttonRow(taskId, 'stop')],
      allowedMentions: { parse: [] },
    });
    messageIds.add(message.id);
    planView = {
      update: () => message.edit({ content: plan, ...(closed ? { components: [] } : {}) }),
    };
  }

  async function showPrivately() {
    // The first follow-up to a deferred reply replaces it publicly, so the reply is filled in first.
    const reply = await interaction.editReply(WORKING_TEXT);
    messageIds.add(reply.id);
    const message = await interaction.followUp(planPayload());
    planView = createView(interaction, message);
  }

  return {
    async show(steps) {
      plan = planText(steps);
      if (created) {
        if (planView) enqueue(() => planView.update());
        return;
      }
      created = true;
      runningCards.set(taskId, handleClick);
      try {
        if (interaction) await showPrivately();
        else if (channel.isDMBased()) await showInDirectMessage();
        else await showInChannel();
      } catch (error) {
        console.error('Failed to send the agent progress message:', error);
      }
    },
    async close() {
      closed = true;
      runningCards.delete(taskId);
      if (planView) enqueue(() => planView.update());
      await lastChange;
    },
  };
}

// Buttons can outlive their task, so later clicks are answered from the task log.
function endedTaskReply(action, taskId, userId) {
  const { agentTasks, profile } = initializeRuntimeConfig();
  const task = agentTasks.detail(profile, taskId);
  if (!task) return 'This task is no longer available.';
  if (task.userId !== userId) return NOT_REQUESTER_TEXT;
  return action === 'plan' ? planText(task.steps) : 'This task has already ended.';
}

async function handleAgentButton(interaction) {
  const [, action, taskId] = (interaction.isButton() && interaction.customId.match(BUTTON_ID)) || [];
  if (!action) return false;
  try {
    const handleClick = runningCards.get(taskId);
    if (handleClick) await handleClick(interaction, action);
    else await interaction.reply(privatePayload(endedTaskReply(action, taskId, interaction.user.id)));
  } catch (error) {
    console.error('Failed to answer an agent button:', error);
  }
  return true;
}

module.exports = { createProgressCard, handleAgentButton, isPlanMessage };
