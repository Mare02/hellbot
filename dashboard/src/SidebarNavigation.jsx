import {
  AppShell,
  ActionIcon,
  Avatar,
  Divider,
  Group,
  NavLink,
  ScrollArea,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { useState } from 'react';
import {
  IconAdjustments,
  IconBrain,
  IconKey,
  IconHistory,
  IconGitCommit,
  IconRocket,
  IconLayoutDashboard,
  IconRefresh,
  IconSettings,
  IconTerminal2,
  IconX,
} from '@tabler/icons-react';
import dashboardPages from '../../src/data/dashboardPages.json';
import AppSettingsModal from './AppSettingsModal.jsx';

export const pages = {
  overview: { ...dashboardPages.overview, icon: IconLayoutDashboard },
  ai: { ...dashboardPages.ai, icon: IconBrain },
  settings: { ...dashboardPages.settings, icon: IconAdjustments },
  logs: { ...dashboardPages.logs, icon: IconTerminal2 },
  keys: { ...dashboardPages.keys, icon: IconKey, shared: true },
  activity: { ...dashboardPages.activity, icon: IconHistory, shared: true },
  code: { ...dashboardPages.code, icon: IconGitCommit, shared: true },
  deploys: { ...dashboardPages.deploys, icon: IconRocket, shared: true },
};

export default function SidebarNavigation({
  profile,
  bot,
  page,
  pending,
  onClose,
  navigate,
  onSyncProfile,
  profileSyncing,
}) {
  const [settingsOpened, setSettingsOpened] = useState(false);

  return (
    <AppShell.Navbar p="md" className="hellbot-sidebar">
      <AppShell.Section>
        <Group justify="flex-end" hiddenFrom="sm" mb="xs">
          <ActionIcon
            variant="subtle"
            aria-label="Close navigation"
            onClick={onClose}
          >
            <IconX size={19} />
          </ActionIcon>
        </Group>
        <Group gap="xs" mb="xl" px="xs" wrap="nowrap">
          <Avatar
            src={bot?.profileImageUrl || bot?.profile_image_url}
            radius="md"
            size={40}
          >
            H
          </Avatar>
          <Stack gap={0}>
            <Text fw={600} size="md">
              {bot?.name || 'Hellbot'}
            </Text>
            <Text size="xs" c="dimmed">
              {profile === 'prod' ? 'Production' : profile === 'dev' ? 'Development' : 'Connecting…'}
            </Text>
          </Stack>
          <Tooltip label="Sync bot info">
            <ActionIcon
              variant="subtle"
              aria-label="Sync bot info"
              loading={profileSyncing}
              disabled={!bot || profileSyncing}
              onClick={onSyncProfile}
            >
              <IconRefresh size={17} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </AppShell.Section>
      <AppShell.Section grow component={ScrollArea}>
        <Text tt="uppercase" size="xs" fw={600} c="dimmed" px="sm" mb="xs">
          Bot
        </Text>
        {Object.entries(pages)
          .filter(([, item]) => !item.shared)
          .map(([key, item]) => (
            <NavLink
              key={key}
              label={item.title}
              leftSection={<item.icon size={19} stroke={1.7} />}
              active={page === key}
              disabled={pending}
              onClick={() => navigate(key)}
              mb={4}
              bdrs="sm"
            />
          ))}
        <Divider my="lg" />
        <Text tt="uppercase" size="xs" fw={600} c="dimmed" px="sm" mb="xs">
          Workspace
        </Text>
        {Object.entries(pages)
          .filter(([, item]) => item.shared)
          .map(([key, item]) => (
            <NavLink
              key={key}
              label={item.title}
              leftSection={<item.icon size={19} stroke={1.7} />}
              active={page === key}
              disabled={pending}
              onClick={() => navigate(key)}
              mb={4}
              bdrs="sm"
            />
          ))}
        <Divider my="lg" />
        <Text tt="uppercase" size="xs" fw={600} c="dimmed" px="sm" mb="xs">
          App
        </Text>
        <NavLink
          label="Settings"
          leftSection={<IconSettings size={19} stroke={1.7} />}
          onClick={() => setSettingsOpened(true)}
          mb={4}
          bdrs="sm"
        />
      </AppShell.Section>
      <AppSettingsModal opened={settingsOpened} onClose={() => setSettingsOpened(false)} />
    </AppShell.Navbar>
  );
}
