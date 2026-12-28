import { createStore } from "../../src/store.js";

export type LevelUp = { before: number; after: number; reward: number };
export type MemberRow = { xp: number; points: number; streak: number; last_day: string };

export type CheckIn = {
	streak: number;
	points: number;
	milestone: number;
	server: {
		streak: number;
		count: number;
		goal: number;
		bonus: number;
		done: boolean;
		reached: boolean;
	};
	levelUp: LevelUp;
};

/** Kiểu của createStore, vì file gốc là JavaScript dùng chung với bản Node. */
export type Store = {
	getMember(guildId: string, userId: string): MemberRow;
	addXp(guildId: string, userId: string, amount: number): LevelUp;
	addMessageXp(guildId: string, userId: string, amount: number, now: number): LevelUp | null;
	checkIn(guildId: string, userId: string, now: number): CheckIn | null;
	top(guildId: string, by: "points" | "xp"): Array<{ user_id: string; xp: number; points: number }>;
	openHand(id: string, guildId: string, userId: string, bet: number): "ok" | "busy" | "poor";
	settleHand(id: string, payout: number): boolean;
	getChannel(guildId: string): string | null;
	setChannel(guildId: string, channelId: string | null): void;
	setOption(guildId: string, name: string, value: string | number | null): void;
	getLevelRoles(guildId: string): Array<{ level: number; role_id: string }>;
	setLevelRole(guildId: string, level: number, roleId: string): void;
	removeLevelRole(guildId: string, level: number): boolean;
};

/** Bọc SQLite của Durable Object thành driver mà createStore cần. */
export function openStore(storage: DurableObjectStorage): Store {
	const { sql } = storage;
	return createStore({
		exec: (text: string) => sql.exec(text),
		prepare: (text: string) => ({
			run(...params: Array<unknown>) {
				sql.exec(text, ...params);
				return sql.exec<{ changes: number }>("SELECT changes() AS changes").one();
			},
			get: (...params: Array<unknown>) => sql.exec(text, ...params).toArray()[0],
			all: (...params: Array<unknown>) => sql.exec(text, ...params).toArray(),
		}),
		transaction: <T>(work: () => T) => storage.transactionSync(work),
		close() {},
	});
}
