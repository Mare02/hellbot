const { z } = require('zod');
const fields = require('../../../data/configFields.json');
const { profileConfigSchema } = require('../../config/schema');

// Every other tab belongs to the Bot settings page.
const AI_TAB = 'ai';
const fieldSchemas = z.toJSONSchema(profileConfigSchema, { io: 'input', unrepresentable: 'any' });

const valueAt = (config, path) => path.split('.').reduce((value, key) => value?.[key], config);

// Links are written the way the chat shows them, so the model can copy them into its reply.
function settingLink(path, config) {
  const { tab, label } = fields[path];
  const [, provider] = /^ai\.models\.(\w+)\./.exec(path) || [];
  // The form shows only the models of the selected provider.
  const focus = provider && provider !== config.ai.provider ? 'ai.provider' : path;
  const page = tab === AI_TAB ? '/ai?tab=settings' : `/bot-settings?tab=${tab}`;
  return `[${label}](${page}&focus=${focus})`;
}

const apiKeyLink = (provider, name) =>
  `[Add ${name.replace(/[[\]]/g, '')} key](/api-keys?add=${provider})`;

function allowedValues(path) {
  if (fields[path].allowed) return fields[path].allowed;
  const schema = path
    .split('.')
    .reduce((current, key) => current?.properties?.[key], fieldSchemas);
  if (schema?.type === 'boolean') return 'on or off';
  if (['number', 'integer'].includes(schema?.type)) {
    return `${schema.type} from ${schema.minimum} to ${schema.maximum}`;
  }
  return undefined;
}

function describeSetting(path, config) {
  const { label, description, details } = fields[path];
  return {
    setting: path,
    label,
    value: valueAt(config, path),
    allowed: allowedValues(path),
    description: [description, details].filter(Boolean).join(' ') || undefined,
    link: settingLink(path, config),
  };
}

const describeSettings = (filter, config) =>
  Object.keys(fields).filter(filter).map((path) => describeSetting(path, config));

module.exports = { settingLink, apiKeyLink, describeSettings };
