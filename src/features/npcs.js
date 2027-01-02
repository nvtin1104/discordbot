import { COLOR, mention, number } from '../format.js';
import { KIN } from '../rules/feud.js';
import { itemLabel } from '../rules/items.js';
import { BOND, bondDetailText, bondLevel, bondText, giftPrice, linesOf, npcName, npcPower, npcRealm, raceLabel, raceOf } from '../rules/npc.js';
import { GENDERS, natureLines, natureText } from '../rules/personality.js';
import { REALMS } from '../rules/realms.js';
import { EPHEMERAL, button, row } from './api.js';

const signed = (value) => (value > 0 ? `+${value}` : `${value}`);

/** Chuyện lớn của NPC, mỗi chuyện một dòng. */
const NEWS = {
  rise: ({ npc }) => ['⚡', `${npcName(npc)} đột phá thành công, bước vào **${REALMS[npc.realm].name}**!`],
  late: ({ npc }) => ['✨', `${npcName(npc)} đã đạt **${npcRealm(npc)}**.`],
  fallen: ({ npc }) => ['🥀', `${npcName(npc)} đột phá thất bại, thân tử đạo tiêu. Một tu sĩ khác vừa tìm đến vùng đất này.`],
  leave: ({ npc }) => ['🍂', `${npcName(npc)} từ biệt mọi người, vân du thiên hạ. Một tu sĩ khác vừa tìm đến vùng đất này.`],
  ascend: ({ npc }) => ['🌈', `${npcName(npc)} công đức viên mãn, phá không phi thăng!`],
  friend: ({ npc, other }) => ['🤝', `${npcName(npc)} và ${npcName(other)} kết nghĩa bằng hữu.`],
  foe: ({ npc, other }) => ['💢', `${npcName(npc)} và ${npcName(other)} trở mặt thành thù.`],
  fight: ({ npc, other, grudge }) => ['⚔️', `${npcName(npc)} giao đấu thắng ${npcName(other)}, cừu hận hai bên tăng lên **${grudge}**.`],
  rob: ({ npc, other, robbed, grudge }) => ['🗡️', `${npcName(npc)} cướp ${robbed ? `**${number(robbed)} linh khí**` : 'đồ'} của ${npcName(other)}, cừu hận hai bên tăng lên **${grudge}**.`],
  elder: ({ npc, other, elder, grudge }) => ['👴', `${npcName(npc)} đánh ${npcName(other)}, **${elder.name}** (${KIN[elder.kin].name.toLowerCase()} của ${other.name}) liền ra mặt dạy dỗ. Cừu hận hai bên lên **${grudge}**.`],
  lover: ({ npc, other }) => ['💞', `${npcName(npc)} và ${npcName(other)} kết thành đạo lữ, mời cả vùng uống rượu mừng.`],
};

