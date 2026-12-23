const { z } = require('zod');
const { profileEnvSchema } = require('../config/schema');
const { createPayloadSanitizer } = require('../aiUsage/sanitize');

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const MAX_TEXT_LENGTH = 4000;
const filterSchema = z.strictObject({
  status: z
    .enum(['running', 'completed', 'incomplete', 'stopped', 'failed', 'interrupted'])
    .optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const TASK_SELECT = `t.id, t.guild_id AS guildId, t.channel_id AS channelId,
  t.channel_name AS channelName, t.user_id AS userId, t.user_name AS userName,
  t.request, t.status, t.started_at AS startedAt, t.completed_at AS completedAt,
  t.duration_ms AS durationMs, t.steps_json AS stepsJson,
  (SELECT COUNT(*) FROM agent_task_events e WHERE e.task_id = t.id AND e.type = 'tool') AS toolCalls,
  (SELECT COUNT(*) FROM agent_task_events e
    WHERE e.task_id = t.id AND e.type = 'tool' AND e.outcome = 'error') AS failedToolCalls,
  (SELECT COUNT(*) FROM ai_api_calls c WHERE c.run_id = t.id) AS aiCalls,
  (SELECT SUM(c.total_tokens) FROM ai_api_calls c WHERE c.run_id = t.id) AS totalTokens`;
const SOURCE = 'FROM agent_tasks t JOIN profiles p ON p.id = t.profile_id';

function createAgentTaskStore(database, { secretProvider = () => ({}) } = {}) {
  const sanitize = createPayloadSanitizer(secretProvider);
  const profileId = database.prepare('SELECT id FROM profiles WHERE env = ?');
  const insertTask = database.prepare(`
    INSERT INTO agent_tasks (id, profile_id, guild_id, channel_id, channel_name,
      user_id, user_name, request, status, started_at)
    VALUES (@id, @profileId, @guildId, @channelId, @channelName,
      @userId, @userName, @request, 'running', @startedAt)
  `);
  const insertEvent = database.prepare(`
    INSERT INTO agent_task_events (task_id, type, name, outcome, occurred_at, duration_ms, detail_json)
    VALUES (@taskId, @type, @name, @outcome, @occurredAt, @durationMs, @detail)
  `);
  const updateSteps = database.prepare('UPDATE agent_tasks SET steps_json = ? WHERE id = ?');
  const finishTask = database.prepare(`
    UPDATE agent_tasks SET status = @status, completed_at = @completedAt,
      duration_ms = @durationMs, reply = @reply, error = @error
    WHERE id = @id AND status = 'running'
  `);
  const interruptTasks = database.prepare(`
    UPDATE agent_tasks SET status = 'interrupted' WHERE status = 'running' AND profile_id = ?
  `);
  const findSteps = database.prepare('SELECT steps_json FROM agent_tasks WHERE id = ?').pluck();
  const findTools = database.prepare(
    "SELECT name, outcome FROM agent_task_events WHERE task_id = ? AND type = 'tool' ORDER BY id"
  );
  const removeExpired = database.prepare('DELETE FROM agent_tasks WHERE started_at < ?');
  let lastCleanup = 0;

  const cutoff = () => new Date(Date.now() - RETENTION_MS).toISOString();

  function cleanup() {
    if (Date.now() - lastCleanup < CLEANUP_INTERVAL_MS) return;
    removeExpired.run(cutoff());
    lastCleanup = Date.now();
  }

  function cleanText(value) {
    if (value === null || value === undefined) return null;
    const text = sanitize(String(value));
    const plain = typeof text === 'string' ? text : JSON.stringify(text);
    return plain.length > MAX_TEXT_LENGTH
      ? `${plain.slice(0, MAX_TEXT_LENGTH).toWellFormed()}…`
      : plain;
  }

  function toTask({ stepsJson, ...row }) {
    return sanitize({ ...row, steps: JSON.parse(stepsJson) });
  }

  return {
    start(task) {
      cleanup();
      const profile = profileId.get(profileEnvSchema.parse(task.profile));
      if (!profile) throw new Error('Agent task profile was not found.');
      insertTask.run({
        id: task.id,
        profileId: profile.id,
        guildId: task.guildId || null,
        channelId: task.channelId || null,
        channelName: task.channelName || null,
        userId: task.userId,
        userName: task.userName || null,
        request: cleanText(task.request),
        startedAt: new Date(task.startedAt).toISOString(),
      });
    },
    addEvent(taskId, { type, name, outcome, startedAt, durationMs, detail }) {
      insertEvent.run({
        taskId,
        type,
        name: name || null,
        outcome: outcome || null,
        occurredAt: new Date(startedAt || Date.now()).toISOString(),
        durationMs: durationMs ?? null,
        detail: detail
          ? JSON.stringify(
              Object.fromEntries(Object.entries(detail).map(([key, value]) => [key, cleanText(value)]))
            )
          : null,
      });
    },
    setSteps(taskId, steps) {
      updateSteps.run(JSON.stringify(sanitize(steps)), taskId);
    },
    finish(id, { status, startedAt, reply, error }) {
      finishTask.run({
        id,
        status,
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startedAt,
        reply: cleanText(reply),
        error: cleanText(error),
      });
    },
    // Tasks live in the bot process, so any left running at startup were cut off.
    interruptRunning(profile) {
      interruptTasks.run(profileId.get(profileEnvSchema.parse(profile))?.id ?? null);
    },
    list(profile, input) {
      cleanup();
      const filters = filterSchema.parse(input);
      const params = { profile: profileEnvSchema.parse(profile), cutoff: cutoff() };
      const clauses = ['p.env = @profile', 't.started_at >= @cutoff'];
      if (filters.status) {
        clauses.push('t.status = @status');
        params.status = filters.status;
      }
      if (filters.from) {
        clauses.push('t.started_at >= @from');
        params.from = new Date(filters.from).toISOString();
      }
      if (filters.to) {
        clauses.push('t.started_at <= @to');
        params.to = new Date(filters.to).toISOString();
      }
      const where = clauses.join(' AND ');
      const { total } = database
        .prepare(`SELECT COUNT(*) AS total ${SOURCE} WHERE ${where}`)
        .get(params);
      const items = database
        .prepare(
          `SELECT ${TASK_SELECT} ${SOURCE} WHERE ${where}
        ORDER BY t.started_at DESC, t.id DESC LIMIT @limit OFFSET @offset`
        )
        .all({ ...params, limit: filters.pageSize, offset: (filters.page - 1) * filters.pageSize })
        .map(toTask);
      return { items, total, page: filters.page, pageSize: filters.pageSize };
    },
    // Small enough to send on every change. The stored values are already sanitized.
    progress(id) {
      const steps = findSteps.get(id);
      if (!steps) return null;
      return { steps: JSON.parse(steps), tools: findTools.all(id) };
    },
    detail(profile, id) {
      const row = database
        .prepare(
          `SELECT ${TASK_SELECT}, t.reply, t.error ${SOURCE}
        WHERE p.env = ? AND t.id = ? AND t.started_at >= ?`
        )
        .get(profileEnvSchema.parse(profile), String(id), cutoff());
      if (!row) return null;
      const events = database
        .prepare(
          `SELECT id, type, name, outcome, occurred_at AS occurredAt, duration_ms AS durationMs,
        detail_json AS detailJson FROM agent_task_events WHERE task_id = ? ORDER BY id`
        )
        .all(row.id)
        .map(({ detailJson, ...event }) =>
          sanitize({ ...event, detail: detailJson ? JSON.parse(detailJson) : null })
        );
      const calls = database
        .prepare(
          `SELECT id, provider, model, attempt, started_at AS startedAt, duration_ms AS durationMs,
        outcome, status_code AS statusCode, total_tokens AS totalTokens
        FROM ai_api_calls WHERE run_id = ? ORDER BY started_at, id`
        )
        .all(row.id);
      return { ...toTask(row), events, calls };
    },
  };
}

module.exports = { createAgentTaskStore };
