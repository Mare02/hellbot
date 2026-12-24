const toolRegistry = require('../../../data/aiToolRegistry');
const secretProviders = require('../../../data/secretProviders');
const { initializeRuntimeConfig } = require('../../config/runtime');
const { getGuildFeatures } = require('../../guildFeatures');
const { fetchModelIds } = require('../../modelList');
const { apiKeyLink, describeSettings, settingLink } = require('./settings');
const { serverTimezone } = require('./status');
const { shorten } = require('./text');

const DEFAULT_HISTORY = 10;
const MAX_HISTORY = 30;
const MAX_CHANGES = 20;
const VALUE_LENGTH = 200;
const BEHAVIOR_FIELDS = ['commandsPrefix', 'embedColor'];

const isBehaviorField = (path) => path.startsWith('behavior.') || BEHAVIOR_FIELDS.includes(path);

const historyDefinition = {
  type: 'function',
  function: {
    name: 'get_config_history',
    description:
      'List recent changes to the settings and API keys of Hellbot, newest first, with old and new values. Use it to find what changed before a problem started.',
    parameters: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: MAX_HISTORY,
          description: `How many changes to return. Defaults to ${DEFAULT_HISTORY}.`,
        },
      },
      additionalProperties: false,
    },
  },
};

function listProviders(runtime) {
  const { ai } = runtime.snapshot;
  const builtIn = secretProviders.map(({ id, label, group }) => ({
    id,
    name: label,
    use: ['groq', 'google'].includes(id) ? 'text' : group === 'Integrations' ? 'integration' : 'images',
  }));
  const custom = ai.customProviders.map(({ id, name, baseUrl, model }) => ({
    id,
    name,
    use: 'text',
    model,
    server: new URL(baseUrl).origin,
  }));
  return [...builtIn, ...custom].map((provider) => {
    const savedCount = runtime.secretValues[provider.id]?.length || 0;
    return {
      ...provider,
      ...(provider.use === 'text' ? { active: provider.id === ai.provider } : {}),
      keyCount: savedCount,
      ...(savedCount ? {} : { link: apiKeyLink(provider.id, provider.name) }),
    };
  });
}

function describeAi(runtime) {
  const { snapshot } = runtime;
  return {
    providers: listProviders(runtime),
    settings: describeSettings(
      (path) => path === 'ai.provider' || path.startsWith('ai.models.'),
      snapshot
    ),
    addProvider: settingLink('ai.customProviders', snapshot),
    note: 'A custom provider has one model for text and images. Any model ID the provider offers can be saved.',
  };
}

async function describeModels(runtime, requestedProvider) {
  const { ai } = runtime.snapshot;
  const provider = requestedProvider || ai.provider;
  const custom = ai.customProviders.find(({ id }) => id === provider);
  if (!custom && !['groq', 'google'].includes(provider)) {
    throw new Error('Unknown text provider. The ai section lists them.');
  }
  return {
    provider,
    models: await fetchModelIds({
      provider,
      key: runtime.nextKey(provider),
      baseUrl: custom?.baseUrl,
    }),
    link: settingLink(custom ? 'ai.provider' : `ai.models.${provider}.text`, runtime.snapshot),
    note: 'The list does not say which models support tools or images. Hellbot needs tool support for text.',
  };
}

function describeFeatures(runtime, client) {
  const { snapshot, profile } = runtime;
  const activity = new Map(runtime.guildActivity.list(profile).map((item) => [item.guildId, item]));
  return {
    settings: describeSettings((path) => path.startsWith('features.'), snapshot),
    servers: client.guilds.cache.map(({ id, name }) => {
      const enabled = !snapshot.disabledGuildIds.includes(id);
      return {
        id,
        name,
        enabled,
        activeFeatures: enabled ? getGuildFeatures(snapshot, profile, id) : [],
        lastInteraction: activity.get(id)?.lastInteractionAt || null,
      };
    }),
    serverAccess: settingLink('disabledGuildIds', snapshot),
    note: 'When a feature or server is off, Hellbot ignores the event and logs nothing.',
  };
}

