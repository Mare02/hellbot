const { initializeRuntimeConfig } = require('../config/runtime');
const { NOT_REQUESTER_TEXT, SAVED_PLAN_PREFIX, planText, privatePayload } = require('./discordUi');

function savedPlanReply(taskId, userId) {
  const { agentTasks, profile } = initializeRuntimeConfig();
  const task = agentTasks.detail(profile, taskId);
  if (!task) return 'This plan is no longer available.';
  return task.userId === userId ? planText(task.steps) : NOT_REQUESTER_TEXT;
}

// Answers Show plan on finished tasks from the task log, so it also works after a restart.
async function handlePlanButton(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith(SAVED_PLAN_PREFIX)) return false;
  try {
    const taskId = interaction.customId.slice(SAVED_PLAN_PREFIX.length);
    await interaction.reply(privatePayload(savedPlanReply(taskId, interaction.user.id)));
  } catch (error) {
    console.error('Failed to show a saved agent plan:', error);
  }
  return true;
}

module.exports = { handlePlanButton };
