# AI agent layer

The agent layer helps Hellbot finish requests that need several server actions. It wraps the existing AI tool loop in `src/services/AIservice.js`; there is no separate command or mode to turn on in Discord.

## When it is active

All of these must be true:

- The request is a mention, a reply to Hellbot, or `askai` in the configured server, or an owner direct message. Dashboard chat always uses the layer, because Stop and progress depend on it.
- The requester can use guild management tools (the bot owner or a user in `guildToolUserIds`).
- `update_plan` or `load_tools` is enabled in the dashboard under AI tools → Agent.

Everyone else, `freewill`, `sumchat`, and scheduled jobs use the plain tool loop.

## What it does

| Part | Behavior |
| --- | --- |
| Tool loading | Guild management tools are sent only after the model calls `load_tools` with the groups it needs. Groq receives all tools up front because it rejects responses that call a tool missing from the request. |
| Plan | For multi-step requests the model calls `update_plan`. The application keeps the steps; the model can close them but cannot remove them. Skipped and blocked steps need a reason. |
| Finish check | If the model tries to finish with open steps or returns an empty response, it is told to continue. After three reminders without a closed step, its answer is accepted. A task with open or blocked steps is recorded as incomplete, never as completed. |
| Progress message | Only the requester can read the plan or press Stop. For mentions, replies, and the prefix command, the channel shows "Working on it…" with a Show plan button, which opens a private message with the plan and Stop. `/askai` as a slash command shows that private message right away. Discord allows private messages only as a response to an interaction. In an owner direct message the plan with Stop is a normal message, because nobody else can see it. An open plan is edited as steps close. A tool that is already running finishes first. The channel message is never edited and stays after the task. When the task ends, Stop is removed from the private message, and Show plan reads the plan from the task log for as long as the task is stored. |
| Provider errors | While a plan is active, rate limits and 5xx errors that outlast the normal retries wait 20 and then 40 seconds before the task fails. |

The limit of 50 tool rounds per request still applies.

## Task log

Only agent runs with a plan are stored in SQLite (`agent_tasks` and `agent_task_events`, migration 010) and shown in the dashboard under **AI → Agent tasks**. Plain conversation and simple requests leave no entry.

A task shows the request, who asked and where, its result, plan steps, reply, token usage, and a timeline of AI calls, tool calls with arguments and results, reminders, provider waits, and Stop. AI calls come from `ai_api_calls`, where `run_id` equals the task ID.

| Result | Meaning |
| --- | --- |
| Completed | The model finished and no plan step is open or blocked. |
| Incomplete | At least one plan step is open or blocked. |
| Stopped | The requester pressed Stop. |
| Failed | An error ended the task. |
| Interrupted | The bot stopped while the task was running. It is marked at the next start. |

Tasks are kept for 30 days. Known secrets and credential fields are redacted, and long texts are cut at 4,000 characters. If a task cannot be recorded, the bot logs the error and continues.

## Limits

- Discord stops updates to a private plan after 15 minutes. Show plan opens a fresh one; for `/askai` the task continues and its answer is posted as a normal message.
- Plans live in memory. A bot restart ends the task.
- The application checks that steps are closed, not that the model closed them truthfully.

## Turning it off

Disable `load_tools` and `update_plan` in the dashboard. With both disabled, requests are identical to the plain tool loop.

Saving any setting in the dashboard stores these tool names, `send_direct_message`, `generate_image`, and the [read-only bot tools](dashboard.md#chat) in the profile, and the `problemAlerts` feature. Older code rejects names it does not know and refuses a newer database schema, so it will not start with this database.

To go back only to the release before image generation in conversations, stop the bot and dashboard, back up the database, and run the following. No tables differ, and later sections also need this step:

```sql
UPDATE profile_configs
SET config_json = json_remove(config_json, '$.ai.tools.generate_image');
```

To go back to the release before the owner direct messages switch was removed (schema 13), stop the bot and dashboard, back up the database, and run the following. The older code turns the switch on by itself:

```sql
PRAGMA user_version = 13;
```

To go back only to the release before problem alerts, stop the bot and dashboard, back up the database, and run the following. No tables differ, so chats and tasks are kept:

```sql
UPDATE profile_configs
SET config_json = json_remove(config_json, '$.features.problemAlerts');
PRAGMA user_version = 13;
```

To go back to the release before the dashboard chat (schema 10), stop the bot and dashboard, back up the database, and run the following. It deletes all dashboard chats:

```sql
UPDATE profile_configs
SET config_json = json_remove(config_json, '$.ai.tools.send_direct_message', '$.features.problemAlerts',
  '$.ai.tools.get_bot_status',
  '$.ai.tools.get_bot_jobs',
  '$.ai.tools.get_bot_config',
  '$.ai.tools.get_config_history',
  '$.ai.tools.get_bot_logs',
  '$.ai.tools.get_ai_calls');
DROP TABLE chat_images;
DROP TABLE chat_messages;
DROP TABLE chats;
PRAGMA user_version = 10;
```

To go back to code from before the agent layer, stop the bot and dashboard, back up the database, and run the following. It deletes the agent task log and all dashboard chats:

```sql
UPDATE profile_configs
SET config_json = json_remove(config_json, '$.ai.tools.load_tools', '$.ai.tools.update_plan',
  '$.ai.tools.send_direct_message', '$.features.ownerDirectMessages', '$.features.problemAlerts',
  '$.ai.tools.get_bot_status',
  '$.ai.tools.get_bot_jobs',
  '$.ai.tools.get_bot_config',
  '$.ai.tools.get_config_history',
  '$.ai.tools.get_bot_logs',
  '$.ai.tools.get_ai_calls');
DROP TABLE chat_images;
DROP TABLE chat_messages;
DROP TABLE chats;
DROP TABLE agent_task_events;
DROP TABLE agent_tasks;
DROP INDEX ai_api_calls_run_idx;
PRAGMA user_version = 9;
```

## Code

- `src/services/agent/index.js`: connects the parts to one tool loop
- `src/services/agent/plan.js`: plan state and the `update_plan` definition
- `src/services/agent/toolGroups.js`: on-demand tools; groups are named in `src/services/ai-tools/guild/index.js`
- `src/services/agent/discordUi.js`: progress message and its buttons
- `src/services/agent/taskLog.js`, `src/services/agent/taskStore.js`: task recording and queries
- `dashboard/src/pages/AgentTasksPage.jsx`: the dashboard view
