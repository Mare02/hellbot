# AI server memory

Hellbot exposes `search_memory`, `save_memory`, `update_memory`, and `forget_memory` to the existing AI tool loop. The prompt tells the AI to look things up only when the answer could be specific to the server or the conversation. General knowledge questions, greetings, banter, statements, and obvious rhetorical questions skip both read tools. Saved notes are added to the conversation only when a tool call returns them. The model interprets natural requests such as “remember that game night is Friday” or “forget the old game night schedule.” There are no additional Discord commands.

Memory is available in mentions, replies to Hellbot, and `askai` (including its slash command). Random `freewill` participation and scheduled jobs do not receive memory tools. In direct messages only the bot owner receives them, for the configured server; see [owner direct messages](owner-direct-messages.md).

## Storage

Each guild has separate development and production Markdown files at `<memory-root>/<environment>/<guild-id>/memory.md`. The default root is `~/.local/share/hellbot/memory`, resolved from the operating system account running the bot. `HELLBOT_MEMORY_DIR` overrides this base root; the environment folder is always appended, including when both bots use the same override.

The environment uses the same setting as the bot's credentials and command prefix: `NODE_ENV=development` selects `dev`, while all other values (including unset) select `prod`.

```text
~/.local/share/hellbot/memory/dev/<guild-id>/memory.md
~/.local/share/hellbot/memory/prod/<guild-id>/memory.md
```

Only environment-specific files are read. A missing file starts with empty memory and is created on the first successful save; there is no migration or fallback to the old shared file.

On the production VPS, the home server's file is:

```
/home/hellbot/.local/share/hellbot/memory/prod/720011764934115400/memory.md
```

The empty file contains `# Hellbot memories` followed by a blank line. Other guild files are created on their first successful save. Files stay outside the Git checkout so deployments do not replace them. Include this directory in the VPS backup procedure. Deploy the updated code and restart the bot to make the tools available.

Each entry has a UUID heading, structured metadata, and the original memory text. The metadata gives the AI an explicit category instead of making it infer what an unstructured paragraph represents:

```markdown
# Hellbot memories

## 7d402aae-f97c-49c9-9f47-18cccf1936b8
<!-- metadata: {"kind":"task","status":"open","channelId":"1324427229790343303","authorId":"652993719808557087","messageId":"1555305254675812485","createdAt":"2026-10-01T19:47:50.519Z","updatedAt":"2026-10-01T19:47:50.519Z"} -->

add technical self awareness to ai service
```

`kind` is one of `task`, `fact`, `preference`, `instruction`, or `note`. Tasks also have a `status`: `open`, `done`, or `cancelled`. Other categories have no status. Memory text stays close to what the user said; the category and task state live in metadata and are returned alongside the text to the AI. Metadata also records the source channel, author, source Discord message or interaction ID, and timestamps. Corrections retain the creator and record `updatedBy`, while moving the source channel and event ID to the correction request.

Every entry must contain a valid `kind`; task entries must also have a valid status. There is no legacy or unclassified-entry fallback. Start with an empty memory file when enabling this format, then let Hellbot write categorized entries. Preserve headings, metadata comments, and blank lines if editing files manually; malformed files are rejected instead of overwritten.

## Access and behavior

Every member can search, save, correct, and forget memories they can access; there is no role requirement. Guild, user, channel, and event IDs are bound by the application, never chosen by the model.

`forget_memory` accepts either one `id` or an `ids` array containing 1–500 IDs returned by `search_memory`, never both. The current user must explicitly request deletion of those memories. Duplicate IDs are counted once, ignoring letter case. Missing IDs are ignored, and the remaining existing memories are deleted. If any existing requested memory is inaccessible, the entire batch fails without deleting anything. A successful result includes only the deleted `ids` and `count`, plus `id` when a single-ID request actually deleted a memory. If every ID is missing, the call succeeds with an empty `ids` array and `count: 0` without writing the file. Deletions are applied in one serialized mutation and one atomic file replacement.

