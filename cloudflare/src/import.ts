import { QI_ROUNDING } from "../../src/store/cultivation/schema.js";
import { config } from "../../src/config.js";
import { OLD_DURABILITY_RATE } from "../../src/store/gear.js";
import { DEFAULT_ROOT } from "../../src/rules/realms.js";

type Row = Record<string, string | number | null>;
export type ImportData = {
	members: Array<Row>;
	settings: Array<Row>;
	level_roles: Array<Row>;
	guild_options?: Array<Row>;
	server_streaks?: Array<Row>;
	cultivators?: Array<Row>;
	inventory?: Array<Row>;
	realm_roles?: Array<Row>;
	techniques?: Array<Row>;
	skills?: Array<Row>;
	loadouts?: Array<Row>;
	offers?: Array<Row>;
	recipes?: Array<Row>;
	gear?: Array<Row>;
	powers?: Array<Row>;
	formulas?: Array<Row>;
	blueprints?: Array<Row>;
	furnaces?: Array<Row>;
	npcs?: Array<Row>;
	npc_ties?: Array<Row>;
	npc_bonds?: Array<Row>;
	user_bonds?: Array<Row>;
};

const COLUMNS = {
	members: ["guild_id", "user_id", "xp", "points", "streak", "last_day", "last_message_at"],
	settings: ["guild_id", "channel_id"],
	level_roles: ["guild_id", "level", "role_id"],
	guild_options: ["guild_id", "name", "value"],
	server_streaks: ["guild_id", "streak", "last_day"],
	cultivators: [
		"guild_id",
		"user_id",
		"realm",
		"qi",
		"best_tier",
		"root",
		"potential",
		"ngo_tinh",
		"can_cot",
		"khi_van",
		"the_phach",
		"quest_messages",
		"quest_minutes",
		"fails",
		"retry_at",
		"boost",
		"guard",
		"day",
		"pills_today",
		"finds_today",
		"quest_talk",
		"quest_live",
		"quest_pk",
		"buff_all",
		"buff_voice",
		"buff_chat",
		"buff_all_rank",
		"buff_voice_rank",
		"buff_chat_rank",
		"war_pill",
		"war_rank",
		"war_until",
		"alchemy_exp",
		"brew_off",
		"brew_on",
		"forge_exp",
		"slot_vu_khi",
		"slot_dai",
		"slot_ngoc",
		"tran",
		"tran_until",
		"khai_tri",
		"minh_ngo",
		"tue_can",
		"thien_ngo",
		"dao_speed",
		"dao_hp",
		"dao_attack",
		"dao_defense",
		"dao_nhan",
		"dao_dia",
		"dao_thien",
		"will_used",
		"will_at",
		"will_pills",
		"outfitted",
		"slot_ao",
		"slot_mu",
		"slot_giay",
		"slot_nhan",
		"slot_tui",
		"slot_dan",
		"lure",
		"lure_count",
		"pk_at",
		"pk_wins",
		"pk_losses",
		"elements",
		"physique",
		"active_at",
		"debuff_speed",
		"debuff_combat",
		"woes_today",
		"lost_today",
		"earned_today",
		"danh_vong",
		"tam_tinh",
		"spars_today",
		"technique",
		"pity",
		"technique_at",
		"root_grade",
		"truc_co",
		"kim_dan",
		"tinh_cach",
		"tinh_cach_phu",
		"gioi_tinh",
		"trade_off",
		"songtu_off",
		"auto_budget",
		"npc_today",
		"dual_today",
	],
	powers: ["guild_id", "user_id", "realm", "power", "grade"],
	formulas: ["guild_id", "user_id", "formula", "exp"],
	inventory: ["guild_id", "user_id", "item", "count"],
	realm_roles: ["guild_id", "realm", "role_id"],
	techniques: ["guild_id", "user_id", "technique", "exp"],
	skills: ["guild_id", "user_id", "skill", "exp"],
	loadouts: ["guild_id", "user_id", "element", "slot", "skill"],
	recipes: ["guild_id", "user_id", "recipe"],
	blueprints: ["guild_id", "user_id", "blueprint", "exp"],
	furnaces: [
		"guild_id",
		"user_id",
		"kind",
		"recipe",
		"count",
		"channel_id",
		"started_at",
		"ends_at",
		"extra",
	],
	gear: [
		"id",
		"guild_id",
		"user_id",
		"slot",
		"grade",
		"level",
		"durability",
		"worn",
		"model",
		"spirit",
		"skill",
	],
	offers: ["id", "guild_id", "user_id", "kind", "value", "expires_at"],
	npcs: [
		"id",
		"guild_id",
		"name",
		"gioi_tinh",
		"tinh_cach",
		"tinh_cach_phu",
		"realm",
		"qi",
		"day",
		"acts_today",
		"last",
		"left_at",
	],
	npc_ties: ["guild_id", "first", "second", "points", "lover"],
	npc_bonds: ["guild_id", "npc_id", "user_id", "points", "partner", "trips", "day", "times"],
	user_bonds: ["guild_id", "first", "second", "points"],
} as const;
const TABLES = [
	"members",
	"settings",
	"level_roles",
	"guild_options",
	"server_streaks",
	"cultivators",
	"inventory",
	"realm_roles",
	"techniques",
	"skills",
	"loadouts",
	"offers",
	"recipes",
	"gear",
	"powers",
	"formulas",
	"blueprints",
	"furnaces",
	"npcs",
	"npc_ties",
	"npc_bonds",
	"user_bonds",
] as const;

