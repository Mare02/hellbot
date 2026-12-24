// The enabled features that apply to one server. Some features only work in specific servers.
function getGuildFeatures(config, profile, guildId) {
  const roleRequestGuildId = profile === 'dev' ? config.testingServerId : config.homeServerId;
  const guildFeatures = {
    mentionReplies: () => true,
    randomReplies: () => guildId === config.homeServerId,
    roleRequests: () => guildId === roleRequestGuildId,
    verification: () => guildId === config.homeServerId,
    ticketReplies: () => profile !== 'dev' && guildId === config.homeServerId,
    dailyQuotes: () => guildId !== config.testingServerId,
    futureNews: () => guildId !== config.testingServerId,
    presenceRotation: () => true,
  };

  return Object.entries(config.features)
    .filter(([feature, enabled]) => enabled && guildFeatures[feature]?.())
    .map(([feature]) => feature);
}

module.exports = { getGuildFeatures };
