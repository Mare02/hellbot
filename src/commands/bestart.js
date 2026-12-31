const { PermissionFlagsBits } = require('discord.js');
const config = require('../utils/config');
const { forwardAttachmentsToChannel } = require('../utils/helpers');

module.exports = {
  name: 'bestart',
  description: 'Displays an artwork in the best-art channel.',
  perm: PermissionFlagsBits.Administrator,
  async execute(message, args) {
    await forwardAttachmentsToChannel(message, args, config.bestArtChannelId);
  },
};
