const { PermissionFlagsBits } = require('discord.js');
const config = require('../utils/config');
const { forwardAttachmentsToChannel } = require('../utils/helpers');

module.exports = {
  name: 'highlight',
  description: 'Displays a message in the server-highlights channel.',
  perm: PermissionFlagsBits.Administrator,
  async execute(message, args) {
    await forwardAttachmentsToChannel(message, args, config.serverHighlightsChannelId, {
      includeText: true,
    });
  },
};
