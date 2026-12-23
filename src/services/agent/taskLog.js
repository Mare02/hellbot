const { initializeRuntimeConfig } = require('../config/runtime');

// Records one agent run for the dashboard. Storage failures never interrupt the task.
function createTaskLog({ id, channel, guild, user, request, onChange }) {
  const startedAt = Date.now();
  let started = false;

  function record(action) {
    try {
      const { agentTasks, profile } = initializeRuntimeConfig();
      if (!started) {
        agentTasks.start({
          id,
          profile,
          guildId: guild?.id,
          channelId: channel.id,
          channelName: channel.name,
          userId: user.id,
          userName: user.username,
          request,
          startedAt,
        });
        started = true;
      }
      action(agentTasks);
      onChange?.();
    } catch (error) {
      console.error('Failed to record an agent task:', error);
    }
  }

  return {
    event: (event) => record((store) => store.addEvent(id, event)),
    stop() {
      if (started) record((store) => store.addEvent(id, { type: 'stop' }));
    },
    steps: (steps) => record((store) => store.setSteps(id, steps)),
    // Plain conversation never records an event, so it leaves no task behind.
    finish(result) {
      if (started) record((store) => store.finish(id, { ...result, startedAt }));
    },
  };
}

module.exports = { createTaskLog };
