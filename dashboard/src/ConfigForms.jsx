import {
  Autocomplete,
  Button,
  ColorInput,
  NumberInput,
  Modal,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Textarea,
  Text,
  TextInput,
} from '@mantine/core';
import { useEffect, useState } from 'react';
import configFields from '../../src/data/configFields.json';
import { Section } from './components';
import AiToolsSection from './AiToolsSection';
import GuildsSection from './pages/GuildsSection';
import IdListInput from './IdListInput';

// Texts come from the list that Hellbot reads too. The attribute lets a link from the chat find the field.
function settingProps(path) {
  const { label, description } = configFields[path];
  return { label, description, wrapperProps: { 'data-setting': path } };
}

const groqTextModelOptions = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
];

export function AiSettingsForm({ form, update, fieldError, catalog, focus }) {
  const [providerModal, setProviderModal] = useState(false);
  const [providerName, setProviderName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const customProviders = form.ai.customProviders || [];
  const slug = `custom_${providerName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40)}`;
  const selectedCustomProvider = customProviders.find((item) => item.id === form.ai.provider);

  useEffect(() => {
    if (focus === 'ai.customProviders') setProviderModal(true);
  }, [focus]);

  function addProvider() {
    update('ai.customProviders', [
      ...customProviders,
      {
        id: slug,
        name: providerName.trim(),
        baseUrl: baseUrl.trim().replace(/\/$/, ''),
        model: model.trim(),
      },
    ]);
    update('ai.provider', slug);
    setProviderModal(false);
    setProviderName('');
    setBaseUrl('');
    setModel('');
  }

  return (
    <>
      <Section
        title="Text generation"
        description="Choose the provider and models used by this bot. API keys are shared and managed separately."
      >
        <Select
          {...settingProps('ai.provider')}
          data={[
            { value: 'groq', label: 'Groq' },
            { value: 'google', label: 'Google' },
            ...customProviders.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          value={form.ai.provider}
          onChange={(value) => value && update('ai.provider', value)}
          allowDeselect={false}
          error={fieldError('ai.provider')}
        />
        <Button onClick={() => setProviderModal(true)} w="fit-content">
          Add AI provider
        </Button>
        {selectedCustomProvider ? (
          <Stack>
            <Text size="sm" c="dimmed">
              OpenAI-compatible endpoint: {selectedCustomProvider.baseUrl}
            </Text>
            <TextInput
              label="Model ID"
              value={selectedCustomProvider.model}
              onChange={(event) =>
                update(
                  'ai.customProviders',
                  customProviders.map((item) =>
                    item.id === selectedCustomProvider.id
                      ? { ...item, model: event.currentTarget.value }
                      : item
                  )
                )
              }
              error={fieldError('ai.customProviders')}
            />
          </Stack>
        ) : form.ai.provider === 'groq' ? (
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Autocomplete
              {...settingProps('ai.models.groq.text')}
              data={groqTextModelOptions}
              value={form.ai.models.groq.text}
              onChange={(value) => update('ai.models.groq.text', value)}
              maxLength={200}
              error={fieldError('ai.models.groq.text')}
            />
            <TextInput
              {...settingProps('ai.models.groq.vision')}
              value={form.ai.models.groq.vision}
              onChange={(event) => update('ai.models.groq.vision', event.currentTarget.value)}
              maxLength={200}
              error={fieldError('ai.models.groq.vision')}
            />
          </SimpleGrid>
        ) : (
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              {...settingProps('ai.models.google.text')}
              value={form.ai.models.google.text}
              onChange={(event) => update('ai.models.google.text', event.currentTarget.value)}
              maxLength={200}
              error={fieldError('ai.models.google.text')}
            />
            <TextInput
              {...settingProps('ai.models.google.vision')}
              value={form.ai.models.google.vision}
              onChange={(event) => update('ai.models.google.vision', event.currentTarget.value)}
              maxLength={200}
              error={fieldError('ai.models.google.vision')}
            />
          </SimpleGrid>
        )}
        {(form.ai.provider === 'groq' || form.ai.provider === 'google') && (
          <Text size="xs" c="dimmed">
            The vision model is used when Hellbot analyzes images.
          </Text>
        )}
        {catalog.error && (
          <Text size="sm" c="red">
            Model catalog could not load.{' '}
            <Button size="compact-xs" variant="subtle" onClick={catalog.refresh}>
              Retry
            </Button>
          </Text>
        )}
      </Section>
      <AiToolsSection
        enabledTools={form.ai.tools}
        catalog={catalog}
        update={update}
        focus={focus}
      />
      <Modal opened={providerModal} onClose={() => setProviderModal(false)} title="Add AI provider">
        <Stack>
          <TextInput
            label="Provider name"
            value={providerName}
            onChange={(event) => setProviderName(event.currentTarget.value)}
            maxLength={60}
          />
          <TextInput
            label="OpenAI-compatible API base URL"
            placeholder="https://api.example.com/v1"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.currentTarget.value)}
          />
          <TextInput
            label="Model ID"
            value={model}
            onChange={(event) => setModel(event.currentTarget.value)}
            maxLength={200}
          />
          <Text size="sm" c="dimmed">
            After adding the provider, save settings and add its API key under API keys.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setProviderModal(false)}>
              Cancel
            </Button>
            <Button
              onClick={addProvider}
              disabled={
                !providerName.trim() ||
                !/^custom_[a-z0-9_-]{2,40}$/.test(slug) ||
                !baseUrl.trim() ||
                !model.trim() ||
                customProviders.some((item) => item.id === slug)
              }
            >
              Add provider
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}

const discordIdSections = [
  { title: 'Guilds', fields: ['homeServerId', 'testingServerId'] },
  {
    title: 'Channels',
    fields: [
      'logChannelId',
      'verifyChannelId',
      'generalChannelId',
      'hellbotUpdatesChannelId',
      'masterCreationsChannelId',
      'uniqueCreationsChannelId',
      'masterPhotosChannelId',
      'serverHighlightsChannelId',
      'bestArtChannelId',
      'verificationLogsChannelId',
    ],
  },
  { title: 'Categories', fields: ['minecraftCategoryId'] },
  { title: 'Roles', fields: ['staffMemberRoleId', 'verifiedRoleId'] },
];

const jobFeatures = ['dailyQuotes', 'futureNews', 'presenceRotation'];

function GuildsAccessSection({ form, update, fieldError }) {
  const disabledGuildIds = form.disabledGuildIds || [];

  return (
    <Section
      title="Guilds access"
      description="Choose which Discord guilds can use this bot. Changes are stored with the configuration and apply when you save."
    >
      <IdListInput
        setting="guildToolUserIds"
        label={configFields.guildToolUserIds.label}
        description={configFields.guildToolUserIds.description}
        ids={form.guildToolUserIds || []}
        onChange={(userIds) => update('guildToolUserIds', userIds)}
        rowError={(index) => fieldError(`guildToolUserIds.${index}`)}
        error={fieldError('guildToolUserIds')}
      />
      {fieldError('disabledGuildIds') && (
        <Text size="sm" c="red">{fieldError('disabledGuildIds')}</Text>
      )}
      <GuildsSection
        disabledGuildIds={disabledGuildIds}
        onToggleGuild={(guildId, enabled) => update(
          'disabledGuildIds',
          enabled
            ? disabledGuildIds.filter((id) => id !== guildId)
            : [...disabledGuildIds, guildId],
        )}
      />
    </Section>
  );
}

export function BotSettingsForm({ form, update, fieldError, section }) {
  return (
    <>
      {section === 'appearance' && (
        <Section
          title="Bot appearance"
          description="Settings specific to Hellbot commands and replies."
        >
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              {...settingProps('commandsPrefix')}
              value={form.commandsPrefix}
              maxLength={32}
              onChange={(event) => update('commandsPrefix', event.currentTarget.value)}
              error={fieldError('commandsPrefix')}
            />
            <ColorInput
              {...settingProps('embedColor')}
              format="hex"
              value={form.embedColor}
              onChange={(value) => update('embedColor', value)}
              error={fieldError('embedColor')}
            />
          </SimpleGrid>
        </Section>
      )}
      {section === 'character' && (
        <Section
          title="Hellbot's character"
          description="Set the personality and style Hellbot uses for AI-generated text, including replies, summaries, and scheduled future news."
        >
          <Textarea
            {...settingProps('behavior.characterPrompt')}
            placeholder="Enter the character prompt for this bot."
            value={form.behavior.characterPrompt}
            maxLength={8000}
            minRows={8}
            autosize
            onChange={(event) => update('behavior.characterPrompt', event.currentTarget.value)}
            error={fieldError('behavior.characterPrompt')}
          />
          <Text size="xs" c="dimmed" ta="right">
            {form.behavior.characterPrompt.length.toLocaleString()} / 8,000 characters
          </Text>
        </Section>
      )}
      {section === 'discord' && discordIdSections.map(({ title, fields }) => (
        <Section
          key={title}
          title={title}
          description="IDs apply to this profile. Enable Developer Mode in Discord to copy IDs. Saved changes affect subsequent operations."
        >
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            {fields.map((name) => (
              <TextInput
                key={name}
                {...settingProps(name)}
                value={form[name] ?? ''}
                maxLength={20}
                onChange={(event) => update(name, event.currentTarget.value)}
                error={fieldError(name)}
              />
            ))}
          </SimpleGrid>
        </Section>
      ))}
      {section === 'workflows' && (
        <Section
          title="Role request workflow"
          description="Choose where Hellbot receives and reviews role requests. IDs can be copied from Discord with Developer Mode enabled."
        >
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              {...settingProps('roleRequests.requestChannelId')}
              value={form.roleRequests.requestChannelId}
              onChange={(event) => update('roleRequests.requestChannelId', event.currentTarget.value)}
              error={fieldError('roleRequests.requestChannelId')}
            />
            <TextInput
              {...settingProps('roleRequests.reviewChannelId')}
              value={form.roleRequests.reviewChannelId}
              onChange={(event) => update('roleRequests.reviewChannelId', event.currentTarget.value)}
              error={fieldError('roleRequests.reviewChannelId')}
            />
            <TextInput
              {...settingProps('roleRequests.anchorRoleId')}
              value={form.roleRequests.anchorRoleId || ''}
              onChange={(event) =>
                update('roleRequests.anchorRoleId', event.currentTarget.value || null)
              }
              error={fieldError('roleRequests.anchorRoleId')}
            />
          </SimpleGrid>
        </Section>
      )}
      {section === 'features' && (
        <FeaturesForm form={form} update={update} fieldError={fieldError} section="features" />
      )}
      {section === 'jobs' && (
        <FeaturesForm form={form} update={update} fieldError={fieldError} section="jobs" />
      )}
      {section === 'access' && (
        <GuildsAccessSection form={form} update={update} fieldError={fieldError} />
      )}
    </>
  );
}

export function FeaturesForm({ form, update, fieldError, section }) {
  const featureEntries = Object.entries(form.features).filter(([name]) =>
    section === 'jobs' ? jobFeatures.includes(name) : !jobFeatures.includes(name)
  );

  if (section === 'jobs') {
    return (
      <>
        <Section
          title="Scheduled jobs"
          description="Choose which automatic tasks Hellbot runs."
        >
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
            {featureEntries.map(([name, enabled]) => (
              <Switch
                key={name}
                {...settingProps(`features.${name}`)}
                checked={enabled}
                onChange={(event) => update(`features.${name}`, event.currentTarget.checked)}
              />
            ))}
          </SimpleGrid>
        </Section>
        <Section
          title="Job schedules"
          description="Cron schedules use the bot server's timezone. Changes reschedule the next execution."
        >
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              {...settingProps('behavior.dailyQuoteSchedule')}
              value={form.behavior.dailyQuoteSchedule}
              onChange={(event) => update('behavior.dailyQuoteSchedule', event.currentTarget.value)}
              error={fieldError('behavior.dailyQuoteSchedule')}
            />
            <TextInput
              {...settingProps('behavior.futureNewsSchedule')}
              value={form.behavior.futureNewsSchedule}
              onChange={(event) => update('behavior.futureNewsSchedule', event.currentTarget.value)}
              error={fieldError('behavior.futureNewsSchedule')}
            />
            <NumberInput
              {...settingProps('behavior.presenceRotationMinutes')}
              suffix=" min"
              value={form.behavior.presenceRotationMinutes}
              min={1}
              max={35791}
              allowDecimal={false}
              onChange={(value) => update('behavior.presenceRotationMinutes', value)}
              error={fieldError('behavior.presenceRotationMinutes')}
            />
          </SimpleGrid>
        </Section>
      </>
    );
  }

  return (
    <>
      <Section
        title="Bot features"
        description="Choose which capabilities Hellbot uses. Changes apply to new events and scheduled executions."
      >
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
          {featureEntries.map(([name, enabled]) => (
            <Switch
              key={name}
              {...settingProps(`features.${name}`)}
              checked={enabled}
              onChange={(event) => update(`features.${name}`, event.currentTarget.checked)}
            />
          ))}
        </SimpleGrid>
      </Section>
      <Section
        title="Reply behavior"
        description="Adjust how often Hellbot joins conversations without a mention."
      >
        <NumberInput
          {...settingProps('behavior.randomReplyProbability')}
          value={form.behavior.randomReplyProbability}
          min={0}
          max={1}
          step={0.01}
          decimalScale={4}
          onChange={(value) => update('behavior.randomReplyProbability', value)}
          error={fieldError('behavior.randomReplyProbability')}
        />
      </Section>
    </>
  );
}
