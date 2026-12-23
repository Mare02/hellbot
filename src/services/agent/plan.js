const MAX_STEPS = 20;
const MAX_TITLE_LENGTH = 80;
const MAX_NOTE_LENGTH = 200;
const RENDER_LIMIT = 1800;
const STATUS_ICONS = {
  pending: '⬜',
  in_progress: '▶️',
  done: '✅',
  skipped: '⏭️',
  blocked: '⛔',
};
const UPDATE_STATUSES = ['in_progress', 'done', 'skipped', 'blocked'];
const OPEN_STATUSES = ['pending', 'in_progress'];

const definition = {
  type: 'function',
  function: {
    name: 'update_plan',
    description:
      'Create or update the visible step-by-step plan for the current request. Call it before starting work that needs three or more actions or covers several items, with add_steps listing everything the user asked for. While working, use updates to record progress by step number; several steps can be updated in one call. Steps cannot be removed: finish them, or mark them skipped or blocked with a note that explains why.',
    parameters: {
      type: 'object',
      properties: {
        add_steps: {
          type: 'array',
          items: { type: 'string' },
          description: `Short, concrete steps to append to the plan, in order. At most ${MAX_STEPS} steps in total; group similar items when there are more.`,
        },
        updates: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              step: { type: 'integer', description: 'Step number, starting at 1.' },
              status: { type: 'string', enum: UPDATE_STATUSES },
              note: { type: 'string', description: 'Reason. Required for skipped and blocked.' },
            },
            required: ['step', 'status'],
          },
          description: 'Status changes. Use done only after a tool result confirmed the step.',
        },
      },
    },
  },
};

function toLine(value, maxLength) {
  const line = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return line.length > maxLength ? `${line.slice(0, maxLength - 1).toWellFormed()}…` : line;
}

function createPlan() {
  let steps = [];

  function update({ add_steps: addSteps, updates } = {}) {
    const titles = addSteps ?? [];
    const changes = updates ?? [];
    if (!Array.isArray(titles) || !Array.isArray(changes)) {
      throw new Error('add_steps and updates must be arrays.');
    }
    if (!titles.length && !changes.length) throw new Error('Provide add_steps or updates.');

    const next = steps.map((step) => ({ ...step }));
    for (const value of titles) {
      const title = toLine(value, MAX_TITLE_LENGTH);
      if (!title) throw new Error('Each step must be non-empty text.');
      next.push({ title, status: 'pending' });
    }
    if (next.length > MAX_STEPS) {
      throw new Error(`A plan can have at most ${MAX_STEPS} steps. Group similar items into one step.`);
    }
    for (const change of changes) {
      const step = next[Number(change?.step) - 1];
      if (!step) throw new Error(`Step ${change?.step} does not exist. The plan has ${next.length} steps.`);
      if (!UPDATE_STATUSES.includes(change.status)) {
        throw new Error(`Status must be one of: ${UPDATE_STATUSES.join(', ')}.`);
      }
      const note = toLine(change.note, MAX_NOTE_LENGTH);
      if (['skipped', 'blocked'].includes(change.status) && !note) {
        throw new Error(`Add a note explaining why step ${change.step} is ${change.status}.`);
      }
      step.status = change.status;
      step.note = note;
    }
    steps = next;
    return { success: true, steps: listSteps() };
  }

  function listSteps() {
    return steps.map(({ title, status }, index) => ({ step: index + 1, title, status }));
  }

  function renderSteps(withNotes) {
    return steps
      .map(({ title, status, note }, index) =>
        `${STATUS_ICONS[status]} ${index + 1}. ${title}${withNotes && note ? ` (${note})` : ''}`)
      .join('\n');
  }

  return {
    update,
    get active() {
      return steps.length > 0;
    },
    get size() {
      return steps.length;
    },
    hasBlocked: () => steps.some((step) => step.status === 'blocked'),
    details: () => steps.map(({ title, status, note }) => ({ title, status, note: note || null })),
    openSteps: () => listSteps().filter((step) => OPEN_STATUSES.includes(step.status)),
    render() {
      const detailed = renderSteps(true);
      return detailed.length <= RENDER_LIMIT ? detailed : renderSteps(false);
    },
  };
}

module.exports = { createPlan, updatePlanDefinition: definition };
