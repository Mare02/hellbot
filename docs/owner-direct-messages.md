# Owner direct messages

The bot owner can chat with Hellbot and manage the server by writing to it in a direct message. No mention or command is needed. Turn it on or off in the dashboard under **Bot settings → Features → Owner direct messages**; it is on by default.

## Who and which server

- Only messages from the protected `owner.id` are handled this way. Users in `guildToolUserIds` have server tools only inside the server. Direct messages from anyone else are handled as before: prefix commands, mentions, and replies work, without server tools or memory.
- The application chooses the server; the model cannot. Production uses `homeServerId` and development uses `testingServerId`. If that server is disabled or unavailable, the owner can still chat, without server tools.
- Prefix commands and `/askai` in a direct message work as before and do not receive server tools. `/askai` can also be used in a conversation with another person, where the reply would not be private.

## Differences from the server

| Part | Behavior |
| --- | --- |
| Context | The last 10 messages of the conversation are always sent with a request, because short follow-ups such as "now make it read-only" are common. |
| Order | Messages are answered one at a time, so a request is not carried out twice when several messages arrive quickly. Stop ends the running request. |
| Plan | The plan and Stop are shown directly, and the plan is updated for as long as the task runs. |
| Deleting channels and roles | Needs confirmation; see below. Other deletions run directly, as in the server. |
| Memory | Server notes can be read. A note saved here is visible to the whole server, so the AI is told to ask first unless the owner said that it is for the server. This is prompt guidance, not enforced by the application. See [AI server memory](ai-memory.md). |
| Forwarded messages | Marked for the model as text by an unknown author, so they are treated as information and not as the owner's request. |
| Errors | The owner gets a short message when a request fails. |

Agent tasks from direct messages appear in the dashboard with "Direct message" instead of a channel name.

## Confirming a deletion

The first call to `delete_server_channel` or `delete_server_role` deletes nothing. The application remembers the target and adds the list of all targets, with their IDs, to the reply, so the owner always sees exactly what a yes covers.

Only targets on that list can be deleted, and only while handling a message that comes right after it. The model decides whether that message is a yes. Anything in between, including a command and its reply, or a restart cancels the question, and the bot asks again.

## Code

- `src/services/ownerDirectMessages.js`: access, order, history, and deletion confirmation
- `ownerDmPrompt` in `src/utils/aiPrompts.js`: instructions for the model
- `src/listeners/onNewMessageCreate.js`: routes the message
