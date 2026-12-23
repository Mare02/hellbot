const { setTimeout: delay } = require('node:timers/promises');
const { isToolEnabled } = require('../ai-tools');
const { agentPlanPrompt, agentToolLoadingPrompt } = require('../../utils/aiPrompts');
const { createPlan, updatePlanDefinition } = require('./plan');
const { createToolLoader } = require('./toolGroups');
const { createProgressCard, askForApproval } = require('./discordUi');
const { createTaskLog } = require('./taskLog');

const MAX_REMINDERS = 3;
const RETRY_DELAYS_MS = [20000, 40000];
const RETRYABLE_STATUSES = [429, 500, 502, 503, 504];
const DELETION_PREFIX = 'delete_server_';
const CARD_TITLES = {
  completed: 'Finished',
  incomplete: 'Not everything could be finished',
  stopped: 'Stopped',
  failed: 'Stopped because of an error',
};

// Adds planning, on-demand tools, progress, and deletion approval to one AI tool loop.
// Returns null when the requester has no server management tools or the layer is disabled.
function createAgentRun({
  channel,
  user,
  toolSet,
  messageIds,
  taskId,
  request,
  allowToolLoading = true,
}) {
  const hasServerTools = Object.values(toolSet.toolGroups).some((names) =>
    names.some((name) => isToolEnabled(name))
  );
  const planningEnabled = isToolEnabled('update_plan');
  const loadingEnabled = allowToolLoading && isToolEnabled('load_tools');
  if (!hasServerTools || (!planningEnabled && !loadingEnabled)) return null;

  const plan = createPlan();
  const log = createTaskLog({ id: taskId, channel, user, request });
  const loader = loadingEnabled
    ? createToolLoader(toolSet.toolDefinitions, toolSet.toolGroups)
    : null;
  const stopController = new AbortController();
  const { signal } = stopController;
  const stopped = new Promise((resolve) => {
    signal.addEventListener('abort', () => resolve(null), { once: true });
  });
  const card = createProgressCard({
    channel,
    user,
    messageIds,
    onStop: () => {
      if (!stopController.signal.aborted) log.event({ type: 'stop' });
      stopController.abort();
    },
  });
  let reminders = 0;
  let deletionsApproved = false;
  let lastAnswer = null;

  const renderCard = (title) => `**${title}**\n${plan.render()}`;

  async function updatePlan(args) {
    const openBefore = plan.openSteps().length;
    const result = plan.update(args);
    if (plan.openSteps().length < openBefore) reminders = 0;
    log.steps(plan.details());
    await card.show(renderCard('Working on it'));
    return result;
  }

  // Returns the approval message ID, so "delete recent messages" ignores anything posted later.
  async function approveDeletion(toolName, args) {
    if (!plan.active || deletionsApproved) return undefined;
    const askedAt = Date.now();
    const { answer, messageId } = await askForApproval({
      channel,
      user,
      messageIds,
      signal,
      toolName,
      args,
    });
    log.event({
      type: 'approval',
      name: toolName,
      outcome: signal.aborted ? 'stopped' : answer,
      startedAt: askedAt,
      durationMs: Date.now() - askedAt,
    });
    if (signal.aborted) throw new Error('The user stopped this task.');
    if (answer === 'approve_all') deletionsApproved = true;
    if (!answer.startsWith('approve')) {
      throw new Error(
        `The user ${answer === 'decline' ? 'declined' : 'did not approve'} this deletion. Do not retry it. Mark the step skipped and continue with the rest.`
      );
    }
    return messageId;
  }

  function guardHandler(name, handler) {
    return async (args) => {
      const hiddenGroup = loader?.hiddenGroup(name);
      if (hiddenGroup) {
        loader.load({ groups: [hiddenGroup] });
        throw new Error(`${name} was not loaded yet. It is available now; call it again using its listed parameters.`);
      }
      lastAnswer = null;
      if (!name.startsWith(DELETION_PREFIX)) return handler(args);
      return handler(args, { beforeMessageId: await approveDeletion(name, args) });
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
          if (signal.aborted) return null;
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
      `Stopped. ${plan.size - plan.openSteps().length} of ${plan.size} steps were closed before that.`,

    recordTool({ name, args, result, success, startedAt }) {
      log.event({
        type: 'tool',
        name,
        outcome: success ? 'success' : 'error',
        startedAt,
        durationMs: Date.now() - startedAt,
        detail: { arguments: args, result },
      });
    },

    async finish({ reply, error } = {}) {
      let status = 'completed';
      if (signal.aborted) status = 'stopped';
      else if (error && (!plan.active || plan.openSteps().length)) status = 'failed';
      else if (plan.openSteps().length || plan.hasBlocked()) status = 'incomplete';
      log.finish({ status, reply, error: error?.message });
      if (plan.active) await card.close(renderCard(CARD_TITLES[status]));
    },
  };
}

module.exports = { createAgentRun };
