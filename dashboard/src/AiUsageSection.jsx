import '@mantine/charts/styles.css';
import { useState } from "react";
import {
  Alert,
  Button,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { BarChart } from "@mantine/charts";
import { IconRefresh } from "@tabler/icons-react";
import { queryString } from "./api";
import { Empty, ResourceState, Section } from "./components";
import { useResource } from "./useResource";
import "./AiUsageSection.css";

const number = (value) => new Intl.NumberFormat().format(value ?? 0);
const shortNumber = (value) =>
  new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
const DAY_MS = 86400000;
const dateString = (date) => date.toISOString().slice(0, 10);

function dateRange(days) {
  const today = new Date();
  return {
    from: dateString(new Date(today.getTime() - (days - 1) * DAY_MS)),
    to: dateString(today),
  };
}

function utcQuery(filters) {
  return {
    provider: filters.provider,
    model: filters.model,
    from: `${filters.from}T00:00:00.000Z`,
    to: `${filters.to}T23:59:59.999Z`,
  };
}

function TokenChart({ series, from, to }) {
  const byDate = new Map(series.map((item) => [item.date, item]));
  const days = [];
  for (
    let timestamp = Date.parse(from.slice(0, 10));
    timestamp <= Date.parse(to.slice(0, 10));
    timestamp += DAY_MS
  ) {
    const date = dateString(new Date(timestamp));
    days.push(
      byDate.get(date) || {
        date,
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
      },
    );
  }
  return (
    <Stack gap="xs">
      <Group gap="lg">
        <Group gap={6}>
          <span className="ai-usage-key ai-usage-input" />
          <Text size="xs">Input tokens</Text>
        </Group>
        <Group gap={6}>
          <span className="ai-usage-key ai-usage-output" />
          <Text size="xs">Output tokens</Text>
        </Group>
        <Text size="xs" c="dimmed">
          Daily · UTC
        </Text>
      </Group>
      <BarChart
        h={260}
        data={days}
        dataKey="date"
        type="stacked"
        series={[
          {
            name: "inputTokens",
            label: "Input tokens",
            color: "var(--hellbot-ai-usage-input-token-color)",
          },
          {
            name: "outputTokens",
            label: "Output tokens",
            color: "var(--hellbot-ai-usage-output-token-color)",
          },
        ]}
        maxBarWidth={28}
        valueFormatter={shortNumber}
        gridAxis="x"
        tickLine="none"
        xAxisProps={{ tickFormatter: (value) => value.slice(5), minTickGap: 8 }}
        yAxisProps={{ width: 52 }}
        tooltipProps={{
          content: ({ active, label, payload }) => (
            <TokenChartTooltip
              active={active}
              label={label}
              payload={payload}
            />
          ),
        }}
        aria-label="Daily input and output token usage"
      />
    </Stack>
  );
}

function TokenChartTooltip({ active, label, payload }) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;

  return (
    <Paper p="sm" withBorder shadow="md">
      <Stack gap={6}>
        <Text size="xs" fw={600}>
          {label}
        </Text>
        {[
          ["Input tokens", item.inputTokens],
          ["Output tokens", item.outputTokens],
          ["Total tokens", item.totalTokens],
          ["API calls", item.calls],
        ].map(([name, value]) => (
          <div className="ai-usage-tooltip-row" key={name}>
            <span>{name}</span>
            <span className="ai-usage-number">{number(value)}</span>
          </div>
        ))}
      </Stack>
    </Paper>
  );
}

