import { createStore } from "../../src/store/index.js";

export type MemberRow = { points: number; streak: number; last_day: string };
export type Cultivator = {
	realm: number;
	qi: number;
	root: number;
	physique: string;
	skills: Array<{ key: string; level: number }>;
};

/** Phần của createStore mà bản Cloudflare gọi trực tiếp, vì file gốc là JavaScript dùng chung với bản Node. */
export type Store = {
	hasRecentActivity(guildId: string, now: number): boolean;
	getMember(guildId: string, userId: string): MemberRow;
	getCultivator(guildId: string, userId: string): Cultivator;
	adjust(guildId: string, userId: string, amount: number): number;
	openHand(id: string, guildId: string, userId: string, bet: number): "ok" | "busy" | "poor";
	settleHand(id: string, payout: number): boolean;
	getChannel(guildId: string): string | null;
	setChannel(guildId: string, channelId: string | null): void;
	setOption(guildId: string, name: string, value: string | number | null): void;
	getRealmRoles(guildId: string): Array<{ realm: number; role_id: string }>;
	setRealmRole(guildId: string, realm: number, roleId: string): void;
	removeRealmRole(guildId: string, realm: number): boolean;
	npcs(guildId: string): Array<{ id: number; name: string }>;
	npcInfo(
		guildId: string,
		userId: string,
		id: number,
		now: number,
	): { bond: { points: number } } | null;
};

/** Bọc SQLite của Durable Object thành driver dùng chung cho store và import. */
export function storageDriver(storage: DurableObjectStorage) {
	const { sql } = storage;
	return {
		exec: (text: string) => sql.exec(text),
		prepare: (text: string) => ({
			run(...params: Array<unknown>) {
				sql.exec(text, ...params);
				return {
					// Chỉ hỏi khi cần, đa số câu ghi không xem kết quả. Phải đọc ngay sau run().
					get changes() {
						return sql.exec<{ changes: number }>("SELECT changes() AS changes").one().changes;
					},
				};
			},
			get: (...params: Array<unknown>) => sql.exec(text, ...params).toArray()[0],
			all: (...params: Array<unknown>) => sql.exec(text, ...params).toArray(),
		}),
		transaction: <T>(work: () => T) => storage.transactionSync(work),
		close() {},
	};
}

export function openStore(storage: DurableObjectStorage, random = Math.random): Store {
	return createStore(storageDriver(storage), random);
}
