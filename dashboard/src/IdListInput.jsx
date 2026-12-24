import { ActionIcon, Button, Group, Input, Stack, TextInput } from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';

const splitIds = (text) => text.split(/[\s,]+/).filter(Boolean);
const filledRows = (rows) => rows.map((row) => row.trim()).filter(Boolean);

export default function IdListInput({ ids, onChange, rowError, label, description, error, setting }) {
  const [draft, setDraft] = useState(ids);
  const [focusIndex, setFocusIndex] = useState(null);
  // The draft keeps empty rows; drop it when the IDs change elsewhere (e.g. Discard).
  const rows = filledRows(draft).join() === ids.join() ? draft : ids;

  const setRows = (next) => {
    setDraft(next);
    onChange(filledRows(next));
  };

  const errorFor = (row, index) => {
    const id = row.trim();
    if (!id) return undefined;
    if (rows.findIndex((other) => other.trim() === id) < index) return 'This ID is already in the list.';
    // Saved errors are numbered without the empty rows.
    return rowError(filledRows(rows.slice(0, index)).length);
  };

  const pasteIds = (event, index) => {
    const pasted = event.clipboardData.getData('text');
    if (splitIds(pasted).length < 2) return;
    event.preventDefault();
    const { value, selectionStart, selectionEnd } = event.currentTarget;
    const merged = `${value.slice(0, selectionStart)} ${pasted} ${value.slice(selectionEnd)}`;
    setRows(rows.toSpliced(index, 1, ...splitIds(merged)));
  };

  return (
    <Input.Wrapper
      label={label}
      description={description}
      error={error}
      labelElement="div"
      data-setting={setting}
    >
      <Stack gap="xs" my="xs" align="flex-start">
        {rows.map((row, index) => (
          <Group key={index} gap="xs" wrap="nowrap" align="flex-start" w="100%">
            <TextInput
              flex={1}
              aria-label={`${label} ${index + 1}`}
              placeholder="Discord user ID"
              inputMode="numeric"
              autoFocus={index === focusIndex}
              value={row}
              onChange={(event) => setRows(rows.with(index, event.currentTarget.value))}
              onPaste={(event) => pasteIds(event, index)}
              error={errorFor(row, index)}
            />
            <ActionIcon
              variant="subtle"
              color="red"
              size={36}
              aria-label={`Remove ID ${index + 1}`}
              onClick={() => {
                setFocusIndex(null);
                setRows(rows.toSpliced(index, 1));
              }}
            >
              <IconTrash size={16} />
            </ActionIcon>
          </Group>
        ))}
        <Button
          variant="default"
          size="xs"
          leftSection={<IconPlus size={14} />}
          onClick={() => {
            setFocusIndex(rows.length);
            setRows([...rows, '']);
          }}
        >
          Add
        </Button>
      </Stack>
    </Input.Wrapper>
  );
}
