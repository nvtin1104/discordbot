import type { DiscordJson, Interaction, Message, Reply } from "../src/discord.ts";
import { exports } from "cloudflare:workers";
import { runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
	clientIdFromToken,
	handleActivityApi,
	signSession,
	verifySession,
} from "../src/activity.ts";
import { Bot } from "../src/bot.ts";
import type { AiInput, RunAi } from "../src/bot.ts";
import { Rest } from "../src/discord.ts";
import { importData, isAuthorized } from "../src/import.ts";
import type { ImportData } from "../src/import.ts";
import { announceRebirth, DATA_VERSION, resetOnce } from "../src/reset.ts";
import { openStore } from "../src/store.ts";
import { XiDach } from "../src/xidach.ts";

type Sent = { how: string; to: string; data?: Reply };
const text = (sent: Sent | undefined): string => JSON.stringify(sent?.data ?? null);

/** Thay phần gọi mạng bằng danh sách những gì bot đã gửi. */
class FakeRest extends Rest {
	readonly sent: Array<Sent> = [];
	fail = false;
	constructor() {
		super("test");
	}
	override request(method: string, path: string, body?: unknown): Promise<DiscordJson> {
		if (this.fail) {
			return Promise.reject(new Error("mạng"));
		}
		const payload = body as { data?: Reply } | Reply | undefined;
		const data = payload && "data" in payload ? payload.data : (payload as Reply | undefined);
		this.sent.push({ how: method, to: path, data });
		return Promise.resolve({ id: `m${this.sent.length}` });
	}
	get last(): Sent | undefined {
		return this.sent.at(-1);
	}
}

const role = (id: string, position: number, permissions = "0", managed = false) => ({
	id,
	name: id,
	position,
	permissions,
	managed,
});
const SEND = String((1 << 10) | (1 << 11));
const guild = {
	id: "1",
	name: "Test",
	owner_id: "500",
	afk_channel_id: "90",
	roles: [
		role("1", 0, SEND),
		role("50", 5, String(1 << 28), true),
		role("51", 2),
		role("52", 9),
		role("53", 1, String(1 << 2)),
		role("54", 3, String(1 << 5)),
	],
	channels: [
		{ id: "10", type: 0, name: "chat" },
		{ id: "11", type: 0, name: "chào-mừng" },
		{
			id: "12",
			type: 0,
			permission_overwrites: [{ id: "1", type: 0, allow: "0", deny: String(1 << 11) }],
		},
	],
	members: [
		{ user: { id: "999", bot: true, username: "bot" }, roles: ["50"] },
		{ user: { id: "101", username: "a" }, roles: [] },
	],
	voice_states: [{ channel_id: "80", user_id: "101", deaf: false, self_deaf: false }],
};

const cards = (list: string) => list.split(" ").map((face) => ({ face, suit: "♠" }));
let counter = 0;

async function setup(
	name: string,
	work: (context: {
		bot: Bot;
		rest: FakeRest;
		xidach: XiDach;
		store: ReturnType<typeof openStore>;
		storage: DurableObjectStorage;
		run: (
			user: string,
			command: string,
			options?: Array<unknown>,
			channel?: string,
		) => Promise<string>;
		press: (user: string, action: string, id: string) => Promise<string>;
		restart: () => XiDach;
	}) => Promise<void>,
	deal = "5 6 K 8 9",
	runAi: RunAi | null = null,
) {
	const stub = exports.DiscordBot.getByName(name);
	await runInDurableObject(stub, async (_instance, { storage }) => {
		const store = openStore(storage, () => 0.5);
		// Coi như đã điểm danh, để tin tự điểm danh không chen vào các test khác. Xem `fresh`.
		for (const id of ["101", "102", "201", "202", "203"]) {
			storage.sql.exec(
				"INSERT INTO members (guild_id, user_id, last_day) VALUES ('1', ?, '9999-12-31')",
				id,
			);
		}
		const rest = new FakeRest();
		const newXiDach = () =>
			new XiDach(store, storage.kv, rest, () => {
				const [a, b, c, d, ...others] = cards(deal);
				return {
					player: [a, b],
					dealer: [c, d],
					deck: others.toReversed(),
					over: a.face === "A" && b.face === "K",
				};
			});
		const xidach = newXiDach();
		const bot = new Bot(store, rest, xidach, runAi);
		await bot.dispatch("READY", { user: { id: "999", username: "bot" }, application: { id: "7" } });
		await bot.dispatch("GUILD_CREATE", structuredClone(guild));
		const send = async (user: string, part: Partial<Interaction>, channel = "10") => {
			counter += 1;
			await bot.dispatch("INTERACTION_CREATE", {
				id: `i${counter}`,
				application_id: "7",
				token: `t${counter}`,
				guild_id: "1",
				channel_id: channel,
				member: { user: { id: user, username: `user${user}` }, roles: [], permissions: "32" },
				...part,
			});
			return text(rest.last);
		};
		await work({
			bot,
			rest,
			xidach,
			store,
			storage,
			run: (user, command, options = [], channel) =>
				send(user, { type: 2, data: { name: command, options: options as never } }, channel),
			press: (user, action, id) =>
				send(user, { type: 3, data: { custom_id: `xidach:${action}:${id}` } }),
			restart: newXiDach,
		});
	});
}

/** Cho mọi người được tự điểm danh lại từ đầu. */
const fresh = (storage: DurableObjectStorage) => storage.sql.exec("DELETE FROM members");
const authorized = (headers?: HeadersInit) =>
	isAuthorized(new Request("https://x/import", { headers }), "dung");
const handId = (reply: string): string => /xidach:hit:(\w+)/.exec(reply)?.[1] ?? "";
const bet = (value: number) => [{ name: "cuoc", value }];
const sub = (name: string, options: Array<unknown> = []) => [{ name, options }];

