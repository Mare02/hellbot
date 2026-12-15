const { getInstance } = require('../client');
const config = require('../utils/config');
const { isGuildEnabled } = require('../utils/guildAccess');

const client = getInstance();

module.exports = () => {
  client.on('guildMemberAdd', (member) => {
    if (!isGuildEnabled(member.guild.id)) return;
    if (!config.features.verification) return;
    const { verifyChannelId, homeServerId } = config;
    if (member.guild.id === homeServerId) {
      const welcomeMessage = `
        Welcome to the server, **${member.user.username}**!\nTo get access, open a ticket in <#${verifyChannelId}>, then use /verify inside that ticket with your age and where you joined from for automatic verification. It won't work in DMs.\nThanks for joining!
      `;

      member.send(welcomeMessage).catch((error) => console.error('Welcome DM failed', { error }));
    }
  });
};
