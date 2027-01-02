import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { SLOTS, sizeOf } from '../rules/gear.js';
import { CORE_KEYS, CORE_MERGE_COST, ITEMS, coreKey, coreRealmOf, isCore, itemLabel, pillFor, pillRange } from '../rules/items.js';
import { physiqueLabel, physiqueText } from '../rules/physiques.js';
import { PATHS, REALMS, realmName, rootLabel } from '../rules/realms.js';
import { priceFor, renownOf } from '../rules/renown.js';
import { techniqueLabel } from '../rules/techniques.js';
import { EPHEMERAL, button, row } from './api.js';

const MENU = 25;

/** Cửa hàng và túi đồ. `report` báo khi đan dược giúp lên tầng. */
export function createShop({ store, api, report, heaven, market }) {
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

  /** Các menu chọn một món, mỗi menu tối đa 25 món. */
  const menus = (list, pages, id, placeholder, describe) =>
    Array.from({ length: pages }, (_, page) => list.slice(page * MENU, (page + 1) * MENU)).flatMap((part, page) =>
      part.length
        ? [select(page ? `${id}:${page}` : id, page ? `${placeholder} (tiếp ${page + 1})` : placeholder, part.map((entry) => choice(entry.item, describe(entry))))]
        : [],
    );
  const rangeText = ({ realm }) => {
    const { low, high } = pillRange(realm);
    return `💊 ${REALMS[realm].name} hấp thu trọn vẹn đan phẩm **${low}-${high}**: phẩm thấp hơn thì yếu đi, phẩm cao hơn chỉ như phẩm ${high}.`;
  };
  const sellText = ({ item, count }) => `Bán ${number(count)} được ${number(count * ITEMS[item].sell)} linh thạch`;
  /** Vật phẩm trong túi, trừ khoáng thạch vì có nhiều phẩm nên xem và bán riêng ở /luyenkhi. */
  const pouch = (guildId, userId) => store.bag(guildId, userId).filter(({ item }) => !ITEMS[item].purity);

  /** Màn hình bán hoặc vứt đồ (`mode` là 'sell' hoặc 'drop'). Có `item` thì hỏi lại trước khi vứt món đó. */
  function clearView(guildId, userId, mode, { note = '', item = null } = {}) {
    const bag = pouch(guildId, userId);
    const { used, capacity } = store.gear(guildId, userId);
    const list = mode === 'sell' ? bag.filter((entry) => ITEMS[entry.item].sell) : bag;
    const count = bag.find((entry) => entry.item === item)?.count;
    const text = count
      ? `Vứt hết **${number(count)} ${itemLabel(item)}**? Vứt rồi không lấy lại được.`
      : mode === 'sell' ? 'Chọn một loại để bán hết.' : 'Chọn một loại để vứt hết, không nhận linh thạch. Bot sẽ hỏi lại trước khi vứt.';
    const back = button('bag:back', 'Về túi đồ', 'secondary');
    return {
      embeds: [
        {
          color: COLOR,
          title: mode === 'sell' ? '💰 Bán vật phẩm' : '🗑️ Vứt vật phẩm',
          description: `${note ? `${note}\n\n` : ''}${balance(guildId, userId)}\n📦 Sức chứa: **${number(used)}/${number(capacity)}**\n\n${list.length ? text : 'Không còn món nào.'}`,
        },
      ],
      components: count
        ? [row(button(`bag:toss:${item}`, 'Vứt hết', 'danger'), button('bag:drop', 'Không vứt', 'secondary'))]
        : [
            ...(mode === 'sell'
              ? menus(list, 4, 'bag:trade', 'Bán hết một loại', sellText)
              : menus(list, 4, 'bag:pick', 'Vứt hết một loại', (entry) => `Đang có ${number(entry.count)}`)),
            row(back),
          ],
    };
  }

  /** Màn hình ghép 3 Yêu Đan cùng bậc lên 1 viên bậc kế. */
  function mergeView(guildId, userId, note = '') {
    const mergeable = store.bag(guildId, userId)
      .filter(({ item, count }) => isCore(item) && coreRealmOf(item) < CORE_KEYS.length - 1 && count >= CORE_MERGE_COST);
    return {
      embeds: [
        {
          color: COLOR,
          title: '🔮 Dung hợp Yêu Đan',
          description: [
            ...(note ? [`${note}\n`] : []),
            `Ghép **${CORE_MERGE_COST} Yêu Đan** cùng cảnh giới để tạo **1 Yêu Đan** cảnh giới kế tiếp.`,
            ...(mergeable.length ? [] : ['\nBạn chưa có đủ Yêu Đan để dung hợp.']),
          ].join('\n'),
        },
      ],
      components: [
        ...(mergeable.length
          ? [select('bag:fuse', 'Chọn Yêu Đan muốn dung hợp', mergeable.slice(0, MENU).map(({ item, count }) => choice(item, `${count} viên → ghép lên ${ITEMS[coreKey(coreRealmOf(item) + 1)].name}`)))]
          : []),
        row(button('bag:back', 'Về túi đồ', 'secondary')),
      ],
    };
  }

  /** Màn hình chọn vật phẩm để tặng NPC tăng thiện cảm. */
  function giftView(guildId, userId, { note = '', item = null } = {}) {
    const list = pouch(guildId, userId);
    const back = button('bag:back', 'Về túi đồ', 'secondary');
    if (item) {
      const npcs = store.npcs(guildId).slice(0, MENU);
      return {
        embeds: [{ color: COLOR, title: '🎁 Tặng vật phẩm cho NPC', description: `${note ? `${note}\n\n` : ''}Chọn NPC để tặng 1 ${itemLabel(item)} (tăng thiện cảm, giảm cừu hận, tăng nhân duyên nếu đã kết bạn).` }],
        components: [
          select(`bag:giftnpc:${item}`, 'Chọn NPC nhận quà', npcs.map((npc) => ({ label: npc.name, value: String(npc.id), description: `Cảnh giới ${REALMS[npc.realm].name}` }))),
          row(button('bag:gift', 'Chọn món khác', 'secondary'), back),
        ],
      };
    }
    return {
      embeds: [{ color: COLOR, title: '🎁 Tặng vật phẩm', description: `${note ? `${note}\n\n` : ''}Chọn vật phẩm muốn đem tặng NPC để tăng thiện cảm.` }],
      components: [
        ...(list.length ? [select('bag:giftpick', 'Chọn vật phẩm muốn tặng', list.slice(0, MENU).map((entry) => choice(entry.item, `Đang có ${number(entry.count)}`)))] : []),
        row(back),
      ],
    };
  }

  /** Màn hình chọn vật phẩm để đưa lên sàn đấu giá. */
  function auctionPickView(guildId, userId, note = '') {
    const list = pouch(guildId, userId);
    return {
      embeds: [{ color: COLOR, title: '🔨 Đưa vật phẩm lên đấu giá', description: `${note ? `${note}\n\n` : ''}Chọn vật phẩm muốn đem đấu giá (đưa 1 món lên sàn, người chơi và NPC đều có thể tranh đoạt).` }],
      components: [
        ...(list.length ? [select('bag:aucpick', 'Chọn vật phẩm đấu giá', list.slice(0, MENU).map((entry) => choice(entry.item, `Đang có ${number(entry.count)}`)))] : []),
        row(button('bag:back', 'Về túi đồ', 'secondary')),
      ],
    };
  }

  function bagView(guildId, userId, note = '') {
    const all = store.bag(guildId, userId);
    const person = store.getCultivator(guildId, userId);
    const bag = pouch(guildId, userId);
    const ores = all.filter(({ item }) => ITEMS[item].purity).reduce((sum, { count }) => sum + count, 0);
    const usable = bag.filter(({ item }) => ITEMS[item].use);
    const loot = bag.filter(({ item }) => ITEMS[item].sell);
    const { used, capacity, loose } = store.gear(guildId, userId);
    const lines = [];
    for (const { item, count } of bag) {
      const { grade, base } = ITEMS[item];
      const { note: what } = pillFor(item, person.realm);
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
    const canMerge = bag.some(({ item, count }) => isCore(item) && coreRealmOf(item) < CORE_KEYS.length - 1 && count >= CORE_MERGE_COST);
    return {
      embeds: [
        {
          color: COLOR,
          title: '🎒 Túi đồ',
          description: `${note ? `${note}\n\n` : ''}${balance(guildId, userId)}\n📦 Sức chứa: **${number(used)}/${number(capacity)}**${used >= capacity ? ' (đầy, đồ rơi sẽ bị bỏ lại)' : ''}\n${rangeText(person)}\n\n${listed.join('\n') || 'Túi trống. Ghé `/cuahang` hoặc chờ cơ duyên nhé.'}`,
        },
      ],
      components: [
        // Mỗi tin tối đa 5 hàng: 3 menu dùng, 1 menu bán, 1 hàng nút.
        ...menus(usable, 3, 'bag:use', 'Dùng 1 vật phẩm', ({ item }) => pillFor(item, person.realm).note),
        ...menus(loot, 1, 'bag:sell', 'Bán hết một loại', sellText),
        ...(bag.length
          ? [row(
              ...(canMerge ? [button('bag:merge', '🔮 Ghép Yêu Đan', 'success')] : []),
              ...(loot.length > MENU ? [button('bag:more', 'Bán thêm loại khác', 'secondary')] : []),
              button('bag:gift', '🎁 Tặng NPC', 'secondary'),
              button('bag:auction', '🔨 Đấu giá', 'secondary'),
              button('bag:clean', '🧹 Dọn túi', 'secondary'),
              button('bag:drop', 'Vứt đồ', 'secondary'),
            )]
          : []),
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
    const cost = number(priceFor(store.getCultivator(guildId, userId), ITEMS[item].price) * count);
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
      const person = store.getCultivator(interaction.guild_id, interaction.member.user.id);
      const { name: fame, discount } = renownOf(person);
      await api.reply(interaction, {
        embeds: [
          {
            color: COLOR,
            title: '🏪 Cửa hàng đan dược và bùa chú',
            description: [
              balance(interaction.guild_id, interaction.member.user.id),
              ...(discount ? [`🎖️ Danh vọng **${fame}**: đã giảm **${discount}%** giá.`] : []),
              '',
              ...sellable.map(([key, item]) => `${itemLabel(key)}: **${number(priceFor(person, item.price))}** linh thạch. ${pillFor(key, person.realm).note}`),
              `\n${rangeText(person)}`,
              `Cửa hàng chỉ bán đan phẩm 1, phẩm cao phải luyện ở \`/luyendan\` hoặc nhặt được. Loại đan nào cũng có đan phương, nhiều loại chỉ luyện mới có. Đan tăng linh khí dùng tối đa ${config.pillsPerDay} viên mỗi ngày. Mua xong có nút để mua thêm nhiều món. Công pháp bán ở \`/congphap\`. Vũ khí khởi đầu và trang bị phàm phẩm **${number(priceFor(person, config.gear.price))}** linh thạch một món, bấm nút bên dưới; đồ tốt hơn luyện ở \`/luyenkhi\` hoặc nhặt được.`,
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
                .map(([key, item]) => choice(key, `${number(priceFor(person, item.price))} linh thạch, kích thước ${sizeOf(key)}`)),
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

    async bagAction(interaction, action, target) {
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      const userId = member.user.id;
      if (action === 'back') return void (await api.update(interaction, bagView(guildId, userId)));
      if (action === 'merge') return void (await api.update(interaction, mergeView(guildId, userId)));
      if (action === 'gift') return void (await api.update(interaction, giftView(guildId, userId)));
      if (action === 'auction') return void (await api.update(interaction, auctionPickView(guildId, userId)));
      if (action === 'aucpick') {
        const picked = interaction.data.values?.[0];
        if (!Object.hasOwn(ITEMS, picked)) return;
        const res = store.openPlayerAuction(guildId, userId, picked, 1, 0, Date.now());
        if (res.status !== 'ok') {
          const msg = res.status === 'busy' ? 'Máy chủ đang có một phiên đấu giá khác.' : 'Bạn không đủ vật phẩm để đấu giá.';
          return void (await api.update(interaction, auctionPickView(guildId, userId, msg)));
        }
        await api.update(interaction, bagView(guildId, userId, `🔨 Đã đưa **1 ${itemLabel(picked)}** lên sàn đấu giá (khởi điểm **${number(res.auction.price)} linh thạch**)!`));
        if (market?.post) await market.post(guildId, userId, res.auction, channelId);
        return;
      }
      if (action === 'clean') {
        const res = store.clearBag(guildId, userId);
        const note = res.sold.length
          ? `🧹 Đã dọn túi, bán ${res.sold.reduce((s, x) => s + x.count, 0)} vật phẩm thường, thu về **${number(res.totalPoints)} linh thạch**.`
          : '🧹 Không có vật phẩm thường dư thừa để dọn.';
        return void (await api.update(interaction, bagView(guildId, userId, note)));
      }
      if (action === 'giftpick') {
        const picked = interaction.data.values?.[0];
        if (!Object.hasOwn(ITEMS, picked)) return;
        return void (await api.update(interaction, giftView(guildId, userId, { item: picked })));
      }
      if (action === 'giftnpc') {
        const npcId = Number(interaction.data.values?.[0]);
        const res = store.giftItemToNpc(guildId, userId, npcId, target, Date.now());
        const note = res.status === 'ok'
          ? `🎁 Đã tặng 1 ${itemLabel(target)} cho **${res.npc.name}**: Thiện cảm **+${res.change}**${res.grudgeDrop ? `, Cừu hận **-${res.grudgeDrop}**` : ''}${res.karmaGain ? `, Nhân duyên **+${res.karmaGain}**` : ''}.${res.liked ? ' 💖 Đúng món họ thích!' : ''}${res.nurtured > 0 ? ` 🌱 Được bồi dưỡng **+${number(res.nurtured)} linh khí**.` : ''}`
          : res.status === 'limit' ? `Hôm nay bạn đã tặng **${res.npc.name}** đủ quà rồi.` : res.status === 'gone' ? 'NPC này đã rời khỏi vùng đất.' : 'Bạn không còn vật phẩm này.';
        return void (await api.update(interaction, bagView(guildId, userId, note)));
      }
      if (action === 'more' || action === 'drop') {
        return void (await api.update(interaction, clearView(guildId, userId, action === 'more' ? 'sell' : 'drop')));
      }
      const item = action === 'toss' ? target : interaction.data.values?.[0];
      if (!Object.hasOwn(ITEMS, item)) return;
      const label = itemLabel(item);
      if (action === 'fuse') {
        const res = store.mergeCore(guildId, userId, item);
        const note = res.status === 'ok'
          ? `Đã dung hợp **${res.used} ${label}** thành **1 ${itemLabel(res.to)}**!`
          : res.status === 'top'
          ? 'Yêu Đan này đã ở cảnh giới cao nhất.'
          : `Cần đủ **${CORE_MERGE_COST}** viên để dung hợp.`;
        return void (await api.update(interaction, mergeView(guildId, userId, note)));
      }
      if (action === 'pick') return void (await api.update(interaction, clearView(guildId, userId, 'drop', { item })));
      if (action === 'toss') {
        const count = store.discardAll(guildId, userId, item);
        const note = count ? `Đã vứt ${number(count)} ${label}.` : 'Bạn không còn món này.';
        await api.update(interaction, clearView(guildId, userId, 'drop', { note }));
        return;
      }
      if (action === 'sell' || action === 'trade') {
        const { count, points } = ITEMS[item].sell ? store.sellAll(guildId, userId, item) : { count: 0 };
        const note = count
          ? `Đã bán ${number(count)} ${label}, được **${number(points)} linh thạch**.`
          : 'Bạn không còn món này.';
        await api.update(interaction, action === 'trade' ? clearView(guildId, userId, 'sell', { note }) : bagView(guildId, userId, note));
        return;
      }
      const { use, note: effect } = pillFor(item, store.getCultivator(guildId, userId).realm);
      const result = store.useItem(guildId, userId, item, Date.now());
      const notes = {
        none: 'Bạn không còn món này.',
        special: 'Cần tu luyện **công pháp đặc biệt** mới hấp thu được Yêu Đan!',
        limit: ITEMS[item].use?.will
          ? `Hôm nay bạn đã dùng đủ ${config.journey.pillsPerDay} viên ${label}, hãy nghỉ ngơi.`
          : `Hôm nay bạn đã dùng đủ ${config.pillsPerDay} viên đan tăng linh khí, dùng thêm sẽ hại kinh mạch.`,
        realm: `${label} cần cảnh giới **${REALMS[ITEMS[item].use?.realm ?? 0].name}** mới luyện hóa được.`,
        full: `Cả đời chỉ hấp thu được ${ITEMS[item].use?.limit} viên ${label}, dùng thêm không có tác dụng.`,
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
        note = use.buff || use.battle || use.formation
          ? `Đã dùng ${label}, ${effect}. Hết tác dụng <t:${Math.ceil(result.until / 1000)}:R>.`
          : use.root
          ? `Đã dùng ${label}, linh căn mới: **${rootLabel(result.row)}**.`
          : use.physique
          ? `Đã dùng ${label}, thể chất mới: **${physiqueLabel(result.row)}**, ${physiqueText(result.row)}.`
          : use.insight
          ? `Đã dùng ${label}, ngộ tính lên **${result.row.ngo_tinh}**. Đã dùng ${result.row[item]}/${use.limit} viên.`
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
