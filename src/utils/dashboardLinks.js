const dashboardPages = require('../data/dashboardPages.json');

const LINK = /\[([^\]\n]+)\]\((\/[^\s)]*)\)/g;

// Returns the full address of a dashboard page, or null when the dashboard address is not set or
// there is no such page. A path such as //example.com leaves the dashboard.
function dashboardUrl(path) {
  const origin = process.env.HELLBOT_DASHBOARD_ORIGIN;
  if (!origin || !URL.canParse(path, origin)) return null;
  const url = new URL(path, origin);
  const page = Object.values(dashboardPages).find(({ slug }) => `/${slug}` === url.pathname);
  const tab = url.searchParams.get('tab');
  const isKnown = page && (tab === null || Object.hasOwn(page.tabs || {}, tab));
  return isKnown && url.origin === new URL(origin).origin ? url.href : null;
}

// The angle brackets keep Discord from adding a preview.
function discordLink(label, path, fallback = label) {
  const url = dashboardUrl(path);
  return url ? `[${label}](<${url}>)` : fallback;
}

// Links inside the dashboard have no address of their own, so they do not work in Discord.
const toDiscordLinks = (text) =>
  text.replace(LINK, (source, label, path) => discordLink(label, path));

module.exports = { dashboardUrl, discordLink, toDiscordLinks };