const gained = ({ item, count }) => (count ? `**${count} ${itemLabel(item)}**` : `1 món quà, nhưng túi đầy nên phải bỏ lại`);
/** Chuyện gặp NPC khi lịch luyện. */
const MEETINGS = {
  befriend: () => 'Hai người nói chuyện rất hợp, hẹn ngày gặp lại.',
  trade: (result) => `Hai bên trao đổi ít đồ, bạn nhận được ${gained(result)}.`,
  rescue: (result) => `Bạn đang gặp khó giữa rừng thì được ra tay giúp đỡ, còn được tặng ${gained(result)}.`,
  teach: ({ grant }) => `Được chỉ điểm vài câu, bạn ngộ ra **${number(grant.amount)} linh khí**.`,
  spar: ({ win, points }) => (win ? `Hai người tỉ thí một trận, bạn thắng và nhận **${number(points)} linh thạch**.` : 'Hai người tỉ thí một trận, bạn thua nhưng tâm phục khẩu phục.'),
  rob: ({ win, points, stolen }) =>
    win
      ? `Đối phương định ra tay cướp bóc nhưng bị bạn đánh đuổi! Bạn thu được **${number(points)} linh thạch**.`
      : `Đối phương ra tay cướp bóc, bạn không địch lại${stolen ? ` và mất **${number(stolen)} linh thạch**` : ''}!`,
  quarrel: () => 'Lời qua tiếng lại, hai người chia tay không vui.',
};
export const meetText = (result) => {
  const details = [
    `Điểm tương tác ${signed(result.change)}: ${bondText(result.bond)}.`,
    bondDetailText(result.bond),
    ...(result.karmaGain ? [`✨ Nhân duyên **+${result.karmaGain}**`] : []),
    ...(result.grudgeGain ? [`⚔️ Cừu hận **+${result.grudgeGain}**`] : []),
  ].join('\n');
  return `Trên đường, bạn gặp ${npcName(result.npc)} (${raceLabel(result.npc)}, ${npcRealm(result.npc)}, ${natureText(result.npc)}).\n${MEETINGS[result.what](result)}\n${details}\nXem ở \`/npc\`.`;
};
const GISTS = { befriend: 'trò chuyện với', trade: 'trao đổi đồ với', rescue: 'được cứu giúp bởi', teach: 'được chỉ điểm bởi', spar: 'tỉ thí với', rob: 'đụng độ cướp bóc với', quarrel: 'cãi nhau với' };
export const meetGist = ({ what, npc }) => `${GISTS[what]} **${npc.name}**`;

