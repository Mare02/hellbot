CREATE TEMP TABLE owner_dm_switch_removal AS
SELECT profile_id,
  config_json AS previous_json,
  json_remove(config_json, '$.features.ownerDirectMessages') AS next_json
FROM profile_configs
WHERE json_type(config_json, '$.features.ownerDirectMessages') IS NOT NULL;

INSERT INTO config_history
  (profile_id, action, changed_paths_json, config_snapshot_json, actor)
SELECT profile_id, 'config_migrated',
  '["features.ownerDirectMessages"]', next_json, 'migration:014RemoveOwnerDirectMessagesSwitch'
FROM owner_dm_switch_removal;

UPDATE profile_configs
SET config_json = (
      SELECT next_json FROM owner_dm_switch_removal
      WHERE profile_id = profile_configs.profile_id
    ),
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE profile_id IN (SELECT profile_id FROM owner_dm_switch_removal);

DROP TABLE owner_dm_switch_removal;
