# AI agent layer

The agent layer helps Hellbot finish requests that need several server actions. It wraps the existing AI tool loop in `src/services/AIservice.js`; there is no separate command or mode to turn on in Discord.

## When it is active

All of these must be true:

- The request is a mention, a reply to Hellbot, or `askai`.
- The requester can use guild management tools (the bot owner or a user in `guildToolUserIds`) in the configured server.
- `update_plan` or `load_tools` is enabled in the dashboard under AI tools → Agent.

Everyone else, `freewill`, `sumchat`, and scheduled jobs use the plain tool loop.

## What it does

| Part | Behavior |
| --- | --- |
| Tool loading | Guild management tools are sent only after the model calls `load_tools` with the groups it needs. Groq receives all tools up front because it rejects responses that call a tool missing from the request. |
| Plan | For multi-step requests the model calls `update_plan`. The application keeps the steps; the model can close them but cannot remove them. Skipped and blocked steps need a reason. |
| Finish check | If the model tries to finish with open steps or returns an empty response, it is told to continue. After three reminders without a closed step, its answer is accepted and the progress message shows the open steps. |
| Progress message | The plan is posted in the channel and edited as steps close. The requester can press Stop. A tool that is already running finishes first. |
| Deletion approval | While a plan is active, every `delete_server_*` call waits up to two minutes for the requester's approval in the channel where the task started. A single deletion without a plan runs directly, as before. |
| Provider errors | While a plan is active, rate limits and 5xx errors that outlast the normal retries wait 20 and then 40 seconds before the task fails. |

The limit of 50 tool rounds per request still applies.

## Limits

- Plans live in memory. A bot restart ends the task, and its progress message keeps an inactive Stop button.
- The application checks that steps are closed, not that the model closed them truthfully.

## Turning it off

Disable `load_tools` and `update_plan` in the dashboard. With both disabled, requests are identical to the plain tool loop.

Saving any setting in the dashboard stores these two tool names in the profile. Code from before this feature rejects unknown tool names and will not start with that configuration. Before going back to such code, remove them from the database in use:

```sql
UPDATE profile_configs
SET config_json = json_remove(config_json, '$.ai.tools.load_tools', '$.ai.tools.update_plan');
```

## Code

- `src/services/agent/index.js`: connects the parts to one tool loop
- `src/services/agent/plan.js`: plan state and the `update_plan` definition
- `src/services/agent/toolGroups.js`: on-demand tools; groups are named in `src/services/ai-tools/guild/index.js`
- `src/services/agent/discordUi.js`: progress message, Stop button, and deletion approval