/** NPC: tự hoạt động mỗi lượt, chỉ báo chuyện lớn và có giới hạn mỗi ngày. Người chơi gặp họ ở /npc. */
export function createNpcs({ store, api, channels, heaven, report, lecture, fortune }) {
  function listView(guildId, userId, note = '') {
    const people = store.acquaintances(guildId, userId);
    const totalKarma = people.reduce((sum, { bond }) => sum + (bond.nhan_duyen ?? 0), 0);
    const lines = people.map(({ npc, bond }) => {
      const extras = [
        ...(bond.grudge ? [`⚔️${bond.grudge}`] : []),
        ...(bond.nhan_duyen ? [`✨${bond.nhan_duyen}`] : []),
        ...(bond.trips ? [`🧭${bond.trips}`] : []),
      ];
      return `${npcName(npc)} [${raceLabel(npc)}]: ${npcRealm(npc)}, ${bondText(bond)}${extras.length ? ` · ${extras.join(' ')}` : ''}`;
    });
    return {
      embeds: [{ color: COLOR, title: '👥 Tu sĩ trong vùng', description: [...(note ? [`${note}\n`] : []), `✨ Tổng nhân duyên: **${totalKarma}**`, '', ...lines, '', 'Họ tự tu luyện, tự kết giao, đánh nhau hoặc cướp bóc, và có thể rời đi. Người từ Bằng hữu trở lên sẽ không bỏ bạn mà đi, trừ khi phi thăng; tương tác khi đã kết bạn còn tăng điểm nhân duyên.'].join('\n') }],
      components: [
        row({
          type: 3,
          custom_id: 'npc:pick',
          placeholder: 'Chọn người muốn gặp',
          options: people.slice(0, 25).map(({ npc, bond }) => ({ label: npc.name, value: String(npc.id), description: `${npcRealm(npc)}, ${bond.partner ? 'Đạo lữ' : BOND.levels[bondLevel(bond.points)].name}`.slice(0, 100) })),
        }),
      ],
    };
  }

  const tieText = ({ npc, points, lover, grudge = 0 }) =>
    `${lover ? '💞 đạo lữ' : grudge >= BOND.grudge.hostile ? `⚔️ thù hận (${grudge})` : points > 0 ? '🤝 bằng hữu' : '💢 kẻ thù'} của **${npc.name}**`;

  function view(guildId, userId, id, note = '') {
    const info = store.npcInfo(guildId, userId, id, Date.now());
    if (!info) return listView(guildId, userId, note || 'Người này đã rời khỏi vùng đất này.');
    const { npc, bond, ties, used, total, dual } = info;
    const { company, dual: together, perNpc, perDay, partner } = BOND;
    const level = bondLevel(bond.points);
    const over = used >= perNpc || total >= perDay;
    const next = BOND.levels[level + 1];
    const goal = bond.partner ? '' : next ? `, còn ${next.points - bond.points} điểm tới ${next.name}` : bond.points < partner ? `, còn ${partner - bond.points} điểm để kết đạo lữ` : ', đã đủ thân để kết đạo lữ';
    return {
      embeds: [
        {
          color: COLOR,
          title: `${GENDERS[npc.gioi_tinh].emoji} ${npc.name}`,
          description: [
            ...(note ? [`${note}\n`] : []),
            `Chủng tộc: **${raceLabel(npc)}** (${raceOf(npc).note})`,
            `Cảnh giới: **${npcRealm(npc)}**, khoảng **${number(Math.round(npcPower(npc)))}** chiến lực`,
            ...natureLines(npc),
            ...(npc.last ? [`Gần đây: ${npc.last}`] : []),
            ...(ties.length ? [`Quan hệ: ${ties.slice(0, 5).map(tieText).join(', ')}`] : []),
            '',
            `Với bạn: **${bondText(bond)}**${goal}`,
            bondDetailText(bond),
            `Lượt hôm nay: **${used}/${perNpc}** với người này, **${total}/${perDay}** tất cả`,
            ...(bond.trips ? [`🧭 Đang đồng hành, còn **${bond.trips}** chuyến lịch luyện`] : []),
            `-# Đồng hành cần ${BOND.levels[company.level].name}: đi cùng ${company.trips} chuyến, +${company.boost * 100}% công và HP khi gặp yêu thú. Song tu cần ${BOND.levels[together.level].name}: cả hai cùng vận công, được linh khí, mỗi ngày ${together.perDay} lần.`,
          ].join('\n'),
        },
      ],
      components: [
        row(
          button(`npc:talk:${id}`, 'Trò chuyện', 'primary', over),
          button(`npc:gift:${id}`, `Tặng quà (${number(giftPrice(npc))})`, 'primary', over),
          button(`npc:invite:${id}`, 'Mời đồng hành', 'success', over || Boolean(bond.trips) || (!bond.partner && level < company.level)),
          button(`npc:dual:${id}`, 'Song tu', 'success', over || dual >= together.perDay || (!bond.partner && level < together.level)),
        ),
        row(
          button(`npc:fight:${id}`, 'Động thủ', 'danger', over),
          bond.partner ? button(`npc:askpart:${id}`, 'Chia tay', 'danger') : button(`npc:askvow:${id}`, 'Kết đạo lữ', 'success', over || bond.points < partner),
          button('npc:list', 'Danh sách', 'secondary'),
        ),
      ],
    };
  }

  /** Hỏi lại trước khi kết đạo lữ hoặc chia tay. */
  function confirmView(guildId, id, deed) {
    const npc = store.npcs(guildId).find((one) => one.id === Number(id));
    if (!npc) return null;
    const vow = deed === 'vow';
    return {
      embeds: [{
        color: COLOR,
        title: vow ? '💞 Kết đạo lữ' : '💔 Chia tay',
        description: vow
          ? `Bạn muốn cùng ${npcName(npc)} kết thành đạo lữ? Mỗi người chỉ có một đạo lữ NPC, song tu cùng đạo lữ được thêm linh khí.`
          : `Bạn muốn chia tay ${npcName(npc)}? Điểm tương tác sẽ trở về mức ${BOND.levels[BOND.company.level].name}.`,
      }],
      components: [row(button(`npc:${deed}:${id}`, 'Xác nhận', vow ? 'success' : 'danger'), button(`npc:view:${id}`, 'Để sau', 'secondary'))],
    };
  }

  const PROBLEMS = {
    gone: () => 'Người này đã rời khỏi vùng đất này.',
    tired: ({ npc }) => `**${npc.name}** đã bận việc khác, mai hãy quay lại.`,
    limit: () => 'Hôm nay bạn đã giao thiệp đủ nhiều rồi, mai hãy tiếp tục.',
    poor: ({ price }) => `Bạn không đủ **${number(price)} linh thạch** để mua quà.`,
    low: ({ level }) => `Hai người chưa đủ thân, cần từ bậc **${BOND.levels[level].name}**.`,
    with: () => 'Hai người đang đồng hành rồi.',
    done: () => 'Hôm nay bạn đã song tu rồi.',
    already: () => 'Hai người đã là đạo lữ.',
    far: () => `Cần **${BOND.partner}** điểm tương tác để kết đạo lữ.`,
    have: () => 'Bạn đã có đạo lữ rồi.',
    taken: ({ npc }) => `**${npc.name}** đã có đạo lữ.`,
    none: () => 'Hai người không phải đạo lữ.',
  };
  function resultText(deed, result, person) {
    const { npc, change, bond, price, line, grant, levelUp, win, points, coreItem, karmaGain, grudgeChange } = result;
    const lines = linesOf(npc);
    const text = {
      talk: () => `💬 *"${lines[Math.floor(line * lines.length)].replaceAll('{ban}', GENDERS[person.gioi_tinh].call).replace(/^./, (first) => first.toUpperCase())}"*`,
      gift: () => `🎁 Bạn tặng **${npc.name}** một món quà giá **${number(price)} linh thạch**.`,
      invite: () => `🧭 **${npc.name}** nhận lời đồng hành cùng bạn **${bond.trips}** chuyến lịch luyện tới.`,
      dual: () => `☯️ Hai người cùng vận công, linh khí tuần hoàn. Bạn nhận **${number(grant?.amount ?? 0)} linh khí**.`,
      fight: () => (win ? `⚔️ Bạn động thủ thắng **${npc.name}**, thu được **${number(points)} linh thạch**${coreItem ? ` và 1 ${itemLabel(coreItem)}` : ''}!` : `⚔️ Bạn động thủ thua **${npc.name}**.`),
      vow: () => `💞 Trời đất chứng giám, bạn và **${npc.name}** kết thành đạo lữ!`,
      part: () => `💔 Bạn và **${npc.name}** chia tay, từ nay vẫn là bằng hữu.`,
    }[deed]();
    return [
      text,
      ...(change > 0 ? [`Điểm tương tác +${change}.${levelUp ? ` Hai người đã là **${BOND.levels[bondLevel(bond.points)].name}**!` : ''}`] : []),
      ...(change < 0 ? [`Điểm tương tác ${change}.`] : []),
      ...(karmaGain > 0 ? [`✨ Nhân duyên **+${karmaGain}** (tổng ${bond.nhan_duyen}).`] : []),
      ...(grudgeChange > 0 ? [`⚔️ Cừu hận **+${grudgeChange}** (tổng ${bond.grudge}).`] : []),
      ...(grudgeChange < 0 ? [`🕊️ Cừu hận **${grudgeChange}** (còn ${bond.grudge}).`] : []),
    ].join('\n');
  }

  function masterVisitText(visit) {
    const giver = visit.giverId ? `Đại năng ${visit.master}` : `**${visit.master}**`;
    if (visit.what === 'fortune') return `✨ ${giver} tình cờ đi qua, thấy ${mention(visit.userId)} hữu duyên liền ban tặng một **cơ duyên lớn**!`;
    if (visit.what === 'stones') return `💎 ${giver} ghé thăm ${mention(visit.userId)}, thưởng cho **${number(visit.points)} linh thạch**.`;
    if (visit.what === 'item') return `🎁 ${giver} ghé thăm ${mention(visit.userId)}, tặng ${visit.count ? `**${visit.count} ${itemLabel(visit.item)}**` : '1 món quà nhưng túi đã đầy'}.`;
    return `🌟 ${giver} ghé thăm ${mention(visit.userId)}, chỉ điểm vài câu giúp ngộ ra **${number(visit.grant.amount)} linh khí**.`;
  }

  return {
    async tick(now) {
      for (const { guildId, userId } of store.takeAscensions()) {
        const top = REALMS.at(-1).name;
        await heaven.tell(guildId, userId, `🌌 phi thăng, chứng đạo **${top}**`, {
          content: mention(userId),
          embeds: [{ color: COLOR, title: `🌌 ${top} giáng thế`, description: `Trời đất rung chuyển! ${mention(userId)} một bước phi thăng, chứng đạo **${top}**.\n\nĐại năng ẩn thế không khuấy động linh khí thiên địa, nhưng thỉnh thoảng sẽ ban **cơ duyên** cho đạo hữu có duyên.` }],
          allowed_mentions: { users: [userId] },
        }).catch((error) => console.error('Không báo được phi thăng:', error));
      }
      for (const event of store.tickNpcs(now)) {
        if (event.told) {
          const [emoji, text] = NEWS[event.kind](event);
          const data = { embeds: [{ color: COLOR, description: `${emoji} ${text}` }], allowed_mentions: { parse: [] } };
          const sent = await channels.broadcast(event.guildId, null, data).catch((error) => console.error('Không báo được chuyện của NPC:', error));
          await heaven.note(event.guildId, null, `${emoji} ${text}`, sent?.channelId);
        }
        if (event.lecture) await lecture(event.guildId, event.npc, now).catch((error) => console.error('Không mở được buổi giảng đạo:', error));
      }
      for (const visit of [...(store.tickMasters?.(now, 'due') ?? []), ...store.tickBestows(now)]) {
        const text = masterVisitText(visit);
        await heaven.tell(visit.guildId, visit.userId, `🌟 được đại năng ${visit.giverId ? visit.master : `**${visit.master}**`} ban cơ duyên`, {
          embeds: [{ color: COLOR, title: '🌟 Đại năng giáng lâm', description: text }],
          allowed_mentions: { users: [visit.userId] },
        }).catch((error) => console.error('Không báo được đại năng ghé thăm:', error));
        if (visit.grant) await report(visit.guildId, visit.userId, visit.grant).catch((error) => console.error('Không báo được linh khí đại năng:', error));
        if (visit.offer && fortune?.announce) await fortune.announce(visit.guildId, visit.userId, visit.offer).catch((error) => console.error('Không báo được cơ duyên đại năng:', error));
      }
    },

    async open(interaction) {
      await api.reply(interaction, { ...listView(interaction.guild_id, interaction.member.user.id), flags: EPHEMERAL });
    },

    async act(interaction, action, id) {
      const { guild_id: guildId, member, channel_id: channelId } = interaction;
      const userId = member.user.id;
      if (action === 'list') return api.update(interaction, listView(guildId, userId));
      if (action === 'pick' || action === 'view') return api.update(interaction, view(guildId, userId, action === 'pick' ? interaction.data.values[0] : id));
      if (action === 'askvow' || action === 'askpart') {
        return api.update(interaction, confirmView(guildId, id, action.slice(3)) ?? listView(guildId, userId, PROBLEMS.gone()));
      }
      if (!DEEDS.has(action)) return undefined;
      const result = store.befriend(guildId, userId, id, action, Date.now());
      const note = result.status === 'ok' ? resultText(action, result, store.getCultivator(guildId, userId)) : `⚠️ ${PROBLEMS[result.status](result)}`;
      await api.update(interaction, view(guildId, userId, id, note));
      if (result.status !== 'ok') return undefined;
      if (action === 'vow') await heaven.note(guildId, userId, `💞 kết thành đạo lữ với **${result.npc.name}**`);
      if (action === 'dual') heaven.record(guildId, userId, `☯️ cùng **${result.npc.name}** song tu, được **${number(result.grant.amount)}** linh khí`);
      if (result.grant) await report(guildId, userId, result.grant, channelId);
      return undefined;
    },
  };
}
const DEEDS = new Set(['talk', 'gift', 'invite', 'dual', 'fight', 'vow', 'part']);
