import { lazy, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Fieldset,
  Group,
  Paper,
  Scroller,
  Stack,
  Tabs,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useSearchParams } from 'react-router-dom';

import { IconCheck, IconDeviceFloppy, IconRotate } from '@tabler/icons-react';
import { api, changedFields } from './api';
import { ResourceState } from './components';
import { useResource } from './useResource';
import { AiSettingsForm, BotSettingsForm } from './ConfigForms';
import LazyContent from './LazyContent';
import { useSettingLink } from './settingLinks';
import './ConfigPages.css';

const botSettingsSections = [
  { id: 'appearance', label: 'Appearance' },
  { id: 'character', label: 'Character' },
  { id: 'discord', label: 'Discord setup' },
  { id: 'workflows', label: 'Workflows' },
  { id: 'features', label: 'Features' },
  { id: 'jobs', label: 'Scheduled jobs' },
  { id: 'access', label: 'Guilds access' },
];

function sectionHasChanges(section, changes) {
  if (section === 'appearance') return 'commandsPrefix' in changes || 'embedColor' in changes;
  if (section === 'character') {
    const behaviorChanges = changes.behavior || {};
    return 'characterPrompt' in behaviorChanges;
  }
  if (section === 'discord') {
    return ['homeServerId', 'testingServerId', 'logChannelId', 'verifyChannelId', 'generalChannelId',
      'hellbotUpdatesChannelId', 'masterCreationsChannelId', 'uniqueCreationsChannelId',
      'masterPhotosChannelId', 'verificationLogsChannelId', 'minecraftCategoryId',
      'staffMemberRoleId', 'verifiedRoleId'].some((key) => key in changes);
  }
  if (section === 'workflows') {
    return 'roleRequests' in changes;
  }
  if (section === 'features') {
    const featureChanges = changes.features || {};
    return ['mentionReplies', 'ownerDirectMessages', 'randomReplies', 'roleRequests', 'verification', 'ticketReplies']
      .some((key) => key in featureChanges)
      || 'randomReplyProbability' in (changes.behavior || {});
  }
  if (section === 'jobs') {
    const featureChanges = changes.features || {};
    const behaviorChanges = changes.behavior || {};
    return ['dailyQuotes', 'futureNews', 'presenceRotation'].some((key) => key in featureChanges)
      || ['dailyQuoteSchedule', 'futureNewsSchedule', 'presenceRotationMinutes']
        .some((key) => key in behaviorChanges);
  }
  return 'disabledGuildIds' in changes || 'guildToolUserIds' in changes;
}

const aiSections = [
  { id: 'settings', label: 'Settings' },
  { id: 'usage', label: 'Usage', component: lazy(() => import('./AiUsageSection')) },
  { id: 'logs', label: 'API logs', component: lazy(() => import('./pages/ApiLogsPage')) },
  { id: 'tasks', label: 'Agent tasks', component: lazy(() => import('./pages/AgentTasksPage')) },
];

