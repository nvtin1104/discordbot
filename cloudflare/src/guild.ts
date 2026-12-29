import { PERMISSION } from "./discord.ts";
import type { Channel, GuildCreate, Member, Role, VoiceState } from "./discord.ts";
import { config } from "../../src/config.js";

type Voice = { channelId: string; deaf: boolean; bot: boolean; mute: boolean; live: boolean };

const ALL = ~0n;
const TEXT_CHANNEL = 0;

const plain = (text: string): string => text.normalize("NFC").trim().toLowerCase();

function onlyMatch(
	items: Array<{ id: string; name?: string }>,
	id: string,
	name: string,
): string | null {
	const matches = items.filter((item) => item.id === id);
	const found = matches.length ? matches : items.filter((item) => plain(item.name ?? "") === name);
	return found.length === 1 ? (found[0]?.id ?? null) : null;
}

/** Trạng thái một máy chủ, dựng lại từ GUILD_CREATE mỗi lần đăng nhập. */
export class Guild {
	readonly id: string;
	name: string;
	afkChannelId: string | null;
	ownerId: string | undefined;
	readonly roles = new Map<string, Role>();
	readonly channels = new Map<string, Channel>();
	/** ID các lệnh đã đăng ký, theo tên. Rỗng cho đến khi đăng ký xong. */
	commandIds: Record<string, string> = {};
	private readonly voice = new Map<string, Voice>();
	private botRoles: Array<string> = [];

	constructor(
		data: GuildCreate,
		private readonly botId: string,
	) {
		this.id = data.id;
		this.name = data.name;
		this.afkChannelId = data.afk_channel_id;
		this.ownerId = data.owner_id;
		for (const role of data.roles) {
			this.roles.set(role.id, role);
		}
		for (const channel of data.channels) {
			this.channels.set(channel.id, channel);
		}
		const members = new Map(data.members.map((member) => [member.user?.id, member]));
		this.setBotMember(members.get(botId));
		for (const state of data.voice_states) {
			this.setVoice(state, members.get(state.user_id));
		}
	}

	setBotMember(member: Member | undefined): void {
		if (member) {
			this.botRoles = member.roles;
		}
	}

	setVoice(state: VoiceState, member = state.member): void {
		if (!state.channel_id || !member) {
			this.voice.delete(state.user_id);
			return;
		}
		this.voice.set(state.user_id, {
			channelId: state.channel_id,
			deaf: state.deaf || state.self_deaf,
			bot: member.user?.bot ?? false,
			mute: Boolean(state.mute || state.self_mute || state.suppress),
			live: Boolean(state.self_stream || state.self_video),
		});
	}

	/** Những người đang treo voice. Ở một mình hoặc tắt tiếng thì `rate` thấp hơn. */
	idlePeople(): Array<{ id: string; rate: number; talk: boolean; live: boolean }> {
		const { minPeople, idleRate } = config.voice;
		const people = [...this.voice].filter(
			([, { bot, channelId }]) => !bot && channelId !== this.afkChannelId,
		);
		const active = (id: string): number =>
			people.filter(([, { channelId, deaf }]) => channelId === id && !deaf).length;
		return people.map(([id, { channelId, deaf, mute, live }]) => {
			const together = !deaf && active(channelId) >= minPeople;
			return { id, rate: together ? 1 : idleRate, talk: together && !mute, live };
		});
	}

	/** Quyền của bot, tính cả quyền riêng của kênh nếu có. */
	botPermissions(channel?: Channel): bigint {
		return this.permissions(this.botId, this.botRoles, channel);
	}

	/** Thành viên có xem, nhắn tin và dùng lệnh được ở kênh này không. Không rõ kênh (chủ đề) thì coi như được. */
	canCommand(userId: string, roles: Array<string>, channelId: string): boolean {
		const needed = PERMISSION.ViewChannel | PERMISSION.SendMessages | PERMISSION.UseCommands;
		const channel = this.channels.get(channelId);
		return (
			!channel ||
			userId === this.ownerId ||
			(this.permissions(userId, roles, channel) & needed) === needed
		);
	}

