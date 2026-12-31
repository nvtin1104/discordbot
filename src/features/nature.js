import { config } from '../config.js';
import { COLOR, durationText, number } from '../format.js';
import { bondLevel, bondText, npcName } from '../rules/npc.js';
import { GENDERS, natureLines } from '../rules/personality.js';
import { EPHEMERAL, button, row } from './api.js';

const MAX_FRIENDS = 5;

/** Trang riêng: tính cách, giới tính và các lựa chọn tự động. */
export function createNature({ store, api }) {
  function view(guildId, userId) {
    const person = store.nature(guildId, userId, Date.now());
    const { trade } = config.personality;
    const allBonds = store.acquaintances(guildId, userId);
    const totalKarma = allBonds.reduce((sum, { bond }) => sum + (bond.nhan_duyen ?? 0), 0);
    const friends = allBonds
      .filter(({ bond }) => bond.partner || bondLevel(bond.points) > 0 || bond.grudge > 0)
      .slice(0, MAX_FRIENDS)
      .map(({ npc, bond }) => `${npcName(npc)} ${bondText(bond)}${bond.nhan_duyen ? ` (✨${bond.nhan_duyen})` : ''}`)
      .join(', ');
    return {
      embeds: [
        {
          color: COLOR,
          title: '🎭 Tính cách và quan hệ',
          description: [
            ...(natureLines(person).length ? natureLines(person) : ['Tính cách chưa bộc lộ.']),
            '',
            'Tính cách tự quyết khi lịch luyện: gặp yêu thú thì đánh hay chạy, dễ gặp chuyện gì, chọn truyền thừa nào khi hết giờ và cách đối đãi với NPC.',
            '',
            `Giới tính: **${GENDERS[person.gioi_tinh].emoji} ${GENDERS[person.gioi_tinh].name}** (chỉ đổi cách xưng hô)`,
            `Tự mua bán: **${person.trade_off ? 'tắt' : 'bật'}**. Khi bật, còn ${durationText(trade.dealMs)} mà bạn chưa quyết thì tự mua hàng của thương nhân nếu hợp giá, và tự trả giá ở ${durationText(trade.auctionMs)} cuối phiên đấu giá.${person.trade_off ? '' : ` Hôm nay còn được tự tiêu **${number(person.auto_budget)} linh thạch** (tối đa ${trade.share * 100}% số có lúc đầu ngày).`}`,
            `Lời mời song tu: **${person.songtu_off ? 'từ chối hết' : 'nhận'}**`,
            `\n✨ Tổng nhân duyên: **${totalKarma}**`,
            `NPC thân thiết: ${friends || 'chưa có, dùng `/npc` để làm quen'}`,
          ].join('\n'),
        },
      ],
      components: [
        row(...GENDERS.map(({ name, emoji }, index) => button(`tinhcach:gioi:${index}`, `${emoji} ${name}`, person.gioi_tinh === index ? 'primary' : 'secondary', person.gioi_tinh === index))),
        row(
          button(`tinhcach:mua:${person.trade_off ? 0 : 1}`, person.trade_off ? 'Bật tự mua bán' : 'Tắt tự mua bán', person.trade_off ? 'success' : 'secondary'),
          button(`tinhcach:songtu:${person.songtu_off ? 0 : 1}`, person.songtu_off ? 'Nhận lời mời song tu' : 'Từ chối lời mời song tu', person.songtu_off ? 'success' : 'secondary'),
        ),
      ],
    };
  }
  const COLUMNS = { gioi: 'gioi_tinh', mua: 'trade_off', songtu: 'songtu_off' };

  return {
    async open(interaction) {
      await api.reply(interaction, { ...view(interaction.guild_id, interaction.member.user.id), flags: EPHEMERAL });
    },
    async act(interaction, action, value) {
      const { guild_id: guildId, member } = interaction;
      if (Object.hasOwn(COLUMNS, action)) store.setNature(guildId, member.user.id, COLUMNS[action], Number(value));
      await api.update(interaction, view(guildId, member.user.id));
    },
  };
}
