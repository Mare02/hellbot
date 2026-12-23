const { setTimeout: delay } = require('node:timers/promises');
const { isToolEnabled } = require('../ai-tools');
const { agentPlanPrompt, agentToolLoadingPrompt } = require('../../utils/aiPrompts');
const { createPlan, updatePlanDefinition } = require('./plan');
const { createToolLoader } = require('./toolGroups');
const { createProgressCard } = require('./discordUi');
const { createTaskLog } = require('./taskLog');

const MAX_REMINDERS = 3;
const RETRY_DELAYS_MS = [20000, 40000];
const RETRYABLE_STATUSES = [429, 500, 502, 503, 504];
// Abort reason for a bot shutdown, so that the log does not show it as Stop.
const INTERRUPTED = 'interrupted';

// Adds planning, on-demand tools, and progress to one AI tool loop.
// Returns null when the requester has no server management tools or the layer is disabled.
// A caller that passes its own stop signal shows the progress itself and always gets a run.
function createAgentRun({
  channel,
  guild,
  user,
  interaction,
  toolSet,
  messageIds,
  taskId,
  request,
  allowToolLoading = true,
  signal: callerSignal,
  onChange,
  onTool,
}) {
  const hasServerTools = Object.values(toolSet.toolGroups).some((names) =>
    names.some((name) => isToolEnabled(name))
  );
  const planningEnabled = isToolEnabled('update_plan');
  const loadingEnabled = allowToolLoading && hasServerTools && isToolEnabled('load_tools');
  if (!callerSignal && (!hasServerTools || (!planningEnabled && !loadingEnabled))) return null;

  const plan = createPlan();
  const log = createTaskLog({ id: taskId, channel, guild, user, request, onChange });
  const loader = loadingEnabled
    ? createToolLoader(toolSet.toolDefinitions, toolSet.toolGroups)
    : null;
  const stopController = new AbortController();
  const signal = callerSignal || stopController.signal;
  const stopped = new Promise((resolve) => {
    signal.addEventListener('abort', () => {
      if (signal.reason !== INTERRUPTED) log.stop();
      resolve(null);
    }, { once: true });
  });
  const card = callerSignal
    ? null
    : createProgressCard({
        taskId,
        channel,
        user,
        interaction,
        messageIds,
        onStop: () => stopController.abort(),
      });
  let reminders = 0;
  let lastAnswer = null;

  async function updatePlan(args) {
    const openBefore = plan.openSteps().length;
    const result = plan.update(args);
    if (plan.openSteps().length < openBefore) reminders = 0;
    log.steps(plan.details());
    await card?.show(plan.details());
    return result;
  }

  function guardHandler(name, handler) {
    return async (args) => {
      const hiddenGroup = loader?.hiddenGroup(name);
      if (hiddenGroup) {
        loader.load({ groups: [hiddenGroup] });
        throw new Error(`${name} was not loaded yet. It is available now; call it again using its listed parameters.`);
      }
      lastAnswer = null;
      return handler(args);
    };
  }

  const toolHandlers = Object.fromEntries(
    Object.entries(toolSet.toolHandlers).map(([name, handler]) => [name, guardHandler(name, handler)])
  );
  if (loader) toolHandlers.load_tools = loader.load;
  if (planningEnabled) toolHandlers.update_plan = updatePlan;

  return {
    toolHandlers,
    prompt: [loader && agentToolLoadingPrompt(), planningEnabled && agentPlanPrompt()]
      .filter(Boolean)
      .join('\n\n'),

    toolDefinitions: () => [
      ...(loader ? [loader.definition] : []),
      ...(planningEnabled ? [updatePlanDefinition] : []),
      ...(loader ? loader.visibleDefinitions() : toolSet.toolDefinitions),
    ],

    get stopped() {
      return signal.aborted;
    },

    // The answer held back by a reminder, unless more server work followed it.
    get lastAnswer() {
      return lastAnswer;
    },

    // Rate limits are common in long tasks, so an open plan waits instead of failing.
    async complete(send) {
      for (let attempt = 0; ; attempt++) {
        if (signal.aborted) return null;
        try {
          return await Promise.race([send(), stopped]);
        } catch (error) {
          const canRetry =
            plan.active &&
            RETRYABLE_STATUSES.includes(error.status) &&
            attempt < RETRY_DELAYS_MS.length;
          if (!canRetry) throw error;
          log.event({
            type: 'wait',
            outcome: String(error.status),
            durationMs: RETRY_DELAYS_MS[attempt],
            detail: { reason: error.message },
          });
          await Promise.race([delay(RETRY_DELAYS_MS[attempt]), stopped]);
        }
      }
    },

    // Returns a reminder when the model tries to finish too early, otherwise null.
    reviewFinish(answer) {
      const openSteps = plan.openSteps();
      const hasAnswer = typeof answer === 'string' && answer.trim();
      if ((hasAnswer && !openSteps.length) || reminders >= MAX_REMINDERS) return null;
      reminders += 1;
      if (hasAnswer) lastAnswer = answer;
      log.event({
        type: 'reminder',
        outcome: openSteps.length ? 'open_steps' : 'empty_response',
        detail: hasAnswer ? { heldAnswer: answer } : null,
      });
      if (!openSteps.length) {
        return '[Automatic check] Your last response was empty or contained an invalid tool call. Continue the request, or write the final reply if it is finished.';
      }
      return `[Automatic check] The plan still has open steps:\n${openSteps
        .map(({ step, title }) => `${step}. ${title}`)
        .join('\n')}\nContinue with the tools. If a step is already finished, mark it done. If it cannot be done or needs information from the user, mark it blocked with a note. Then write the final reply.`;
    },

    stoppedReply: () =>
      plan.active
        ? `Stopped. ${plan.size - plan.openSteps().length} of ${plan.size} steps were closed before that.`
        : 'Stopped.',

    recordTool({ name, args, result, success, startedAt }) {
      log.event({
        type: 'tool',
        name,
        outcome: success ? 'success' : 'error',
        startedAt,
        durationMs: Date.now() - startedAt,
        detail: { arguments: args, result },
      });
      onTool?.({ name, outcome: success ? 'success' : 'error' });
    },

    async finish({ reply, error } = {}) {
      let status = 'completed';
      if (signal.aborted) status = signal.reason === INTERRUPTED ? 'interrupted' : 'stopped';
      else if (error && (!plan.active || plan.openSteps().length)) status = 'failed';
      else if (plan.openSteps().length || plan.hasBlocked()) status = 'incomplete';
      log.finish({ status, reply, error: error?.message });
      await card?.close();
    },
  };
}

module.exports = { createAgentRun, INTERRUPTED };
