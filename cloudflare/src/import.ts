type Row = Record<string, string | number | null>;
export type ImportData = {
	members: Array<Row>;
	settings: Array<Row>;
	level_roles: Array<Row>;
	guild_options?: Array<Row>;
	server_streaks?: Array<Row>;
};

const COLUMNS = {
	members: ["guild_id", "user_id", "xp", "points", "streak", "last_day", "last_message_at"],
	settings: ["guild_id", "channel_id"],
	level_roles: ["guild_id", "level", "role_id"],
	guild_options: ["guild_id", "name", "value"],
	server_streaks: ["guild_id", "streak", "last_day"],
} as const;
const TABLES = ["members", "settings", "level_roles", "guild_options", "server_streaks"] as const;

/** Nhận dữ liệu từ bot cũ, chỉ khi nơi này chưa có thành viên nào để không ghi đè điểm. */
export function importData(storage: DurableObjectStorage, data: ImportData): string {
	const { sql } = storage;
	return storage.transactionSync(() => {
		const { count } = sql.exec<{ count: number }>("SELECT COUNT(*) AS count FROM members").one();
		if (count > 0) {
			return `Không nhập: đã có sẵn ${count} thành viên.`;
		}
		for (const table of TABLES) {
			const columns = COLUMNS[table];
			const marks = columns.map(() => "?").join(", ");
			for (const row of data[table] ?? []) {
				sql.exec(
					`INSERT OR REPLACE INTO ${table} (${columns.join(", ")}) VALUES (${marks})`,
					...columns.map((column) => row[column] ?? null),
				);
			}
		}
		return `Đã nhập ${data.members.length} thành viên, ${data.settings.length} cài đặt, ${data.level_roles.length} role mốc.`;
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
