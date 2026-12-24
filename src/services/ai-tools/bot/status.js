const TimeMatcher = require('node-cron/src/time-matcher');
const { isDeepStrictEqual } = require('node:util');
const { initializeRuntimeConfig } = require('../../config/runtime');
const { shorten } = require('./text');

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const NEXT_RUN_SEARCH_DAYS = 7;
const RECENT_RUNS = 7;
const ERROR_LENGTH = 500;

const serverTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const startedAt = () => new Date(Date.now() - process.uptime() * 1000).toISOString();

const statusDefinition = {
  type: 'function',
  function: {
    name: 'get_bot_status',
    description:
      'Check how Hellbot itself is doing: uptime, deployed version, Discord connection, whether saved settings are applied, and error counts for the last 24 hours. Use get_bot_logs or get_ai_calls to find out what the errors are.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
};

const jobsDefinition = {
  type: 'function',
  function: {
    name: 'get_bot_jobs',
    description:
      'List the scheduled jobs of Hellbot (daily quotes, future news, presence rotation): whether they are on, their schedule, next run, and recent runs with results. Runs are recorded for 7 days. attemptedGuilds 0 means that every server was skipped.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
};

function countLogs(runtime, source, from) {
  const counts = { errors: 0, warnings: 0 };
  for (const { level, count } of runtime.logs.summarize(source, { from })) {
    if (level === 'error') counts.errors += count;
    if (level === 'warn') counts.warnings += count;
  }
  return counts;
}

function createStatusHandler({ client }) {
  return () => {
    const runtime = initializeRuntimeConfig();
    const from = new Date(Date.now() - DAY_MS).toISOString();
    const to = new Date().toISOString();
    const { totals } = runtime.aiUsage.summary(runtime.profile, { from, to });
    return {
      profile: runtime.profile,
      startedAt: startedAt(),
      uptimeSeconds: Math.floor(process.uptime()),
      deployedCommit: process.env.DEPLOY_SHA || null,
      lastVerifiedDeploy: runtime.release(),
      discord: { connected: client.isReady(), servers: client.guilds.cache.size },
      settings: {
        appliedAt: runtime.appliedAt,
        savedSettingsAreApplied: isDeepStrictEqual(
          runtime.configs.read(runtime.profile),
          runtime.snapshot
        ),
      },
      last24Hours: {
        bot: countLogs(runtime, runtime.profile, from),
        dashboard: countLogs(runtime, 'dashboard', from),
        aiCalls: totals.calls,
        failedAiCallAttempts: totals.failedCalls,
      },
    };
  };
}

function findNextRun(schedule) {
  const matcher = new TimeMatcher(schedule);
  // Schedules may name seconds, so the search starts at the first second that this one allows.
  const start = new Date().setSeconds(Number.parseInt(matcher.expressions[0], 10), 0);
  const limit = start + NEXT_RUN_SEARCH_DAYS * DAY_MS;
  for (let time = start; time <= limit; time += MINUTE_MS) {
    if (time > Date.now() && matcher.match(new Date(time))) return new Date(time).toISOString();
  }
  return null;
}

function findRecentRuns(runtime, feature) {
  const { items } = runtime.logs.read(runtime.profile, {
    component: 'jobs',
    command: feature,
    search: '"outcome":',
    pageSize: RECENT_RUNS,
  });
  return items
    .filter(({ context }) => context?.outcome)
    .map(({ timestamp, level, message, context }) => ({
      finishedAt: timestamp,
      outcome: context.outcome,
      durationMs: context.durationMs,
      ...(context.outcome === 'error'
        ? {}
        : { attemptedGuilds: context.attemptedGuilds, failedGuilds: context.failedGuildCount }),
      ...(level === 'error' ? { details: shorten(message, ERROR_LENGTH) } : {}),
    }));
}

function createJobsHandler({ getJobStatus }) {
  return () => {
    const runtime = initializeRuntimeConfig();
    const { features, behavior } = runtime.snapshot;
    return {
      timezone: serverTimezone(),
      botStartedAt: startedAt(),
      note: 'A missing run was not recorded. The records do not show whether the bot was offline then or ran a version that did not record runs yet.',
      jobs: [
        ...getJobStatus().map(({ feature, enabled, schedule, running }) => ({
          job: feature,
          enabled,
          schedule,
          running,
          nextRun: enabled ? findNextRun(schedule) || 'not in the next 7 days' : null,
          recentRuns: findRecentRuns(runtime, feature),
        })),
        {
          job: 'presenceRotation',
          enabled: features.presenceRotation,
          everyMinutes: behavior.presenceRotationMinutes,
        },
      ],
    };
  };
}

module.exports = {
  serverTimezone,
  definitions: [statusDefinition, jobsDefinition],
  createHandlers: (context) => ({
    get_bot_status: createStatusHandler(context),
    get_bot_jobs: createJobsHandler(context),
  }),
};
