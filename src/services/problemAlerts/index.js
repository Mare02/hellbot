const dashboardPages = require('../../data/dashboardPages.json');
const config = require('../../utils/config');
const { withLogContext } = require('../logging');
const { findProblems } = require('./problems');

const CHECK_INTERVAL_MS = 60 * 1000;
const RETRY_INTERVAL_MS = 5 * 60 * 1000;
const REPEAT_AFTER_MS = 6 * 60 * 60 * 1000;
const LOG_COMPONENT = 'alerts';

function describePage({ page, tab }) {
  const { slug, title, tabs } = dashboardPages[page];
  const label = tab ? tabs[tab] : title;
  const origin = process.env.HELLBOT_DASHBOARD_ORIGIN;
  if (!origin) return tab ? `${title} → ${label}` : label;
  return `[${label}](<${new URL(`/${slug}${tab ? `?tab=${tab}` : ''}`, origin)}>)`;
}

function formatAlert({ title, details, pages }) {
  return `⚠️ **${title}**\n${details}\nDashboard: ${pages.map(describePage).join(' · ')}`;
}

// Sent alerts are read from the logs, so a restart does not repeat them.
function findSentIds(runtime) {
  const { items } = runtime.logs.read(runtime.profile, {
    component: LOG_COMPONENT,
    level: 'info',
    from: new Date(Date.now() - REPEAT_AFTER_MS).toISOString(),
    pageSize: 100,
  });
  return new Set(items.map(({ context }) => context?.problem).filter(Boolean));
}

async function sendNewAlerts(client, runtime) {
  const sentIds = findSentIds(runtime);
  for (const problem of findProblems(runtime, sentIds).filter(({ id }) => !sentIds.has(id))) {
    await client.users.send(config.owner.id, {
      content: formatAlert(problem),
      allowedMentions: { parse: [] },
    });
    withLogContext({ component: LOG_COMPONENT, problem: problem.id }, () =>
      console.info(`Problem alert sent to the owner: ${problem.title}`)
    );
  }
}

function startProblemAlerts(client, runtime) {
  let timer;
  let stopped = false;

  function schedule(delay) {
    if (stopped) return;
    timer = setTimeout(check, delay);
    timer.unref();
  }

  async function check() {
    let delay = CHECK_INTERVAL_MS;
    try {
      if (client.isReady() && runtime.snapshot.features.problemAlerts) {
        await sendNewAlerts(client, runtime);
      }
    } catch (error) {
      delay = RETRY_INTERVAL_MS;
      // A warning, because errors logged here would count as a new problem.
      withLogContext({ component: LOG_COMPONENT }, () =>
        console.warn('Could not check for problems or alert the owner.', { error })
      );
    }
    schedule(delay);
  }

  schedule(CHECK_INTERVAL_MS);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

module.exports = { startProblemAlerts };
