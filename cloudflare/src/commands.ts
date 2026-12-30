import { EPHEMERAL } from "./discord.ts";
import type { Interaction, Option, Reply } from "./discord.ts";
import type { Guild } from "./guild.ts";
import type { Store } from "./store.ts";
import {
	commandData as sharedCommands,
	realmChoices,
	settingsSubcommands,
} from "../../src/features/index.js";
import { config } from "../../src/config.js";
import { REALMS } from "../../src/rules/realms.js";

const TYPE = { sub: 1, integer: 4, channel: 7, role: 8 };
const GUILD_TEXT = 0;
const MANAGE_GUILD = "32";

const realmOption = {
	type: TYPE.integer,
	name: "canhgioi",
	description: "Cảnh giới của mốc",
	required: true,
	choices: realmChoices,
};

export const commandData = [
	{
		name: "xidach",
		description: "Chơi xì dách với bot bằng linh thạch",
		options: [
			{
				type: TYPE.integer,
				name: "cuoc",
				description: "Số linh thạch cược",
				required: true,
				min_value: config.blackjack.minBet,
				max_value: config.blackjack.maxBet,
			},
		],
	},
	{
		name: "caidat",
		description: "Cài đặt bot (dành cho quản trị)",
		default_member_permissions: MANAGE_GUILD,
		options: [
			{
				type: TYPE.sub,
				name: "kenh",
				description: "Chọn kênh bot: nơi dùng lệnh",
				options: [
					{
						type: TYPE.channel,
						name: "kenh",
						description: "Kênh chữ",
						required: true,
						channel_types: [GUILD_TEXT],
					},
				],
			},
			{
				type: TYPE.sub,
				name: "role-moc",
				description: "Tặng role khi đạt cảnh giới",
				options: [
					realmOption,
					{ type: TYPE.role, name: "role", description: "Role sẽ tặng", required: true },
				],
			},
			{
				type: TYPE.sub,
				name: "xoa-moc",
				description: "Bỏ role của một mốc cảnh giới",
				options: [realmOption],
			},
			{ type: TYPE.sub, name: "xem", description: "Xem cài đặt hiện tại" },
			...settingsSubcommands,
		],
	},
	...sharedCommands,
];

export const option = (
	options: Array<Option> | undefined,
	name: string,
): string | number | undefined => options?.find((item) => item.name === name)?.value;

/** ID kênh bot nếu lệnh đang được gọi sai chỗ, hoặc null nếu được phép. */
export function requiredChannel(
	store: Store,
	guild: Guild,
	interaction: Interaction,
): string | null {
	if (interaction.data?.name === "caidat") {
		return null; // để quản trị viên luôn đổi được kênh
	}
	const channelId: string | null = store.getChannel(guild.id);
	if (!channelId || !guild.channels.has(channelId)) {
		return null; // chưa đặt hoặc kênh đã bị xóa
	}
	const { channel_id: current, channel } = interaction;
	return current === channelId || channel?.parent_id === channelId ? null : channelId;
}

export function settingsReply(store: Store, guild: Guild, interaction: Interaction): Reply {
	return {
		content: applySettings(store, guild, interaction),
		flags: EPHEMERAL,
		allowed_mentions: { parse: [] },
	};
}

/** Các mục khác của /caidat nằm trong src/features/setup.js. */
function applySettings(store: Store, guild: Guild, interaction: Interaction): string {
	const sub = interaction.data?.options?.[0];
	switch (sub?.name) {
		case "kenh": {
			const id = String(option(sub.options, "kenh"));
			if (!guild.canSend(id)) {
				return `Bot chưa có quyền xem và gửi tin nhắn ở <#${id}>.`;
			}
			store.setChannel(guild.id, id);
			return `Đã đặt <#${id}> làm kênh bot. Lệnh chỉ dùng được ở đó. Tin chung cũng gửi vào đó nếu chưa chọn kênh thông báo ở bảng \`/caidat setup\`.`;
		}
		case "role-moc": {
			const realm = Number(option(sub.options, "canhgioi"));
			const roleId = String(option(sub.options, "role"));
			const problem = guild.roleProblem(roleId);
			if (problem) {
				return `Không dùng được <@&${roleId}>: ${problem}`;
			}
			store.setRealmRole(guild.id, realm, roleId);
			return `Thành viên đạt ${REALMS[realm]?.name} sẽ nhận <@&${roleId}>. Người đã đạt mốc này sẽ nhận role ở lần điểm danh hoặc đột phá tiếp theo.`;
		}
		default: {
			const realm = Number(option(sub?.options, "canhgioi"));
			return store.removeRealmRole(guild.id, realm)
				? `Đã bỏ mốc ${REALMS[realm]?.name}. Người đã có role vẫn giữ role.`
				: `Chưa có mốc nào ở ${REALMS[realm]?.name}.`;
		}
	}
}
