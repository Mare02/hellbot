const REQUEST_TIMEOUT_MS = 15000;

function getModelListRequest({ provider, key, baseUrl, pageSize = 1000 }) {
  if (provider === 'google') {
    return {
      endpoint: `https://generativelanguage.googleapis.com/v1beta/models?pageSize=${pageSize}`,
      headers: { 'x-goog-api-key': key },
    };
  }
  const base = provider === 'groq' ? 'https://api.groq.com/openai/v1' : baseUrl.replace(/\/$/, '');
  return { endpoint: `${base}/models`, headers: { Authorization: `Bearer ${key}` } };
}

// Lists the model IDs that a key can use. Google also lists models that cannot chat, such as embeddings.
async function fetchModelIds(options) {
  const { endpoint, headers } = getModelListRequest(options);
  const isGoogle = options.provider === 'google';
  const response = await fetch(endpoint, {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    redirect: 'error',
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`The provider's model list returned HTTP ${response.status}.`);
  }
  const data = await response.json();
  const models = isGoogle
    ? data.models?.filter((model) => model.supportedGenerationMethods?.includes('generateContent'))
    : data.data;
  if (!Array.isArray(models)) throw new Error('The provider did not return a model list.');
  return models
    .map((model) => (isGoogle ? model.name?.replace(/^models\//, '') : model.id))
    .filter((id) => typeof id === 'string')
    .sort();
}

module.exports = { getModelListRequest, fetchModelIds };
