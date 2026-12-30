import { EPHEMERAL } from "./discord.ts";
import type { Interaction, Reply, Rest } from "./discord.ts";
import type { Store } from "./store.ts";
import { config } from "../../src/config.js";
import { COLOR, number } from "../../src/format.js";
import {
	autoFinish,
	canStand,
	compare,
	hit,
	kind,
	payout,
	score,
	stand,
	startGame,
} from "../../src/rules/blackjack.js";

type Card = { face: string; suit: string };
type Game = { deck: Array<Card>; player: Array<Card>; dealer: Array<Card>; over: boolean };
type Hand = {
	id: string;
	guildId: string;
	userId: string;
	bet: number;
	game: Game;
	applicationId: string;
	token: string;
	deadline: number;
};

const PREFIX = "hand:";
const KIND_NAMES: Record<string, string> = {
	"xi-bang": "Xì bàng",
	"xi-dach": "Xì dách",
	"ngu-linh": "Ngũ linh",
	bust: "Quắc",
};
const show = (cards: Array<Card>): string =>
	cards.map((card) => `\`${card.face}${card.suit}\``).join(" ");
const summary = (cards: Array<Card>): string => KIND_NAMES[kind(cards)] ?? `${score(cards)} điểm`;
const whisper = (content: string): Reply => ({ content, flags: EPHEMERAL });

function view(hand: Hand, result?: string): Reply {
	const { game, bet, userId, id } = hand;
	const dealer = game.over
		? { name: `Nhà cái (${summary(game.dealer)})`, value: show(game.dealer) }
		: { name: "Nhà cái", value: `${show(game.dealer.slice(0, 1))} \`??\`` };
	const fields = [
		{ name: `Bài của bạn (${summary(game.player)})`, value: show(game.player) },
		dealer,
		...(result ? [{ name: "Kết quả", value: result }] : []),
	];
	const ready = canStand(game);
	const buttons = [
		{ type: 2, style: 1, label: "Rút", custom_id: `xidach:hit:${id}` },
		{
			type: 2,
			style: 3,
			label: ready ? "Dằn" : "Dằn (cần đủ 16)",
			custom_id: `xidach:stand:${id}`,
			disabled: !ready,
		},
	];
	return {
		embeds: [
			{
				color: COLOR,
				title: "🃏 Xì dách",
				description: `<@${userId}> cược **${number(bet)} linh thạch**`,
				fields,
			},
		],
		components: game.over ? [] : [{ type: 1, components: buttons }],
	};
}

/** Ván đang chơi được lưu lại, nên vẫn chơi tiếp được sau khi bot khởi động lại. */
export class XiDach {
	constructor(
		private readonly store: Store,
		private readonly kv: SyncKvStorage,
		private readonly rest: Rest,
		private readonly newGame: () => Game = () => startGame() as Game,
	) {}

	async start(guildId: string, userId: string, bet: number, interaction: Interaction) {
		const { id } = interaction;
		const status: string = this.store.openHand(id, guildId, userId, bet);
		if (status !== "ok") {
			const { points } = this.store.getMember(guildId, userId);
			await this.rest.reply(
				interaction,
				whisper(
					status === "busy"
						? "Bạn đang có một ván chưa xong."
						: `Bạn không đủ linh thạch, hiện có **${number(points)}**. Mỗi ngày hoạt động lần đầu được tự điểm danh nhận thêm.`,
				),
			);
			return;
		}
		const hand: Hand = {
			id,
			guildId,
			userId,
			bet,
			game: this.newGame(),
			applicationId: interaction.application_id,
			token: interaction.token,
			deadline: 0,
		};
		try {
			await this.rest.reply(interaction, this.render(hand));
		} catch (error) {
			// Người chơi không thấy bài thì hoàn cược. Ván đã trả thưởng thì lệnh này không làm gì.
			this.kv.delete(PREFIX + id);
			this.store.settleHand(id, bet);
			throw error;
		}
	}

	async press(userId: string, interaction: Interaction) {
		const [, action, id] = (interaction.data?.custom_id ?? "").split(":");
		const hand = this.kv.get<Hand>(PREFIX + id);
		if (!hand) {
			await this.rest.reply(interaction, whisper("Ván này đã kết thúc hoặc đã được hoàn cược."));
			return;
		}
		if (hand.userId !== userId) {
			await this.rest.reply(interaction, whisper("Đây không phải ván của bạn."));
			return;
		}
		if (action === "hit") {
			hit(hand.game);
		} else {
			stand(hand.game);
		}
		hand.token = interaction.token;
		await this.rest.update(interaction, this.render(hand));
	}

	/** Kết thúc các ván đã quá giờ. */
	async expire(now: number) {
		for (const { id } of this.hands()) {
			// Đọc lại vì người chơi có thể vừa bấm nút trong lúc chờ ván trước.
			const hand = this.kv.get<Hand>(PREFIX + id);
			if (!hand || hand.deadline > now) {
				continue;
			}
			autoFinish(hand.game);
			const reply = this.render(hand);
			try {
				await this.rest.editReply(hand.applicationId, hand.token, reply);
			} catch (error) {
				console.error("Không cập nhật được ván xì dách hết giờ:", error);
			}
		}
	}

	/** Thời điểm ván gần nhất hết giờ, hoặc Infinity. */
	nextDeadline(): number {
		return Math.min(...this.hands().map((hand) => hand.deadline), Infinity);
	}

	private hands(): Array<Hand> {
		return [...this.kv.list<Hand>({ prefix: PREFIX })].map(([, hand]) => hand);
	}

	/** Lưu ván, hoặc trả thưởng nếu đã xong, rồi dựng nội dung tin nhắn. */
	private render(hand: Hand): Reply {
		const { id, game, bet, guildId, userId } = hand;
		if (!game.over) {
			hand.deadline = Date.now() + config.blackjack.timeoutMs;
			this.kv.put(PREFIX + id, hand);
			return view(hand);
		}
		const total: number = payout(game.player, game.dealer, bet);
		const settled: boolean = this.store.settleHand(id, total);
		this.kv.delete(PREFIX + id);
		const notes: Record<string, string> = {
			win: `🎉 Bạn thắng, lãi **${number(total - bet)} linh thạch**!`,
			tie: `🤝 Hòa, bạn nhận lại **${number(total)}** trong **${number(bet)} linh thạch** cược.`,
			lose: `😢 Bạn thua **${number(bet)} linh thạch**.`,
		};
		const note = settled
			? notes[compare(game.player, game.dealer)]
			: "Ván này đã được hoàn cược trước đó.";
		const { points } = this.store.getMember(guildId, userId);
		return view(hand, `${note}\n💎 Linh thạch hiện có: **${number(points)}**`);
	}
}
