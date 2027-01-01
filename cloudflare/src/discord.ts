/** Phần dữ liệu Discord mà bot dùng tới, theo tài liệu API v10. */

export type User = {
	id: string;
	bot?: boolean;
	username: string;
	global_name?: string | null;
	avatar?: string | null;
};
export type Member = {
	user?: User;
	roles: Array<string>;
	permissions?: string;
	joined_at?: string;
};
export type Role = {
	id: string;
	name: string;
	position: number;
	permissions: string;
	managed: boolean;
};
export type Channel = {
	id: string;
	type: number;
	name?: string;
	parent_id?: string | null;
	permission_overwrites?: Array<{ id: string; type: number; allow: string; deny: string }>;
};
export type VoiceState = {
	guild_id?: string;
	channel_id: string | null;
	user_id: string;
	deaf: boolean;
	self_deaf: boolean;
	mute?: boolean;
	self_mute?: boolean;
	suppress?: boolean;
	self_stream?: boolean;
	self_video?: boolean;
	member?: Member;
};
export type Presence = { guild_id?: string; user: { id: string; bot?: boolean }; status: string };
export type GuildCreate = {
	id: string;
	name: string;
	afk_channel_id: string | null;
	owner_id?: string;
	roles: Array<Role>;
	channels: Array<Channel>;
	members: Array<Member>;
	voice_states: Array<VoiceState>;
	presences?: Array<Presence>;
	unavailable?: boolean;
};
export type Message = {
	id: string;
	/** Discord chỉ gửi nội dung khi bot được tag, vì bot không xin Message Content Intent. */
	content?: string;
	mentions?: Array<User>;
	referenced_message?: Message | null;
	guild_id?: string;
	channel_id: string;
	author: User;
	member?: Member;
	webhook_id?: string;
	type: number;
};
export type Option = { name: string; value?: string | number; options?: Array<Option> };
export type Interaction = {
	id: string;
	application_id: string;
	type: number;
	token: string;
	guild_id?: string;
	channel_id?: string;
	channel?: Channel;
	member?: Member;
	data?: {
		name?: string;
		custom_id?: string;
		options?: Array<Option>;
		values?: Array<string>;
		components?: Array<unknown>;
		resolved?: { users?: Record<string, User> };
	};
};
export type Reply = {
	content?: string;
	embeds?: Array<unknown>;
	components?: Array<unknown>;
	flags?: number;
	allowed_mentions?: { parse?: Array<string>; users?: Array<string> };
};

/** Phần câu trả lời của Discord mà bot cần đọc, null nếu không có nội dung. */
export type DiscordJson = { id?: string; flags?: number } | null;

export const EPHEMERAL = 64;
export const PERMISSION = {
	Administrator: 1n << 3n,
	ManageGuild: 1n << 5n,
	ViewChannel: 1n << 10n,
	SendMessages: 1n << 11n,
	ManageRoles: 1n << 28n,
	UseCommands: 1n << 31n,
} as const;

const API = "https://discord.com/api/v10";
const MAX_ATTEMPTS = 4;
const MAX_WAIT_S = 10;

/** Gọi REST API của Discord, tự chờ khi bị giới hạn tốc độ. */
export class Rest {
	constructor(private readonly token: string) {}

	/** Trả về JSON của Discord, hoặc null nếu không có nội dung. */
	async request(
		method: string,
		path: string,
		body?: unknown,
		reason?: string,
	): Promise<DiscordJson> {
		for (let attempt = 1; ; attempt += 1) {
			const headers = new Headers({
				Authorization: `Bot ${this.token}`,
				"User-Agent": "DiscordBot (https://discord.com, 1.0)",
			});
			if (body !== undefined) {
				headers.set("Content-Type", "application/json");
			}
			if (reason) {
				headers.set("X-Audit-Log-Reason", encodeURIComponent(reason));
			}
			const response = await fetch(API + path, {
				method,
				headers,
				...(body === undefined ? null : { body: JSON.stringify(body) }),
			});
			if (response.ok) {
				const content = await response.text();
				const parsed: DiscordJson = content ? JSON.parse(content) : null;
				return parsed;
			}
			const wait = Number(response.headers.get("Retry-After") ?? 1);
			if (response.status === 429 && attempt < MAX_ATTEMPTS && wait <= MAX_WAIT_S) {
				await response.body?.cancel();
				await scheduler.wait(wait * 1000);
				continue;
			}
			// Không ghi đường dẫn đầy đủ vì có thể chứa token của tương tác.
			const text = (await response.text()).slice(0, 300);
			throw new Error(
				`Discord ${method} ${path.split("/")[1] ?? ""}: HTTP ${response.status} ${text}`,
			);
		}
	}

	reply(interaction: Interaction, data: Reply): Promise<DiscordJson> {
		return this.callback(interaction, 4, data);
	}

	/** Sửa chính tin nhắn chứa nút vừa bấm. */
	update(interaction: Interaction, data: Reply): Promise<DiscordJson> {
		return this.callback(interaction, 7, data);
	}

	editReply(applicationId: string, token: string, data: Reply): Promise<DiscordJson> {
		return this.request("PATCH", `/webhooks/${applicationId}/${token}/messages/@original`, data);
	}

	send(channelId: string, data: Reply): Promise<DiscordJson> {
		return this.request("POST", `/channels/${channelId}/messages`, data);
	}

	addRole(guildId: string, userId: string, roleId: string, reason: string): Promise<DiscordJson> {
		const path = `/guilds/${guildId}/members/${userId}/roles/${roleId}`;
		return this.request("PUT", path, undefined, reason);
	}

	setCommands(
		applicationId: string,
		guildId: string,
		commands: Array<unknown>,
	): Promise<DiscordJson> {
		return this.request(
			"PUT",
			`/applications/${applicationId}/guilds/${guildId}/commands`,
			commands,
		);
	}

	private callback(interaction: Interaction, type: number, data: Reply): Promise<DiscordJson> {
		return this.request("POST", `/interactions/${interaction.id}/${interaction.token}/callback`, {
			type,
			data,
		});
	}
}
