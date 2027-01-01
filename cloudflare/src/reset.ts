/** Phiên bản epoch của thế giới, độc lập với migration giữ dữ liệu. */
export const DATA_VERSION = 4;
// Mặc định giữ dữ liệu kể cả version KV cũ/mất. Reset phá hủy chỉ khi duyệt đúng phiên bản này.
const APPROVED_RESET_VERSION: number | null = null;
export const KEY = "dataVersion";
const REBIRTH = "rebirth";
const MAX_TRIES = 5;
// Giữ bộ đếm đăng nhập, để không vượt giới hạn của Discord sau khi reset.
const KEEP = new Set([KEY, "health", "logins"]);
// Giữ cài đặt của quản trị (kênh, lời chào, mục tiêu), để bot vẫn nói đúng chỗ sau khi reset.
const KEEP_TABLES = new Set(["settings", "guild_options"]);
export const REBIRTH_MESSAGE = {
	embeds: [
		{
			color: 0xed4245,
			title: "🌋 Thế giới đã bị hủy diệt!",
			description:
				"Thiên địa sụp đổ, vạn vật tan thành hư vô. Mọi thứ trở về **thuở khai sinh**.\n\nTu vi, linh thạch, trang bị và công pháp đều đã tan biến. Ai nấy bắt đầu lại từ **Luyện Khí tầng 1**, hãy bước lên con đường tu tiên một lần nữa!",
		},
	],
};

type Rebirth = { channels: Array<string>; tries: number };

/** Kênh Thiên Đạo của từng máy chủ, chưa đặt thì kênh thông báo, rồi kênh bot. */
function noticeChannels(sql: SqlStorage, tables: Set<string>): Array<string> {
	const channels = new Map<string, string>();
	const read = (query: string): void => {
		for (const { guild, channel } of sql.exec<{ guild: string; channel: string }>(query)) {
			channels.set(guild, channel);
		}
	};
	if (tables.has("settings")) {
		read("SELECT guild_id AS guild, channel_id AS channel FROM settings WHERE channel_id IS NOT NULL");
	}
	if (tables.has("guild_options")) {
		read("SELECT guild_id AS guild, value AS channel FROM guild_options WHERE name = 'notice_channel'");
		read("SELECT guild_id AS guild, value AS channel FROM guild_options WHERE name = 'heaven_channel' AND value IS NOT NULL");
	}
	return [...channels.values()];
}

/**
 * Chỉ khi duyệt đúng phiên bản: xóa người chơi và ván đang chơi thuộc phiên bản cũ, giữ cài đặt quản trị.
 * Mỗi phiên bản chỉ chạy một lần. Tin báo reset được gửi sau bằng announceRebirth.
 */
export function resetOnce(storage: DurableObjectStorage, approvedVersion = APPROVED_RESET_VERSION): boolean {
	const { kv, sql } = storage;
	if ((kv.get<number>(KEY) ?? 0) >= DATA_VERSION) {
		return false;
	}
	if (approvedVersion !== DATA_VERSION) {
		kv.put(KEY, DATA_VERSION);
		return false;
	}
	storage.transactionSync(() => {
		const tables = new Set(
			sql
				.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")
				.toArray()
				.map(({ name }) => name)
				.filter((name) => !name.startsWith("sqlite_") && !name.startsWith("_")),
		);
		const channels = noticeChannels(sql, tables);
		for (const name of tables) {
			if (!KEEP_TABLES.has(name)) {
				sql.exec(`DROP TABLE "${name}"`);
			}
		}
		if (tables.has("guild_options")) {
			sql.exec("DELETE FROM guild_options WHERE name IN ('next_drop', 'next_heaven', 'next_npc', 'next_omen_kind')"); // lịch sự kiện, không phải cài đặt
		}
		for (const [key] of Array.from(kv.list())) {
			if (!KEEP.has(key)) {
				kv.delete(key);
			}
		}
		if (channels.length > 0) {
			kv.put<Rebirth>(REBIRTH, { channels, tries: 0 });
		}
		kv.put(KEY, DATA_VERSION);
	});
	return true;
}

/** Báo thế giới vừa reset, đúng một lần mỗi kênh. Kênh gửi lỗi được thử lại ở lần gọi sau, tối đa 5 lần. */
export async function announceRebirth(
	kv: SyncKvStorage,
	send: (channelId: string) => Promise<unknown>,
): Promise<void> {
	const pending = kv.get<Rebirth>(REBIRTH);
	if (!pending) {
		return;
	}
	kv.delete(REBIRTH); // xóa trước để hai lượt chạy chồng nhau không gửi hai lần
	const failed: Array<string> = [];
	for (const channelId of pending.channels) {
		try {
			await send(channelId);
		} catch (error) {
			console.error("Không gửi được tin báo reset:", error);
			failed.push(channelId);
		}
	}
	if (failed.length > 0 && pending.tries + 1 < MAX_TRIES) {
		kv.put<Rebirth>(REBIRTH, { channels: failed, tries: pending.tries + 1 });
	}
}
