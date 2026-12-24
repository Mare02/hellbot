const config = require('../../../utils/config');
const { createPayloadSanitizer } = require('../../aiUsage/sanitize');
const { initializeRuntimeConfig } = require('../../config/runtime');
const toolSets = [require('./status'), require('./config'), require('./logs')];

const sanitize = createPayloadSanitizer(() => initializeRuntimeConfig().secretValues);

// Credentials must not reach the AI provider, not even inside an error message.
function sanitizeResult(handler) {
  return async (args) => {
    try {
      // The round trip drops unset fields, which the sanitizer would turn into null.
      return sanitize(JSON.parse(JSON.stringify(await handler(args))));
    } catch (error) {
      throw new Error(sanitize(error.message));
    }
  };
}

// Lets the owner ask Hellbot about its own settings, logs, and health. The caller has to pass
// botDiagnostics, because an owner direct message looks the same as the dashboard chat here.
function createBotToolSet({ botDiagnostics, user }) {
  if (!botDiagnostics || user?.id !== config.owner.id) {
    return { toolDefinitions: [], toolHandlers: {} };
  }
  const handlers = Object.assign({}, ...toolSets.map((set) => set.createHandlers(botDiagnostics)));
  return {
    toolDefinitions: toolSets.flatMap((set) => set.definitions),
    toolHandlers: Object.fromEntries(
      Object.entries(handlers).map(([name, handler]) => [name, sanitizeResult(handler)])
    ),
  };
}

module.exports = { createBotToolSet };
