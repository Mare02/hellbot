import { useState } from 'react';
import {
  Accordion,
  Badge,
  Blockquote,
  Button,
  Code,
  Drawer,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import {
  IconBellRinging,
  IconEye,
  IconHandStop,
  IconHourglass,
  IconRefresh,
  IconShieldCheck,
  IconSparkles,
  IconTool,
} from '@tabler/icons-react';
import { dateLabel } from '../api';
import { Empty, ExpandableText, ResourceState } from '../components';
import { ListFilters, ListPagination } from '../ListFilters';
import { useFilteredResource } from '../useFilteredResource';
import { useResource } from '../useResource';
import { CallDetail } from './ApiLogsPage';

const INITIAL_FILTERS = { status: '', from: '', to: '' };
const STATUSES = {
  running: { label: 'Running', color: 'blue' },
  completed: { label: 'Completed', color: 'green' },
  incomplete: { label: 'Incomplete', color: 'yellow' },
  stopped: { label: 'Stopped', color: 'gray' },
  failed: { label: 'Failed', color: 'red' },
  interrupted: { label: 'Interrupted', color: 'orange' },
};
const STEP_STATUSES = {
  pending: { label: 'Pending', color: 'gray' },
  in_progress: { label: 'In progress', color: 'blue' },
  done: { label: 'Done', color: 'green' },
  skipped: { label: 'Skipped', color: 'gray' },
  blocked: { label: 'Blocked', color: 'red' },
};
const APPROVALS = {
  approve: 'approved',
  approve_all: 'approved for the whole task',
  decline: 'declined',
  timeout: 'not answered',
  stopped: 'task stopped',
};
const EVENT_ICONS = {
  ai: IconSparkles,
  tool: IconTool,
  approval: IconShieldCheck,
  reminder: IconBellRinging,
  wait: IconHourglass,
  stop: IconHandStop,
};

const number = (value) => new Intl.NumberFormat().format(value ?? 0);

function duration(milliseconds) {
  if (milliseconds == null) return '—';
  if (milliseconds < 1000) return `${milliseconds} ms`;
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 60) return `${(milliseconds / 1000).toFixed(1)} s`;
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

function requestText(request) {
  return request.replace(/^text:\s*/, '').replace(/<@!?\d+>\s*/g, '').trim() || request;
}

function stepSummary(steps) {
  if (!steps.length) return 'No plan';
  return `${steps.filter((step) => step.status === 'done').length} of ${steps.length} done`;
}

function StatusBadge({ status, options = STATUSES }) {
  const { label, color } = options[status] || { label: status, color: 'gray' };
  return (
    <Badge color={color} variant="light" size="sm" miw="max-content">
      {label}
    </Badge>
  );
}

function eventTitle(event) {
  if (event.type === 'ai') return event.model || 'AI call';
  if (event.type === 'tool') return event.name || 'Unknown tool';
  if (event.type === 'approval') {
    return `Approval for ${event.name}: ${APPROVALS[event.outcome] || event.outcome}`;
  }
  if (event.type === 'reminder') {
    return event.outcome === 'open_steps'
      ? 'Told to continue: the plan had open steps'
      : 'Told to continue: the response was empty';
  }
  if (event.type === 'wait') return `Waited after provider error ${event.outcome}`;
  return 'Stop pressed';
}

function EventDetail({ profile, event }) {
  if (event.type === 'ai') return <CallDetail profile={profile} id={event.id} />;
  const entries = Object.entries(event.detail || {}).filter(([, value]) => value !== null);
  if (!entries.length) return <Text size="sm" c="dimmed">No additional details.</Text>;
  return (
    <Stack gap="xs">
      {entries.map(([name, value]) => (
        <Stack gap={4} key={name}>
          <Text size="xs" c="dimmed">
            {{ arguments: 'Arguments', result: 'Result', heldAnswer: 'Answer it tried to send', reason: 'Reason' }[name] || name}
          </Text>
          <Code block className="ai-usage-payload">{formatPayload(value)}</Code>
        </Stack>
      ))}
    </Stack>
  );
}

function formatPayload(value) {
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

function Timeline({ profile, task }) {
  const [opened, setOpened] = useState([]);
  const events = [
    ...task.events.map((event) => ({ ...event, key: `event-${event.id}` })),
    ...task.calls.map((call) => ({
      ...call,
      type: 'ai',
      key: `call-${call.id}`,
      occurredAt: call.startedAt,
    })),
  ].sort((left, right) => left.occurredAt.localeCompare(right.occurredAt));
  const startedAt = Date.parse(task.startedAt);
  return (
    <Accordion multiple value={opened} onChange={setOpened}>
      {events.map((event) => {
        const Icon = EVENT_ICONS[event.type];
        return (
          <Accordion.Item value={event.key} key={event.key}>
            <Accordion.Control icon={<Icon size={16} stroke={1.7} />}>
              <Group justify="space-between" wrap="nowrap" pr="sm">
                <Stack gap={0} miw={0}>
                  <Text size="sm" ff={event.type === 'tool' ? 'monospace' : undefined} truncate>
                    {eventTitle(event)}
                  </Text>
                  <Text size="xs" c="dimmed" className="ai-usage-number">
                    +{duration(Math.max(0, Date.parse(event.occurredAt) - startedAt))}
                    {event.durationMs != null && ` · took ${duration(event.durationMs)}`}
                    {event.totalTokens != null && ` · ${number(event.totalTokens)} tokens`}
                  </Text>
                </Stack>
                {event.outcome === 'error' && (
                  <Badge color="red" variant="light" size="sm" flex="none">
                    Error
                  </Badge>
                )}
              </Group>
            </Accordion.Control>
            <Accordion.Panel>
              {opened.includes(event.key) && <EventDetail profile={profile} event={event} />}
            </Accordion.Panel>
          </Accordion.Item>
        );
      })}
    </Accordion>
  );
}

function TaskDetail({ profile, id }) {
  const resource = useResource(`/profiles/${profile}/agent-tasks/${id}`);
  const task = resource.data;
  return (
    <Stack gap="lg">
      <ResourceState {...resource} onRetry={resource.refresh} />
      {task && (
        <>
          <Stack gap="xs">
            <Group justify="space-between">
              <StatusBadge status={task.status} />
              <Button
                size="xs"
                variant="default"
                leftSection={<IconRefresh size={14} />}
                onClick={resource.refresh}
              >
                Refresh
              </Button>
            </Group>
            <Blockquote color="gray" p="sm" m={0}>
              <ExpandableText lines={4} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {requestText(task.request)}
              </ExpandableText>
            </Blockquote>
            <Text size="sm" c="dimmed">
              {task.userName || task.userId} · {task.channelName ? `#${task.channelName}` : 'Unknown channel'} ·{' '}
              {dateLabel(task.startedAt)}
            </Text>
          </Stack>
          <SimpleGrid cols={{ base: 2, sm: 4 }}>
            {[
              ['Duration', duration(task.durationMs)],
              ['AI calls', number(task.aiCalls)],
              ['Tool calls', `${number(task.toolCalls)}${task.failedToolCalls ? ` (${task.failedToolCalls} failed)` : ''}`],
              ['Tokens', task.totalTokens == null ? '—' : number(task.totalTokens)],
            ].map(([label, value]) => (
              <Stack gap={2} key={label}>
                <Text size="xs" c="dimmed">{label}</Text>
                <Text size="sm" fw={600} className="ai-usage-number">{value}</Text>
              </Stack>
            ))}
          </SimpleGrid>
          <Stack gap="xs">
            <Text fw={600} size="sm">Plan</Text>
            {task.steps.length ? (
              task.steps.map((step, index) => (
                <Group key={index} justify="space-between" align="start" wrap="nowrap">
                  <Stack gap={0} miw={0}>
                    <Text size="sm">{index + 1}. {step.title}</Text>
                    {step.note && <Text size="xs" c="dimmed">{step.note}</Text>}
                  </Stack>
                  <StatusBadge status={step.status} options={STEP_STATUSES} />
                </Group>
              ))
            ) : (
              <Text size="sm" c="dimmed">The AI handled this request without a plan.</Text>
            )}
          </Stack>
          {(task.reply || task.error) && (
            <Stack gap="xs">
              <Text fw={600} size="sm">{task.reply ? 'Reply' : 'Error'}</Text>
              <Code block className="ai-usage-payload">{task.reply || task.error}</Code>
              {task.reply && task.error && <Text size="xs" c="red">{task.error}</Text>}
            </Stack>
          )}
          <Stack gap="xs">
            <Text fw={600} size="sm">Timeline</Text>
            <Timeline profile={profile} task={task} />
          </Stack>
        </>
      )}
    </Stack>
  );
}

export default function AgentTasksPage({ profile }) {
  const list = useFilteredResource(`/profiles/${profile}/agent-tasks`, INITIAL_FILTERS);
  const { filters, setFilter, resource } = list;
  const [selected, setSelected] = useState(null);
  return (
    <Stack gap="lg">
      <ListFilters
        list={list}
        title="Filter agent tasks"
        description="Filter by result or date. Tasks are kept for 30 days and sensitive values are redacted."
        totalLabel="agent tasks"
        applyLabel="Apply filters / refresh"
      >
        <Select
          label="Result"
          allowDeselect={false}
          data={[
            { value: '', label: 'All results' },
            ...Object.entries(STATUSES).map(([value, { label }]) => ({ value, label })),
          ]}
          value={filters.status}
          onChange={(value) => setFilter('status', value || '')}
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput
            label="From"
            type="date"
            value={filters.from}
            onChange={(event) => setFilter('from', event.currentTarget.value)}
          />
          <TextInput
            label="To"
            type="date"
            value={filters.to}
            onChange={(event) => setFilter('to', event.currentTarget.value)}
          />
        </SimpleGrid>
      </ListFilters>
      <ResourceState {...resource} onRetry={resource.refresh} />
      {resource.data && (
        <>
          {resource.data.items.length ? (
            <Paper className="table-wrapper-card" withBorder>
              <Table.ScrollContainer minWidth={720}>
                <Table verticalSpacing="sm">
                  <Table.Thead>
                    <Table.Tr>
                      {['Request', 'Result', 'Plan', 'Tool calls', 'Tokens', 'Duration', 'Details'].map((label) => (
                        <Table.Th key={label}>{label}</Table.Th>
                      ))}
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {resource.data.items.map((task) => (
                      <Table.Tr key={task.id}>
                        <Table.Td maw={320}>
                          <Text size="sm" lineClamp={2}>{requestText(task.request)}</Text>
                          <Text size="xs" c="dimmed">
                            {dateLabel(task.startedAt)} · {task.userName || task.userId}
                          </Text>
                        </Table.Td>
                        <Table.Td><StatusBadge status={task.status} /></Table.Td>
                        <Table.Td><Text size="sm">{stepSummary(task.steps)}</Text></Table.Td>
                        <Table.Td>
                          <Text size="sm" className="ai-usage-number">{number(task.toolCalls)}</Text>
                          {task.failedToolCalls > 0 && (
                            <Text size="xs" c="red">{number(task.failedToolCalls)} failed</Text>
                          )}
                        </Table.Td>
                        <Table.Td>
                          <Text size="sm" className="ai-usage-number">
                            {task.totalTokens == null ? '—' : number(task.totalTokens)}
                          </Text>
                        </Table.Td>
                        <Table.Td><Text size="sm">{duration(task.durationMs)}</Text></Table.Td>
                        <Table.Td>
                          <Button
                            size="xs"
                            variant="subtle"
                            leftSection={<IconEye size={16} />}
                            onClick={() => setSelected(task.id)}
                          >
                            View
                          </Button>
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            </Paper>
          ) : (
            <Empty>
              No agent tasks match these filters. A task appears when an authorized user asks Hellbot
              for something that needs tools.
            </Empty>
          )}
          <ListPagination list={list} />
        </>
      )}
      <Drawer
        opened={selected !== null}
        onClose={() => setSelected(null)}
        title="Agent task"
        position="right"
        size="xl"
      >
        {selected !== null && <TaskDetail key={selected} profile={profile} id={selected} />}
      </Drawer>
    </Stack>
  );
}
