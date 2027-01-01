import { DurableObject } from "cloudflare:workers";
import { handleActivityApi } from "./activity.ts";
import type { ActivitySnapshot, ActivityPayload } from "./activity.ts";
import { Bot } from "./bot.ts";
import { Rest } from "./discord.ts";
import { FATAL_CODES, Gateway } from "./gateway.ts";
import { importData, isAuthorized } from "./import.ts";
import type { ImportData } from "./import.ts";
import { KEY as DATA_VERSION_KEY, REBIRTH_MESSAGE, announceRebirth, resetOnce } from "./reset.ts";
import { openStore } from "./store.ts";
import { XiDach } from "./xidach.ts";
import { vietnamDay } from "../../src/rules/attendance.js";
import { SCHEMA_VERSION } from "../../src/store/cultivation/schema.js";
import { createActivity, gatewayIntents } from "../../src/features/index.js";

const MINUTE_MS = 60_000;
// Discord cho 1000 lần đăng nhập mỗi ngày và thu hồi token nếu vượt, nên dừng sớm hơn nhiều.
const MAX_LOGINS_PER_DAY = 300;

type Health = { starts: number; closes: Array<{ at: number; code: number; reason: string }> };
type Logins = { day: string; count: number };

/** Giữ kết nối Discord và chạy bot. Chỉ có một đối tượng, tên "main". */
export class DiscordBot extends DurableObject<Env> {
	// Phải chạy trước khi mở store, vì store tạo lại các bảng.
	private readonly wasReset = resetOnce(this.ctx.storage);
	private readonly store = openStore(this.ctx.storage);
	private readonly activity = createActivity({ store: this.store });
	private readonly rest = new Rest(this.env.DISCORD_TOKEN);
	private readonly xidach = new XiDach(this.store, this.ctx.storage.kv, this.rest);
	private readonly bot = new Bot(this.store, this.rest, this.xidach, (model, input, options) =>
		this.env.AI.run(model, input, options),
	);
	private readonly gateway = new Gateway(this.env.DISCORD_TOKEN, {
		onDispatch: (type, data) => {
			if (type === "READY" || type === "RESUMED") {
				this.failures = 0;
			}
			this.ctx.waitUntil(this.bot.dispatch(type, data).then(() => this.schedule()));
		},
		onClose: (code, reason) => {
			this.bot.connected = false;
			this.closed(code, reason);
		},
	});
	private readonly health: Health;
	private connecting = false;
	private stopped = false;
	private failures = 0;
	private retryAt = 0;
	private lastVoiceTick = Date.now();

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		if (this.wasReset) {
			console.log("Đã reset toàn bộ dữ liệu của bot.");
		}
		this.health = ctx.storage.kv.get<Health>("health") ?? { starts: 0, closes: [] };
		this.health.starts += 1;
		ctx.storage.kv.put("health", this.health);
	}

	/** Bảo đảm bot đang chạy, trả về tình trạng (không có dữ liệu riêng tư). */
	async status() {
		await this.run();
		return {
			connected: this.gateway.open,
			stopped: this.stopped,
			guilds: this.bot.guilds.size,
			dataVersion: this.ctx.storage.kv.get<number>(DATA_VERSION_KEY),
			schemaVersion: SCHEMA_VERSION,
			loginsToday: this.logins().count,
			...this.health,
			now: Date.now(),
		};
	}

	importData(data: ImportData): string {
		return importData(this.ctx.storage, data);
	}

	activityMeta(): { applicationId: string; guilds: Array<{ id: string; name: string }> } {
		return {
			applicationId: this.bot.applicationId,
			guilds: [...this.bot.guilds.values()].map((guild) => ({ id: guild.id, name: guild.name })),
		};
	}

	activityState(
		guildId: string,
		userId: string,
		meta: { userName?: string; userAvatar?: string | null } = {},
	): ActivitySnapshot {
		const guild = this.bot.guilds.get(guildId);
		const names = guild ? Object.fromEntries(guild.memberNames.entries()) : {};
		if (meta.userName) {
			names[userId] = meta.userName;
		}
		return this.activity.snapshot(guildId, userId, Date.now(), {
			mode: "live",
			guildName: guild?.name,
			userName: meta.userName,
			userAvatar: meta.userAvatar ?? null,
			names,
		});
	}

	activityAction(
		guildId: string,
		userId: string,
		action: string,
		payload: ActivityPayload = {},
		meta: { userName?: string; userAvatar?: string | null } = {},
	): { ok: boolean; message: string; state: ActivitySnapshot } {
		const guild = this.bot.guilds.get(guildId);
		const names = guild ? Object.fromEntries(guild.memberNames.entries()) : {};
		if (meta.userName) {
			names[userId] = meta.userName;
		}
		return this.activity.act(guildId, userId, action, payload, Date.now(), {
			mode: "live",
			guildName: guild?.name,
			userName: meta.userName,
			userAvatar: meta.userAvatar ?? null,
			names,
		});
	}

	override async alarm(): Promise<void> {
		await this.run();
	}

	/** Không ném lỗi: alarm lỗi nhiều lần sẽ bị Cloudflare bỏ hẳn. */
	private async run(): Promise<void> {
		const now = Date.now();
		// Đặt lịch trước, để có lỗi giữa chừng thì phút sau vẫn chạy lại.
		await this.ctx.storage.setAlarm(now + MINUTE_MS);
		try {
			await announceRebirth(this.ctx.storage.kv, (channelId) =>
				this.rest.request("POST", `/channels/${channelId}/messages`, REBIRTH_MESSAGE),
			);
			await this.bot.features.rollbackEarlyNewYear2027();
			await this.bot.features.announceNewYear2027(now);
			await this.xidach.expire(now);
			await this.bot.features.tick(now);
			if (this.gateway.open && now - this.lastVoiceTick >= MINUTE_MS - 1000) {
				this.lastVoiceTick = now;
				await this.bot.tickVoice();
			}
			await this.login(now);
		} catch (error) {
			console.error("Lỗi khi chạy định kỳ:", error);
		}
		await this.schedule();
	}

	private async login(now: number): Promise<void> {
		if (this.gateway.open || this.connecting || this.stopped || now < this.retryAt) {
			return;
		}
		if (!this.gateway.resumable) {
			const { day, count } = this.logins();
			if (count >= MAX_LOGINS_PER_DAY) {
				console.error("Đã đăng nhập quá nhiều lần hôm nay, tạm dừng đến ngày mai.");
				return;
			}
			this.ctx.storage.kv.put<Logins>("logins", { day, count: count + 1 });
		}
		this.connecting = true;
		try {
			if (!this.gateway.resumable) {
				const granted = await gatewayIntents((method: string, path: string) =>
					this.rest.request(method, path),
				);
				this.gateway.membersIntent = granted.members;
				this.bot.membersIntent = granted.members;
				this.gateway.presenceIntent = granted.presence;
				this.bot.presenceIntent = granted.presence;
			}
			await this.gateway.connect();
		} catch (error) {
			console.error("Không kết nối được Discord:", error);
			this.delayRetry();
		} finally {
			this.connecting = false;
		}
	}

	private closed(code: number, reason: string): void {
		console.warn("Mất kết nối Discord:", code, reason);
		this.health.closes = [...this.health.closes, { at: Date.now(), code, reason }].slice(-20);
		this.ctx.storage.kv.put("health", this.health);
		if (FATAL_CODES.has(code)) {
			this.stopped = true;
			console.error("Discord từ chối cấu hình của bot, hãy kiểm tra DISCORD_TOKEN.");
			return;
		}
		this.delayRetry();
		this.ctx.waitUntil(this.schedule());
	}

	private delayRetry(): void {
		// Discord yêu cầu chờ 1-5 giây trước khi đăng nhập lại.
		const delay = Math.min(2000 * 2 ** this.failures, MINUTE_MS) + Math.random() * 3000;
		this.failures += 1;
		this.retryAt = Date.now() + delay;
	}

	/** Kéo alarm sớm lên nếu có ván sắp hết giờ hoặc cần kết nối lại. */
	private async schedule(): Promise<void> {
		const { storage } = this.ctx;
		const retry = this.gateway.open || this.connecting || this.stopped ? Infinity : this.retryAt;
		const wanted = Math.max(
			Math.min(this.xidach.nextDeadline(), this.bot.features.nextDeadline(), retry),
			Date.now(),
		);
		const current = (await storage.getAlarm()) ?? Infinity;
		if (Math.min(wanted, Date.now() + MINUTE_MS) < current) {
			await storage.setAlarm(Math.min(wanted, Date.now() + MINUTE_MS));
		}
	}

	private logins(): Logins {
		const day = vietnamDay(Date.now());
		const saved = this.ctx.storage.kv.get<Logins>("logins");
		return saved?.day === day ? saved : { day, count: 0 };
	}
}

export default {
	async fetch(request, env, ctx) {
		const { pathname } = new URL(request.url);
		const bot = ctx.exports.DiscordBot.getByName("main");
		if (pathname === "/status" && request.method === "GET") {
			return Response.json(await bot.status());
		}
		if (pathname.startsWith("/api/activity/")) {
			return handleActivityApi(request, env, bot);
		}
		if (pathname === "/import" && request.method === "POST") {
			if (!(await isAuthorized(request, env.DISCORD_TOKEN))) {
				return new Response("Unauthorized", { status: 401 });
			}
			const result = await bot.importData(await request.json<ImportData>());
			return new Response(result, { status: result.startsWith("Không nhập:") ? 409 : 200 });
		}
		return new Response("Not found", { status: 404 });
	},
	// Bật bot sau khi deploy và bật lại nếu vì lý do gì đó nó đã dừng.
	async scheduled(_controller, _env, ctx) {
		await ctx.exports.DiscordBot.getByName("main").status();
	},
} satisfies ExportedHandler<Env>;