export default function ConfigPage({ profile, page, onDirty, onBusy }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const sections = page === 'ai' ? aiSections : botSettingsSections;
  const activeTab = sections.some(({ id }) => id === requestedTab) ? requestedTab : sections[0].id;
  const resource = useResource(`/profiles/${profile}/config`);
  const catalog = useResource('/catalog');
  const [original, setOriginal] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [issues, setIssues] = useState([]);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (resource.data) {
      setOriginal(resource.data.config);
      setForm(structuredClone(resource.data.config));
    }
  }, [resource.data]);
  const focus = useSettingLink(Boolean(form) && !resource.loading);
  const changes = original && form ? changedFields(original, form) : {};
  const dirty = Object.keys(changes).length > 0;
  const changedSectionCount = page === 'settings'
    ? botSettingsSections.filter(({ id }) => sectionHasChanges(id, changes)).length
    : Object.keys(changes).length;
  useEffect(() => {
    onDirty(Boolean(dirty));
  }, [dirty, onDirty]);
  useEffect(() => {
    onBusy(busy);
  }, [busy, onBusy]);
  const update = (path, value) => {
    setForm((current) => {
      const next = structuredClone(current);
      const parts = path.split('.');
      const last = parts.pop();
      parts.reduce((object, key) => object[key], next)[last] = value;
      return next;
    });
    setIssues([]);
  };
  const fieldError = (path) => {
    const issue = issues.find(
      (item) => (Array.isArray(item.path) ? item.path.join('.') : item.path) === path,
    );
    if (!issue) return undefined;
    return (
      {
        invalid_type: 'Enter a value in the expected format.',
        invalid_format: 'Check the format of this value.',
        invalid_value: 'Choose one of the available options.',
        too_small: 'This value is too small or too short.',
        too_big: 'This value is too large or too long.',
        custom: 'Check this value.',
      }[issue.message] || issue.message
    );
  };
  async function save() {
    setBusy(true);
    setError(null);
    setIssues([]);
    try {
      const result = await api(`/profiles/${profile}/config`, {
        method: 'PATCH',
        body: changedFields(original, form),
      });
      if (!active.current) return;
      setOriginal(result.config);
      setForm(structuredClone(result.config));
      notifications.show({
        message: 'Saved',
        color: 'green',
        icon: <IconCheck size={18} />,
        autoClose: 3000,
        position: 'top-right',
      });
    } catch (failure) {
      if (active.current) {
        setError(failure.message);
        setIssues(Array.isArray(failure.issues) ? failure.issues : []);
      }
    } finally {
      if (active.current) setBusy(false);
    }
  }
  if (resource.loading || resource.error || !form)
    return <ResourceState {...resource} onRetry={resource.refresh} />;

  const settings = (
    <Fieldset disabled={busy} variant="unstyled">
      <Stack gap="lg" w="100%">
        {page === 'ai' && (
          <AiSettingsForm
            form={form}
            update={update}
            fieldError={fieldError}
            catalog={catalog}
            focus={focus}
          />
        )}
        {page === 'settings' && (
          <BotSettingsForm
            form={form}
            update={update}
            fieldError={fieldError}
            section={activeTab}
          />
        )}
      </Stack>
    </Fieldset>
  );

  const footerSpace = dirty ? (error ? 240 : 120) : 0;
  const saveFooter = dirty && (
    <div className="config-save-footer">
      <Paper className="config-save-footer-inner" p="md" withBorder shadow="md">
        {error && (
          <Alert color="red" mb="md" title="Could not save settings">
            {error}
          </Alert>
        )}
        <Group justify="space-between" wrap="wrap" gap="md">
          <Stack gap={2}>
            <Text fw={600} size="sm">
              Unsaved changes
            </Text>
            <Text c="dimmed" size="xs">
              {profile === 'prod' ? 'Production' : 'Development'} ·{' '}
              {changedSectionCount} section(s) changed
            </Text>
          </Stack>
          <Group gap="xs">
            <Button
              variant="default"
              leftSection={<IconRotate size={16} />}
              disabled={busy}
              onClick={() => {
                setForm(structuredClone(original));
                setError(null);
                setIssues([]);
              }}
            >
              Discard
            </Button>
            <Button
              loading={busy}
              leftSection={<IconDeviceFloppy size={16} />}
              onClick={save}
            >
              Save changes
            </Button>
          </Group>
        </Group>
      </Paper>
    </div>
  );

  if (page === 'settings') {
    return (
      <>
        <Tabs
          pb={footerSpace}
          value={activeTab}
          onChange={(value) => {
            if (!value || value === activeTab) return;
            setSearchParams((current) => {
              const next = new URLSearchParams(current);
              next.set('tab', value);
              return next;
            });
          }}
        >
          <Tabs.List aria-label="Bot settings navigation" mb="lg">
            <Scroller w="100%">
              {botSettingsSections.map((section) => (
                <Tabs.Tab key={section.id} value={section.id}>
                  <Group gap="xs" wrap="nowrap">
                    <span>{section.label}</span>
                    {sectionHasChanges(section.id, changes) && (
                      <Badge size="xs" variant="light" color="yellow">Unsaved</Badge>
                    )}
                  </Group>
                </Tabs.Tab>
              ))}
            </Scroller>
          </Tabs.List>
          {botSettingsSections.map((section) => (
            <Tabs.Panel key={section.id} value={section.id}>
              {activeTab === section.id && settings}
            </Tabs.Panel>
          ))}
        </Tabs>
        {saveFooter}
      </>
    );
  }

  return (
    <Tabs
      pb={footerSpace}
      value={activeTab}
      onChange={(value) => {
        if (!value || value === activeTab) return;
        setSearchParams((current) => {
          const next = new URLSearchParams(current);
          next.set('tab', value);
          return next;
        });
      }}
    >
      <Tabs.List aria-label="AI navigation" mb="lg">
        <Scroller w="100%">
          {aiSections.map((section) => (
            <Tabs.Tab key={section.id} value={section.id}>{section.label}</Tabs.Tab>
          ))}
        </Scroller>
      </Tabs.List>
      {aiSections.map(({ id, component: Section }) => (
        <Tabs.Panel key={id} value={id}>
          {activeTab === id && (Section ? (
            <LazyContent resetKey={profile}>
              <Section key={profile} profile={profile} />
            </LazyContent>
          ) : settings)}
        </Tabs.Panel>
      ))}
      {saveFooter}
    </Tabs>
  );
}
