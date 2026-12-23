const express = require('express');
const { REST, Routes, User } = require('discord.js');
const { z } = require('zod');
const { createConfigStore } = require('../../services/config/store');
const { createSecretStore } = require('../../services/config/secrets');
const { createGuildStore } = require('../../services/config/guilds');
const { createAiUsageStore } = require('../../services/aiUsage/store');
const { fetchBotGuilds } = require('../../services/discord/guilds');
const { createLegacyConfig } = require('../../services/config/legacyConfig');
const { notifyBots, requestBot } = require('../../services/ipc');
const { readLogs, withLogContext } = require('../../services/logging');
const { createOriginCheck } = require('../middleware/origin');
const { checkKey } = require('./checkKey');
const { createChatRoutes } = require('./chats');
const { getProfile } = require('../../services/config/runtime');
const { profileEnvSchema } = require('../../services/config/schema');
const toolRegistry = require('../../data/aiToolRegistry');
const secretProviders = require('../../data/secretProviders');
const { createCodeUpdatesService } = require('../../services/codeUpdates');
const { createDeploymentsService } = require('../../services/deployments');
const { buildEnvExport } = require('./envExport');
const { createGuildActivityStore } = require('../../services/guildActivityStore');
const { createAgentTaskStore } = require('../../services/agent/taskStore');

async function fetchBotProfile() {
  const credentials = createLegacyConfig(process.env);
  if (!credentials.bot.token) throw new Error('The active Discord bot token is not configured.');
  const rest = new REST({ version: '10' }).setToken(credentials.bot.token);
  const userData = await rest.get(Routes.user('@me'));
  const user = new User({ rest }, userData);
  return {
    name: user.displayName,
    profileImageUrl: user.displayAvatarURL({ extension: 'png', size: 128 }),
  };
}

function queryFilters(query) {
  return Object.fromEntries(Object.entries(query).filter(([, value]) => value !== ''));
}

function getGuildFeatures(config, profile, guildId) {
  const roleRequestGuildId = profile === 'dev' ? config.testingServerId : config.homeServerId;
  const guildFeatures = {
    mentionReplies: () => true,
    randomReplies: () => guildId === config.homeServerId,
    roleRequests: () => guildId === roleRequestGuildId,
    verification: () => guildId === config.homeServerId,
    ticketReplies: () => profile !== 'dev' && guildId === config.homeServerId,
    dailyQuotes: () => guildId !== config.testingServerId,
    futureNews: () => guildId !== config.testingServerId,
    presenceRotation: () => true,
  };

  return Object.entries(config.features)
    .filter(([feature, enabled]) => enabled && guildFeatures[feature]?.())
    .map(([feature]) => feature);
}

