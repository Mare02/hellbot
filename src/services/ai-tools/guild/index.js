const { createServerChannelToolSet } = require('./channels');
const { createServerRoleToolSet } = require('./roles');
const { createServerGuildToolSet } = require('./settings');
const { createServerAuditToolSet } = require('./audit');
const { createServerMemberToolSet } = require('./members');
const { createServerMessageToolSet } = require('./messages');
const { createServerThreadToolSet } = require('./threads');
const { createServerInvitesAndEventsToolSet } = require('./invitesAndEvents');
const { createServerExpressionsToolSet } = require('./expressions');
const { createServerAutoModerationToolSet } = require('./autoModeration');

const toolSetFactories = {
  channels: createServerChannelToolSet,
  roles: createServerRoleToolSet,
  server_settings: createServerGuildToolSet,
  audit_and_activity: createServerAuditToolSet,
  members: createServerMemberToolSet,
  messages: createServerMessageToolSet,
  threads: createServerThreadToolSet,
  invites_and_events: createServerInvitesAndEventsToolSet,
  emojis_and_stickers: createServerExpressionsToolSet,
  automod: createServerAutoModerationToolSet,
};

function createGuildToolSet(options = {}) {
  const toolSets = Object.entries(toolSetFactories).map(([group, createToolSet]) => ({
    group,
    ...createToolSet(options),
  }));
  return {
    toolDefinitions: toolSets.flatMap((toolSet) => toolSet.toolDefinitions),
    toolHandlers: Object.assign({}, ...toolSets.map((toolSet) => toolSet.toolHandlers)),
    toolGroups: Object.fromEntries(
      toolSets.map(({ group, toolDefinitions }) => [
        group,
        toolDefinitions.map((tool) => tool.function.name),
      ])
    ),
  };
}

module.exports = { createGuildToolSet };
