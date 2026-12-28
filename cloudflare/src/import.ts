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
		"quest_kills",
		"quest_pk",
		"buff_all",
		"buff_voice",
		"buff_chat",
		"dao_speed",
		"dao_hp",
		"dao_attack",
		"dao_defense",
		"dao_nhan",
		"dao_dia",
		"dao_thien",
		"hunt_at",
		"hunts_today",
		"pk_at",
		"pk_wins",
		"pk_losses",
	],
	inventory: ["guild_id", "user_id", "item", "count"],
	realm_roles: ["guild_id", "realm", "role_id"],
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
] as const;

/** Nhận dữ liệu từ bot cũ, chỉ khi nơi này chưa có thành viên nào để không ghi đè dữ liệu. */
export function importData(storage: DurableObjectStorage, data: ImportData): string {
	const { sql } = storage;
	return storage.transactionSync(() => {
		const { count } = sql.exec<{ count: number }>("SELECT COUNT(*) AS count FROM members").one();
		if (count > 0) {
			return `Không nhập: đã có sẵn ${count} thành viên.`;
		}
		for (const table of TABLES) {
			for (const row of data[table] ?? []) {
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
