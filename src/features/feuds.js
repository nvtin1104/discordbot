import { COLOR, mention, number } from '../format.js';
import { FEUD, KIN, overlordOf } from '../rules/feud.js';
import { itemLabel } from '../rules/items.js';
import { npcName } from '../rules/npc.js';
import { EPHEMERAL, button, option, row } from './api.js';

/** Đối thủ trong một mối thù, dạng chữ. */
export function foeName({ type, npc, elder, species, overlord }) {
  if (type === 'npc') return npcName(npc);
  if (type === 'elder') return `${KIN[elder.kin].emoji} **${elder.name}** (${KIN[elder.kin].name.toLowerCase()} của ${npc.name})`;
  if (type === 'beast') return `🐾 bầy **${species}**`;
  return `${overlord.emoji} đại năng yêu thú **${overlord.name}**`;
}

/** Tin về một chuyện ân oán của người chơi. */
export function feudText(event) {
  const who = mention(event.userId);
  if (event.kind === 'care') return `💗 Tri âm ${npcName(event.npc)} ghé thăm ${who}, ${event.count ? `tặng **${event.count} ${itemLabel(event.item)}**` : 'mang quà tới nhưng túi đã đầy'}.`;
  const { enemy } = event;
  const foe = foeName(enemy);
  if (event.kind === 'forgive') return `🕊️ ${foe} nhớ tình xưa, cùng ${who} **xóa bỏ ân oán**.`;
  const intro = {
    raid: `🗡️ ${foe} đột kích ${who}!`,
    revenge: `🔥 ${foe} tìm ${who} **trả thù**!`,
    showdown: `🩸 Thù sâu tựa biển, ${foe} tìm ${who} **quyết chiến sinh tử**!`,
  }[event.kind];
  const { npc, friend } = event.helpers;
  return [
    intro,
    ...(npc ? [`🤝 ${npcName(npc)} kịp tới tiếp sức.`] : []),
    ...(friend ? [`🤝 Đạo hữu ${mention(friend)} kịp tới tiếp sức.`] : []),
    event.win ? `🏆 ${who} đánh lui được, thu **${number(event.points)} linh thạch**.` : `💥 ${who} không địch lại${event.stolen ? `, mất **${number(event.stolen)} linh thạch**` : ''}.`,
    `⚔️ Cừu hận còn **${event.grudge}/${FEUD.max}**.`,
  ].join('\n');
}

const GIFT_PROBLEMS = {
  none: 'Bạn không còn vật phẩm này.',
  limit: `Hôm nay bạn đã tặng người này đủ ${FEUD.gift.perDay} món rồi.`,
};

/** Ân oán và thân thiết: sự kiện đột kích, trả thù, sổ ân oán (/anoan) và tặng quà cho đạo hữu (/tangqua). */
export function createFeuds({ store, api, heaven }) {
  function ledgerView(guildId, userId) {
    const { enemies, simmering, friends, pals } = store.ledger(guildId, userId);
    const realm = store.getCultivator(guildId, userId).realm;
    const kinds = { beast: '🐾', overlord: '🐲', elder: '👴' };
    return {
      embeds: [{
        color: COLOR,
        title: '📜 Sổ ân oán',
        description: [
          '**Kẻ đang muốn trả thù**',
          ...(enemies.length ? enemies.slice(0, 10).map((enemy) => `${foeName(enemy)}: **${enemy.grudge}/${FEUD.max}**`) : ['Chưa có ai.']),
          ...(simmering.length ? ['', '**Đang âm ỉ**', ...simmering.map(({ kind, name, grudge }) => `${kinds[kind]} ${name}: ${grudge}`)] : []),
          '',
          '**Thân thiết**',
          ...(friends.length || pals.length
            ? [...friends.map((npc) => `${npcName(npc)}: ${npc.affection}`), ...pals.map((pal) => `${mention(pal.id)}: ${pal.affection}`)]
            : ['Chưa có ai.']),
          '',
          `-# Cừu hận từ ${FEUD.hostile} đối phương sẽ tìm tới trả thù, đủ ${FEUD.max} thì quyết chiến. Hạ yêu thú thì cả loài và ${overlordOf(realm).name} ghi hận. Đánh NPC thì bề trên, đạo lữ, bằng hữu của họ giận lây. NPC thiện cảm từ ${FEUD.help.affection} và đạo hữu thân thiết từ ${FEUD.help.friend} có thể tới tiếp sức. Tặng quà ở /tuido (NPC) hoặc /tangqua (đạo hữu), mỗi người ${FEUD.gift.perDay} món một ngày.`,
        ].join('\n'),
      }],
      allowed_mentions: { parse: [] },
    };
  }

  function giftView(guildId, userId, to, note = '') {
    const bag = store.bag(guildId, userId).slice(0, 25);
    const { affection } = store.userBond(guildId, userId, to);
    return {
      embeds: [{ color: COLOR, title: '🎁 Tặng quà đạo hữu', description: `${note ? `${note}\n\n` : ''}Người nhận: ${mention(to)} · thân thiết **${affection}**` }],
      components: bag.length
        ? [row({ type: 3, custom_id: `tangqua:${to}`, placeholder: 'Chọn món muốn tặng', options: bag.map(({ item, count }) => ({ label: itemLabel(item).slice(0, 100), value: item, description: `Đang có ${number(count)}` })) })]
        : [row(button('tangqua:empty', 'Túi đồ trống', 'secondary', true))],
      allowed_mentions: { parse: [] },
    };
  }

  return {
    async tick(now) {
      for (const event of store.tickFeuds(now)) {
        const text = feudText(event);
        await heaven.tell(event.guildId, event.userId, event.kind === 'care' ? '💗 được tri âm ghé thăm' : '⚔️ vướng vào một chuyện ân oán', {
          content: mention(event.userId),
          embeds: [{ color: COLOR, title: '📜 Ân oán giang hồ', description: text }],
          allowed_mentions: { users: [event.userId] },
        }).catch((error) => console.error('Không báo được chuyện ân oán:', error));
      }
    },

    async open(interaction) {
      await api.reply(interaction, { ...ledgerView(interaction.guild_id, interaction.member.user.id), flags: EPHEMERAL });
    },

    async gift(interaction) {
      const userId = interaction.member.user.id;
      const to = option(interaction, 'daohuu');
      if (to === userId || interaction.data.resolved?.users?.[to]?.bot) return api.whisper(interaction, 'Hãy chọn một thành viên khác, không phải bot.');
      return api.reply(interaction, { ...giftView(interaction.guild_id, userId, to), flags: EPHEMERAL });
    },

    async give(interaction, to) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      const item = interaction.data.values?.[0];
      if (!item) return undefined;
      const result = store.giftItemToUser(guildId, userId, to, item, Date.now());
      const note = result.status === 'ok' ? `🎁 Đã tặng 1 ${itemLabel(item)}, thân thiết **+${result.change}**.` : `⚠️ ${GIFT_PROBLEMS[result.status]}`;
      return api.update(interaction, giftView(guildId, userId, to, note));
    },
  };
}
