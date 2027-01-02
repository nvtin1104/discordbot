// Danh sách bảng lưu trạng thái lâu dài, dùng chung cho xuất và nhập.
// Ván cược và đấu giá đang dở được hủy và hoàn tài sản ở scripts/import.mjs.
export const IMPORT_TABLES = /** @type {const} */ ([
  'members', 'settings', 'level_roles', 'guild_options', 'server_streaks', 'history',
  'cultivators', 'worlds', 'world_harvests', 'stat_reward_days', 'inventory', 'realm_roles', 'boosts', 'pk_pairs',
  'techniques', 'skills', 'loadouts', 'offers', 'recipes', 'gear', 'powers',
  'formulas', 'blueprints', 'furnaces', 'npcs', 'npc_ties', 'npc_bonds', 'user_bonds', 'feuds', 'npc_elders', 'feud_rest', 'gift_log',
  'chronicle', 'omens', 'world_events', 'event_members', 'deals', 'predictions', 'guesses',
]);
