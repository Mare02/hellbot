require('dotenv').config();
const { getProfile, initializeRuntimeConfig, peekSecrets } = require('./services/config/runtime');
const { installConsoleLogging } = require('./services/logging');
const { startBotIpc } = require('./services/ipc');

let runtime;
let client;
let closeIpc;
let stopJobs;
let stopProblemAlerts;
let cleanupLogging;
let dashboardChat;
let stopping = false;

async function shutdown() {
  if (stopping) return;
  stopping = true;
  try {
    stopJobs?.();
    stopProblemAlerts?.();
    dashboardChat?.interruptReply();
    await client?.destroy();
  } finally {
    try {
      if (closeIpc) await closeIpc();
    } finally {
      try {
        runtime?.close();
      } finally {
        cleanupLogging?.();
      }
    }
  }
}

async function start() {
  const profile = getProfile();
  cleanupLogging = installConsoleLogging({ profile, component: 'bot', secretProvider: peekSecrets });
  // A rejected promise that nothing handles is logged, and the bot keeps running.
  process.on('unhandledRejection', (error) => console.error('Unhandled rejection', { error }));
  // Only records the crash. Node still ends the process, and PM2 starts it again.
  process.on('uncaughtExceptionMonitor', (error) => console.error('Uncaught exception', { error }));
  runtime = initializeRuntimeConfig();
  if (profile === 'dev' && (!process.env.DEV_DISCORD_TOKEN || !process.env.DEV_CLIENT_ID)) {
    throw new Error(
      'An explicit dev profile requires DEV_DISCORD_TOKEN and DEV_CLIENT_ID for its separate Discord application.'
    );
  }
  const { getInstance, getLoginPromise } = require('./client');
  client = getInstance();
  const listeners = require('./listeners');
  const { startJobs } = require('./kernel');
  const { startProblemAlerts } = require('./services/problemAlerts');
  dashboardChat = require('./services/dashboardChat');

  const getJobStatus = () => stopJobs?.getStatus() || [];
  client.on('clientReady', () => console.info('Discord bot connected', { profile }));
  Object.values(listeners).forEach((listener) => listener(client, { getJobStatus }));
  stopJobs = startJobs(client, runtime);
  stopProblemAlerts = startProblemAlerts(client, runtime);
  closeIpc = await startBotIpc(runtime, () => client.isReady(), getJobStatus, {
    startReply: (id, onChange) =>
      dashboardChat.startReply(id, { client, onChange, getJobStatus }),
    stopReply: dashboardChat.stopReply,
  });
  // Only after the socket is ours, because another running bot may still be answering.
  runtime.agentTasks.interruptRunning(profile);
  runtime.chats.interruptAll(profile);
  process.once('SIGINT', () =>
    shutdown().catch(() => {
      process.exitCode = 1;
    })
  );
  process.once('SIGTERM', () =>
    shutdown().catch(() => {
      process.exitCode = 1;
    })
  );
  await getLoginPromise();
}

start().catch(async (error) => {
  console.error('Bot startup failed', { error });
  process.exitCode = 1;
  await shutdown().catch(() => console.error('Bot shutdown did not complete cleanly.'));
});
