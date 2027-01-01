// Chuyển dữ liệu từ file SQLite của bot chạy trên máy sang Cloudflare.
// Dùng: node --env-file=<file chứa DISCORD_TOKEN> scripts/import.mjs <file .db> <địa chỉ Worker>
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { IMPORT_TABLES } from "../src/import-tables.js";

/** Đọc một snapshot, không sửa database nguồn. Ván cược/đấu giá đang dở được hủy và hoàn tài sản. */
export function buildImportData(db) {
	const has = (table) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
	if (!has("members") || !has("settings")) throw new Error("File nguồn không phải cơ sở dữ liệu XianxiaBot.");
	const all = (table) => has(table) ? db.prepare(`SELECT * FROM ${table}`).all() : [];
	const data = Object.fromEntries(IMPORT_TABLES.map((table) => [table, all(table)]));
	const key = (...parts) => JSON.stringify(parts);
	const people = new Map(data.members.map((row) => [key(row.guild_id, row.user_id), row]));
	const cultivators = new Map(data.cultivators.map((row) => [key(row.guild_id, row.user_id), row]));
	const items = new Map(data.inventory.map((row) => [key(row.guild_id, row.user_id, row.item), row]));
	const positive = (number) => Number.isSafeInteger(number) && number > 0;
	function refund(guild_id, user_id, amount) {
		if (!user_id || !positive(amount)) return;
		const id = key(guild_id, user_id);
		if (!people.has(id)) {
			const row = { guild_id, user_id, points: 0 };
			people.set(id, row);
			data.members.push(row);
		}
		people.get(id).points += amount;
	}
	for (const hand of all("hands")) refund(hand.guild_id, hand.user_id, hand.bet);
	for (const stake of all("stakes")) refund(stake.guild_id, stake.user_id, stake.amount);
	for (const auction of all("auctions")) {
		// Giá của NPC chưa từng bị trừ khỏi tài khoản người chơi.
		if (auction.bidder && positive(auction.price)) {
			refund(auction.guild_id, auction.bidder, auction.price);
			const row = cultivators.get(key(auction.guild_id, auction.bidder));
			if (row && auction.auto) row.auto_budget = (row.auto_budget ?? 0) + auction.price;
		}
		// Vật phẩm người bán đã bị lấy khỏi túi khi mở phiên, kể cả khi NPC đang dẫn giá.
		if (auction.seller && positive(auction.count)) {
			const id = key(auction.guild_id, auction.seller, auction.item);
			if (!items.has(id)) {
				const row = { guild_id: auction.guild_id, user_id: auction.seller, item: auction.item, count: 0 };
				items.set(id, row);
				data.inventory.push(row);
			}
			items.get(id).count += auction.count;
		}
	}
	return data;
}

async function main() {
	const [file, url] = process.argv.slice(2);
	if (!file || !url || !process.env.DISCORD_TOKEN) throw new Error("Cần file SQLite, địa chỉ Worker và DISCORD_TOKEN.");
	const endpoint = new URL("/import", url);
	if (endpoint.protocol !== "https:") throw new Error("Địa chỉ Worker phải dùng HTTPS.");
	const db = new DatabaseSync(file, { readOnly: true });
	let data;
	try {
		db.exec("BEGIN");
		data = buildImportData(db);
		db.exec("COMMIT");
	} finally {
		db.close();
	}
	const response = await fetch(endpoint, {
		method: "POST",
		headers: { Authorization: `Bot ${process.env.DISCORD_TOKEN}` },
		body: JSON.stringify(data),
	});
	const result = await response.text();
	console.log(response.status, result);
	process.exitCode = response.ok && !result.startsWith("Không nhập:") ? 0 : 1;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