function describeTools({ snapshot }) {
  const groups = Object.groupBy(toolRegistry, ({ group }) => group);
  const isOn = ({ name }) => snapshot.ai.tools[name];
  return {
    groups: Object.entries(groups).map(([group, tools]) => ({
      group,
      on: tools.filter(isOn).map(({ name }) => name),
      off: tools.filter((tool) => !isOn(tool)).map(({ name }) => name),
    })),
    link: settingLink('ai.tools', snapshot),
    note: 'To link to one tool, use its name as the link text and end the address with focus=ai.tools.<name>.',
  };
}

function findDiscordName(id, client) {
  const { channels, guilds } = client;
  const channel = channels.cache.get(id);
  if (channel) return channel.name;
  if (guilds.cache.has(id)) return guilds.cache.get(id).name;
  return guilds.cache.map((guild) => guild.roles.cache.get(id)?.name).find(Boolean) || null;
}

function describeDiscord({ snapshot }, client) {
  const settings = describeSettings(
    (path) => !isBehaviorField(path) && !/^(?:ai|features)\./.test(path),
    snapshot
  );
  return {
    settings: settings.map((setting) =>
      typeof setting.value === 'string'
        ? { ...setting, discordName: findDiscordName(setting.value, client) }
        : setting
    ),
    note: 'discordName is null when Hellbot cannot see that server, channel, or role.',
  };
}

const sections = {
  ai: describeAi,
  ai_models: (runtime, { provider }) => describeModels(runtime, provider),
  features: (runtime, { client }) => describeFeatures(runtime, client),
  behavior: ({ snapshot }) => ({
    timezone: serverTimezone(),
    settings: describeSettings(isBehaviorField, snapshot),
  }),
  tools: describeTools,
  discord: (runtime, { client }) => describeDiscord(runtime, client),
};

const configDefinition = {
  type: 'function',
  function: {
    name: 'get_bot_config',
    description: `Read one section of the settings Hellbot uses now, with allowed values and a dashboard link for each setting. Use it when the owner asks about a setting or where to change it.
- ai: provider, text and image models, custom providers, and how many API keys each provider has
- ai_models: model IDs that a text provider offers, fetched live
- features: feature switches and which of them work in each server
- behavior: character prompt, reply probability, job schedules, command prefix, and embed color
- tools: which AI tools are on or off
- discord: server, channel, and role IDs with their names, access lists, and role requests`,
    parameters: {
      type: 'object',
      properties: {
        section: { type: 'string', enum: Object.keys(sections) },
        provider: {
          type: 'string',
          description: 'Only for ai_models: the provider ID. Defaults to the active provider.',
        },
      },
      required: ['section'],
      additionalProperties: false,
    },
  },
};

function describeActor(actor) {
  if (/^\d{17,20}$/.test(actor)) return 'dashboard';
  return actor.startsWith('cli:') ? 'command line' : actor;
}

const shortenValue = (value) =>
  value !== null && ['string', 'object'].includes(typeof value) ? shorten(value, VALUE_LENGTH) : value;

function describeEvent(runtime, event) {
  const changes =
    event.action === 'config_updated' ? runtime.configs.historyDetail(event.id).changes : [];
  return {
    at: event.createdAt,
    action: event.action,
    by: describeActor(event.actor),
    ...(event.metadata?.provider ? { provider: event.metadata.provider } : {}),
    ...(changes.length
      ? {
          changes: changes.slice(0, MAX_CHANGES).map(({ path, before, after }) => ({
            setting: path,
            before: shortenValue(before),
            after: shortenValue(after),
          })),
        }
      : {}),
    ...(changes.length > MAX_CHANGES ? { moreChanges: changes.length - MAX_CHANGES } : {}),
  };
}

function getConfigHistory({ limit } = {}) {
  const runtime = initializeRuntimeConfig();
  const requested = Number.parseInt(limit, 10) || DEFAULT_HISTORY;
  const { items, total } = runtime.configs.listHistory({
    env: runtime.profile,
    includeShared: true,
    pageSize: Math.min(MAX_HISTORY, Math.max(1, requested)),
  });
  return { total, events: items.map((event) => describeEvent(runtime, event)) };
}

module.exports = {
  definitions: [configDefinition, historyDefinition],
  createHandlers: ({ client }) => ({
    async get_bot_config({ section, provider } = {}) {
      if (!Object.hasOwn(sections, section)) {
        throw new Error(`Choose a section: ${Object.keys(sections).join(', ')}.`);
      }
      return sections[section](initializeRuntimeConfig(), { client, provider });
    },
    get_config_history: getConfigHistory,
  }),
};
