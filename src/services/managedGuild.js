const { isGuildEnabled } = require('../utils/guildAccess');
const { getTargetGuildId } = require('./ai-tools/guild/access');

// The server the owner manages from private conversations, or null when it cannot be managed now.
async function fetchManagedGuild(client) {
  const guildId = getTargetGuildId();
  if (!isGuildEnabled(guildId)) return null;
  try {
    const guild = await client.guilds.fetch(guildId);
    return guild.available ? guild : null;
  } catch (error) {
    console.error('Could not load the server for a private conversation:', error);
    return null;
  }
}

module.exports = { fetchManagedGuild };