Search results identify the current requester and include each note's author, source channel/message, and timestamps. Notes are shared within the guild's visibility rules; the AI must use this metadata instead of attributing every note to the current user. When memory is disabled or unavailable, `get_chat_context` still works on its own.

Notes saved in channels may be recalled across that guild when both the requester and bot can view and read the source history. Access does not require the source channel to be readable by `@everyone`. Thread memories are recalled only in their source thread; private threads also require membership or Manage Threads. A correction uses the current channel as its source for later access checks.

A note saved from an owner direct message has no source channel in the server, so its `channelId` is the guild ID and every member can recall it. A correction made in a direct message keeps the note's original source, so a note from a private channel does not become visible to everyone.

When memory tools are available, the AI decides from the wording of the message which read tools it needs:

- `search_memory` when the answer could depend on the server, its members, plans, rules, or anything saved, even if the question sounds general.
- `get_chat_context` when the message refers to earlier conversation or is too short or vague to understand alone. Follow-up messages read the chat first.
- The other tool as well when the first one does not contain the answer.
- Neither when the correct answer would be the same in any server. When unsure, it checks first.

This is prompt guidance, not enforced by the application. For task-list questions, it searches with kind `task`, status `open`, an empty query, and limit 10. For questions asking what has been remembered or saved, it searches with an empty query to list recent accessible notes. The AI skips greetings, acknowledgements, conversational banter, statements, and obvious rhetorical questions. It saves only when the user explicitly asks to remember, save, store, track, or add information to a list for future use (or uses clearly equivalent wording). A request for help, a tutorial, advice, or planning—and a statement such as "I will do it later"—does not trigger saving or task creation. Future work is classified as a task only after an explicit save request. If explicitly requested content depends on earlier conversation, it uses `get_chat_context` to resolve the reference before saving; it asks only if the context remains ambiguous. It writes relative dates such as "tomorrow" as exact dates, using the current date in the `Europe/Belgrade` time zone that every tool-enabled request includes. It confirms only after a successful tool result. Relevant saved preferences and instructions can guide future replies, while system/developer rules, permissions, safety rules, and newer explicit requests take precedence. The application enforces source visibility independently of the model's instructions. Both read calls are model-triggered; the model may fail to call them, and no memory is read or sent to the model unless it makes the corresponding tool call.

## Content policy

`memoryContentPolicyPrompt` in `src/services/ai-tools/memory.js` tells the AI what may be saved. It is sent whenever `save_memory` or `update_memory` is available, applies equally to every member, and covers new notes and content corrections.

- Allowed: understandable content that could matter later, such as server facts, events, tasks, preferences, and harmless server lore or running jokes.
- Refused: nonsense and spam; insults, harassment, rumors, and sexual content about people; passwords and private details; instructions that change the bot's rules or behavior, claim authority, or trigger later actions; help with illegal or dangerous activity.

When it refuses, the AI does not call the tool and gives the member a short reason. This is prompt guidance, not an application check: the model can misjudge content, and existing notes are not reviewed.

## Limits

- Each response allows up to 50 tool-call rounds. Returned tool calls execute sequentially, including when a provider returns multiple calls in one round; this limits rounds, not the total number of individual calls in a batch.
- Search uses Unicode word matching, not embeddings or semantic similarity. A short query containing the important names/terms works best. An empty query returns the most recently updated accessible entries.
- Task searches filter by category and task status; task listings use `kind=task`, `status=open`, and an empty query.
- A search returns up to 10 entries (5 by default).
- Each entry contains at most 2,000 characters; each guild file holds at most 500 entries and 1 MiB.
- Identical notes of the same category in the same channel are deduplicated after case/whitespace normalization.
- Saving an identical closed task again reopens it and records the new save event.
- Writes use temporary files and atomic replacement. Mutations are serialized within one bot process; run only one writer process per environment directory. Development and production may share the base root because their environment directories are separate. Direct manual edits should be made while the corresponding writer is stopped.
- Guild memory directories are `0700`; memory files are `0600`. No additional package or database service is required.
