import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { SLOTS, sizeOf } from '../gear.js';
import { ITEMS, itemLabel } from '../items.js';
import { physiqueLabel, physiqueText } from '../physiques.js';
import { PATHS, REALMS, realmName, rootLabel } from '../realms.js';
import { techniqueLabel } from '../techniques.js';
import { button, row } from './api.js';

const EPHEMERAL = 64;
const MENU = 25;

/** Cửa hàng và túi đồ. `report` báo khi đan dược giúp lên tầng. */
export function createShop({ store, api, report, heaven }) {
  // Mỗi menu của Discord chứa tối đa 25 món nên tách đan đột phá ra riêng.
  const forBreakthrough = new Set([
    ...REALMS.map(({ pill }) => pill),
    ...Object.values(PATHS).flatMap((table) => Object.values(table).flatMap(({ items }) => Object.keys(items))),
  ]);
  const sellable = Object.entries(ITEMS).filter(([, item]) => item.price);
  const balance = (guildId, userId) => `💎 Hiện có: **${number(store.getMember(guildId, userId).points)} linh thạch**`;
  const select = (customId, placeholder, options) =>
    row({ type: 3, custom_id: customId, placeholder, options, min_values: 1, max_values: 1 });
  const choice = (item, description) => ({
    label: ITEMS[item].name,
    value: item,
    description,
    emoji: { name: ITEMS[item].emoji },
  });

  function bagView(guildId, userId, note = '') {
    const all = store.bag(guildId, userId);
    // Khoáng thạch có nhiều phẩm nên xem và bán riêng ở /luyenkhi.
    const bag = all.filter(({ item }) => !ITEMS[item].purity);
    const ores = all.filter(({ item }) => ITEMS[item].purity).reduce((sum, { count }) => sum + count, 0);
    const usable = bag.filter(({ item }) => ITEMS[item].use);
    const loot = bag.filter(({ item }) => ITEMS[item].sell);
    const { used, capacity, loose } = store.gear(guildId, userId);
    const lines = [];
    for (const { item, count } of bag) {
      const { grade, base, note: what } = ITEMS[item];
      const text = `×**${number(count)}** (${what})`;
      // Các phẩm của một loại đan nằm chung một dòng.
      if (grade && lines.at(-1)?.base === base) lines.at(-1).text += `, phẩm ${grade} ×**${number(count)}**`;
      else lines.push({ base, text: `${itemLabel(item)} ${text}` });
    }
    const listed = lines.map(({ text }) => text);
    while (listed.join('\n').length > 3400) listed.pop();
    if (listed.length < lines.length) listed.push(`... và ${lines.length - listed.length} loại khác`);
    if (ores) listed.push(`⛏️ Khoáng thạch ×**${number(ores)}**: xem và bán ở \`/luyenkhi\`, nút Kho & phân giải`);
    if (loose.length) listed.push(`🧰 Trang bị chưa mặc ×**${loose.length}** (kích thước ${loose.reduce((sum, { slot }) => sum + SLOTS[slot].size, 0)}): xem ở \`/trangbi\``);
    return {
      embeds: [
        {
          color: COLOR,
          title: '🎒 Túi đồ',
          description: `${note ? `${note}\n\n` : ''}${balance(guildId, userId)}\n📦 Sức chứa: **${number(used)}/${number(capacity)}**${used >= capacity ? ' (đầy, đồ rơi sẽ bị bỏ lại)' : ''}\n\n${listed.join('\n') || 'Túi trống. Ghé `/cuahang` hoặc chờ cơ duyên nhé.'}`,
        },
      ],
      components: [
        // Mỗi menu tối đa 25 món, mỗi tin tối đa 5 hàng.
        ...[0, 1, 2].flatMap((page) => {
          const part = usable.slice(page * MENU, (page + 1) * MENU);
          return part.length
            ? [select(page ? `bag:use:${page}` : 'bag:use', page ? `Dùng 1 vật phẩm (tiếp ${page + 1})` : 'Dùng 1 vật phẩm', part.map(({ item }) => choice(item, ITEMS[item].note)))]
            : [];
        }),
        ...[0, 1].flatMap((page) => {
          const part = loot.slice(page * MENU, (page + 1) * MENU);
          const options = part.map(({ item, count }) => choice(item, `Bán ${number(count)} được ${number(count * ITEMS[item].sell)} linh thạch`));
          return part.length ? [select(page ? `bag:sell:${page}` : 'bag:sell', page ? 'Bán hết một loại (tiếp)' : 'Bán hết một loại', options)] : [];
        }),
      ],
    };
  }

  async function buy(interaction, item, count) {
    const { guild_id: guildId, member } = interaction;
    const userId = member.user.id;
    if (!sellable.some(([key]) => key === item) || !(count >= 1 && count <= 99)) {
      await api.whisper(interaction, 'Cửa hàng không bán món này.');
      return;
    }
    const cost = number(ITEMS[item].price * count);
    const status = store.buy(guildId, userId, item, count);
    const bought = status === 'ok';
    await api.reply(interaction, {
      content: bought
        ? `Đã mua **${number(count)} ${itemLabel(item)}** với **${cost} linh thạch**. Xem ở \`/tuido\`.\n${balance(guildId, userId)}`
        : status === 'full'
        ? `Túi không đủ chỗ cho ${number(count)} ${itemLabel(item)}. Hãy dùng hoặc bán bớt ở \`/tuido\`, hoặc nâng cấp nhẫn, túi trữ vật ở \`/trangbi\`.`
        : `Không đủ linh thạch, cần **${cost}**.\n${balance(guildId, userId)}`,
      components: bought ? [row(...[1, 5, 10].map((n) => button(`shop:more:${item}:${n}`, `Mua thêm ${n}`, 'secondary')))] : [],
      flags: EPHEMERAL,
    });
  }

  return {
    async open(interaction) {
      await api.reply(interaction, {
        embeds: [
          {
            color: COLOR,
            title: '🏪 Cửa hàng đan dược và bùa chú',
            description: [
              balance(interaction.guild_id, interaction.member.user.id),
              '',
              ...sellable.map(([key, item]) => `${itemLabel(key)}: **${number(item.price)}** linh thạch. ${item.note}`),
              `\nCửa hàng chỉ bán đan phẩm 1, phẩm cao phải luyện ở \`/luyendan\` hoặc nhặt được. Loại đan nào cũng có đan phương, nhiều loại chỉ luyện mới có. Đan tăng linh khí dùng tối đa ${config.pillsPerDay} viên mỗi ngày. Mua xong có nút để mua thêm nhiều món. Công pháp bán ở \`/congphap\`. Vũ khí khởi đầu và trang bị phàm phẩm **${number(config.gear.price)}** linh thạch một món, bấm nút bên dưới; đồ tốt hơn luyện ở \`/luyenkhi\` hoặc nhặt được.`,
            ].join('\n'),
          },
        ],
        components: [
          ...[['shop:buy', 'Mua 1 đan đột phá', true], ['shop:pick', 'Mua 1 món khác', false]].map(([id, label, wanted]) =>
            select(
              id,
              label,
              sellable
                .filter(([key]) => forBreakthrough.has(key) === wanted)
                .map(([key, item]) => choice(key, `${number(item.price)} linh thạch, kích thước ${sizeOf(key)}`)),
            ),
          ),
          // Mỗi hàng tối đa 5 nút.
          ...[0, 5].map((from) => row(...Object.entries(SLOTS).slice(from, from + 5).map(([slot, { name, emoji }]) => button(`gear:buy:${slot}`, `${emoji} ${name}`, 'secondary')))),
        ],
        flags: EPHEMERAL,
      });
    },

    /** Từ menu cửa hàng (món nằm trong values) hoặc từ nút mua thêm (món nằm trong custom_id). */
    buy: (interaction, item, count) => buy(interaction, item ?? interaction.data.values?.[0], item ? count : 1),

    async bag(interaction) {
      await api.reply(interaction, { ...bagView(interaction.guild_id, interaction.member.user.id), flags: EPHEMERAL });
    },

    async bagAction(interaction, action) {
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      const userId = member.user.id;
      const item = interaction.data.values[0];
      if (!Object.hasOwn(ITEMS, item)) return;
      const label = itemLabel(item);
      if (action === 'sell') {
        const { count, points } = ITEMS[item].sell ? store.sellAll(guildId, userId, item) : { count: 0 };
        const note = count
          ? `Đã bán ${number(count)} ${label}, được **${number(points)} linh thạch**.`
          : 'Bạn không còn món này.';
        await api.update(interaction, bagView(guildId, userId, note));
        return;
      }
      const result = store.useItem(guildId, userId, item, Date.now());
      const notes = {
        none: 'Bạn không còn món này.',
        limit: ITEMS[item].use?.will
          ? `Hôm nay bạn đã dùng đủ ${config.journey.pillsPerDay} viên ${label}, hãy nghỉ ngơi.`
          : `Hôm nay bạn đã dùng đủ ${config.pillsPerDay} viên đan tăng linh khí, dùng thêm sẽ hại kinh mạch.`,
        active: ITEMS[item].use?.formation
          ? 'Đang có trận pháp vận hành, hết tác dụng mới bày trận khác được.'
          : ITEMS[item].use?.battle
          ? 'Mỗi lúc chỉ dùng được một loại đan chiến đấu, và không dùng được phẩm thấp hơn viên đang có tác dụng.'
          : `${ITEMS[ITEMS[item].base ?? item].name.replace(/ phẩm 1$/, '')} đang có tác dụng, chưa dùng thêm được.`,
        useless: {
          hoi_luc: 'Tinh lực đang đầy, chưa cần dùng.',
          thanh_tam: 'Bạn không có trạng thái xấu nào, chưa cần dùng.',
          hoan_cot: 'Phẩm này không có thể chất khác để đổi. Thể chất phẩm khác chỉ đến từ cơ duyên.',
          tay_tuy: 'Ngũ linh căn đã có đủ năm hệ nên không đổi được, hãy dùng phương thuốc ở `/hoso`, mục Thể chất & linh căn.',
        }[ITEMS[item].base ?? item] ?? 'Công pháp này đã đại thành, dùng thêm không có tác dụng.',
      };
      let note = notes[result.status];
      if (result.grant) {
        const { amount, realm, after } = result.grant;
        note = `Đã dùng ${label}, nhận **${number(amount)} linh khí**. Hiện tại: **${realmName(realm, after)}**.`;
      } else if (result.status === 'ok') {
        const { use } = ITEMS[item];
        note = use.buff || use.battle || use.formation
          ? `Đã dùng ${label}, ${ITEMS[item].note}. Hết tác dụng <t:${Math.ceil(result.until / 1000)}:R>.`
          : use.root
          ? `Đã dùng ${label}, linh căn mới: **${rootLabel(result.row)}**.`
          : use.physique
          ? `Đã dùng ${label}, thể chất mới: **${physiqueLabel(result.row)}**, ${physiqueText(result.row)}.`
          : use.train
          ? `Đã dùng ${label}, công pháp chủ tu và kỹ năng đang lắp thêm **${Math.round(use.train)}** thuần thục.`
          : use.technique
          ? `Đã dùng ${label}, ${result.known ? `**${techniqueLabel(use.technique)}** thêm ${config.technique.studyExp} thuần thục` : `luyện thành công pháp đặc biệt **${techniqueLabel(use.technique)}**! Chọn chủ tu ở \`/congphap\``}.`
          : use.will
          ? `Đã dùng ${label}, hồi ${Math.round(use.will)} tinh lực.`
          : use.cleanse
          ? `Đã dùng ${label}, mọi trạng thái xấu đã tan.`
          : `Đã dùng ${label}, có tác dụng ở lần đột phá tới.`;
      }
      await api.update(interaction, bagView(guildId, userId, note));
      if (ITEMS[item].use?.technique && result.status === 'ok' && !result.known) {
        await heaven.note(guildId, userId, `📖 luyện thành công pháp đặc biệt **${techniqueLabel(ITEMS[item].use.technique)}**`);
      }
      if (result.grant) await report(guildId, userId, result.grant, channelId);
    },
  };
}
