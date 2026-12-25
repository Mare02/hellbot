const messages = require('../utils/messages');
const { initializeRuntimeConfig } = require('./config/runtime');
const { createTrackedFetch } = require('./aiUsage/tracking');

const IMAGE_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const IMAGE_SIZE = '1024';
const REQUEST_TIMEOUT_MS = 60000;
// Error codes from https://developers.cloudflare.com/workers-ai/platform/errors/
const PROMPT_REJECTED = 3030;
const ERROR_MESSAGES = {
  [PROMPT_REJECTED]: messages.errorState.imageFlagged,
  3036: messages.errorState.imageLimitReached,
  3040: messages.errorState.imageServiceBusy,
};

const errorCode = (data) => data?.errors?.[0]?.code;

const imageFetch = createTrackedFetch({
  provider: 'cloudflare',
  operation: 'image.generation',
  omitResponseBody: true,
  isPromptRejected: (data) => errorCode(data) === PROMPT_REJECTED,
});

function imageEndpoint() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!/^[a-f0-9]{32}$/i.test(accountId || '')) {
    throw new Error('CLOUDFLARE_ACCOUNT_ID is missing or is not a valid account ID.');
  }
  return `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${IMAGE_MODEL}`;
}

async function readFailure(response) {
  const data = await response.json().catch(() => null);
  return new Error(ERROR_MESSAGES[errorCode(data)] || messages.errorState.apiError);
}

// Returns the generated JPEG as a buffer, because Cloudflare does not host the image.
async function generateImage(prompt, { apiKey } = {}) {
  const endpoint = imageEndpoint();
  const token = apiKey || initializeRuntimeConfig().nextKey('cloudflare');
  // The model accepts only multipart form data, even without input images.
  const body = new FormData();
  body.set('prompt', prompt);
  body.set('width', IMAGE_SIZE);
  body.set('height', IMAGE_SIZE);

  const response = await imageFetch(
    endpoint,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
    { model: IMAGE_MODEL }
  );
  if (!response.ok) throw await readFailure(response);

  const data = await response.json();
  if (!data?.result?.image) throw new Error(messages.emptyState.noResponseAI);
  return Buffer.from(data.result.image, 'base64');
}

module.exports = { generateImage };