/** Đổi người chơi trong file cũ sang luật mới, như khi nâng cấp tại chỗ. */
function upgrade(source: Row): Row {
	const row = { ...source };
	// Trước khi có phẩm cấp, linh căn được bốc ngẫu nhiên: đưa về Tứ linh căn, bot tự bốc lại hệ.
	if (row["root_grade"] === undefined && row["root"] !== DEFAULT_ROOT) {
		row["root"] = DEFAULT_ROOT;
		row["elements"] = 0;
	}
	// Trước khi tăng độ khó chưa có công pháp: đổi linh khí sang thang mới.
	const qi = Number(row["qi"] ?? 0);
	if (row["technique"] === undefined && qi > 0) {
		row["qi"] = Math.trunc(qi * config.realm.oldQiRate) + QI_ROUNDING;
	}
	return row;
}

/** Trước khi có vũ khí, độ bền tối đa chỉ bằng một nửa. */
const upgradeGear = (row: Row): Row =>
	row["model"] === undefined
		? { ...row, durability: Number(row["durability"]) * OLD_DURABILITY_RATE }
		: row;

/** Nhận dữ liệu từ bot cũ, chỉ khi nơi này chưa có thành viên nào để không ghi đè dữ liệu. */
export function importData(storage: DurableObjectStorage, data: ImportData): string {
	const { sql } = storage;
	return storage.transactionSync(() => {
		const { count } = sql.exec<{ count: number }>("SELECT COUNT(*) AS count FROM members").one();
		if (count > 0) {
			return `Không nhập: đã có sẵn ${count} thành viên.`;
		}
		for (const table of TABLES) {
			for (const source of data[table] ?? []) {
				// Đề nghị linh căn từ trước khi có phẩm cấp không dùng được nữa.
				if (table === "offers" && source["kind"] === "root" && !String(source["value"]).includes("root_grade")) {
					continue;
				}
				const row =
					table === "cultivators"
						? upgrade(source)
						: table === "gear"
							? upgradeGear(source)
							: source;
				// File cũ có thể thiếu cột mới, khi đó dùng giá trị mặc định của bảng.
				const columns = COLUMNS[table].filter((column) => row[column] !== undefined);
				const marks = columns.map(() => "?").join(", ");
				sql.exec(
					`INSERT OR REPLACE INTO ${table} (${columns.join(", ")}) VALUES (${marks})`,
					...columns.map((column) => row[column] ?? null),
				);
			}
		}
		return `Đã nhập ${data.members.length} thành viên, ${data.settings.length} cài đặt, ${data.realm_roles?.length ?? 0} role mốc.`;
	});
}

/** Chỉ người giữ token của bot mới nhập được dữ liệu. */
export async function isAuthorized(request: Request, token: string): Promise<boolean> {
	const encoder = new TextEncoder();
	const digest = (text: string): Promise<ArrayBuffer> =>
		crypto.subtle.digest("SHA-256", encoder.encode(text));
	const [given, expected] = await Promise.all([
		digest(request.headers.get("Authorization") ?? ""),
		digest(`Bot ${token}`),
	]);
	return crypto.subtle.timingSafeEqual(given, expected);
}
