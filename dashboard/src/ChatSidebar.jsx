import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Anchor,
  AppShell,
  Button,
  CloseButton,
  FileButton,
  Group,
  Loader,
  ScrollArea,
  Stack,
  Text,
  Textarea,
  Title,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import {
  IconArrowUp,
  IconBan,
  IconCheck,
  IconChevronDown,
  IconCircle,
  IconPhotoPlus,
  IconPlayerSkipForward,
  IconPlayerStopFilled,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { api, dateLabel } from './api';
import BotAvatar from './BotAvatar';
import { MAX_IMAGES, useImageAttachments } from './chatImages';
import { ResourceState } from './components';
import { TextWithLinks } from './settingLinks';
import { useLiveChat } from './useLiveChat';
import { useResource } from './useResource';
import './ChatSidebar.css';

const MAX_MESSAGE_LENGTH = 8000;
const BOTTOM_DISTANCE = 60;
const TASKS_LINK = '/ai?tab=tasks';
const ACTIVE_STATUSES = ['queued', 'running'];
const STEP_ICONS = {
  pending: <IconCircle size={16} color="var(--mantine-color-dimmed)" aria-label="Pending" />,
  in_progress: <Loader size={14} aria-label="In progress" />,
  done: <IconCheck size={16} color="var(--mantine-color-green-6)" aria-label="Done" />,
  skipped: <IconPlayerSkipForward size={16} color="var(--mantine-color-dimmed)" aria-label="Skipped" />,
  blocked: <IconBan size={16} color="var(--mantine-color-red-6)" aria-label="Blocked" />,
};

const isTouch = () => window.matchMedia('(pointer: coarse)').matches;
const isActive = (message) => ACTIVE_STATUSES.includes(message?.status);

function Progress({ progress, onOpenTasks }) {
  const { steps, tools } = progress;
  const failed = tools.filter(({ outcome }) => outcome === 'error').length;
  return (
    <Stack gap="xs">
      {steps.length > 0 && (
        <Stack gap={4}>
          {steps.map((step, index) => (
            <Group key={index} gap="xs" wrap="nowrap" align="start">
              <Group w={16} h={20} justify="center" flex="none">{STEP_ICONS[step.status]}</Group>
              <Stack gap={0} miw={0}>
                <Text size="sm">{step.title}</Text>
                {step.note && <Text size="xs" c="dimmed">{step.note}</Text>}
              </Stack>
            </Group>
          ))}
        </Stack>
      )}
      {tools.length > 0 && (
        <Text component="details" size="xs" c="dimmed" className="chat-tools">
          <summary>
            {tools.length} {tools.length === 1 ? 'tool' : 'tools'} finished{failed > 0 && ` (${failed} failed)`}
          </summary>
          {tools.map(({ name, outcome }, index) => (
            <Text key={index} size="xs" ff="monospace" pl="sm">
              {name}{outcome === 'error' && ' (failed)'}
            </Text>
          ))}
          {steps.length > 0 && (
            <Anchor component="button" type="button" size="xs" pl="sm" onClick={onOpenTasks}>
              Open Agent tasks
            </Anchor>
          )}
        </Text>
      )}
    </Stack>
  );
}

function Reply({ bot, message, isStopping, onOpenLink }) {
  const { status, content, error, progress } = message;
  return (
    <Group gap="xs" wrap="nowrap" align="start">
      <BotAvatar bot={bot} size={32} />
      {/* Matches the first line of text to the middle of the picture. */}
      <Stack gap="xs" flex={1} miw={0} pt={6}>
        {progress && <Progress progress={progress} onOpenTasks={() => onOpenLink(TASKS_LINK)} />}
        {isActive(message) && (
          <Group gap="xs">
            <Loader size={14} type="dots" />
            <Text size="sm" c="dimmed">
              {isStopping ? 'Stopping…' : progress ? 'Working…' : 'Thinking…'}
            </Text>
          </Group>
        )}
        {content && (
          <Text size="sm" component="div" className="chat-text">
            <TextWithLinks onOpen={onOpenLink}>{content}</TextWithLinks>
          </Text>
        )}
        {status === 'failed' && !content && <Text size="sm" c="red">{error}</Text>}
        {status === 'interrupted' && (
          <Text size="sm" c="orange">Hellbot restarted before it finished. Part of the work may be done.</Text>
        )}
      </Stack>
    </Group>
  );
}

function ChatList({ onOpen, onDeleted }) {
  const { data, loading, error, refresh } = useResource('/chats');
  const [deleteError, setDeleteError] = useState(null);

  async function remove(id) {
    setDeleteError(null);
    try {
      await api(`/chats/${id}`, { method: 'DELETE' });
      onDeleted(id);
      refresh();
    } catch (failure) {
      setDeleteError(failure.message);
    }
  }

  return (
    <Stack gap="xs">
      <ResourceState loading={loading} error={error} errorTitle="Could not load chats" onRetry={refresh} />
      {deleteError && <Alert color="red">{deleteError}</Alert>}
      {data?.chats.length === 0 && <Text size="sm" c="dimmed">No chats yet.</Text>}
      {data?.chats.map((chat) => (
        <Group key={chat.id} wrap="nowrap" gap="xs">
          <UnstyledButton flex={1} miw={0} py={4} onClick={() => onOpen(chat.id)}>
            <Text size="sm" truncate>{chat.title}</Text>
            <Text size="xs" c="dimmed">{dateLabel(chat.updatedAt)}</Text>
          </UnstyledButton>
          <ActionIcon
            variant="subtle"
            color="gray"
            aria-label={`Delete chat: ${chat.title}`}
            onClick={() => remove(chat.id)}
          >
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      ))}
    </Stack>
  );
}

function Request({ message }) {
  const { chatId, content, images } = message;
  return (
    <Stack gap={4} align="flex-end">
      {images.length > 0 && (
        <Group gap={4} justify="flex-end">
          {images.map((id) => {
            const url = `/api/chats/${chatId}/images/${id}`;
            return (
              <a key={id} href={url} target="_blank" rel="noreferrer">
                <img src={url} alt="Attached image" className="chat-image" />
              </a>
            );
          })}
        </Group>
      )}
      {content && <Text size="sm" className="chat-text chat-request">{content}</Text>}
    </Stack>
  );
}

function Composer({ inputRef, chatId, attachments, activeMessage, isStopping, onStopping, onSend, onSent }) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const resetFiles = useRef(null);

  const { images, isPreparing } = attachments;
  // Sending early would leave out an image that is still being prepared.
  const canSend = !isPreparing && (Boolean(draft.trim()) || images.length > 0);

  useEffect(() => setError(null), [chatId]);

  async function send() {
    const content = draft.trim();
    if (!canSend || sending || activeMessage) return;
    setSending(true);
    onSend();
    setError(null);
    try {
      const result = await api(chatId ? `/chats/${chatId}/messages` : '/chats', {
        method: 'POST',
        body: { content, images: images.map(({ type, data }) => ({ type, data })) },
      });
      setDraft((current) => (current === draft ? '' : current));
      attachments.remove(images.map(({ key }) => key));
      onSent(chatId, result.chatId);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSending(false);
    }
  }

  async function stop() {
    onStopping(activeMessage.id);
    setError(null);
    try {
      await api(`/chats/${chatId}/messages/${activeMessage.id}/stop`, { method: 'POST' });
    } catch (failure) {
      onStopping(null);
      setError(failure.message);
    }
  }

  function handleKeyDown(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || isTouch()) return;
    event.preventDefault();
    send();
  }

  function handlePaste(event) {
    const { files } = event.clipboardData;
    if (![...files].some((file) => file.type.startsWith('image/'))) return;
    // Office apps copy text together with a picture of it, and the text must still be pasted.
    if (!event.clipboardData.types.includes('text/plain')) event.preventDefault();
    attachments.add(files);
  }

  return (
    <Stack gap="xs">
      {(error || attachments.error) && <Alert color="red" p="xs">{error || attachments.error}</Alert>}
      <div className="chat-composer">
        {images.length > 0 && (
          <Group gap="xs" px="sm" pt="sm">
            {images.map(({ key, url }) => (
              <div key={key} className="chat-attachment">
                <img src={url} alt="Image to send" className="chat-thumbnail" />
                <CloseButton
                  size="xs"
                  radius="xl"
                  className="chat-attachment-remove"
                  aria-label="Remove image"
                  onClick={() => attachments.remove([key])}
                />
              </div>
            ))}
          </Group>
        )}
        <Textarea
          ref={inputRef}
          variant="unstyled"
          aria-label="Message Hellbot"
          placeholder="Message Hellbot"
          autosize
          minRows={2}
          maxRows={8}
          maxLength={MAX_MESSAGE_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          classNames={{ input: 'chat-input' }}
        />
        <Group justify="space-between" wrap="nowrap" px="xs" pb="xs">
          <FileButton
            multiple
            accept="image/png,image/jpeg,image/gif,image/webp"
            onChange={(files) => {
              attachments.add(files);
              resetFiles.current?.();
            }}
            resetRef={resetFiles}
          >
            {(props) => (
              <Button
                {...props}
                variant="default"
                size="xs"
                radius="xl"
                leftSection={<IconPhotoPlus size={16} />}
                disabled={images.length >= MAX_IMAGES}
              >
                Add image
              </Button>
            )}
          </FileButton>
          {activeMessage ? (
            <ActionIcon variant="default" size={32} radius="xl" aria-label="Stop" loading={isStopping} onClick={stop}>
              <IconPlayerStopFilled size={14} />
            </ActionIcon>
          ) : (
            <ActionIcon
              variant="filled"
              size={32}
              radius="xl"
              className="chat-send"
              aria-label="Send"
              loading={sending || isPreparing}
              disabled={!canSend}
              onClick={send}
            >
              <IconArrowUp size={18} />
            </ActionIcon>
          )}
        </Group>
      </div>
    </Stack>
  );
}

