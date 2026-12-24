const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  TextDisplayBuilder,
} = require('discord.js');
const dashboardPages = require('../../data/dashboardPages.json');
const config = require('../../utils/config');
const { dashboardUrl } = require('../../utils/dashboardLinks');
const { withLogContext } = require('../logging');
const { findProblems } = require('./problems');

const CHECK_INTERVAL_MS = 60 * 1000;
const RETRY_INTERVAL_MS = 5 * 60 * 1000;
const REPEAT_AFTER_MS = 6 * 60 * 60 * 1000;
const LOG_COMPONENT = 'alerts';
const ALERT_COLOR = 0xef9f27;

function describePage({ page, tab }) {
  const { slug, title, tabs } = dashboardPages[page];
  if (!tab) return { label: title, name: title, url: dashboardUrl(`/${slug}`) };
  return {
    label: tabs[tab],
    name: `${title} → ${tabs[tab]}`,
    url: dashboardUrl(`/${slug}?tab=${tab}`),
  };
}

const text = (content) => new TextDisplayBuilder().setContent(content);

const linkButton = ({ label, url }) =>
  new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url);

// Without a dashboard address there is nothing to link to, so the pages are only named.
function buildAlert({ title, details, pages }) {
  const links = pages.map(describePage);
  const container = new ContainerBuilder()
    .setAccentColor(ALERT_COLOR)
    .addTextDisplayComponents(text(`### ⚠️ ${title}\n${details}`))
    .addSeparatorComponents(new SeparatorBuilder());
  if (links.every(({ url }) => url)) {
    container.addActionRowComponents(new ActionRowBuilder().addComponents(links.map(linkButton)));
  } else {
    container.addTextDisplayComponents(
      text(`Dashboard: ${links.map(({ name }) => name).join(' · ')}`)
    );
  }
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
    allowedMentions: { parse: [] },
  };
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
    await client.users.send(config.owner.id, buildAlert(problem));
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