export default function AiUsageSection({ profile }) {
  const [filters, setFilters] = useState(() => ({
    ...dateRange(7),
    provider: "",
    model: "",
  }));
  const [draft, setDraft] = useState(filters);
  const [period, setPeriod] = useState("7");
  const resource = useResource(
    `/profiles/${profile}/ai-usage?${queryString(utcQuery(filters))}`,
  );
  const dates = dateRange(30);
  const invalid =
    !draft.from ||
    !draft.to ||
    draft.from > draft.to ||
    draft.from < dates.from ||
    draft.to > dates.to;
  const data = resource.data;
  const totals = data?.totals;
  return (
    <Section
      title="Token usage"
      description="Usage reported in Hellbot's API responses. Token history is retained for 30 days, starting when tracking is enabled."
    >
      <SimpleGrid cols={{ base: 1, sm: 3 }}>
        <Select
          label="Period"
          value={period}
          allowDeselect={false}
          data={[
            { value: "7", label: "Last 7 days" },
            { value: "30", label: "Last 30 days" },
            { value: "custom", label: "Custom range" },
          ]}
          onChange={(value) => {
            setPeriod(value);
            if (value !== "custom")
              setDraft((current) => ({
                ...current,
                ...dateRange(Number(value)),
              }));
          }}
        />
        <Select
          label="Provider"
          value={draft.provider}
          searchable
          allowDeselect={false}
          data={[
            { value: "", label: "All providers" },
            ...[
              ...new Set(
                [...(data?.providers || []), draft.provider].filter(Boolean),
              ),
            ].map((value) => ({ value, label: value })),
          ]}
          onChange={(value) =>
            setDraft((current) => ({
              ...current,
              provider: value ?? "",
              model: "",
            }))
          }
        />
        <Select
          label="Model"
          value={draft.model}
          searchable
          allowDeselect={false}
          data={[
            { value: "", label: "All models" },
            ...[
              ...new Set(
                [...(data?.models || []), draft.model].filter(Boolean),
              ),
            ].map((value) => ({ value, label: value })),
          ]}
          onChange={(value) =>
            setDraft((current) => ({ ...current, model: value ?? "" }))
          }
        />
      </SimpleGrid>
      {period === "custom" && (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput
            type="date"
            label="From (UTC)"
            value={draft.from}
            min={dates.from}
            max={draft.to || dates.to}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setDraft((current) => ({
                ...current,
                from: value,
              }));
            }}
          />
          <TextInput
            type="date"
            label="To (UTC)"
            value={draft.to}
            min={draft.from || dates.from}
            max={dates.to}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setDraft((current) => ({
                ...current,
                to: value,
              }));
            }}
          />
        </SimpleGrid>
      )}
      {invalid && (
        <Text size="xs" c="red">
          Choose a valid date range within the last 30 days.
        </Text>
      )}
      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          Historical usage is independent of the current provider setting.
        </Text>
        <Group gap="xs">
          <Button
            variant="default"
            leftSection={<IconRefresh size={15} />}
            onClick={resource.refresh}
          >
            Refresh
          </Button>
          <Button
            disabled={invalid}
            onClick={() => {
              setFilters({ ...draft });
              resource.refresh();
            }}
          >
            Calculate usage
          </Button>
        </Group>
      </Group>
      <ResourceState {...resource} onRetry={resource.refresh} />
      {totals && (
        <Stack gap="lg">
          <Text size="xs" c="dimmed">
            {filters.from} – {filters.to} · UTC ·{" "}
            {filters.provider || "All providers"} ·{" "}
            {filters.model || "All models"}
          </Text>
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            {[
              ["Total tokens", totals.totalTokens],
              ["Input tokens", totals.inputTokens],
              ["Output tokens", totals.outputTokens],
            ].map(([label, value]) => (
              <Stack gap={2} key={label}>
                <Text size="xs" c="dimmed">
                  {label}
                </Text>
                <Text
                  fw={650}
                  size={label === "Total tokens" ? "xl" : "lg"}
                  className="ai-usage-number"
                >
                  {number(value)}
                </Text>
              </Stack>
            ))}
          </SimpleGrid>
          <Group gap="lg">
            <Text size="xs" c="dimmed">
              Reported cached input:{" "}
              {totals.cachedUsageCalls
                ? number(totals.cachedTokens)
                : "Unavailable"}
            </Text>
            <Text size="xs" c="dimmed">
              Reported reasoning:{" "}
              {totals.reasoningUsageCalls
                ? number(totals.reasoningTokens)
                : "Unavailable"}
            </Text>
            <Text size="xs" c="dimmed">
              Subsets of input / output; never added twice.
            </Text>
          </Group>
          {totals.missingUsageCalls > 0 && (
            <Alert color="yellow" title="Some token counts are unavailable">
              <Text size="sm">
                {number(totals.missingUsageCalls)} completed calls did not
                return token usage. Totals include only provider-reported usage.
              </Text>
            </Alert>
          )}
          {totals.calls ? (
            <TokenChart
              series={data.series}
              from={data.from || filters.from}
              to={data.to || filters.to}
            />
          ) : (
            <Empty>No token usage recorded for this period.</Empty>
          )}
        </Stack>
      )}
    </Section>
  );
}
