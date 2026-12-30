// Chuyển dữ liệu từ file SQLite của bot chạy trên máy sang Cloudflare.
// Dùng: node --env-file=<file chứa DISCORD_TOKEN> scripts/import.mjs <file .db> <địa chỉ Worker>
import { DatabaseSync } from "node:sqlite";

const [file, url] = process.argv.slice(2);
const db = new DatabaseSync(file, { readOnly: true });
// File của bản bot cũ có thể chưa có các bảng mới.
const has = (table) =>
	db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) !==
	undefined;
const all = (table, text) => (has(table) ? db.prepare(text).all() : []);
const stakes = has("stakes")
	? "(SELECT COALESCE(SUM(amount), 0) FROM stakes s WHERE s.guild_id = m.guild_id AND s.user_id = m.user_id)"
	: "0";
const bids = has("auctions")
	? "(SELECT COALESCE(SUM(price), 0) FROM auctions a WHERE a.guild_id = m.guild_id AND a.bidder = m.user_id)"
	: "0";
const data = {
	// Ván đang dở được hoàn cược, giá đang trả ở phiên đấu giá được trả lại.
	members: db
		.prepare(
			`SELECT m.guild_id, m.user_id, m.xp, m.points + COALESCE(h.bet, 0) + ${stakes} + ${bids} AS points,
				m.streak, m.last_day, m.last_message_at
			FROM members m LEFT JOIN hands h ON h.guild_id = m.guild_id AND h.user_id = m.user_id`,
		)
		.all(),
	settings: db.prepare("SELECT guild_id, channel_id FROM settings").all(),
	level_roles: db.prepare("SELECT guild_id, level, role_id FROM level_roles").all(),
	guild_options: all("guild_options", "SELECT guild_id, name, value FROM guild_options"),
	server_streaks: all("server_streaks", "SELECT guild_id, streak, last_day FROM server_streaks"),
	cultivators: all("cultivators", "SELECT * FROM cultivators"),
	inventory: all("inventory", "SELECT * FROM inventory"),
	realm_roles: all("realm_roles", "SELECT * FROM realm_roles"),
	techniques: all("techniques", "SELECT * FROM techniques"),
	skills: all("skills", "SELECT * FROM skills"),
	loadouts: all("loadouts", "SELECT * FROM loadouts"),
	recipes: all("recipes", "SELECT * FROM recipes"),
	gear: all("gear", "SELECT * FROM gear"),
	powers: all("powers", "SELECT * FROM powers"),
	formulas: all("formulas", "SELECT * FROM formulas"),
	blueprints: all("blueprints", "SELECT * FROM blueprints"),
	furnaces: all("furnaces", "SELECT * FROM furnaces"),
	offers: all("offers", "SELECT * FROM offers"),
	npcs: all("npcs", "SELECT * FROM npcs"),
	npc_ties: all("npc_ties", "SELECT * FROM npc_ties"),
	npc_bonds: all("npc_bonds", "SELECT * FROM npc_bonds"),
	user_bonds: all("user_bonds", "SELECT * FROM user_bonds"),
};
const response = await fetch(new URL("/import", url), {
	method: "POST",
	headers: { Authorization: `Bot ${process.env.DISCORD_TOKEN}` },
	body: JSON.stringify(data),
});
console.log(response.status, await response.text());
process.exitCode = response.ok ? 0 : 1;
