import { commandData, option, requiredChannel, settingsReply } from "./commands.ts";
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
import type { Store } from "./store.ts";
import type { XiDach } from "./xidach.ts";
import { createApi, createFeatures } from "../../src/features/index.js";
import { REALMS } from "../../src/realms.js";

// Tin nhắn thường, trả lời và lệnh. Các loại khác là thông báo hệ thống.
const USER_MESSAGE_TYPES = new Set([0, 19, 20, 23]);
const USER_JOIN = 7;

type RoleTarget = { guildId: string; userId: string; realm: number; roles: Array<string> };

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
		this.features = createFeatures({
			store,
			api,
			syncRoles: (target: RoleTarget) => this.syncRoles(target),
			...testing,
		});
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
			await this.features.idled(guild.id, guild.idlePeople());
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
				// Bot đăng ký lệnh riêng cho từng máy chủ, nên lệnh chung còn sót từ trước sẽ bị hiện trùng.
				await this.rest.request("PUT", `/applications/${this.applicationId}/commands`, []);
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
		const { author } = message;
		if (guild && message.type === USER_JOIN && !this.membersIntent) {
			await this.features.joined(guild.id, guild.name, author);
			return;
		}
		if (!guild || author.bot || message.webhook_id || !USER_MESSAGE_TYPES.has(message.type)) {
			return;
		}
		await this.features.chatted(guild.id, author.id, message.channel_id);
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
		const userId = member.user.id;
		if (interaction.type === 3) {
			if (data.custom_id?.startsWith("xidach:")) {
				await this.xidach.press(userId, interaction);
				return;
			}
		}
		if (interaction.type === 2) {
			await this.command(guild, userId, interaction);
			return;
		}
		await this.features.handle(interaction, guild);
	}

	private async command(guild: Guild, userId: string, interaction: Interaction): Promise<void> {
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
			case "caidat":
				await this.rest.reply(interaction, settingsReply(this.store, guild, interaction));
				await this.features.settingsChanged(guild.id, userId);
				break;
			case "xidach": {
				const bet = Number(option(interaction.data.options, "cuoc"));
				await this.xidach.start(guild.id, userId, bet, interaction);
				break;
			}
			default:
		}
	}

	/** Gán các role mốc thành viên đã đạt nhưng chưa có. Lỗi chỉ được ghi log. */
	private async syncRoles({ guildId, userId, realm, roles }: RoleTarget): Promise<void> {
		const guild = this.guilds.get(guildId);
		if (!guild) {
			return;
		}
		for (const { realm: required, role_id: roleId } of this.store.getRealmRoles(guildId)) {
			if (required > realm || roles.includes(roleId)) {
				continue;
			}
			const name = REALMS[required]?.name ?? "";
			const problem = guild.roleProblem(roleId);
			if (problem) {
				console.warn(`[${guild.name}] Bỏ qua role mốc ${name}: ${problem}`);
				continue;
			}
			try {
				await this.rest.addRole(guildId, userId, roleId, `Đạt cảnh giới ${name}`);
			} catch (error) {
				console.error(`[${guild.name}] Không gán được role mốc ${name}:`, error);
			}
		}
	}
}
