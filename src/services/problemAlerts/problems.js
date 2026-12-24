const configFields = require('../../data/configFields.json');
const secretProviders = require('../../data/secretProviders');
const { shorten } = require('../ai-tools/bot/text');

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const RECENT_WINDOW_MS = 15 * MINUTE_MS;
const MIN_FAILED_CALLS = 3;
const MAX_CHECKED_CALLS = 50;
const ERROR_SPIKE = 10;
const EXCERPT_LENGTH = 300;
const AI_COMMANDS = ['askai', 'freewill', 'imagen', 'sumchat'];

// Problem IDs are compared with the ones in the logs. They must not contain a colon, because the logs
// redact the text after "token:" and similar names, which a provider name may contain.
const AI_PROBLEM = 'ai';

const PAGES = {
  apiKeys: { page: 'keys' },
  apiLogs: { page: 'ai', tab: 'logs' },
  aiSettings: { page: 'ai', tab: 'settings' },
  jobs: { page: 'settings', tab: 'jobs' },
  logs: { page: 'logs' },
};

const since = (duration) => new Date(Date.now() - duration).toISOString();

// Keeps only the text of a logged error, without its name and stack.
function quote(text) {
  const [summary] = String(text).split(/,?\s+stack: /);
  const line = summary
    .replace(/\{\s*name: '\w+',\s*message: /, '')
    .replace(/`/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return `\`${shorten(line, EXCERPT_LENGTH)}\``;
}

function describeJobFailure({ outcome, reason, attemptedGuilds, failedGuildCount }) {
  if (outcome === 'partial') {
    return `The post could not be delivered to ${failedGuildCount} of ${attemptedGuilds} servers.`;
  }
  return reason ? `The last run ended with ${quote(reason)}.` : 'The last run ended with an error.';
}

function findJobProblems(runtime) {
  const { items } = runtime.logs.read(runtime.profile, {
    component: 'jobs',
    search: '"outcome":',
    from: since(HOUR_MS),
    pageSize: 100,
  });
  const latestRuns = new Map();
  for (const { command, context } of items) {
    if (context?.outcome && !latestRuns.has(command)) latestRuns.set(command, context);
  }
  return [...latestRuns]
    .filter(([, { outcome }]) => ['error', 'partial'].includes(outcome))
    .map(([feature, run]) => ({
      id: `job/${feature}`,
      title: `${configFields[`features.${feature}`]?.label || feature} failed`,
      details: describeJobFailure(run),
      pages: [PAGES.logs, PAGES.jobs],
    }));
}

function failureCause(status) {
  if ([402, 429].includes(status)) return 'limit';
  if ([401, 403].includes(status)) return 'key';
  // A success status is recorded as an error when the connection broke during the response.
  if (!status || status < 400 || status === 408 || status >= 500) return 'unavailable';
  return 'request';
}

const FAILURES = {
  limit: {
    describe: (keyCount) =>
      keyCount === 1
        ? 'The API key is over its rate limit or quota.'
        : `All ${keyCount} API keys are over their rate limit or quota.`,
    pages: [PAGES.apiLogs, PAGES.apiKeys],
  },
  key: {
    describe: () => 'The provider rejects the API key. It may be invalid, expired, or blocked.',
    pages: [PAGES.apiKeys, PAGES.apiLogs],
  },
  unavailable: {
    describe: () => 'The provider is down, overloaded, or cannot be reached.',
    pages: [PAGES.apiLogs],
  },
  request: {
    describe: () =>
      'The provider rejects the requests. The API key may be invalid, or the selected model may no longer exist.',
    pages: [PAGES.apiLogs, PAGES.apiKeys, PAGES.aiSettings],
  },
  mixed: {
    describe: () => 'The calls failed for different reasons.',
    pages: [PAGES.apiLogs],
  },
};

function providerName(runtime, id) {
  const known = [...secretProviders, ...runtime.snapshot.ai.customProviders];
  const provider = known.find((item) => item.id === id);
  return provider?.label || provider?.name || id;
}

// Every call uses the next API key, so as many failed calls in a row as there are keys means that
// none of them works.
function findProviderProblem(runtime, provider) {
  const keyCount = runtime.secretValues[provider]?.length;
  if (!keyCount) return null;
  const needed = Math.min(MAX_CHECKED_CALLS, Math.max(MIN_FAILED_CALLS, keyCount));
  const calls = runtime.aiUsage
    .list(runtime.profile, { provider, from: since(HOUR_MS), pageSize: 2 * needed })
    // A key check in the dashboard tests one chosen key.
    .items.filter(({ outcome, operation }) => outcome !== 'pending' && operation !== 'connection.check')
    .slice(0, needed);
  if (calls.length < needed || calls.some(({ outcome }) => outcome !== 'error')) return null;

  const causes = new Set(calls.map(({ statusCode }) => failureCause(statusCode)));
  const cause = causes.size === 1 ? [...causes][0] : 'mixed';
  const { describe, pages } = FAILURES[cause];
  const statuses = new Set(
    calls.map(({ statusCode }) => (statusCode ? `HTTP ${statusCode}` : 'no response'))
  );
  return {
    id: `${AI_PROBLEM}/${provider}/${cause}`,
    title: `${providerName(runtime, provider)} calls are failing`,
    details: `The last ${needed} calls failed (${[...statuses].join(', ')}). ${describe(keyCount)}`,
    pages,
  };
}

function findAiProblems(runtime) {
  const { items } = runtime.aiUsage.list(runtime.profile, {
    outcome: 'error',
    from: since(RECENT_WINDOW_MS),
    pageSize: 100,
  });
  const providers = [...new Set(items.map(({ provider }) => provider))];
  return providers.map((provider) => findProviderProblem(runtime, provider)).filter(Boolean);
}

function findErrorSpike(runtime, isCovered) {
  const from = since(RECENT_WINDOW_MS);
  const sources = runtime.logs
    .summarize(runtime.profile, { level: 'error', from })
    .filter((source) => !isCovered(source));
  const total = sources.reduce((sum, { count }) => sum + count, 0);
  if (total < ERROR_SPIKE) return [];

  const [{ component, command, count }] = sources;
  const { items } = runtime.logs.read(runtime.profile, {
    level: 'error',
    component,
    ...(command ? { command } : {}),
    from,
    pageSize: 1,
  });
  const source = command ? `${component} / ${command}` : component;
  return [
    {
      id: `errors/${source}`,
      title: `${total} errors in the last ${RECENT_WINDOW_MS / MINUTE_MS} minutes`,
      details: `The largest source is ${source} (${count}).${items.length ? ` The latest one is ${quote(items[0].message)}.` : ''}`,
      pages: [PAGES.logs],
    },
  ];
}

function findProblems(runtime, sentIds) {
  const aiProblems = findAiProblems(runtime);
  // Failed jobs and AI calls also write errors, which should not be reported a second time. Between
  // failures some AI calls may work, so an alert that was already sent counts too.
  const isAiReported =
    aiProblems.length > 0 || [...sentIds].some((id) => id.startsWith(`${AI_PROBLEM}/`));
  const isCovered = ({ component, command }) =>
    component === 'jobs' ||
    (isAiReported &&
      (component === 'ai' || (component === 'commands' && AI_COMMANDS.includes(command))));
  return [
    ...findJobProblems(runtime),
    ...aiProblems,
    ...findErrorSpike(runtime, isCovered),
  ];
}

module.exports = { findProblems };
