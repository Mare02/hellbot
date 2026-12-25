// Explicit registry of dashboard-configurable AI tools. Register new tools here before exposing them.
module.exports = Object.freeze([
  {
    name: 'load_tools',
    description:
      'Let the AI load server management tools by group only when a request needs them. When disabled, all of them are sent with every request from an authorized user.',
    group: 'Agent',
  },
  {
    name: 'update_plan',
    description:
      'Let the AI plan multi-step server management requests, show the requester a private plan with a Stop button, and keep working until every step is finished or explained.',
    group: 'Agent',
  },
  {
    name: 'get_bot_status',
    description:
      'Let Hellbot check its own uptime, version, Discord connection, and recent error counts. Available only to the bot owner, in the dashboard chat and in owner direct messages.',
    group: 'Hellbot diagnostics',
  },
  {
    name: 'get_bot_jobs',
    description:
      'Let Hellbot look up its scheduled jobs, their next run, and recent results. Available only to the bot owner, in the dashboard chat and in owner direct messages.',
    group: 'Hellbot diagnostics',
  },
  {
    name: 'get_bot_config',
    description:
      'Let Hellbot read its settings and available AI models, and link to them in the dashboard. API keys are never included. Available only to the bot owner, in the dashboard chat and in owner direct messages.',
    group: 'Hellbot diagnostics',
  },
  {
    name: 'get_config_history',
    description:
      'Let Hellbot look up recent settings changes. Available only to the bot owner, in the dashboard chat and in owner direct messages.',
    group: 'Hellbot diagnostics',
  },
  {
    name: 'get_bot_logs',
    description:
      'Let Hellbot search its own application logs. Available only to the bot owner, in the dashboard chat and in owner direct messages.',
    group: 'Hellbot diagnostics',
  },
  {
    name: 'get_ai_calls',
    description:
      'Let Hellbot look up its AI provider calls and why they failed. Available only to the bot owner, in the dashboard chat and in owner direct messages.',
    group: 'Hellbot diagnostics',
  },
  {
    name: 'generate_image',
    description:
      'Generate an image with Cloudflare Workers AI when someone asks for one, and post it in the channel. At most one image per request. It shares the daily free limit with the imagen command and is not available in random replies or the dashboard chat.',
    group: 'Chat',
  },
  {
    name: 'get_chat_context',
    description:
      'Fetch recent messages from the current channel, with text, embeds, and attachments. To look at an earlier image, call this again with its messageId and attachment ID.',
    group: 'Chat',
  },
  {
    name: 'get_current_weather',
    description: 'Get the current weather for a city using Open-Meteo.',
    group: 'Chat',
  },
  {
    name: 'get_exchange_rates',
    description:
      'Get exchange rates for a base currency and one or more target currencies using ExchangeRate-API.',
    group: 'Chat',
  },
  {
    name: 'get_forecast',
    description: 'Get the 7-day weather forecast for a city using Open-Meteo.',
    group: 'Chat',
  },
  {
    name: 'forget_memory',
    description:
      'Delete notes that the current user asked you to forget, using exact IDs from search_memory. Pass id for one or ids for several, never both. Report only the deleted IDs; count 0 means nothing was deleted.',
    group: 'Memory',
  },
  {
    name: 'save_memory',
    description:
      "Save a note that the current user explicitly asked you to remember, if the memory content policy allows it. Save the user's statement, not your own reply, unless asked. Use kind task for future work; otherwise fact, preference, instruction, or note.",
    group: 'Memory',
  },
  {
    name: 'search_memory',
    description:
      'Search saved server notes. Matches words, not meaning, so try other keywords if nothing matches. Open tasks: kind task, status open, empty query, limit 10. A specific or finished task: kind task and keywords, no status. "What do you remember?": empty query, limit 10, no filters.',
    group: 'Memory',
  },
  {
    name: 'update_memory',
    description:
      'Correct a note, change its kind, or set a task to open, done, or cancelled, only when the current user asks. New content must follow the memory content policy.',
    group: 'Memory',
  },
  {
    name: 'create_server_automod_rule',
    description:
      'Create a message-send AutoMod rule. Supported triggers: keyword, spam, keyword_preset, and mention_spam. Choose one or more actions. Only create rules explicitly requested by the owner.',
    group: 'Guild management',
  },
  {
    name: 'create_server_channel',
    description:
      'Create a text, announcement, voice, category, forum, or stage channel in the configured Hellbot server. Forum channels require a topic. Only create a channel explicitly requested by the user. Use get_server_channels to find a parent category ID. After creation, inspect the returned channel details.',
    group: 'Guild management',
  },
  {
    name: 'create_server_emoji',
    description:
      'Upload a custom emoji from an HTTPS PNG, JPEG, GIF, or WebP image hosted on Discord CDN. Only create when explicitly requested.',
    group: 'Guild management',
  },
  {
    name: 'create_server_invite',
    description:
      'Create a Discord invite for a text, announcement, forum, voice, or stage channel. Only create an invite when explicitly requested.',
    group: 'Guild management',
  },
  {
    name: 'create_server_role',
    description:
      'Create a role in the configured Hellbot server. Only create a role the user explicitly requested. Optional permission names grant server-wide permissions. After creation, call get_server_role to verify.',
    group: 'Guild management',
  },
  {
    name: 'create_server_scheduled_event',
    description:
      'Create a guild-only scheduled Discord event. Use entity_type external with a location, or voice/stage with a compatible channel ID. Start time must be in the future.',
    group: 'Guild management',
  },
  {
    name: 'create_server_sticker',
    description:
      'Upload a custom static PNG sticker from an HTTPS PNG image hosted on Discord CDN. tags must be a related Unicode emoji such as 👋. Only create when explicitly requested.',
    group: 'Guild management',
  },
  {
    name: 'create_server_thread',
    description:
      'Create a thread in a text/announcement channel or a post in a forum channel. Only create what the owner explicitly requested. For an existing message, supply message_id; announcement channels require it. Standalone text threads default to public. Forum posts require content and may require tag_ids from get_server_channel. Use the returned thread ID with message tools. A successful result confirms creation; do not create it again.',
    group: 'Guild management',
  },
  {
    name: 'delete_server_automod_rule',
    description:
      'Permanently delete an AutoMod rule by exact ID. Only delete when explicitly requested.',
    group: 'Guild management',
  },
  {
    name: 'delete_server_channel',
    description:
      'Permanently delete one channel in the configured Hellbot server by its exact channel ID. This cannot be undone. Only delete a channel when the owner explicitly asks for that channel to be deleted.',
    group: 'Guild management',
  },
  {
    name: 'delete_server_channel_message',
    description:
      'Permanently delete either one specific message by message_id or the most recent count deletable messages in a text/announcement channel, thread, or forum post, regardless of author. Skips undeletable system messages. Deleting recent messages requires Manage Messages permission. This cannot be undone. Only delete when the owner explicitly requests it. If deletion stops with an error, use deletedMessageIds and deletedCount to report partial progress; never retry the original count blindly.',
    group: 'Guild management',
  },
  {
    name: 'delete_server_emoji',
    description:
      'Permanently delete a custom emoji from the configured server. Only delete when explicitly requested.',
    group: 'Guild management',
  },
  {
    name: 'delete_server_invite',
    description:
      'Revoke an active server invite by its exact code. This cannot be undone. Only revoke when explicitly requested.',
    group: 'Guild management',
  },
  {
    name: 'delete_server_role',
    description:
      'Permanently delete a role from the configured Hellbot server. This removes it from every member and cannot be undone. Only delete when the owner explicitly requests deletion of that role.',
    group: 'Guild management',
  },
  {
    name: 'delete_server_scheduled_event',
    description:
      'Permanently delete a scheduled event by exact event ID. Only delete when explicitly requested.',
    group: 'Guild management',
  },
  {
    name: 'delete_server_sticker',
    description:
      'Permanently delete a custom sticker from the configured server. Only delete when explicitly requested.',
    group: 'Guild management',
  },
  {
    name: 'edit_server_automod_rule',
    description:
      'Edit a server AutoMod rule by exact ID. Trigger type cannot be changed after creation. Use get_server_automod_rule first; only provide fields the owner requested, then verify.',
    group: 'Guild management',
  },
  {
    name: 'edit_server_channel',
    description:
      'Edit a channel in the configured Hellbot server by exact ID. Only change fields the user explicitly requested. Supported fields: name, topic, slowmode_seconds (0-21600), nsfw, position, and parent_id to move it into a category or null to remove it from its current category. Moving a channel preserves its existing permission overwrites. After a successful edit, call get_server_channel to independently verify the result.',
    group: 'Guild management',
  },
  {
    name: 'edit_server_channel_message',
    description:
      'Edit the text of one message authored by Hellbot in a text/announcement channel, thread, or forum post. Use get_server_channel_messages to find its exact message ID. Only make changes explicitly requested by the user. Archived threads are unarchived when Discord permits it.',
    group: 'Guild management',
  },
  {
    name: 'edit_server_channel_permissions',
    description:
      'Set channel permission overwrites for one role or member. Use allow, deny, or inherit arrays with exact Discord permission names. For visibility, set ViewChannel to allow or deny. Unspecified permissions stay unchanged. Use get_server_channel to inspect overwrites and verify the result.',
    group: 'Guild management',
  },
  {
    name: 'edit_server_emoji',
    description: 'Rename a custom emoji in the configured server by exact emoji ID.',
    group: 'Guild management',
  },
  {
    name: 'edit_server_info',
    description:
      'Edit basic settings for the configured Hellbot server. Only change settings explicitly requested by the user. Supports name, description, icon, banner, preferred locale, verification level, default message notifications, explicit content filter, AFK timeout and channel, system channel, rules channel, and public updates channel. When the user attached the requested icon image to the current prompt, set use_prompt_image_for_icon to true. For an image found through get_chat_context, pass its exact messageId and attachment ID in icon_source_message_id and icon_source_attachment_id. Use an empty channel ID to clear an optional channel. After editing, call get_server_info to verify.',
    group: 'Guild management',
  },
  {
    name: 'edit_server_member',
    description:
      "Change a member's server nickname and/or assigned roles in the configured Hellbot server. Only make changes explicitly requested by the user. Add/remove exact role IDs obtained from get_server_member or get_server_roles. After editing, call get_server_member to verify.",
    group: 'Guild management',
  },
  {
    name: 'edit_server_role',
    description:
      'Edit a role in the configured Hellbot server by exact ID. Only make changes explicitly requested by the user. You may set its name, color, hoist, mentionable, and add or remove named permissions. Permission changes are server-wide. After editing, call get_server_role to verify the result.',
    group: 'Guild management',
  },
  {
    name: 'edit_server_scheduled_event',
    description:
      'Edit a scheduled event by exact event ID. Provide only fields the owner asked to change. Use get_server_scheduled_events first and verify after editing.',
    group: 'Guild management',
  },
  {
    name: 'edit_server_sticker',
    description: 'Edit the name, description, or tags of a custom sticker by exact sticker ID.',
    group: 'Guild management',
  },
  {
    name: 'get_server_activity',
    description:
      'Summarize current member count, recent joins among scanned current members, and recent audit-log activity. Discord does not expose voluntary leave history. Check memberScan.scanComplete before treating join counts as complete, and auditLog.pagination.mayHaveMore before treating audit counts as complete. Use get_server_audit_log to continue incomplete audit results.',
    group: 'Guild management',
  },
  {
    name: 'get_server_audit_log',
    description:
      'Read Discord audit log entries using native user, action-type, and entry-ID filters. Logs cover moderation and server changes, not voluntary member departures, and are retained for 45 days. Results are newest first, or oldest first when after is supplied. If pagination.mayHaveMore is true, continue with nextBefore or nextAfter and the same filters. Requires View Audit Log.',
    group: 'Guild management',
  },
  {
    name: 'get_server_automod_rule',
    description: 'Get one AutoMod rule by its exact rule ID.',
    group: 'Guild management',
  },
  {
    name: 'get_server_automod_rules',
    description:
      'List AutoMod rule IDs, names, enabled state, event type, and trigger type. Call get_server_automod_rule for keyword/regex filters, actions, or exemptions. Requires Manage Server permission for the bot.',
    group: 'Guild management',
  },
  {
    name: 'get_server_channel',
    description:
      'Get the current details and permission overwrites for one channel in the configured Hellbot server by its exact channel ID. Use after editing to verify the saved state.',
    group: 'Guild management',
  },
  {
    name: 'get_server_channel_messages',
    description:
      'Fetch messages newest first from a text/announcement channel, thread, or forum post in the configured Hellbot server, optionally within a date range. Use this to find a bot-authored message before editing it. Check truncated before treating results as the complete range.',
    group: 'Guild management',
  },
  {
    name: 'get_server_channel_pins',
    description:
      'List pinned messages in a text/announcement channel, thread, or forum post in the configured Hellbot server.',
    group: 'Guild management',
  },
  {
    name: 'get_server_channels',
    description:
      'List channel IDs, names, types, and parent category IDs in the configured Hellbot server. Use this first to find a channel ID before inspecting or editing a channel. Call get_server_channel for topic, permissions, or other details. For large results, use offset to continue.',
    group: 'Guild management',
  },
  {
    name: 'get_server_expressions',
    description: 'List custom emojis and stickers in the configured Hellbot server.',
    group: 'Guild management',
  },
  {
    name: 'get_server_info',
    description:
      'Get the current basic settings for the configured Hellbot server. Use after editing to verify saved values.',
    group: 'Guild management',
  },
  {
    name: 'get_server_invites',
    description:
      'List active invites for the configured Hellbot server. Requires Manage Server permission for the bot.',
    group: 'Guild management',
  },
  {
    name: 'get_server_member',
    description:
      'Get current account, server nickname, and assigned-role details for one member by exact Discord user ID.',
    group: 'Guild management',
  },
  {
    name: 'get_server_role',
    description:
      'Get the current details and permissions for one role in the configured Hellbot server by exact role ID.',
    group: 'Guild management',
  },
  {
    name: 'get_server_roles',
    description:
      'List role IDs, names, and positions in the configured Hellbot server. Use this first to find a role ID; call get_server_role for color, flags, or permissions.',
    group: 'Guild management',
  },
  {
    name: 'get_server_scheduled_events',
    description: 'List scheduled events in the configured Hellbot server.',
    group: 'Guild management',
  },
  {
    name: 'get_server_threads',
    description:
      'Discover existing threads or forum/media posts under one parent channel in the configured Hellbot server. Active lists include only threads the bot can access. Private scopes work only in text channels; archived_private requires Manage Threads, while joined_archived_private lists only private threads the bot has joined. Use returned thread IDs with message tools. This never creates, joins, or unarchives a thread. Follow hasMore and nextOffset or nextBefore to continue.',
    group: 'Guild management',
  },
  {
    name: 'list_server_members',
    description:
      'List current members in the configured Hellbot server, optionally matching an exact role or having no assigned roles other than @everyone. Includes bots. Returns basic identity and role IDs/names; use get_server_member for joined date, timeout, or other details. Scans up to 5000 members per call using fresh Discord pages, not the member cache. If scanComplete is false, continue with nextAfterUserId as after_user_id and the same filters; never treat a partial page as the full membership or total match count.',
    group: 'Guild management',
  },
  {
    name: 'pin_server_channel_message',
    description:
      'Pin one message in a text/announcement channel, thread, or forum post. Only pin when explicitly requested. Find the exact message ID with get_server_channel_messages first. Archived threads are unarchived when Discord permits it.',
    group: 'Guild management',
  },
  {
    name: 'remove_server_channel_permission_overwrite',
    description:
      'Remove every channel-specific permission overwrite for one role or member, making permissions inherit from the server and parent category. Use get_server_channel to verify.',
    group: 'Guild management',
  },
  {
    name: 'search_server_members',
    description:
      'Search members in the configured Hellbot server by username or server nickname. Returns basic identity and role IDs/names; use get_server_member for joined date, timeout, or other details.',
    group: 'Guild management',
  },
  {
    name: 'send_direct_message',
    description:
      'Send a private message to a member of the server. Available only to the bot owner, in the dashboard chat and in owner direct messages.',
    group: 'Guild management',
  },
  {
    name: 'send_server_channel_message',
    description:
      'Send a text message to a text/announcement channel, thread, or forum post in the configured Hellbot server. Only post content explicitly requested by the user. Sending may unarchive a thread. Mentions are sent without ping notifications.',
    group: 'Guild management',
  },
  {
    name: 'sync_server_channel_permissions',
    description:
      "Copy permission overwrites from a channel's parent category. This replaces that channel's current overwrites with the category's overwrites. Use get_server_channel to verify.",
    group: 'Guild management',
  },
  {
    name: 'unpin_server_channel_message',
    description:
      'Remove one message from a channel’s pins. Find the exact message ID with get_server_channel_messages or get_server_channel_pins first. Archived threads are unarchived when Discord permits it.',
    group: 'Guild management',
  },
]);
