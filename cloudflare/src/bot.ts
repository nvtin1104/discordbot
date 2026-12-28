import {
	commandData,
	levelReply,
	option,
	requiredChannel,
	settingsReply,
	topReply,
} from "./commands.ts";
import { EPHEMERAL } from "./discord.ts";
import type {
	Channel,
	GuildCreate,
	Interaction,
	Member,
	Message,
	Rest,
	Role,
	User,
	VoiceState,
} from "./discord.ts";
import { Guild } from "./guild.ts";
import type { Person } from "./guild.ts";
import type { CheckIn, LevelUp, Store } from "./store.ts";
import type { XiDach } from "./xidach.ts";
import { checkInLines, createApi, createFeatures } from "../../src/features/index.js";
import { config } from "../../src/config.js";
import { COLOR, number } from "../../src/format.js";
import { levelFromXp } from "../../src/leveling.js";

// Tin nhắn thường, trả lời và lệnh. Các loại khác là thông báo hệ thống.
const USER_MESSAGE_TYPES = new Set([0, 19, 20, 23]);
const USER_JOIN = 7;

/** Toàn bộ hành vi của bot, không phụ thuộc cách nhận sự kiện. */
export class Bot {
	readonly guilds = new Map<string, Guild>();
	readonly features;
	/** Khi chưa có Server Members Intent thì dựa vào tin nhắn hệ thống báo có người vào. */
	membersIntent = false;
	private userId = "";
	private applicationId = "";

	constructor(
		private readonly store: Store,
		private readonly rest: Rest,
		private readonly xidach: XiDach,
		testing: { roll?: () => Array<number>; newDeck?: () => Array<unknown> } = {},
	) {
		const api = createApi((method: string, path: string, body?: unknown) =>
			rest.request(method, path, body),
		);
		this.features = createFeatures({ store, api, ...testing });
	}

	/** Xử lý một sự kiện Gateway. Không bao giờ ném lỗi. */
	async dispatch(type: string, data: unknown): Promise<void> {
		try {
			await this.handle(type, data);
		} catch (error) {
			console.error(`Lỗi khi xử lý ${type}:`, error);
		}
	}

	async tickVoice(): Promise<void> {
		for (const guild of this.guilds.values()) {
			for (const person of guild.eligibleVoice()) {
				const result = this.store.addXp(guild.id, person.id, config.voice.xpPerMinute);
				await this.levelUp(guild, person, result);
			}
		}
	}

	private async handle(type: string, data: unknown): Promise<void> {
		switch (type) {
			case "READY": {
				const ready = data as { user: User; application: { id: string } };
				this.userId = ready.user.id;
				this.applicationId = ready.application.id;
				this.guilds.clear();
				console.log(`Đã đăng nhập: ${ready.user.username}`);
				return;
			}
			case "GUILD_CREATE": {
				const created = data as GuildCreate;
				if (created.unavailable) {
					return;
				}
				this.guilds.set(created.id, new Guild(created, this.userId));
				await this.rest.setCommands(this.applicationId, created.id, commandData);
				return;
			}
			case "GUILD_DELETE":
				this.guilds.delete((data as { id: string }).id);
				return;
			case "MESSAGE_CREATE":
				await this.message(data as Message);
				return;
			case "GUILD_MEMBER_ADD": {
				const added = data as Member & { guild_id: string };
				const guild = this.guilds.get(added.guild_id);
				if (guild && added.user) {
					await this.features.joined(guild.id, guild.name, added.user);
				}
				return;
			}
			case "INTERACTION_CREATE":
				await this.interaction(data as Interaction);
				return;
			default:
				this.updateGuild(type, data);
		}
	}

	private updateGuild(type: string, data: unknown): void {
		const { guild_id: guildId, id } = data as { guild_id?: string; id?: string };
		const guild = this.guilds.get((type === "GUILD_UPDATE" ? id : guildId) ?? "");
		if (!guild) {
			return;
		}
		switch (type) {
			case "GUILD_UPDATE": {
				const updated = data as { name: string; afk_channel_id: string | null };
				guild.name = updated.name;
				guild.afkChannelId = updated.afk_channel_id;
				break;
			}
			case "GUILD_ROLE_CREATE":
			case "GUILD_ROLE_UPDATE": {
				const { role } = data as { role: Role };
				guild.roles.set(role.id, role);
				break;
			}
			case "GUILD_ROLE_DELETE":
				guild.roles.delete((data as { role_id: string }).role_id);
				break;
			case "CHANNEL_CREATE":
			case "CHANNEL_UPDATE": {
				const channel = data as Channel;
				guild.channels.set(channel.id, channel);
				break;
			}
			case "CHANNEL_DELETE":
				guild.channels.delete((data as Channel).id);
				break;
			case "GUILD_MEMBER_UPDATE": {
				const member = data as Member;
				if (member.user?.id === this.userId) {
					guild.setBotMember(member);
				}
				break;
			}
			case "VOICE_STATE_UPDATE":
				guild.setVoice(data as VoiceState);
				break;
			default:
		}
	}

	private async message(message: Message): Promise<void> {
		const guild = this.guilds.get(message.guild_id ?? "");
		const { author, member } = message;
		if (guild && message.type === USER_JOIN && !this.membersIntent) {
			await this.features.joined(guild.id, guild.name, author);
			return;
		}
		if (!guild || author.bot || message.webhook_id || !USER_MESSAGE_TYPES.has(message.type)) {
			return;
		}
		const { minXp, maxXp } = config.message;
		const xp = minXp + Math.floor(Math.random() * (maxXp - minXp + 1));
		const result: LevelUp | null = this.store.addMessageXp(guild.id, author.id, xp, Date.now());
		const person = { id: author.id, roles: member?.roles ?? [] };
		await this.levelUp(guild, person, result, message.channel_id);
	}

