import { lazy, useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  AppShell,
  Burger,
  Button,
  CloseButton,
  Container,
  Group,
  Stack,
  Text,
  Title,
  useAppShellResize,
} from '@mantine/core';
import { useLocalStorage } from '@mantine/hooks';
import { api } from './api';
import dashboardPages from '../../src/data/dashboardPages.json';
import AppSettingsModal from './AppSettingsModal';
import ChatBubble from './ChatBubble';
import LazyContent from './LazyContent';
import { findPage } from './settingLinks';
import { useResource } from './useResource';
import SidebarNavigation, { pages } from './SidebarNavigation';

const Overview = lazy(() => import('./pages/Overview'));
const ConfigPage = lazy(() => import('./ConfigPages'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const LogsPage = lazy(() => import('./pages/LogsPage'));
const SecretsPage = lazy(() => import('./pages/SecretsPage'));
const CodeUpdatesPage = lazy(() => import('./pages/CodeUpdatesPage'));
const DeploysPage = lazy(() => import('./pages/DeploysPage'));
const ChatSidebar = lazy(() => import('./ChatSidebar'));

const CHAT_WIDTH = { default: 360, min: 320, max: 640 };
// From this width the chat sits beside the page. Below it, the chat covers the page.
const WIDE_SCREEN = '(min-width: 75em)';

export default function Dashboard() {
  const profiles = useResource('/profiles');
  const profile = profiles.data?.profile;
  const location = useLocation();
  const { slug } = useParams();
  const routerNavigate = useNavigate();
  const page = Object.keys(pages).find((key) => pages[key].slug === slug) || 'overview';
  const [mobileOpened, setMobileOpened] = useState(false);
  const [appSettingsOpened, setAppSettingsOpened] = useState(false);
  const [isOpenByDefault] = useState(() => window.matchMedia(WIDE_SCREEN).matches);
  const [chatOpened, setChatOpened] = useState(isOpenByDefault);
  const [chatRequested, setChatRequested] = useState(isOpenByDefault);
  const [chatClicked, setChatClicked] = useState(false);
  const chatButton = useRef(null);
  const [chatWidth, setChatWidth] = useLocalStorage({
    key: 'hellbot-dashboard-chat-width',
    defaultValue: CHAT_WIDTH.default,
    getInitialValueInEffect: false,
  });
  const resize = useAppShellResize({
    aside: { min: CHAT_WIDTH.min, max: CHAT_WIDTH.max, label: 'Resize chat' },
    initialSizes: { aside: chatWidth },
    onResizeEnd: ({ aside }) => setChatWidth(aside),
  });
  const resizedWidth = resize.aside.size;
  useEffect(() => {
    // A double click on the edge resets the width without reporting it.
    if (resizedWidth === undefined) setChatWidth(CHAT_WIDTH.default);
  }, [resizedWidth, setChatWidth]);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [profileSyncing, setProfileSyncing] = useState(false);
  const [profileSyncError, setProfileSyncError] = useState(null);
  const markDirty = useCallback((value) => setDirty(value), []);
  const markBusy = useCallback((value) => setPending(value), []);
  useEffect(() => {
    if (slug === 'servers') {
      routerNavigate('/bot-settings?tab=access', { replace: true });
      return;
    }
    if (slug === 'ai-settings') {
      routerNavigate(`/ai${location.search}`, { replace: true });
      return;
    }
    if (slug === 'features') {
      routerNavigate('/bot-settings?tab=features', { replace: true });
      return;
    }
    if (slug === dashboardPages.appSettings.slug) setAppSettingsOpened(true);
    if (!Object.values(pages).some((item) => item.slug === slug)) {
      routerNavigate('/overview', { replace: true });
    }
  }, [location.search, routerNavigate, slug]);
  useEffect(() => {
    if (!dirty && !pending) return undefined;
    const handler = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, pending]);
  function leave() {
    if (pending) return false;
    if (dirty && !window.confirm('Discard unsaved changes?')) return false;
    setDirty(false);
    return true;
  }
  function navigate(next) {
    if (next === page) {
      setMobileOpened(false);
      return;
    }
    if (!leave()) return;
    routerNavigate(`/${pages[next].slug}`);
    setMobileOpened(false);
  }
  function openChat() {
    setChatClicked(true);
    setChatRequested(true);
    setChatOpened(true);
  }
  function closeChat() {
    // The bubble has to be back on screen before it can take focus.
    flushSync(() => setChatOpened(false));
    chatButton.current?.focus({ preventScroll: true });
  }
  function openChatLink(path) {
    const target = findPage(path);
    // App settings open over the current page.
    if (target === 'appSettings') {
      setAppSettingsOpened(true);
      return;
    }
    if (target !== page && !leave()) return;
    routerNavigate(path);
    if (!window.matchMedia(WIDE_SCREEN).matches) closeChat();
  }
  const current = pages[page];
  const selected = profiles.data?.profiles.find((item) => item.env === profile);
  async function syncProfile() {
    setProfileSyncing(true);
    setProfileSyncError(null);
    try {
      await api('/profiles/sync', { method: 'POST', body: {} });
      profiles.refresh();
    } catch (error) {
      setProfileSyncError(error.message);
    } finally {
      setProfileSyncing(false);
    }
  }
  return (
    <AppShell
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !mobileOpened } }}
      resize={resize}
      aside={{
        width: CHAT_WIDTH.default,
        breakpoint: 'lg',
        collapsed: { mobile: !chatOpened, desktop: !chatOpened },
      }}
      padding={{ base: 'md', sm: 'xl' }}
    >
      <SidebarNavigation
        profile={profile}
        bot={selected}
        page={page}
        pending={pending}
        onClose={() => setMobileOpened(false)}
        navigate={navigate}
        onSyncProfile={syncProfile}
        profileSyncing={profileSyncing}
        onOpenAppSettings={() => setAppSettingsOpened(true)}
      />
      <AppSettingsModal opened={appSettingsOpened} onClose={() => setAppSettingsOpened(false)} />
      <AppShell.Main className={chatOpened ? undefined : 'chat-bubble-clearance'}>
        <Container size={1200} px={0}>
          <Stack gap="xl">
            <Group hiddenFrom="sm" className="hellbot-mobile-header">
              <Burger
                opened={mobileOpened}
                onClick={() => setMobileOpened((value) => !value)}
                size="sm"
                aria-label="Toggle navigation"
              />
            </Group>
            <Stack gap={4}>
              <Title order={1} size="h2">
                {current.title}
              </Title>
              <Text size="sm" c="dimmed">
                {current.description}
              </Text>
            </Stack>
            {profileSyncError && (
              <Alert
                color="red"
                title="Could not sync bot profile"
                withCloseButton
                onClose={() => setProfileSyncError(null)}
              >
                {profileSyncError}
              </Alert>
            )}
            {profiles.error && (
              <Alert color="red" title="Dashboard data unavailable">
                <Group justify="space-between">
                  <Text size="sm">{profiles.error}</Text>
                  <Button size="xs" variant="light" color="red" onClick={profiles.refresh}>
                    Retry
                  </Button>
                </Group>
              </Alert>
            )}
            {profile && (
              <LazyContent resetKey={`${profile}-${page}`}>
                {page === 'overview' && (
                  <Overview
                    key={profile}
                    profile={profile}
                    bot={selected}
                    refreshProfile={profiles.refresh}
                    onOpenActivity={(id) =>
                      routerNavigate(`/${pages.activity.slug}`, {
                        state: id ? { focusActivityId: id } : null,
                      })
                    }
                    onOpenLogs={(item) =>
                      routerNavigate(`/${pages.logs.slug}`, {
                        state: item ? { focusLogItem: item } : null,
                      })
                    }
                    onOpenAiSettings={() => routerNavigate(`/${pages.ai.slug}`)}
                    onOpenApiKeys={() => routerNavigate(`/${pages.keys.slug}`)}
                  />
                )}
                {['ai', 'settings'].includes(page) && (
                  <ConfigPage
                    key={`${profile}-${page}`}
                    profile={profile}
                    page={page}
                    onDirty={markDirty}
                    onBusy={markBusy}
                  />
                )}
                {page === 'keys' && (
                  <SecretsPage
                    key={`keys-${profile}`}
                    profile={profile}
                    onDirty={markDirty}
                    onBusy={markBusy}
                  />
                )}
                {page === 'activity' && (
                  <HistoryPage profile={profile} focusId={location.state?.focusActivityId} />
                )}
                {page === 'code' && <CodeUpdatesPage />}
                {page === 'deploys' && <DeploysPage />}
                {page === 'logs' && (
                  <LogsPage key={profile} profile={profile} focusItem={location.state?.focusLogItem} />
                )}
              </LazyContent>
            )}
          </Stack>
        </Container>
      </AppShell.Main>
      <AppShell.Aside className="hellbot-sidebar" inert={!chatOpened}>
        {chatRequested && (
          <LazyContent
            errorHeader={
              <Group justify="flex-end" p="sm">
                <CloseButton aria-label="Close chat" onClick={closeChat} />
              </Group>
            }
          >
            <ChatSidebar
              bot={selected}
              opened={chatOpened}
              autoFocus={chatClicked}
              onClose={closeChat}
              onOpenLink={openChatLink}
            />
          </LazyContent>
        )}
      </AppShell.Aside>
      {!chatOpened && <ChatBubble ref={chatButton} bot={selected} onClick={openChat} />}
    </AppShell>
  );
}
