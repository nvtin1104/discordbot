import { EPHEMERAL, avatarUrl } from "./discord.ts";
import type { Interaction, Option, Reply } from "./discord.ts";
import type { Guild } from "./guild.ts";
import type { Store } from "./store.ts";
import { attendanceDays } from "../../src/attendance.js";
import { commandData as sharedCommands, settingsSubcommands } from "../../src/features/index.js";
import { config } from "../../src/config.js";
import { COLOR, number } from "../../src/format.js";
import { levelFromXp } from "../../src/leveling.js";

const TYPE = { sub: 1, string: 3, integer: 4, user: 6, channel: 7, role: 8 };
const GUILD_TEXT = 0;
const MANAGE_GUILD = "32";

const levelOption = {
	type: TYPE.integer,
	name: "level",
	description: "Level của mốc",
	required: true,
	min_value: 1,
	max_value: 500,
};

export const commandData = [
	{ name: "diemdanh", description: "Điểm danh hằng ngày để nhận điểm và XP" },
	{
		name: "level",
		description: "Xem level, XP và điểm",
		options: [
			{
				type: TYPE.user,
				name: "thanhvien",
				description: "Thành viên muốn xem (mặc định là bạn)",
			},
		],
	},
	{
		name: "top",
		description: "Bảng xếp hạng máy chủ",
		options: [
			{
				type: TYPE.string,
				name: "loai",
				description: "Xếp theo level hay điểm",
				required: true,
				choices: [
					{ name: "Level", value: "level" },
					{ name: "Điểm", value: "diem" },
				],
			},
		],
	},
	{
		name: "xidach",
		description: "Chơi xì dách với bot bằng điểm",
		options: [
			{
				type: TYPE.integer,
				name: "cuoc",
				description: "Số điểm cược",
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
				description: "Chọn kênh bot: nơi dùng lệnh và nhận thông báo lên level",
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
				description: "Tặng role khi đạt level",
				options: [
					levelOption,
					{ type: TYPE.role, name: "role", description: "Role sẽ tặng", required: true },
				],
			},
			{
				type: TYPE.sub,
				name: "xoa-moc",
				description: "Bỏ role của một mốc level",
				options: [levelOption],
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

function progressBar(ratio: number, size = 12): string {
	const filled = Math.floor(ratio * size);
	return "▰".repeat(filled) + "▱".repeat(size - filled);
}

export function levelReply(store: Store, guild: Guild, interaction: Interaction): Reply {
	const targetId = option(interaction.data?.options, "thanhvien");
	const user =
		targetId === undefined
			? interaction.member?.user
			: interaction.data?.resolved?.users?.[String(targetId)];
	if (!user || user.bot) {
		return { content: "Bot không có level." };
	}
	const row = store.getMember(guild.id, user.id);
	const { level, current, needed } = levelFromXp(row.xp);
	const { yesterday } = attendanceDays(Date.now());
	const streak = row.last_day >= yesterday ? row.streak : 0; // chuỗi đã đứt thì hiện 0
	const left = needed - current;
	return {
		embeds: [
			{
				color: COLOR,
				author: { name: user.global_name ?? user.username, icon_url: avatarUrl(user) },
				description: `${progressBar(current / needed)}\n${number(current)}/${number(needed)} XP, còn **${number(left)} XP** để lên level ${level + 1}`,
				fields: [
					{ name: "Level", value: number(level), inline: true },
					{ name: "Điểm", value: number(row.points), inline: true },
					{ name: "Chuỗi điểm danh", value: `${number(streak)} ngày`, inline: true },
				],
			},
		],
	};
}

const MEDALS = ["🥇", "🥈", "🥉"];

export function topReply(store: Store, guild: Guild, interaction: Interaction): Reply {
	const byPoints = option(interaction.data?.options, "loai") === "diem";
	const rows: Array<{ user_id: string; xp: number; points: number }> = store.top(
		guild.id,
		byPoints ? "points" : "xp",
	);
	const lines = rows.map((row, i) => {
		const value = byPoints
			? `${number(row.points)} điểm`
			: `level ${levelFromXp(row.xp).level} (${number(row.xp)} XP)`;
		return `${MEDALS[i] ?? `**${i + 1}.**`} <@${row.user_id}>: ${value}`;
	});
	return {
		embeds: [
			{
				color: COLOR,
				title: byPoints ? "🏆 Top điểm" : "🏆 Top level",
				description: lines.join("\n") || "Chưa có ai trên bảng xếp hạng.",
			},
		],
	};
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
			return `Đã đặt <#${id}> làm kênh bot. Lệnh chỉ dùng được ở đó, thông báo lên level cũng gửi vào đó.`;
		}
		case "role-moc": {
			const level = Number(option(sub.options, "level"));
			const roleId = String(option(sub.options, "role"));
			const problem = guild.roleProblem(roleId);
			if (problem) {
				return `Không dùng được <@&${roleId}>: ${problem}`;
			}
			store.setLevelRole(guild.id, level, roleId);
			return `Thành viên đạt level ${level} sẽ nhận <@&${roleId}>. Người đã đạt mốc này sẽ nhận role ở lần điểm danh hoặc lên level tiếp theo.`;
		}
		default: {
			const level = Number(option(sub?.options, "level"));
			return store.removeLevelRole(guild.id, level)
				? `Đã bỏ mốc level ${level}. Người đã có role vẫn giữ role.`
				: `Chưa có mốc nào ở level ${level}.`;
		}
	}
}