function createApi(database, port, { liveChats, onSecretsChanged = () => {} }) {
  const router = express.Router();
  const profile = getProfile();
  const configs = createConfigStore(database);
  const secrets = createSecretStore(database);
  const guilds = createGuildStore(database);
  const guildActivity = createGuildActivityStore(database);
  const aiUsage = createAiUsageStore(database, { secretProvider: () => secrets.readAll() });
  const agentTasks = createAgentTaskStore(database, { secretProvider: () => secrets.readAll() });
  const codeUpdates = createCodeUpdatesService();
  const deploymentSha = process.env.DEPLOY_SHA || null;
  const deployments = createDeploymentsService(database, profile, { secretProvider: () => secrets.readAll() });
  let guildSync;
  function syncGuilds() {
    if (!guildSync) {
      guildSync = fetchBotGuilds()
        .then((items) => guilds.save(profile, items))
        .finally(() => {
          guildSync = null;
        });
    }
    return guildSync;
  }
  const actor = createLegacyConfig(process.env).owner.id;
  function assertActiveProfile(value) {
    if (profileEnvSchema.parse(value) !== profile) {
      const error = new Error('This dashboard can only access its configured bot.');
      error.status = 404;
      throw error;
    }
  }
  router.use((request, response, next) => withLogContext({ component: 'dashboard-api' }, next));
  router.use((request, response, next) => {
    response.set('Cache-Control', 'no-store');
    response.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  router.use(createOriginCheck(port));
  // Chat messages carry attached images. A body parsed here is not parsed again below.
  router.use('/chats', express.json({ limit: '6mb' }));
  router.use(express.json({ limit: '128kb' }));
  router.use((request, response, next) => {
    request.actor = actor;
    next();
  });

  router.use('/chats', createChatRoutes(liveChats));
  router.get('/profiles', (request, response) => {
    response.json({
      profile,
      deploymentSha,
      profiles: configs.listProfiles().filter((item) => item.env === profile),
    });
  });
  router.post('/profiles/sync', async (request, response) => {
    const identity = await fetchBotProfile();
    configs.updateProfileIdentity(profile, identity.name, identity.profileImageUrl);
    const bot = configs.listProfiles().find((item) => item.env === profile);
    response.json({ profile, bot });
  });
  router.get('/catalog', (request, response) =>
    response.json({
      tools: toolRegistry,
      secretProviders: [
        ...secretProviders.map(({ id, label, group }) => ({ value: id, label, group })),
        ...new Map(
          configs.read(profile).ai.customProviders.map((provider) => [
            provider.id,
            { value: provider.id, label: provider.name, group: 'AI providers' },
          ])
        ).values(),
      ],
    })
  );
  const deploymentId = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
  const deploymentAttempt = z.coerce.number().int().positive().max(10000).optional();
  const deployPage = z.coerce.number().int().min(1).max(50).default(1);
  function deployResponse(handler) {
    return async (request, response, next) => {
      try {
        response.json(await handler(request));
      } catch (error) {
        if (!error.deploymentError) return next(error);
        response.status(error.status).json({ error: error.message });
      }
    };
  }
  router.get('/project/deploys', deployResponse((request) =>
    deployments.summary(deployPage.parse(request.query.page))
  ));
  router.get('/project/deploys/:id', deployResponse((request) =>
    deployments.detail(
      deploymentId.parse(request.params.id), deploymentAttempt.parse(request.query.attempt)
    )
  ));
  router.get('/project/deploys/:id/jobs/:jobId/logs', deployResponse((request) =>
    deployments.logs(
      deploymentId.parse(request.params.id), deploymentId.parse(request.params.jobId),
      deploymentAttempt.parse(request.query.attempt)
    )
  ));
  router.get('/project/commits', async (request, response) => {
    const currentYear = new Date().getUTCFullYear();
    const year = z.coerce.number().int().min(1970).max(currentYear).default(currentYear).parse(request.query.year);
    try {
      response.json(await codeUpdates.summary(year));
    } catch (error) {
      console.error('Could not read project Git history', { error });
      response.status(503).json({
        error: 'Git history is unavailable. Check that Git is installed and the project includes its repository history.',
      });
    }
  });
  router.get('/guilds', async (request, response) => {
    response.json(guilds.read(profile) || (await syncGuilds()));
  });
  router.get('/guilds/activity', async (request, response) => {
    let snapshot = guilds.read(profile);
    let syncWarning = false;
    if (!snapshot) {
      snapshot = await syncGuilds();
    } else if (snapshot.guilds.some((guild) => (
      guild.approximate_member_count === undefined || !Object.hasOwn(guild, 'icon')
    ))) {
      try {
        snapshot = await syncGuilds();
      } catch {
        syncWarning = true;
      }
    }
    const config = configs.read(profile);
    const disabledGuilds = new Set(config.disabledGuildIds);
    const activityByGuild = new Map(
      guildActivity.list(profile).map((activity) => [activity.guildId, activity])
    );
    const guildSummaries = snapshot.guilds.map((guild) => {
      const enabled = !disabledGuilds.has(guild.id);
      const activity = activityByGuild.get(guild.id);
      const applicableFeatures = getGuildFeatures(config, profile, guild.id);
      return {
        id: guild.id,
        name: guild.name,
        iconUrl: guild.icon
          ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${guild.icon.startsWith('a_') ? 'gif' : 'png'}?size=64`
          : null,
        memberCount: guild.approximate_member_count ?? null,
        enabled,
        enabledFeatures: enabled ? applicableFeatures : [],
        applicableFeatures,
        ...(activity ? {
          lastInteractionAt: activity.lastInteractionAt,
          lastInteractionType: activity.lastInteractionType,
        } : {}),
      };
    });
    response.json({
      syncedAt: snapshot.syncedAt,
      syncWarning,
      guilds: guildSummaries,
    });
  });
  router.post('/guilds/sync', async (request, response) => {
    response.json(await syncGuilds());
  });
  router.get('/health', async (request, response) => {
    const [bot, errors] = await Promise.all([
      requestBot(profile),
      readLogs(profile, {
        level: 'error',
        from: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        pageSize: 1,
        page: 1,
      }, database),
    ]);
    response.json({
      checkedAt: new Date().toISOString(),
      online: bot.online === true,
      ready: bot.ready === true,
      status: bot.online !== true ? 'offline' : bot.ready === true ? 'ready' : 'connecting',
      startedAt: bot.startedAt || null,
      uptimeSeconds: Number.isSafeInteger(bot.uptimeSeconds) ? bot.uptimeSeconds : null,
      jobs: Array.isArray(bot.jobs) ? bot.jobs : [],
      errorCount24h: errors.total,
      latestError: errors.items[0] || null,
    });
  });
  router.get('/profiles/:env/config', (request, response) => {
    assertActiveProfile(request.params.env);
    response.json({ config: configs.read(profile) });
  });
  router.patch('/profiles/:env/config', async (request, response) => {
    assertActiveProfile(request.params.env);
    const saved = configs.patch(profile, request.body, request.actor);
    const application = await notifyBots([profile]);
    response.json({ ...saved, application });
  });
  router.post('/profiles/:env/apply', async (request, response) => {
    assertActiveProfile(request.params.env);
    response.json({ application: await notifyBots([profile]) });
  });
  router.get('/secrets', (request, response) => response.json({ secrets: secrets.list() }));
  router.post('/secrets/export', (request, response) =>
    response.json({ content: buildEnvExport(process.env, secrets.readAll()) })
  );
  router.post('/secrets/:id/edit', (request, response) =>
    response.json({ secret: secrets.readForEdit(request.params.id) })
  );
  router.post('/secrets', async (request, response) => {
    const secret = secrets.add(request.body, request.actor);
    onSecretsChanged();
    response.status(201).json({ secret, application: await notifyBots([profile]) });
  });
  router.patch('/secrets/:id', async (request, response) => {
    const secret = secrets.replace(request.params.id, request.body, request.actor);
    onSecretsChanged();
    response.json({ secret, application: await notifyBots([profile]) });
  });
  router.delete('/secrets/:id', async (request, response) => {
    secrets.remove(request.params.id, request.actor);
    onSecretsChanged();
    response.json({ application: await notifyBots([profile]) });
  });
  router.post('/secrets/:id/test', async (request, response) => {
    const secret = secrets.readForTest(request.params.id);
    const options = z
      .strictObject({ allowGeneration: z.boolean().optional() })
      .parse(request.body || {});
    if (request.query.profile !== undefined) assertActiveProfile(request.query.profile);
    const customProvider = configs
      .read(profile)
      .ai.customProviders.find((provider) => provider.id === secret.provider);
    const result = await checkKey(secret, { ...options, customProvider });
    if (!result.tested) return response.json(result);
    const recorded = secrets.recordTest(request.params.id, request.actor, result.success, secret);
    if (!recorded)
      return response.json({
        success: false,
        tested: false,
        message: 'The key changed during the check. Check the current key again.',
      });
    response.json(result);
  });
  router.get('/history', (request, response) => {
    const filters = queryFilters(request.query);
    delete filters.profile;
    filters.env = profile;
    filters.includeShared = true;
    response.json(configs.listHistory(filters));
  });
  router.get('/history/:id', (request, response) => {
    const result = configs.historyDetail(request.params.id);
    if (!result || ![profile, 'shared'].includes(result.event.env))
      return response.status(404).json({ error: 'Activity entry was not found.' });
    response.json(result);
  });
  router.get('/profiles/:env/ai-usage', (request, response) => {
    assertActiveProfile(request.params.env);
    response.json(aiUsage.summary(profile, queryFilters(request.query)));
  });
  router.get('/profiles/:env/ai-calls', (request, response) => {
    assertActiveProfile(request.params.env);
    response.json(aiUsage.list(profile, queryFilters(request.query)));
  });
  router.get('/profiles/:env/ai-calls/:id', (request, response) => {
    assertActiveProfile(request.params.env);
    const call = aiUsage.detail(profile, request.params.id);
    if (!call) return response.status(404).json({ error: 'AI call was not found.' });
    response.json(call);
  });
  router.get('/profiles/:env/agent-tasks', (request, response) => {
    assertActiveProfile(request.params.env);
    response.json(agentTasks.list(profile, queryFilters(request.query)));
  });
  router.get('/profiles/:env/agent-tasks/:id', (request, response) => {
    assertActiveProfile(request.params.env);
    const task = agentTasks.detail(profile, request.params.id);
    if (!task) return response.status(404).json({ error: 'Agent task was not found.' });
    response.json(task);
  });
  router.get('/profiles/:env/logs', (request, response) => {
    assertActiveProfile(request.params.env);
    response.json(readLogs(profile, queryFilters(request.query), database));
  });
  router.use((request, response) =>
    response.status(404).json({ error: 'API route was not found.' })
  );
  router.use((error, request, response, next) => {
    if (response.headersSent) return next(error);
    const invalid =
      error.name === 'ZodError' ||
      error.status === 400 ||
      error.statusCode === 400 ||
      error.type === 'entity.parse.failed';
    const notFound = error.status === 404 || error.statusCode === 404;
    const oversized = error.type === 'entity.too.large';
    if (!invalid && !notFound && !oversized)
      console.error('Dashboard request failed', {
        component: 'dashboard-api',
        operation: `${request.method} ${request.route?.path || 'unknown'}`,
        error,
      });
    response.status(oversized ? 413 : invalid ? 400 : notFound ? 404 : 500).json({
      error: oversized
        ? 'Request is too large.'
        : invalid
          ? 'Invalid settings or filters. Check the values and try again.'
          : notFound
            ? 'This dashboard can only access its configured bot.'
            : 'The operation could not be completed. Check application logs.',
      ...(error.name === 'ZodError'
        ? {
            issues: error.issues.map((issue) => ({
              path: issue.path.join('.'),
              message: issue.code,
            })),
          }
        : {}),
    });
  });
  return router;
}

module.exports = { createApi, fetchBotProfile };
