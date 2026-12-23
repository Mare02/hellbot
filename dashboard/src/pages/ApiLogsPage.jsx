import { useState } from 'react';
import {
  Badge,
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
import { IconEye } from '@tabler/icons-react';
import { dateLabel, queryString } from '../api';
import { Empty, ResourceState } from '../components';
import { ListFilters, ListPagination } from '../ListFilters';
import { useFilteredResource } from '../useFilteredResource';
import { useResource } from '../useResource';
import '../AiUsageSection.css';

const INITIAL_FILTERS = { outcome: '', provider: '', model: '', from: '', to: '' };
const OUTCOMES = {
  success: { label: 'Success', color: 'green' },
  error: { label: 'Error', color: 'red' },
  pending: { label: 'Pending', color: 'yellow' },
};
const PAYLOAD_KEYS = ['request', 'requestHeaders', 'response', 'responseHeaders', 'error'];

const number = (value) => new Intl.NumberFormat().format(value ?? 0);
const tokens = (value) => (value == null ? 'Unavailable' : `${number(value)} tokens`);

function OutcomeBadge({ outcome }) {
  const { label = outcome, color = 'gray' } = OUTCOMES[outcome] || {};
  return <Badge color={color} variant="light">{label}</Badge>;
}

function filterOptions(allLabel, values = [], selected) {
  return [
    { value: '', label: allLabel },
    ...[...new Set([...values, selected].filter(Boolean))].map((value) => ({ value, label: value })),
  ];
}

export function CallDetail({ profile, id }) {
  const resource = useResource(`/profiles/${profile}/ai-calls/${id}`);
  const data = resource.data;
  return (
    <Stack>
      <ResourceState {...resource} onRetry={resource.refresh} />
      {data && (
        <>
          <Group justify="space-between">
            <Text fw={600}>{data.model || data.operation}</Text>
            <OutcomeBadge outcome={data.outcome} />
          </Group>
          <Text size="sm" c="dimmed">
            {dateLabel(data.startedAt)} · {data.provider} · Attempt {data.attempt}
          </Text>
          <SimpleGrid cols={2}>
            <Text size="sm">Input: {tokens(data.inputTokens)}</Text>
            <Text size="sm">Output: {tokens(data.outputTokens)}</Text>
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            Sensitive credentials are redacted. Large payloads may be truncated.
          </Text>
          {[
            [
              'Metadata',
              Object.fromEntries(Object.entries(data).filter(([key]) => !PAYLOAD_KEYS.includes(key))),
            ],
            ['Request headers', data.requestHeaders],
            ['Request', data.request],
            ['Response', data.response],
            ['Response headers', data.responseHeaders],
            ['Error', data.error],
          ].map(([title, value]) => (
            <Stack gap="xs" key={title}>
              <Text fw={600} size="sm">{title}</Text>
              <Code block className="ai-usage-payload">
                {value == null ? 'Not available' : JSON.stringify(value, null, 2)}
              </Code>
            </Stack>
          ))}
        </>
      )}
    </Stack>
  );
}

export default function ApiLogsPage({ profile }) {
  const list = useFilteredResource(`/profiles/${profile}/ai-calls`, INITIAL_FILTERS);
  const { filters, setFilter, resource } = list;
  const catalog = useResource(
    `/profiles/${profile}/ai-usage?${queryString({ provider: filters.provider })}`,
  );
  const [selected, setSelected] = useState(null);
  return (
    <Stack gap="lg">
      <ListFilters
        list={list}
        title="Filter API calls"
        description="Every provider attempt is logged, including retries and tool follow-ups. Calls are kept for 30 days and credentials are redacted."
        totalLabel="API calls"
        applyLabel="Apply filters / refresh"
      >
        <Select
          label="Result"
          allowDeselect={false}
          data={[
            { value: '', label: 'All results' },
            ...Object.entries(OUTCOMES).map(([value, { label }]) => ({ value, label })),
          ]}
          value={filters.outcome}
          onChange={(value) => setFilter('outcome', value || '')}
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Select
            label="Provider"
            searchable
            allowDeselect={false}
            data={filterOptions('All providers', catalog.data?.providers, filters.provider)}
            value={filters.provider}
            onChange={(value) => {
              setFilter('provider', value || '');
              setFilter('model', '');
            }}
          />
          <Select
            label="Model"
            searchable
            allowDeselect={false}
            data={filterOptions('All models', catalog.data?.models, filters.model)}
            value={filters.model}
            onChange={(value) => setFilter('model', value || '')}
          />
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
                      {['Model', 'Result', 'Tokens', 'Duration', 'Attempt', 'Details'].map((label) => (
                        <Table.Th key={label}>{label}</Table.Th>
                      ))}
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {resource.data.items.map((call) => (
                      <Table.Tr key={call.id}>
                        <Table.Td>
                          <Text size="sm">{call.model || call.operation}</Text>
                          <Text size="xs" c="dimmed">
                            {dateLabel(call.startedAt)} · {call.provider}
                          </Text>
                        </Table.Td>
                        <Table.Td><OutcomeBadge outcome={call.outcome} /></Table.Td>
                        <Table.Td>
                          <Text size="sm" className="ai-usage-number">
                            {call.totalTokens == null ? '—' : number(call.totalTokens)}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          <Text size="sm" className="ai-usage-number">
                            {call.durationMs == null ? '—' : `${number(call.durationMs)} ms`}
                          </Text>
                        </Table.Td>
                        <Table.Td><Text size="sm">{call.attempt}</Text></Table.Td>
                        <Table.Td>
                          <Button
                            size="xs"
                            variant="subtle"
                            leftSection={<IconEye size={16} />}
                            onClick={() => setSelected(call.id)}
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
            <Empty>No API calls match these filters.</Empty>
          )}
          <ListPagination list={list} />
        </>
      )}
      <Drawer
        opened={selected !== null}
        onClose={() => setSelected(null)}
        title="API call"
        position="right"
        size="xl"
      >
        {selected !== null && <CallDetail key={selected} profile={profile} id={selected} />}
      </Drawer>
    </Stack>
  );
}