export default function ChatSidebar({ bot, opened, autoFocus, onClose, onOpenLink }) {
  const [chatId, setChatId] = useState(null);
  const [isListOpened, setIsListOpened] = useState(false);
  const [wasOpened, setWasOpened] = useState(opened);
  const [stoppingId, setStoppingId] = useState(null);
  const viewport = useRef(null);
  const input = useRef(null);
  const closeButton = useRef(null);
  const isAtBottom = useRef(true);
  const handleDeleted = useCallback((id) => {
    setChatId((current) => (current === id ? null : current));
  }, []);
  const { chat, connected } = useLiveChat(chatId, opened, handleDeleted);
  const messages = chat?.messages || [];
  const lastMessage = messages.at(-1);
  const activeMessage = isActive(lastMessage) ? lastMessage : null;
  const isStopping = Boolean(activeMessage) && stoppingId === activeMessage.id;
  const attachments = useImageAttachments();
  // A new chat starts with the composer in the middle.
  const isStart = !chatId && !isListOpened;

  // Every opening starts a new chat. Changed while rendering, so the previous chat is never shown first.
  if (opened !== wasOpened) {
    setWasOpened(opened);
    if (opened) {
      setChatId(null);
      setIsListOpened(false);
    }
  }

  useEffect(() => {
    if (isAtBottom.current && !isListOpened) {
      viewport.current?.scrollTo({ top: viewport.current.scrollHeight });
    }
  }, [chat, isListOpened]);

  useEffect(() => {
    // On touch devices focusing the field would open the keyboard.
    const target = isTouch() ? closeButton : input;
    // A chat that is open from the start leaves the focus on the page.
    if (opened && autoFocus) target.current?.focus({ preventScroll: true });
  }, [opened, autoFocus]);

  function trackScroll() {
    const { scrollHeight, scrollTop, clientHeight } = viewport.current;
    isAtBottom.current = scrollHeight - scrollTop - clientHeight < BOTTOM_DISTANCE;
  }

  function openChat(id) {
    isAtBottom.current = true;
    setChatId(id);
    setIsListOpened(false);
  }

  // The owner may have opened another chat while the message was being sent.
  function followSentMessage(sentFrom, id) {
    setChatId((current) => (current === sentFrom ? id : current));
  }

  return (
    <>
      <AppShell.Section p="sm" {...attachments.dropTarget}>
        <Group wrap="nowrap" gap="xs">
          <UnstyledButton
            flex={1}
            miw={0}
            aria-expanded={isListOpened}
            onClick={() => setIsListOpened((value) => !value)}
          >
            <Group gap={4} wrap="nowrap">
              <Text fw={600} size="sm" truncate>
                {isListOpened ? 'Chats' : chat?.title || 'New chat'}
              </Text>
              <IconChevronDown size={16} style={{ flex: 'none' }} />
            </Group>
          </UnstyledButton>
          <Tooltip label="New chat">
            <ActionIcon variant="subtle" aria-label="New chat" onClick={() => openChat(null)}>
              <IconPlus size={18} />
            </ActionIcon>
          </Tooltip>
          <ActionIcon ref={closeButton} variant="subtle" aria-label="Close chat" onClick={onClose}>
            <IconX size={18} />
          </ActionIcon>
        </Group>
      </AppShell.Section>
      <AppShell.Section
        grow={!isStart}
        display={isStart ? 'none' : undefined}
        component={ScrollArea}
        type="auto"
        px="sm"
        viewportRef={viewport}
        {...attachments.dropTarget}
        onScrollPositionChange={isListOpened ? undefined : trackScroll}
      >
        {isListOpened ? (
          <ChatList onOpen={openChat} onDeleted={handleDeleted} />
        ) : (
          <Stack gap="md" role="log" aria-label="Chat messages" className="chat-messages">
            {chatId && !chat && <ResourceState loading />}
            {messages.map((message) =>
              message.role === 'owner' ? (
                <Request key={message.id} message={message} />
              ) : (
                <Reply
                  key={message.id}
                  bot={bot}
                  message={message}
                  isStopping={message.id === stoppingId}
                  onOpenLink={onOpenLink}
                />
              )
            )}
          </Stack>
        )}
      </AppShell.Section>
      <AppShell.Section
        p="sm"
        grow={isStart}
        className={isStart ? 'chat-start' : undefined}
        display={isListOpened ? 'none' : undefined}
        {...attachments.dropTarget}
      >
        {isStart && (
          <Stack align="center" gap="sm" mb="lg">
            <BotAvatar bot={bot} size={80} />
            <Title order={2} size="h4">Hellbot</Title>
          </Stack>
        )}
        {!connected && (
          <Text size="xs" c="orange" mb="xs" role="status">Connection lost. Reconnecting…</Text>
        )}
        <Composer
          inputRef={input}
          chatId={chatId}
          attachments={attachments}
          activeMessage={activeMessage}
          isStopping={isStopping}
          onStopping={setStoppingId}
          onSend={() => {
            isAtBottom.current = true;
          }}
          onSent={followSentMessage}
        />
      </AppShell.Section>
    </>
  );
}