	private async interaction(interaction: Interaction): Promise<void> {
		const guild = this.guilds.get(interaction.guild_id ?? "");
		const { member, data } = interaction;
		if (!member?.user || !data) {
			return;
		}
		if (!guild) {
			await this.rest.reply(interaction, {
				content: "Bot đang khởi động, hãy thử lại sau vài giây.",
				flags: EPHEMERAL,
			});
			return;
		}
		const person = { id: member.user.id, roles: member.roles };
		if (interaction.type === 3) {
			if (data.custom_id?.startsWith("xidach:")) {
				await this.xidach.press(person.id, interaction);
				return;
			}
		}
		if (interaction.type === 2) {
			await this.command(guild, person, interaction);
			return;
		}
		await this.features.handle(interaction, guild);
	}

	private async command(guild: Guild, person: Person, interaction: Interaction): Promise<void> {
		const channelId = requiredChannel(this.store, guild, interaction);
		if (channelId) {
			await this.rest.reply(interaction, {
				content: `Hãy dùng lệnh ở <#${channelId}> nhé.`,
				flags: EPHEMERAL,
			});
			return;
		}
		if (await this.features.handle(interaction, guild)) {
			return;
		}
		switch (interaction.data?.name) {
			case "diemdanh":
				await this.checkIn(guild, person, interaction);
				break;
			case "level":
				await this.rest.reply(interaction, levelReply(this.store, guild, interaction));
				break;
			case "top":
				await this.rest.reply(interaction, topReply(this.store, guild, interaction));
				break;
			case "caidat":
				await this.rest.reply(interaction, settingsReply(this.store, guild, interaction));
				await this.features.settingsChanged(guild.id, person.id);
				break;
			case "xidach": {
				const bet = Number(option(interaction.data.options, "cuoc"));
				await this.xidach.start(guild.id, person.id, bet, interaction);
				break;
			}
			default:
		}
	}

	private async checkIn(guild: Guild, person: Person, interaction: Interaction): Promise<void> {
		const result: CheckIn | null = this.store.checkIn(guild.id, person.id, Date.now());
		const { points, streak, xp } = this.store.getMember(guild.id, person.id);
		if (!result) {
			await this.rest.reply(interaction, {
				content: `Hôm nay bạn đã điểm danh rồi. Chuỗi hiện tại: **${streak} ngày**. Quay lại sau 0h (giờ Việt Nam) nhé!`,
			});
			return;
		}
		const { levelUp } = result;
		const lines = [
			`Nhận **${number(result.points)} điểm** và **${config.attendance.xp} XP**.`,
			`🔥 Chuỗi: **${number(streak)} ngày**`,
		];
		if (levelUp.after > levelUp.before) {
			lines.push(
				`⬆️ Lên **level ${levelUp.after}**, thưởng thêm **${number(levelUp.reward)} điểm**`,
			);
		}
		lines.push(...checkInLines(result), `💰 Tổng điểm: **${number(points)}**`);
		try {
			await this.rest.reply(interaction, {
				embeds: [{ color: COLOR, title: "✅ Điểm danh thành công", description: lines.join("\n") }],
			});
		} finally {
			await this.features.checkedIn(guild.id, result, interaction.channel_id);
			await this.levelUp(guild, person, levelUp);
			// Bù role cho người đã đạt mốc trước khi admin cài role mốc.
			await this.syncRoles(guild, person, levelFromXp(xp).level);
		}
	}

	/** Thông báo và gán role khi vừa lên level. Không bao giờ ném lỗi. */
	private async levelUp(
		guild: Guild,
		person: Person,
		result: LevelUp | null,
		fallbackChannel?: string,
	): Promise<void> {
		if (!result || result.after <= result.before) {
			return;
		}
		await this.syncRoles(guild, person, result.after);
		const botChannel: string | null = this.store.getChannel(guild.id);
		const channelId = botChannel ?? fallbackChannel;
		if (!channelId || (botChannel && !guild.channels.has(botChannel))) {
			return;
		}
		try {
			await this.rest.send(channelId, {
				content: `🎉 <@${person.id}> đã lên **level ${result.after}** và nhận **${number(result.reward)} điểm**!`,
				allowed_mentions: { users: [person.id] },
			});
		} catch (error) {
			console.error(`[${guild.name}] Không gửi được thông báo lên level:`, error);
		}
	}

	/** Gán các role mốc thành viên đã đạt nhưng chưa có. Lỗi chỉ được ghi log. */
	private async syncRoles(guild: Guild, person: Person, level: number): Promise<void> {
		const rows: Array<{ level: number; role_id: string }> = this.store.getLevelRoles(guild.id);
		for (const { level: required, role_id: roleId } of rows) {
			if (required > level || person.roles.includes(roleId)) {
				continue;
			}
			const problem = guild.roleProblem(roleId);
			if (problem) {
				console.warn(`[${guild.name}] Bỏ qua role mốc level ${required}: ${problem}`);
				continue;
			}
			try {
				await this.rest.addRole(guild.id, person.id, roleId, `Đạt level ${required}`);
				person.roles.push(roleId);
			} catch (error) {
				console.error(`[${guild.name}] Không gán được role mốc level ${required}:`, error);
			}
		}
	}
}
