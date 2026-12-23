const { initializeRuntimeConfig } = require('../config/runtime');

// Records a planned agent run for the dashboard. A run that never makes a plan is an ordinary
// request and is not saved. Storage failures never interrupt the task.
function createTaskLog({ id, channel, guild, user, request, onChange }) {
  const startedAt = Date.now();
  // Events from before the plan, saved together with it.
  let pending = [];
  let started = false;

  function write(actions) {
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
      actions.forEach((action) => action(agentTasks));
      onChange?.();
    } catch (error) {
      console.error('Failed to record an agent task:', error);
    }
  }

  function event(details) {
    const stamped = { startedAt: Date.now(), ...details };
    const action = (store) => store.addEvent(id, stamped);
    if (started) write([action]);
    else pending.push(action);
  }

  return {
    event,
    stop: () => event({ type: 'stop' }),
    steps(steps) {
      const actions = [...pending, (store) => store.setSteps(id, steps)];
      pending = [];
      write(actions);
    },
    finish(result) {
      if (started) write([(store) => store.finish(id, { ...result, startedAt })]);
    },
  };
}

module.exports = { createTaskLog };