describe("lệnh", () => {
	it("đăng ký lệnh khi vào máy chủ", async () => {
		await setup("register", async ({ rest }) => {
			expect(rest.sent.slice(0, 2).map(({ to }) => to)).toEqual([
				"/applications/7/commands",
				"/applications/7/guilds/1/commands",
			]);
			await Promise.resolve();
		});
	});

	it("tự điểm danh một lần mỗi ngày, xem hồ sơ và bảng xếp hạng", async () => {
		await setup("checkin", async ({ run, storage }) => {
			fresh(storage);
			expect(await run("101", "hoso")).toMatch(/tự động điểm danh, nhận \*\*100 linh thạch/);
			expect(await run("101", "hoso")).toMatch(/Luyện Khí tầng 1/);
			expect(await run("101", "top", [{ name: "loai", value: "linhthach" }])).toMatch(
				/<@101>: 100 linh thạch/,
			);
		});
	});

	it("chỉ nhận lệnh ở kênh bot, trừ /caidat", async () => {
		await setup("gate", async ({ bot, run, store, storage }) => {
			expect(await run("101", "caidat", sub("kenh", [{ name: "kenh", value: "12" }]))).toMatch(
				/chưa có quyền/,
			);
			expect(await run("101", "caidat", sub("kenh", [{ name: "kenh", value: "11" }]))).toMatch(
				/Đã đặt/,
			);
			expect(await run("101", "hoso")).toMatch(/Hãy dùng lệnh ở <#11>/);
			expect(await run("101", "caidat", sub("xem"))).toMatch(/<#11>/);
			fresh(storage);
			expect(await run("101", "hoso", [], "11")).toMatch(/tự động điểm danh/);
			await bot.dispatch("CHANNEL_DELETE", { id: "11", guild_id: "1", type: 0 });
			// Người thứ hai điểm danh nên tin cuối cùng là tin báo máy chủ đủ mục tiêu.
			expect(await run("102", "hoso")).toMatch(/Đủ \*\*2 người\*\* điểm danh/);
			expect(store.getMember("1", "102").streak).toBe(1);
		});
	});

	it("role mốc: từ chối role có quyền, role trên bot, role của bot khác", async () => {
		await setup("roles", async ({ run, store }) => {
			const set = (roleId: string) =>
				run(
					"101",
					"caidat",
					sub("role-moc", [
						{ name: "canhgioi", value: 1 },
						{ name: "role", value: roleId },
					]),
				);
			expect(await set("53")).toMatch(/quyền riêng/);
			expect(await set("52")).toMatch(/nằm trên role này/);
			expect(await set("50")).toMatch(/quản lý/);
			expect(store.getRealmRoles("1")).toHaveLength(0);
			expect(await set("51")).toMatch(/sẽ nhận/);
			expect(await run("101", "caidat", sub("xoa-moc", [{ name: "canhgioi", value: 1 }]))).toMatch(
				/Đã bỏ/,
			);
		});
	});
});

describe("linh khí", () => {
	it("xóa tin người nhắn ở kênh thông báo đã khóa, không đụng kênh khác và tin của bot", async () => {
		await setup("clean", async ({ bot, rest, store }) => {
			const say = async (channel: string, isBot = false) => {
				rest.sent.length = 0;
				await bot.dispatch("MESSAGE_CREATE", {
					id: "m9",
					guild_id: "1",
					channel_id: channel,
					type: 0,
					author: { id: "101", username: "a", bot: isBot },
					member: { roles: [] },
				});
				return rest.sent.filter(({ how }) => how === "DELETE").map(({ to }) => to);
			};
			store.setOption("1", "notice_channel", "12"); // kênh 12 khóa chat với @everyone
			expect(await say("12", true)).toEqual([]);
			expect(await say("12")).toEqual(["/channels/12/messages/m9"]);
			expect(store.getCultivator("1", "101").qi).toBe(0);
			rest.fail = true; // thiếu quyền xóa thì vẫn không tính linh khí
			await say("12");
			rest.fail = false;
			expect(store.getCultivator("1", "101").qi).toBe(0);
			store.setOption("1", "notice_channel", "11"); // kênh thông báo nhưng chưa khóa
			expect(await say("11")).toEqual([]);
			store.setOption("1", "notice_channel", "12");
			store.setChannel("1", "12"); // cũng là kênh bot
			expect(await say("12")).toEqual([]);
		});
	});

	it("tin nhắn: chờ 60 giây, bỏ qua bot, lên tầng thì thông báo", async () => {
		await setup("message", async ({ bot, rest, store }) => {
			const say = (id: string, isBot = false) =>
				bot.dispatch("MESSAGE_CREATE", {
					guild_id: "1",
					channel_id: "10",
					type: 0,
					author: { id, username: id, bot: isBot },
					member: { roles: [] },
				});
			await say("101");
			const { qi } = store.getCultivator("1", "101");
			expect(qi).toBeGreaterThanOrEqual(750);
			await say("101");
			expect(store.getCultivator("1", "101").qi).toBe(qi);
			await say("103", true);
			expect(store.getCultivator("1", "103").qi).toBe(0);
			// Không để sự kiện nhóm chen vào.
			store.setOption("1", "next_drop", Date.now() + 365 * 86_400_000);
			for (let i = 0; i < 600 && rest.sent.length === 2; i += 1) {
				await bot.features.chatted("1", "101", "10", Date.now() + (i + 1) * 60_000);
			}
			expect(rest.last?.to).toBe("/channels/10/messages");
			expect(text(rest.last)).toMatch(/Luyện Khí tầng 4/);
		});
	});

	it("gán role mốc khi điểm danh", async () => {
		await setup("milestone", async ({ rest, run, store, storage }) => {
			store.setRealmRole("1", 0, "51");
			store.setRealmRole("1", 1, "53");
			fresh(storage);
			await run("101", "hoso");
			const roles = rest.sent.filter(({ to }) => to.includes("/roles/"));
			expect(roles.map(({ to }) => to)).toEqual(["/guilds/1/members/101/roles/51"]);
		});
	});

	it("voice: bỏ bot và kênh AFK, một mình hoặc tắt tiếng được một nửa", async () => {
		await setup("voice", async ({ bot, store }) => {
			const join = (id: string, channel: string | null, deaf = false, isBot = false) =>
				bot.dispatch("VOICE_STATE_UPDATE", {
					guild_id: "1",
					user_id: id,
					channel_id: channel,
					deaf: false,
					self_deaf: deaf,
					member: { user: { id, username: id, bot: isBot }, roles: [] },
				});
			const qi = (id: string) => store.getCultivator("1", id).qi;
			await join("201", "80", true);
			await join("202", "80", false, true);
			await join("203", "90");
			await bot.tickVoice();
			const half = qi("101");
			expect(half).toBeGreaterThanOrEqual(250);
			expect(qi("201")).toBe(half);
			expect(qi("202")).toBe(0);
			expect(qi("203")).toBe(0);
			await join("201", "80");
			await bot.tickVoice();
			const groupTotal = qi("101");
			expect(groupTotal).toBeGreaterThan(half * 3); // tu luyện chung được thưởng thêm
			expect(qi("201")).toBe(groupTotal);
			await bot.dispatch("VOICE_STATE_UPDATE", {
				guild_id: "1",
				user_id: "201",
				channel_id: "80",
				deaf: false,
				self_deaf: false,
				self_mute: true,
				self_stream: true,
				member: { user: { id: "201", username: "201" }, roles: [] },
			});
			expect(bot.guilds.get("1")?.idlePeople()).toEqual([
				{ id: "101", rate: 1, talk: true, live: false, room: "80", roomPeers: 2 },
				{ id: "201", rate: 1, talk: false, live: true, room: "80", roomPeers: 2 },
			]);
			await join("201", null);
			await bot.tickVoice();
			expect(qi("201")).toBe(groupTotal);
		});
	});
});

describe("xì dách", () => {
	it("chơi hết ván, chỉ trả thưởng một lần, giấu bài úp", async () => {
		await setup("play", async ({ run, press, store }) => {
			expect(await run("101", "xidach", bet(50))).toMatch(/không đủ linh thạch/);
			store.adjust("1", "101", 50);
			const opened = await run("101", "xidach", bet(50));
			expect(opened).not.toMatch(/8♠/);
			expect(await run("101", "xidach", bet(10))).toMatch(/một ván chưa xong/);
			const id = handId(opened);
			expect(await press("102", "hit", id)).toMatch(/không phải ván của bạn/);
			await press("101", "stand", id); // mới 11 điểm, chưa được dằn
			expect(store.getMember("1", "101").points).toBe(0);
			await press("101", "hit", id); // 20
			expect(await press("101", "stand", id)).toMatch(/Bạn thắng/);
			expect(store.getMember("1", "101").points).toBe(100);
			expect(await press("101", "stand", id)).toMatch(/đã kết thúc/);
			expect(store.getMember("1", "101").points).toBe(100);
		});
	});

	it("ván dở còn nguyên sau khi khởi động lại và tự kết thúc khi hết giờ", async () => {
		await setup(
			"timeout",
			async ({ run, rest, restart, store }) => {
				store.adjust("1", "101", 50);
				await run("101", "xidach", bet(10));
				const after = restart();
				const deadline = after.nextDeadline();
				expect(deadline).toBeGreaterThan(Date.now() + 100_000);
				await after.expire(deadline - 1);
				expect(store.getMember("1", "101").points).toBe(40);
				await after.expire(deadline);
				expect(rest.last?.to).toMatch(/^\/webhooks\/7\/t\d+\/messages\/@original$/);
				expect(text(rest.last)).toMatch(/Bạn thắng/);
				expect(store.getMember("1", "101").points).toBe(60);
				expect(after.nextDeadline()).toBe(Infinity);
			},
			"K 9 K 8",
		);
	});

	it("không gửi được bài thì hoàn cược", async () => {
		await setup("refund", async ({ run, rest, store, xidach }) => {
			store.adjust("1", "101", 50);
			rest.fail = true;
			await run("101", "xidach", bet(10));
			expect(store.getMember("1", "101").points).toBe(50);
			expect(xidach.nextDeadline()).toBe(Infinity);
		});
	});
});

describe("tính năng dùng chung", () => {
	it("dị tượng chờ Presence người thật và thưởng sự kiện chính cả tu sĩ offline", async () => {
		await setup("events-presence-stats", async ({ bot, rest, store, storage }) => {
			const now = Date.now();
			bot.presenceIntent = true;
			await bot.dispatch("VOICE_STATE_UPDATE", {
				guild_id: "1",
				user_id: "101",
				channel_id: null,
				deaf: false,
				self_deaf: false,
			});
			for (const user of ["101", "102"]) {
				store.getCultivator("1", user);
			}
			storage.sql.exec(
				"UPDATE cultivators SET qi = 100, active_at = ? WHERE guild_id = '1' AND user_id = '101'",
				now,
			);
			storage.sql.exec("UPDATE cultivators SET qi = 100 WHERE guild_id = '1' AND user_id = '102'");
			storage.sql.exec(
				"INSERT INTO worlds (guild_id, qi, rewarded) VALUES ('1', 200, 1) ON CONFLICT DO UPDATE SET qi = excluded.qi",
			);
			store.setOption("1", "next_heaven", now);
			store.setOption("1", "next_omen_kind", "linh_trieu");
			await bot.features.tick(now);
			expect(storage.sql.exec("SELECT COUNT(*) AS count FROM omens").one()).toEqual({ count: 0 });
			await bot.dispatch("PRESENCE_UPDATE", {
				guild_id: "1",
				user: { id: "999", bot: true },
				status: "online",
			});
			await bot.features.tick(now + 300_000);
			expect(storage.sql.exec("SELECT COUNT(*) AS count FROM omens").one()).toEqual({ count: 0 });
			await bot.dispatch("PRESENCE_UPDATE", { guild_id: "1", user: { id: "101" }, status: "idle" });
			await bot.features.tick(now + 600_000);
			expect(storage.sql.exec("SELECT kind FROM omens WHERE guild_id = '1'").one()).toEqual({
				kind: "linh_trieu",
			});
			await bot.dispatch("PRESENCE_UPDATE", {
				guild_id: "1",
				user: { id: "101" },
				status: "offline",
			});
			// Sự kiện nhóm đã hoàn tất vẫn phát quà cho người vắng mặt.
			storage.sql.exec(
				"INSERT INTO world_events (id, guild_id, channel_id, points, expires_at) VALUES ('test-stat', '1', '10', 10, ?)",
				now + 600_001,
			);
			storage.sql.exec("INSERT INTO event_members VALUES ('test-stat', '101')");
			await bot.features.tick(now + 600_001);
			expect(
				storage.sql
					.exec("SELECT khi_van FROM cultivators WHERE guild_id = '1' AND user_id = '102'")
					.one(),
			).toEqual({ khi_van: 1 });
			expect(rest.sent.some((entry) => text(entry).includes("Khí vận vĩnh viễn"))).toBe(true);
			expect(
				storage.sql.exec("SELECT scope FROM stat_reward_days WHERE guild_id = '1'").one(),
			).toEqual({ scope: "world:khi_van" });
		});
	});

	it("linh mạch: khai thác và cộng hưởng không nhận trùng trên Durable Object", async () => {
		await setup("world-veins", async ({ bot, rest, run, store, storage }) => {
			storage.sql.exec(
				"INSERT INTO worlds (guild_id, qi, rewarded) VALUES ('1', 1500000, 2) ON CONFLICT DO UPDATE SET qi = excluded.qi, rewarded = 2",
			);
			for (const user of ["101", "102", "201"]) {
				store.getCultivator("1", user);
				storage.sql.exec(
					"UPDATE cultivators SET active_at = ? WHERE guild_id = '1' AND user_id = ?",
					Date.now(),
					user,
				);
			}
			const press = async (user: string, action: string, values?: Array<string>) => {
				await bot.dispatch("INTERACTION_CREATE", {
					id: `vein-${++counter}`,
					application_id: "7",
					token: "p",
					type: 3,
					guild_id: "1",
					channel_id: "10",
					member: { user: { id: user, username: user }, roles: [], permissions: "0" },
					data: { custom_id: `thegioi:${action}`, values },
				});
				return text(rest.last);
			};
			expect(await run("101", "thegioi")).toContain("thegioi:mach");
			expect(await press("101", "mach")).toContain("thegioi:harvest");
			for (const user of ["101", "102", "201"]) {
				expect(await press(user, "harvest", ["linh_mach_tinh_sa"])).toContain("Đã khai thác");
			}
			expect(await press("101", "bonus")).toContain("Đã nhận cộng hưởng");
			expect(await press("101", "bonus")).toContain("đã nhận phần này");
			expect(
				storage.sql
					.exec(
						"SELECT count FROM inventory WHERE guild_id = '1' AND user_id = '101' AND item = 'linh_mach_tinh_sa'",
					)
					.one(),
			).toEqual({ count: 4 });
			expect(storage.sql.exec("SELECT COUNT(*) AS count FROM world_harvests").one()).toEqual({
				count: 3,
			});
		});
	});

	it("chào thành viên mới một lần, theo intent hoặc tin nhắn hệ thống", async () => {
		await setup("welcome", async ({ bot, rest, store }) => {
			const user = { id: "300", username: "moi" };
			store.setOption("1", "welcome_channel", "10");
			await bot.dispatch("MESSAGE_CREATE", {
				guild_id: "1",
				channel_id: "10",
				type: 7,
				author: user,
			});
			expect(text(rest.last)).toMatch(
				/Chào mừng người chơi <@300> đến với thế giới.*100 linh thạch/,
			);
			bot.membersIntent = true;
			await bot.dispatch("GUILD_MEMBER_ADD", { guild_id: "1", user, roles: [] });
			expect(text(rest.last)).not.toMatch(/100 linh thạch/);
			expect(store.getMember("1", "300").points).toBe(200); // quà chào mừng và điểm danh, mỗi thứ một lần
		});
	});

	it("tạo kênh setup, rồi đổi kênh trên bảng", async () => {
		await setup("panel", async ({ bot, rest, run }) => {
			await run("101", "caidat", sub("setup"));
			expect(rest.sent.some(({ to }) => to === "/guilds/1/channels")).toBe(true);
			expect(text(rest.last)).toMatch(/đã sẵn sàng/);
			const press = async (channel: string, permissions = "32") => {
				await bot.dispatch("INTERACTION_CREATE", {
					id: `p${channel}${permissions}`,
					application_id: "7",
					token: "p",
					type: 3,
					guild_id: "1",
					member: { user: { id: "101", username: "a" }, roles: [], permissions },
					data: { custom_id: "setup:welcome", values: [channel] },
				});
				return text(rest.last);
			};
			expect(await press("12")).toMatch(/chưa có quyền/);
			expect(await press("11", "0")).toMatch(/Manage Server/);
			expect(await press("11")).toMatch(/kênh chào mừng: <#11>/);
		});
	});

	it("ván nhóm hết giờ thì hoàn cược", async () => {
		await setup("group", async ({ bot, run, store }) => {
			store.adjust("1", "101", 50);
			expect(await run("101", "banxidach", bet(10))).toMatch(/Bàn xì dách/);
			expect(store.getMember("1", "101").points).toBe(40);
			await bot.features.tick(bot.features.nextDeadline());
			expect(store.getMember("1", "101").points).toBe(50);
			expect(bot.features.nextDeadline()).toBe(Infinity);
		});
	});
});

describe("reset dữ liệu", () => {
	it("giữ dữ liệu nếu version cũ hoặc mất marker mà không duyệt reset", async () => {
		await setup("reset-safe", async ({ storage, store }) => {
			store.adjust("1", "101", 500);
			storage.kv.delete("dataVersion");
			expect(resetOnce(storage)).toBe(false);
			expect(store.getMember("1", "101").points).toBe(500);
			expect(storage.kv.get("dataVersion")).toBe(DATA_VERSION);
			storage.kv.put("dataVersion", DATA_VERSION - 1);
			expect(resetOnce(storage, DATA_VERSION + 1)).toBe(false);
			expect(store.getMember("1", "101").points).toBe(500);
		});
	});
	it("xóa sạch người chơi đúng một lần, giữ cài đặt kênh và bộ đếm đăng nhập, báo thế giới hủy diệt", async () => {
		await setup("reset", async ({ storage, store }) => {
			expect(resetOnce(storage)).toBe(false); // đã chạy khi bot khởi động
			store.adjust("1", "101", 500);
			store.setChannel("1", "10");
			store.setOption("1", "notice_channel", "11");
			store.setOption("1", "next_drop", 5);
			store.setChannel("2", "20");
			storage.kv.put("logins", { day: "x", count: 3 });
			storage.kv.put("hand:1", {});
			storage.kv.delete("dataVersion");
			expect(resetOnce(storage, DATA_VERSION)).toBe(true);
			const fresh = openStore(storage);
			expect(fresh.getMember("1", "101").points).toBe(0);
			expect(fresh.getChannel("1")).toBe("10");
			expect(storage.sql.exec("SELECT name FROM guild_options").toArray()).toEqual([
				{ name: "notice_channel" },
			]);
			const told: Array<string> = [];
			let broken = true;
			const send = (channelId: string): Promise<void> => {
				if (broken && channelId === "20") {
					return Promise.reject(new Error("mạng"));
				}
				told.push(channelId);
				return Promise.resolve();
			};
			await announceRebirth(storage.kv, send);
			expect(told).toEqual(["11"]);
			broken = false;
			await announceRebirth(storage.kv, send);
			await announceRebirth(storage.kv, send);
			expect(told).toEqual(["11", "20"]);
			expect(storage.kv.get("logins")).toEqual({ day: "x", count: 3 });
			expect(storage.kv.get("hand:1")).toBeUndefined();
			fresh.adjust("1", "101", 5);
			expect(resetOnce(storage)).toBe(false);
			expect(fresh.getMember("1", "101").points).toBe(5);
		});
	});
});

describe("nhập dữ liệu", () => {
	it("rollback toàn bộ khi một dòng dữ liệu nhập không hợp lệ", async () => {
		await setup("import-rollback", async ({ storage, store }) => {
			fresh(storage);
			const data: ImportData = {
				members: [{ guild_id: "1", user_id: "5", points: 100 }],
				settings: [],
				level_roles: [],
				inventory: [{ guild_id: "1", user_id: "5", item: "tu_khi", count: -1 }],
			};
			expect(() => importData(storage, data)).toThrow();
			expect(store.getMember("1", "5").points).toBe(0);
			expect(storage.sql.exec("SELECT COUNT(*) AS count FROM members").one()).toEqual({ count: 0 });
		});
	});
	it("chỉ nhập khi chưa có thành viên", async () => {
		await setup("import", async ({ storage, store }) => {
			fresh(storage);
			const member = { guild_id: "1", user_id: "5", xp: 50, points: 100, streak: 1 };
			const data: ImportData = {
				members: [{ ...member, last_day: "2026-12-28", last_message_at: 0 }],
				settings: [{ guild_id: "1", channel_id: "10" }],
				level_roles: [],
				inventory: [{ guild_id: "1", user_id: "5", item: "truc_co", count: 2 }],
				realm_roles: [{ guild_id: "1", realm: 2, role_id: "51" }],
				cultivators: [
					{ guild_id: "1", user_id: "5", realm: 1, qi: 1000, root: 0 },
					{
						guild_id: "1",
						user_id: "6",
						realm: 1,
						qi: 1000,
						root: 0,
						technique: "kim_1",
						will_bonus: 8,
						brew_count: 5,
					},
				],
				gear: [
					{ id: 1, guild_id: "1", user_id: "6", slot: "ao", grade: 0, durability: 30, worn: 0 },
				],
				techniques: [{ guild_id: "1", user_id: "6", technique: "kim_1", exp: 70 }],
				skills: [{ guild_id: "1", user_id: "6", skill: "kim_1", exp: 5 }],
				loadouts: [{ guild_id: "1", user_id: "6", element: "kim", slot: 1, skill: "kim_1" }],
				formulas: [{ guild_id: "1", user_id: "6", formula: "truc_co", exp: 90, successes: 2 }],
				worlds: [{ guild_id: "1", qi: 999, rewarded: 1 }],
				world_harvests: [
					{ guild_id: "1", user_id: "5", day: "2026-12-28", item: "linh_mach_tinh_sa", bonus: 1 },
				],
				stat_reward_days: [{ guild_id: "1", scope: "world:ngo_tinh", day: "2026-12-28" }],
				npcs: [
					{
						id: 7,
						guild_id: "1",
						name: "Lý Vô Cực",
						gioi_tinh: 1,
						tinh_cach: 1,
						tinh_cach_phu: 2,
						race: "yeu",
					},
				],
				npc_bonds: [
					{
						guild_id: "1",
						npc_id: 7,
						user_id: "6",
						points: 90,
						affection: 0,
						grudge: 12,
						nhan_duyen: 5,
					},
					{ guild_id: "1", npc_id: 7, user_id: "5", points: 20 },
				],
				user_bonds: [
					{ guild_id: "1", first: "5", second: "6", points: 18, affection: 3, grudge: -1 },
				],
			};
			expect(importData(storage, data)).toMatch(/Đã nhập 1/);
			expect(store.getMember("1", "5").points).toBe(100);
			// Bản cũ chưa có công pháp thì linh khí được đổi sang thang khó hơn.
			expect(store.getCultivator("1", "5").qi).toBe(2024);
			expect(store.getCultivator("1", "6").qi).toBe(1000);
			expect(store.getCultivator("1", "5").physique).toBe("pham");
			expect(store.getCultivator("1", "5").root).toBe(1); // Tứ linh căn
			expect(store.getCultivator("1", "6").skills).toEqual([{ key: "kim_1", level: 1 }]);
			const [old] = storage.sql
				.exec<{ durability: number }>("SELECT durability FROM gear WHERE id = 1")
				.toArray();
			expect(old?.durability).toBe(60); // độ bền tối đa đã gấp đôi
			expect(store.getChannel("1")).toBe("10");
			expect(store.getRealmRoles("1")).toHaveLength(1);
			expect(store.npcInfo("1", "6", 7, Date.now())?.bond.points).toBe(90);
			expect(
				storage.sql
					.exec("SELECT will_bonus, brew_count FROM cultivators WHERE user_id = '6'")
					.one(),
			).toEqual({ will_bonus: 8, brew_count: 5 });
			expect(storage.sql.exec("SELECT race FROM npcs WHERE id = 7").one()).toEqual({ race: "yeu" });
			expect(
				storage.sql
					.exec(
						"SELECT affection, grudge, nhan_duyen FROM npc_bonds WHERE npc_id = 7 AND user_id = '6'",
					)
					.one(),
			).toEqual({ affection: 0, grudge: 12, nhan_duyen: 5 });
			expect(
				storage.sql
					.exec("SELECT affection FROM npc_bonds WHERE npc_id = 7 AND user_id = '5'")
					.one(),
			).toEqual({ affection: 20 });
			expect(storage.sql.exec("SELECT affection, grudge FROM user_bonds").one()).toEqual({
				affection: 3,
				grudge: 0,
			});
			expect(
				storage.sql.exec("SELECT exp, successes FROM formulas WHERE user_id = '6'").one(),
			).toEqual({ exp: 90, successes: 2 });
			expect(storage.sql.exec("SELECT qi FROM worlds WHERE guild_id = '1'").one()).toEqual({
				qi: 999,
			});
			expect(
				storage.sql.exec("SELECT day, item, bonus FROM world_harvests WHERE user_id = '5'").one(),
			).toEqual({ day: "2026-12-28", item: "linh_mach_tinh_sa", bonus: 1 });
			expect(storage.sql.exec("SELECT scope, day FROM stat_reward_days").one()).toEqual({
				scope: "world:ngo_tinh",
				day: "2026-12-28",
			});
			expect(store.npcs("1")).toHaveLength(12); // bổ sung cho đủ số
			expect(importData(storage, data)).toMatch(/Không nhập/);
			await Promise.resolve();
		});
	});

	it("cần đúng token", async () => {
		expect(await authorized()).toBe(false);
		expect(await authorized({ Authorization: "Bot sai" })).toBe(false);
		expect(await authorized({ Authorization: "Bot dung" })).toBe(true);
	});
});

const fakeAi = (inputs: Array<AiInput>): RunAi => {
	const args = JSON.stringify({ muc: "kenh_chao_mung", gia_tri: "#Chào mừng" });
	const call = { function: { name: "doi_cai_dat", arguments: args } };
	return (_model, input) => {
		inputs.push(input);
		const answer = JSON.stringify(input.tools).includes("doi_cai_dat")
			? { tool_calls: [call] }
			: { content: "Chào đạo hữu" };
		return Promise.resolve({
			choices: [{ message: answer }],
			usage: { prompt_tokens: 10, completion_tokens: 10 },
		});
	};
};

describe("trợ lý AI", () => {
	const bot = { id: "999", username: "bot", bot: true };
	const message = (part: Partial<Message>): Message => ({
		id: "77",
		guild_id: "1",
		channel_id: "10",
		type: 0,
		author: { id: "101", username: "a" },
		member: { roles: [] },
		mentions: [bot],
		content: "<@999> đổi kênh chào mừng",
		...part,
	});

	it("chỉ gọi AI khi được tag, không trả lời bot khác", async () => {
		const inputs: Array<AiInput> = [];
		await setup(
			"ai-mention",
			async (context) => {
				const send = (part: Partial<Message>) =>
					context.bot.dispatch("MESSAGE_CREATE", message(part));
				await send({ mentions: [] });
				await send({ mentions: [{ id: "101", username: "a" }] });
				await send({ author: { id: "5", username: "b", bot: true } });
				expect(inputs).toHaveLength(0);
				await send({});
				expect(inputs).toHaveLength(1);
				expect(inputs[0]?.tools).toHaveLength(1);
				expect(inputs[0]?.messages.at(-1)?.content).toBe("đổi kênh chào mừng");
				expect(text(context.rest.last)).toContain("Chào đạo hữu");
			},
			undefined,
			fakeAi(inputs),
		);
	});

	it("biết ID lệnh và quyền dùng lệnh của người hỏi", async () => {
		await setup(
			"ai-commands",
			async ({ bot: target, rest }) => {
				const request = rest.request.bind(rest);
				rest.request = async (method, path, body) => {
					const result = await request(method, path, body);
					const registered: DiscordJson = JSON.parse('[{ "id": "88", "name": "hoso" }]');
					return path.endsWith("/guilds/1/commands") ? registered : result;
				};
				const allow = String((1n << 10n) | (1n << 11n) | (1n << 31n));
				const roles = guild.roles.map((item) =>
					item.id === "1" ? { ...item, permissions: allow } : item,
				);
				const deny = [{ id: "51", type: 0, allow: "0", deny: String(1n << 31n) }];
				const channels = guild.channels.map((item) =>
					item.id === "10" ? { ...item, permission_overwrites: deny } : item,
				);
				await target.dispatch("GUILD_CREATE", { ...guild, roles, channels });
				const typed = { content: "/hoso <@999>" };
				await target.dispatch("MESSAGE_CREATE", message(typed));
				expect(text(rest.last)).toContain("</hoso:88>");
				await target.dispatch("MESSAGE_CREATE", message({ ...typed, member: { roles: ["51"] } }));
				expect(text(rest.last)).toContain("Use Application Commands");
			},
			undefined,
			fakeAi([]),
		);
	});

	it("quản trị theo role hoặc chủ máy chủ soạn được bản nháp, tìm đúng kênh", async () => {
		const inputs: Array<AiInput> = [];
		await setup(
			"ai-admin",
			async ({ bot: target, rest }) => {
				await target.dispatch("MESSAGE_CREATE", message({ member: { roles: ["54"] } }));
				expect(text(rest.last)).toContain("Thành: <#11>");
				await target.dispatch("MESSAGE_CREATE", message({ author: { id: "500", username: "c" } }));
				expect(text(rest.last)).toContain("ai:ok:");
			},
			undefined,
			fakeAi(inputs),
		);
	});
});

describe("Discord Activity API", () => {
	it("ký và xác thực session token HMAC-SHA256, tách được clientId từ token", async () => {
		const token = await signSession(
			{
				userId: "42",
				guildId: "g-act",
				username: "Thanh Vân",
				avatar: null,
				exp: Date.now() + 60_000,
			},
			"test-secret",
		);
		const verified = await verifySession(token, "test-secret");
		expect(verified?.userId).toBe("42");
		expect(verified?.username).toBe("Thanh Vân");
		expect(await verifySession(`${token}x`, "test-secret")).toBeNull();
		expect(await verifySession(token, "wrong-secret")).toBeNull();
		expect(clientIdFromToken(`${btoa("123456789012345678")}.abc.xyz`)).toBe("123456789012345678");
	});

	it("phục vụ /api/activity/config, chế độ demo và state/action có xác thực trên Durable Object", async () => {
		const stub = exports.DiscordBot.getByName("activity-test");
		const env = {
			DISCORD_TOKEN: `${btoa("987654321098765432")}.x.y`,
			DISCORD_CLIENT_SECRET: "secret-1",
		};

		const cfgRes = await handleActivityApi(
			new Request("https://act.test/api/activity/config"),
			env,
			stub,
		);
		expect(cfgRes.status).toBe(200);
		const cfg = await cfgRes.json<{ clientId: string; oauthEnabled: boolean }>();
		expect(cfg.clientId).toBe("987654321098765432");
		expect(cfg.oauthEnabled).toBe(true);

		const demoRes = await handleActivityApi(
			new Request("https://act.test/api/activity/state?demo=1"),
			env,
			stub,
		);
		expect(demoRes.status).toBe(200);
		const demo = await demoRes.json<{ mode: string; world: { veins: Array<unknown> } }>();
		expect(demo.mode).toBe("demo");
		expect(demo.world.veins.length).toBe(6);

		const sessionToken = await signSession(
			{
				userId: "u-act",
				guildId: "g-act",
				username: "Đạo Hữu Test",
				avatar: null,
				exp: Date.now() + 60_000,
			},
			env.DISCORD_CLIENT_SECRET,
		);
		const liveRes = await handleActivityApi(
			new Request("https://act.test/api/activity/state?guild_id=g-act", {
				headers: { Authorization: `Bearer ${sessionToken}` },
			}),
			env,
			stub,
		);
		expect(liveRes.status).toBe(200);
		const live = await liveRes.json<{
			mode: string;
			user: { name: string };
			cultivator: { attributes: Array<unknown>; equipmentSlots: Array<unknown> };
			world: { veins: Array<unknown> };
		}>();
		expect(live.mode).toBe("live");
		expect(live.user.name).toBe("Đạo Hữu Test");
		expect(live.cultivator.attributes.length).toBe(4);
		expect(live.cultivator.equipmentSlots.length).toBe(9);
		expect(live.world.veins.length).toBe(6);
		const wrongGuild = await handleActivityApi(
			new Request("https://act.test/api/activity/action", {
				method: "POST",
				headers: { Authorization: `Bearer ${sessionToken}` },
				body: JSON.stringify({
					guildId: "another",
					action: "join_secret_realm",
					payload: { eventId: "a" },
				}),
			}),
			env,
			stub,
		);
		expect(wrongGuild.status).toBe(403);

		const unauthAct = await handleActivityApi(
			new Request("https://act.test/api/activity/action", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					guildId: "g-act",
					action: "raise_stat",
					payload: { stat: "can_cot" },
				}),
			}),
			env,
			stub,
		);
		expect(unauthAct.status).toBe(401);
	});

	it("Worker chuyển đủ payload mới (gearId, slot, requestId) và chống bấm đúp trên Durable Object", async () => {
		const stub = exports.DiscordBot.getByName("activity-gear-test");
		const env = {
			DISCORD_TOKEN: `${btoa("987654321098765432")}.x.y`,
			DISCORD_CLIENT_SECRET: "secret-2",
		};
		const sessionToken = await signSession(
			{
				userId: "u-gear",
				guildId: "g-gear",
				username: "Kiếm Tu",
				avatar: null,
				exp: Date.now() + 60_000,
			},
			env.DISCORD_CLIENT_SECRET,
		);

		const postAction = (action: string, payload: Record<string, unknown>, guildId = "g-gear") =>
			handleActivityApi(
				new Request("https://act.test/api/activity/action", {
					method: "POST",
					headers: {
						Authorization: `Bearer ${sessionToken}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ guildId, action, payload }),
				}),
				env,
				stub,
			);

		// Khởi tạo nhân vật qua state và chèn sẵn 1 mũ Phàm phẩm + 2 Tụ Khí Đan + Huyền Thiết + linh thạch trong DO.
		await handleActivityApi(
			new Request("https://act.test/api/activity/state?guild_id=g-gear", {
				headers: { Authorization: `Bearer ${sessionToken}` },
			}),
			env,
			stub,
		);

		let gearId = 0;
		await runInDurableObject(stub, async (_instance, { storage }) => {
			storage.sql.exec(
				"INSERT INTO gear (guild_id, user_id, slot, grade, level, durability, worn) VALUES ('g-gear', 'u-gear', 'mu', 0, 0, 120, 0)",
			);
			const row = storage.sql
				.exec<{ id: number }>("SELECT id FROM gear WHERE guild_id = 'g-gear' AND user_id = 'u-gear' AND slot = 'mu'")
				.one();
			gearId = row.id;
			storage.sql.exec(
				"INSERT INTO inventory (guild_id, user_id, item, count) VALUES ('g-gear', 'u-gear', 'tu_khi', 2)",
			);
			storage.sql.exec(
				"INSERT INTO inventory (guild_id, user_id, item, count) VALUES ('g-gear', 'u-gear', 'huyen_thiet', 5)",
			);
			storage.sql.exec("UPDATE members SET points = 1000 WHERE guild_id = 'g-gear' AND user_id = 'u-gear'");
			await Promise.resolve();
		});

		// Mặc trang bị truyền gearId + requestId.
		const wearRes = await postAction("wear_gear", { gearId, requestId: "do-req-1" });
		expect(wearRes.status).toBe(200);
		const wearData = await wearRes.json<{ ok: boolean; state: { cultivator: { equipmentSlots: Array<{ slot: string; equipped: { id: number } | null }> } } }>();
		expect(wearData.ok).toBe(true);
		expect(wearData.state.cultivator.equipmentSlots.find((s) => s.slot === "mu")?.equipped?.id).toBe(gearId);

		// Bấm đúp cùng requestId bị chặn.
		const dupRes = await postAction("wear_gear", { gearId, requestId: "do-req-1" });
		expect(dupRes.status).toBe(400);
		const dupData = await dupRes.json<{ ok: boolean; duplicate?: boolean }>();
		expect(dupData.ok).toBe(false);
		expect(dupData.duplicate).toBe(true);

		// Nâng cấp món truyền slot.
		const upRes = await postAction("upgrade_gear", { slot: "mu", requestId: "do-req-2" });
		expect(upRes.status).toBe(200);

		// Tháo trang bị truyền slot.
		const offRes = await postAction("take_off_gear", { slot: "mu", requestId: "do-req-3" });
		expect(offRes.status).toBe(200);

		// Bán trang bị truyền gearId.
		const sellRes = await postAction("sell_gear", { gearId, requestId: "do-req-4" });
		expect(sellRes.status).toBe(200);

		// Dùng đan + bấm đúp cùng requestId chỉ trừ 1 viên.
		const use1 = await postAction("use_item", { item: "tu_khi", requestId: "do-req-5" });
		expect(use1.status).toBe(200);
		const useDup = await postAction("use_item", { item: "tu_khi", requestId: "do-req-5" });
		expect(useDup.status).toBe(400);
		const useDupData = await useDup.json<{ state: { cultivator: { bag: { items: Array<{ key: string; count: number }> } } } }>();
		expect(useDupData.state.cultivator.bag.items.find((i) => i.key === "tu_khi")?.count).toBe(1);

		// Sai guild bị chặn 403.
		const wrongGuild = await postAction("use_item", { item: "tu_khi", requestId: "do-req-6" }, "other-g");
		expect(wrongGuild.status).toBe(403);

		// load_lure trên Durable Object: thành công, bấm đúp, sai guild.
		await runInDurableObject(stub, async (_instance, { storage }) => {
			storage.sql.exec(
				"INSERT INTO inventory (guild_id, user_id, item, count) VALUES ('g-gear', 'u-gear', 'phu_thuong', 3)",
			);
			await Promise.resolve();
		});
		const lureOk = await postAction("load_lure", { item: "phu_thuong", requestId: "do-lure-1" });
		expect(lureOk.status).toBe(200);
		const lureData = await lureOk.json<{ ok: boolean; state: { cultivator: { lureSlot: { count: number } } } }>();
		expect(lureData.ok).toBe(true);
		expect(lureData.state.cultivator.lureSlot.count).toBe(3);

		const lureDup = await postAction("load_lure", { item: "phu_thuong", requestId: "do-lure-1" });
		expect(lureDup.status).toBe(400);
		const lureDupData = await lureDup.json<{ ok: boolean; duplicate?: boolean }>();
		expect(lureDupData.duplicate).toBe(true);

		const lureWrongGuild = await postAction("load_lure", { item: "phu_thuong", requestId: "do-lure-2" }, "other-g");
		expect(lureWrongGuild.status).toBe(403);
	});
});
