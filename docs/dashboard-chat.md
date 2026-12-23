# Dashboard chat

The owner can talk to Hellbot in a sidebar of the dashboard. Open it with the bot's picture in the bottom right corner. On wide screens, drag its left edge to change the width; on narrower ones it covers the whole screen. It has the same server tools and memory as [owner direct messages](owner-direct-messages.md) and works only while the bot is running.

## Behavior

| Part | Behavior |
| --- | --- |
| Access | Every request runs as the protected `owner.id`. The dashboard has no login, so anyone who can open it can manage the server through the chat. |
| Server | Chosen by the application: `homeServerId` in production, `testingServerId` in development. |
| Changes | Requested changes and deletions run directly, without confirmation. |
| Private messages | Hellbot can send a private message to a member of the server when asked. It does not read their reply. |
| Context | The last 20 messages of the chat, up to 20,000 characters in total. The AI reads older ones with `get_chat_context`. |
| One answer at a time | A second message is refused while an answer is running, also from another chat. |
| Progress | Plan steps and finished tools appear live. The name of a tool that is still running is not shown. |
| Stop | Works from the first moment. A tool that is already running finishes first. |
| Text | Replies are plain text. |
| Images | The owner can attach up to 4 per message with the button, by pasting or by dropping them on the chat. The browser shrinks each to 700 KB or less before sending. Replies cannot show images. An attached image can become the server icon; emoji and sticker tools still need a Discord link. |

Chats and their images stay until they are deleted. Images are stored in SQLite. The names of the tools are kept with each reply. Planned requests also stay in the [task log](ai-agent.md#task-log), and every request in AI usage, for up to 30 days. Do not type API keys or passwords into the chat: messages are stored as written and sent to the AI provider.

## How it works

1. The dashboard saves the message and a `queued` reply, then sends `chat_run` with the reply ID to the bot over local IPC.
2. The bot claims the reply, runs the normal [agent layer](ai-agent.md), and writes the plan, tool names and result to SQLite. The IPC connection stays open and carries one short line per change.
3. For each change the dashboard reads the reply and sends it to open browsers as a server-sent event. Nothing polls.

Every event stream starts with the full chat, so a refresh or a lost connection misses nothing.

| Situation | Result |
| --- | --- |
| Bot offline or still connecting | The message is refused and stays in the text field. |
| Bot stops while answering | The reply is marked `interrupted`. Finished changes stay. |
| Dashboard restarts while answering | The bot finishes and saves the reply. Refresh the page to see it. |
| AI provider error | The reply is marked `failed` and shows the reason. |

## Code

- `src/services/dashboardChat/store.js`: chats and messages in SQLite, used by both processes
- `src/services/dashboardChat/index.js`: answers a message in the bot process
- `src/services/ipc/index.js`: `chat_run` and `chat_stop`
- `src/dashboard/liveChats.js`, `src/dashboard/api/chats.js`: bot connection, event streams and routes
- `dashboardChatPrompt` in `src/utils/aiPrompts.js`: instructions for the model
- `dashboard/src/ChatSidebar.jsx`, `dashboard/src/chatImages.js`, `dashboard/src/useLiveChat.js`, `dashboard/src/ChatBubble.jsx`: the sidebar and its button
