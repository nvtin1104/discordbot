/** Tăng số này rồi deploy để xóa sạch dữ liệu thêm một lần nữa. KHÔNG tăng nếu không muốn mất dữ liệu. */
const DATA_VERSION = 3;
export const KEY = "dataVersion";
// Giữ bộ đếm đăng nhập, để không vượt giới hạn của Discord sau khi reset.
const KEEP = new Set([KEY, "health", "logins"]);

/** Xóa mọi bảng và ván đang chơi nếu dữ liệu thuộc phiên bản cũ. Mỗi phiên bản chỉ chạy một lần. */
export function resetOnce(storage: DurableObjectStorage): boolean {
	const { kv, sql } = storage;
	if ((kv.get<number>(KEY) ?? 0) >= DATA_VERSION) {
		return false;
	}
	storage.transactionSync(() => {
		const tables = sql
			.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")
			.toArray()
			.filter(({ name }) => !name.startsWith("sqlite_") && !name.startsWith("_"));
		for (const { name } of tables) {
			sql.exec(`DROP TABLE "${name}"`);
		}
		for (const [key] of Array.from(kv.list())) {
			if (!KEEP.has(key)) {
				kv.delete(key);
			}
		}
		kv.put(KEY, DATA_VERSION);
	});
	return true;
}
