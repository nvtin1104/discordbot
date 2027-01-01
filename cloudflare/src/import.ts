import { QI_ROUNDING, repairDatabase } from "../../src/store/cultivation/schema.js";
import { config } from "../../src/config.js";
import { OLD_DURABILITY_RATE } from "../../src/store/gear.js";
import { DEFAULT_ROOT } from "../../src/rules/realms.js";
import { IMPORT_TABLES } from "./import-tables.js";
import { storageDriver } from "./store.ts";

type Row = Record<string, string | number | null>;
export type ImportData = {
	members: Array<Row>;
	settings: Array<Row>;
	level_roles: Array<Row>;
} & Partial<Record<(typeof IMPORT_TABLES)[number], Array<Row>>>;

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
		for (const table of IMPORT_TABLES) {
			const rows = data[table] ?? [];
			if (!rows.length) {
				continue;
			}
			// Tên bảng cố định, tên cột lấy từ schema đích, không lấy từ payload.
			const fields = sql
				.exec<{ name: string }>(`PRAGMA table_info(${table})`)
				.toArray()
				.map(({ name }) => name);
			if (!fields.length) {
				throw new Error(`Thiếu bảng nhập: ${table}`);
			}
			for (const source of rows) {
				// Đề nghị linh căn từ trước khi có phẩm cấp không dùng được nữa.
				if (
					table === "offers" &&
					source["kind"] === "root" &&
					!String(source["value"]).includes("root_grade")
				) {
					continue;
				}
				const row =
					table === "cultivators"
						? upgrade(source)
						: table === "gear"
							? upgradeGear(source)
							: { ...source };
				// Chỉ bổ sung thiện cảm khi dữ liệu nguồn chưa có cột mới.
				if ((table === "npc_bonds" || table === "user_bonds") && row["affection"] === undefined) {
					row["affection"] = Math.max(0, Number(row["points"] ?? 0));
				}
				// File cũ có thể thiếu cột mới, khi đó dùng giá trị mặc định của bảng.
				const columns = fields.filter(
					(column) => Object.hasOwn(row, column) && row[column] !== undefined,
				);
				if (!columns.length) {
					throw new Error(`Dòng dữ liệu không hợp lệ: ${table}`);
				}
				const marks = columns.map(() => "?").join(", ");
				sql.exec(
					`INSERT OR REPLACE INTO ${table} (${columns.join(", ")}) VALUES (${marks})`,
					...columns.map((column) => row[column] ?? null),
				);
			}
		}
		// Store đã mở trước khi nhập: sửa ngay trong cùng transaction thay vì chờ lần khởi động sau.
		repairDatabase(
			{ sql: storageDriver(storage).prepare, transaction: <T>(work: () => T) => work() },
			{ force: true },
		);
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
	// Kiểu DOM dùng chung với Activity thiếu phần mở rộng này của Workers.
	const subtle = crypto.subtle;
	return (
		"timingSafeEqual" in subtle &&
		typeof subtle.timingSafeEqual === "function" &&
		subtle.timingSafeEqual(given, expected)
	);
}