	private permissions(userId: string, roles: Array<string>, channel?: Channel): bigint {
		let permissions = 0n;
		for (const id of [this.id, ...roles]) {
			permissions |= BigInt(this.roles.get(id)?.permissions ?? 0);
		}
		if (permissions & PERMISSION.Administrator) {
			return ALL;
		}
		const overwrites = channel?.permission_overwrites ?? [];
		const apply = (matching: typeof overwrites): void => {
			const deny = matching.reduce((bits, item) => bits | BigInt(item.deny), 0n);
			const allow = matching.reduce((bits, item) => bits | BigInt(item.allow), 0n);
			permissions = (permissions & ~deny) | allow;
		};
		apply(overwrites.filter((item) => item.id === this.id));
		apply(overwrites.filter((item) => roles.includes(item.id)));
		apply(overwrites.filter((item) => item.id === userId));
		return permissions;
	}

	/** Thành viên có quyền Manage Server không. Tin nhắn không kèm sẵn quyền nên phải tự tính. */
	isAdmin(userId: string, roles: Array<string>): boolean {
		if (userId === this.ownerId) {
			return true;
		}
		const permissions = [this.id, ...roles].reduce(
			(bits, id) => bits | BigInt(this.roles.get(id)?.permissions ?? 0),
			0n,
		);
		return (permissions & (PERMISSION.Administrator | PERMISSION.ManageGuild)) !== 0n;
	}

	/** Tìm kênh chữ theo `<#id>`, ID hoặc tên. Null nếu không có hoặc trùng tên. */
	findChannel(text: string): string | null {
		const channels = [...this.channels.values()].filter(({ type }) => type === TEXT_CHANNEL);
		const name = plain(text.replace(/^#/, "")).replaceAll(/\s+/g, "-");
		return onlyMatch(channels, /^<#(\d+)>$/.exec(text)?.[1] ?? text, name);
	}

	/** Tìm role theo `<@&id>`, ID hoặc tên. Null nếu không có hoặc trùng tên. */
	findRole(text: string): string | null {
		const id = /^<@&(\d+)>$/.exec(text)?.[1] ?? text;
		return onlyMatch([...this.roles.values()], id, plain(text.replace(/^@/, "")));
	}

	hasChannel(id: string): boolean {
		return this.channels.has(id);
	}

	/** Kênh có tắt quyền gửi tin của @everyone không. */
	isLocked(id: string): boolean {
		const everyone = this.channels.get(id)?.permission_overwrites?.find((item) => item.id === this.id);
		return (BigInt(everyone?.deny ?? 0) & PERMISSION.SendMessages) !== 0n;
	}

	/** Bot xem và gửi được tin nhắn ở kênh này không. */
	canSend(id: string): boolean {
		const needed = PERMISSION.ViewChannel | PERMISSION.SendMessages;
		const channel = this.channels.get(id);
		return channel !== undefined && (this.botPermissions(channel) & needed) === needed;
	}

	/** Vì sao không thể dùng role này làm role mốc, hoặc null nếu dùng được. */
	roleProblem(roleId: string): string | null {
		const role = this.roles.get(roleId);
		if (!role) {
			return "Role đã bị xóa.";
		}
		if (role.id === this.id || role.managed) {
			return "Role này do Discord hoặc bot khác quản lý.";
		}
		const everyone = BigInt(this.roles.get(this.id)?.permissions ?? 0);
		if (BigInt(role.permissions) & ~everyone) {
			return "Role này có quyền riêng, không nên phát tự động theo cảnh giới.";
		}
		if (!(this.botPermissions() & PERMISSION.ManageRoles) || !this.isBelowBot(role)) {
			return "Bot cần quyền Manage Roles và role của bot phải nằm trên role này.";
		}
		return null;
	}

	private isBelowBot(role: Role): boolean {
		return this.botRoles.some((id) => {
			const own = this.roles.get(id);
			if (!own) {
				return false;
			}
			// Cùng vị trí thì role có ID nhỏ hơn đứng trên.
			return own.position === role.position
				? BigInt(own.id) < BigInt(role.id)
				: own.position > role.position;
		});
	}
}
