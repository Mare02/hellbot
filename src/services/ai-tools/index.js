const currentWeatherTool = require('./weather/getCurrentWeather');
const forecastTool = require('./weather/getForecast');
const chatContextTool = require('./getChatContext');
const exchangeRatesTool = require('./exchangeRates/getExchangeRates');
const { createImageToolSet } = require('./generateImage');
const {
  createMemoryToolSet,
  directMessageMemoryPrompt,
  memoryContentPolicyPrompt,
  memoryToolsPrompt,
} = require('./memory');
const { createGuildToolSet } = require('./guild');
const { createBotToolSet } = require('./bot');
const { permissionToolNames, permissionNamesPrompt } = require('./guild/permissionNames');
const { initializeRuntimeConfig } = require('../config/runtime');
const registry = require('../../data/aiToolRegistry');
const knownTools = new Set(registry.map((tool) => tool.name));

function isToolEnabled(name) {
  return knownTools.has(name) && initializeRuntimeConfig().snapshot.ai.tools[name] === true;
}

function filterEnabledTools(request) {
  if (!request.tools) return request;
  const next = { ...request };
  const enabled = request.tools.filter((tool) => isToolEnabled(tool.function.name));
  if (enabled.length) next.tools = enabled;
  else {
    delete next.tools;
    delete next.tool_choice;
    delete next.parallel_tool_calls;
  }
  return next;
}

async function createToolSet(channel, options = {}) {
  // Direct messages have no server of their own, so the caller can name one.
  const context = { ...options, channel, guild: options.guild || channel.guild };
  const memoryToolSet = registry.some(
    (tool) => tool.group === 'Memory' && isToolEnabled(tool.name)
  )
    ? await createMemoryToolSet(context)
    : { toolDefinitions: [], toolHandlers: {} };
  const guildToolSet = createGuildToolSet(context);
  const botToolSet = createBotToolSet(context);
  const imageToolSet = createImageToolSet(context);
  const memoryEnabled =
    memoryToolSet.toolDefinitions.some((tool) => tool.function.name === 'search_memory') &&
    isToolEnabled('search_memory') &&
    isToolEnabled('get_chat_context');
  const toolDefinitions = [
    currentWeatherTool.definition,
    forecastTool.definition,
    chatContextTool.definition,
    exchangeRatesTool.definition,
    ...imageToolSet.toolDefinitions,
    ...botToolSet.toolDefinitions,
    ...guildToolSet.toolDefinitions,
    ...memoryToolSet.toolDefinitions,
  ];

  const toolHandlers = {
    [currentWeatherTool.definition.function.name]: currentWeatherTool.handler,
    [forecastTool.definition.function.name]: forecastTool.handler,
    [chatContextTool.definition.function.name]:
      options.chatContextHandler ||
      chatContextTool.createHandler(channel, { before: options.chatContextBefore }),
    [exchangeRatesTool.definition.function.name]: exchangeRatesTool.handler,
    ...imageToolSet.toolHandlers,
    ...botToolSet.toolHandlers,
    ...guildToolSet.toolHandlers,
    ...memoryToolSet.toolHandlers,
  };

  const enabledDefinitions = toolDefinitions.filter((tool) => isToolEnabled(tool.function.name));
  const permissionNamesNeeded = enabledDefinitions.some((tool) =>
    permissionToolNames.includes(tool.function.name)
  );

  const memoryWritesEnabled = enabledDefinitions.some((tool) =>
    ['save_memory', 'update_memory'].includes(tool.function.name)
  );

  return {
    toolDefinitions: enabledDefinitions,
    toolHandlers,
    toolGroups: guildToolSet.toolGroups,
    defaultReply: imageToolSet.defaultReply,
    memoryPrompt: [
      memoryEnabled && memoryToolsPrompt,
      memoryWritesEnabled && memoryContentPolicyPrompt,
      memoryEnabled && !channel.guild && directMessageMemoryPrompt,
    ]
      .filter(Boolean)
      .join('\n\n'),
    permissionPrompt: permissionNamesNeeded ? permissionNamesPrompt : null,
  };
}

const toolDefinitions = [
  currentWeatherTool.definition,
  forecastTool.definition,
  chatContextTool.definition,
  exchangeRatesTool.definition,
];

module.exports = {
  createToolSet,
  isToolEnabled,
  filterEnabledTools,
  toolDefinitions,
};
