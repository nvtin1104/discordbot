import { config } from '../config.js';
import { COLOR, durationText, mention, number, percent, time, times } from '../format.js';
import { EVENT_KINDS, TRIAL_KINDS, crowdRate } from '../rules/events.js';
import { ITEMS, itemLabel } from '../rules/items.js';
import { NPC, npcName } from '../rules/npc.js';
import { STATS } from '../rules/realms.js';
import { button, row } from './api.js';
import { legacyText } from './fortune.js';
import { lootText, prize } from './loot.js';

const EVENT_TEXT = {
  drop: { title: '🌠 Cơ duyên', action: 'Tham gia', style: 'success' },
  secretRealm: { title: '🏯 Bí cảnh', action: 'Tiến vào', style: 'primary' },
  raid: { title: '🐲 Yêu thú tập kích', action: 'Nghênh chiến', style: 'danger' },
  cave: { title: '🕳️ Động phủ', action: 'Thám hiểm', style: 'primary' },
  legacy: { title: '📜 Truyền thừa', action: 'Nhận khảo nghiệm', style: 'primary' },
  body: { title: '🧬 Tẩy thể cơ duyên', action: 'Tẩy luyện', style: 'success' },
  trial: { title: '🗿 Thí luyện', action: 'Vượt ải', style: 'danger' },
  mentor: { title: '🧙 Đại năng giảng đạo', action: 'Nghe đạo', style: 'success' },
};

/** Danh sách dài thì cắt bớt để không vượt giới hạn của Discord. */
const MAX_LINES = 25;
const listed = (lines) =>
  lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES), `… và ${lines.length - MAX_LINES} người khác`] : lines;

/** Kiểm tra một sự kiện do quản trị tạo, trả về lời báo lỗi hoặc null. */
export function eventProblem({ kind, rate, ms, points, item }) {
  const { maxRate, minMs, maxMs, maxPoints } = config.event;
  if (kind === 'stop') return null;
  if (kind === 'boost') {
    if (!(rate > 1 && rate <= maxRate)) return `Hệ số nhân linh khí phải lớn hơn 1 và tối đa ${maxRate}.`;
    if (!(ms >= minMs && ms <= maxMs)) return 'Sự kiện phải kéo dài từ 10 phút đến 24 giờ.';
    return null;
  }
  if (!EVENT_KINDS.includes(kind)) return 'Loại sự kiện không hợp lệ.';
  if (kind !== 'drop') return null;
  if (item) return Object.hasOwn(ITEMS, item) && ITEMS[item].find ? null : 'Vật phẩm này không thả làm cơ duyên được.';
  if (!Number.isInteger(points) || points < 1 || points > maxPoints) {
    return `Cơ duyên thưởng từ 1 đến ${number(maxPoints)} linh thạch.`;
  }
  return null;
}

/** Sự kiện chung của máy chủ: cơ duyên, bí cảnh, tập kích, thử thách riêng và nhân linh khí. */
export function createEvents({ store, api, channels, heaven, fortune, report, tell }) {
  const { newsChannel, sendEvent, broadcast } = channels;

  /** Mở sự kiện nhóm nếu đã đến giờ: ở kênh Thiên Đạo hoặc kênh thông báo, chưa đặt thì kênh đang chat hoặc kênh bot. */
  async function drop(guildId, now, chatChannel) {
    const wanted = newsChannel(guildId) ?? chatChannel ?? store.getChannel(guildId);
    const event = wanted && store.rollEvent(guildId, wanted, now);
    if (event) await postEvent(guildId, event, chatChannel);
  }

  function eventView(event, members = event.members ?? []) {
    const { title, action, style } = EVENT_TEXT[event.kind];
    const { chance, stat, lostShare = 0, lostQi = Math.round(event.qi * lostShare) } = config[event.kind];
    const odds = TRIAL_KINDS.includes(event.kind)
      ? `\nMỗi người tự thử riêng, tỉ lệ thành công từ **${percent(chance)}**, ${STATS[stat].emoji} ${STATS[stat].name} càng cao càng dễ. ${lostQi ? `Thất bại mất khoảng **${number(lostQi)}** linh khí, cũng nhân với tốc độ tu luyện và cảnh giới.` : 'Thất bại thì không mất gì.'}`
      : '';
    const qiNote = ', linh khí nhân với tốc độ tu luyện và cảnh giới';
    // Quỹ chung của bí cảnh và tập kích lớn dần theo số người.
    const pool = (amount) => number(Math.round(amount * crowdRate(members.length)));
    const body = {
      drop: `Linh quang lóe lên, **${prize(event)}** rơi xuống nơi này!\n${event.item ? 'Bốc thăm một người, khí vận cao dễ trúng hơn' : 'Chia theo khí vận và cảnh giới của người tham gia'}.`,
      secretRealm: `Cổng bí cảnh mở ra, bên trong có **${pool(event.points)} linh thạch** và **${pool(event.qi)} linh khí**, càng đông càng nhiều.\nCần khoảng **${number(event.power)}** chiến lực, đông người thì dễ vượt ải hơn. Thưởng chia theo chiến lực${qiNote}.`,
      raid: `Bầy yêu thú **${number(event.power)}** chiến lực đang kéo tới!\nThắng thì chia **${pool(event.points)} linh thạch**, **${pool(event.qi)} linh khí** (càng đông càng nhiều) và Yêu Đan theo chiến lực${qiNote}. Thua thì mỗi người mất ${percent(config.raid.lostShare)} phần linh khí đáng lẽ được chia.`,
      cave: `Một động phủ thượng cổ hé mở, bên trong có thiên tài địa bảo và khoảng **${number(event.points)} linh thạch** cho mỗi người, nhưng cấm chế trùng trùng.`,
      legacy: `Tàn hồn đại năng tìm người kế thừa. Vượt qua khảo nghiệm thì được chọn 1 trong ${config.legacy.choices} **công pháp**.`,
      body: `Linh tuyền tẩy tủy phạt mao tuôn trào. Chịu được thì được chọn 1 trong ${config.body.choices} **thể chất**, hoặc giữ thể chất cũ.`,
      trial: `Bia thí luyện giáng thế! Vượt ải được khoảng **${number(event.qi)} linh khí**, **${number(event.points)} linh thạch**, ${percent(config.trial.lootChance)} có thêm vật phẩm truyền thừa${qiNote}.`,
      mentor: `${event.hostNpc ? `${npcName(event.hostNpc)} mở đàn giảng đạo, người càng thân càng dễ ngộ.` : 'Một vị đại năng dừng chân giảng đạo.'} Ngộ ra được thì nhận khoảng **${number(event.qi)} linh khí**${qiNote}.`,
    }[event.kind];
    const allies = event.allyNpcs?.length ? `\n🤝 ${event.allyNpcs.map(npcName).join(', ')} cũng tham gia, tăng ${percent(event.allyNpcs.length * NPC.allies.bonus)} sức cả nhóm và không chia thưởng.` : '';
    const statPrize = STATS[config.world.statRewards[event.kind]];
    const globalPrize = statPrize ? `\n${statPrize.emoji} Thành công sẽ ban **+1 ${statPrize.name} vĩnh viễn** cho mọi tu sĩ của máy chủ (mỗi chỉ số một lần/ngày, kể cả offline).` : '';
    const joined = members.length ? `\n\nĐã tham gia (${members.length}): ${listed(members.map(mention)).join(', ')}` : '';
    return {
      embeds: [{ color: COLOR, title: `${title} xuất hiện`, description: `${body}${odds}${allies}${globalPrize}\nAi hoạt động từ ${durationText(config.world.activeMs)} trước đến khi kết thúc đều **tự động tham gia**. Kết thúc ${time(event.expiresAt)}.${joined}` }],
      components: [row(button(`drop:join:${event.id}`, action, style))],
    };
  }

  function victimLine({ userId, lost, blocked }) {
    if (blocked) return `${mention(userId)}: ${itemLabel('ho_than')} đã che chở`;
    return `${mention(userId)}: ${lost ? `mất **${number(lost)}** linh khí` : 'bình an'}`;
  }

  /** Kết quả của một sự kiện nhóm đã chốt. */
  function resultEmbed({ event, empty, rate, win, shares = [], victims = [], fails = [], worldStat }) {
    const { title } = EVENT_TEXT[event.kind];
    const lines = [];
    if (empty) {
      lines.push(
        { drop: 'Không ai tham gia, cơ duyên đã tan biến.', secretRealm: 'Không ai tiến vào, bí cảnh đã đóng.', raid: 'Không ai ra đánh, yêu thú đã bỏ đi.' }[event.kind] ??
          'Không ai tham gia, cơ duyên đã tan biến.',
      );
    } else if (event.kind === 'drop') {
      lines.push(event.item ? 'Thiên đạo đã chọn người hữu duyên:' : `**${prize(event)}** được chia theo khí vận:`);
    } else if (event.kind === 'secretRealm') {
      lines.push(
        rate > 1 ? '🌟 Vượt ải hoàn mỹ, được gấp rưỡi thưởng!' : rate < 1 ? '💨 Chỉ qua được nửa bí cảnh, được nửa thưởng.' : '✅ Vượt ải thành công!',
      );
    } else if (TRIAL_KINDS.includes(event.kind)) {
      lines.push(`✅ **${shares.length}** người thành công, 💥 **${fails.length}** người thất bại.`);
    } else {
      lines.push(win ? '⚔️ Đã đẩy lùi yêu thú!' : '💥 Thất thủ, người tham chiến bị thương.');
    }
    if (worldStat) {
      const stat = STATS[worldStat.stat];
      lines.push(`${stat.emoji} Thiên đạo ban **+${worldStat.amount} ${stat.name} vĩnh viễn** cho **${number(worldStat.people)} tu sĩ toàn máy chủ**, kể cả offline.`);
    } else if (!empty && shares.length && (event.kind !== 'secretRealm' || rate >= 1)) {
      lines.push('Thưởng chỉ số toàn máy chủ của loại này đã được nhận hôm nay (hoặc chưa có tu sĩ đủ điều kiện).');
    }
    const shareLines = shares.map(({ userId, points, qi, items, offer }) => {
      const parts = [
        ...(points ? [`**${number(points)}** linh thạch`] : []),
        ...(qi ? [`**${number(qi)}** linh khí`] : []),
        ...items.map(lootText),
        ...(offer?.kind === 'legacy' ? ['được chọn một công pháp'] : offer?.kind === 'body' ? ['được chọn một thể chất'] : []),
      ];
      return `${TRIAL_KINDS.includes(event.kind) ? '✅ ' : ''}${mention(userId)}: ${parts.join(', ')}`;
    });
    const failLines = fails.map(({ userId, lost }) => `💥 ${mention(userId)}: thất bại${lost ? `, mất **${number(lost)}** linh khí` : ''}`);
    const friends = [event.hostNpc, ...(event.allyNpcs ?? [])].filter(Boolean);
    if (!empty && friends.length) lines.push(`🤝 Mọi người thân với ${friends.map(npcName).join(', ')} hơn (+${NPC.allies.bond} điểm tương tác).`);
    lines.push('', ...listed([...shareLines, ...victims.map(victimLine), ...failLines]));
    return { color: COLOR, title: `${title} kết thúc`, description: lines.join('\n').slice(0, 4000) };
  }

  async function postEvent(guildId, event, chatChannel) {
    try {
      const sent = await sendEvent(guildId, chatChannel, eventView(event));
      if (sent?.messageId) store.setEventMessage(event.id, sent.channelId, sent.messageId);
    } catch (error) {
      store.deleteEvent(event.id);
      throw error;
    }
  }

  /** Sửa tin nhắn sự kiện thành kết quả, không sửa được thì gửi tin mới. Thưởng đã cộng nên lỗi chỉ được ghi log. */
  async function announceResult(result) {
    const { guild_id: guildId, channel_id: channelId, message_id: messageId } = result.event;
    const data = { embeds: [resultEmbed(result)], components: [], allowed_mentions: { parse: [] } };
    try {
      if (!messageId) throw new Error('sự kiện chưa có tin nhắn');
      await api.edit(channelId, messageId, data);
    } catch (error) {
      console.error('Không sửa được tin sự kiện:', error);
      await sendEvent(guildId, channelId, data).catch((failure) => console.error('Không báo được kết quả sự kiện:', failure));
    }
    const { title, description } = data.embeds[0];
    await heaven.note(guildId, null, `${title}: ${description.split('\n')[0]}${result.worldStat ? ` · +${result.worldStat.amount} ${STATS[result.worldStat.stat].name} cho ${number(result.worldStat.people)} tu sĩ` : ''}`, channelId);
    for (const { userId, grant, offer } of result.shares ?? []) {
      await fortune.announce(guildId, userId, offer, channelId);
      if (grant) await report(guildId, userId, grant, channelId).catch((error) => console.error('Không báo được lên tầng:', error));
    }
  }

  return {
    drop,

    /** NPC mở đàn giảng đạo, ai đang hoạt động thì tự tham gia. */
    async lecture(guildId, npc, now) {
      const wanted = newsChannel(guildId) ?? store.getChannel(guildId);
      if (wanted) await postEvent(guildId, store.addEvent(guildId, wanted, { kind: 'mentor', host: npc.id }, now));
    },

    /** Mô tả sự kiện cho quản trị xem trước khi xác nhận. */
    describeEvent(guildId, event, now) {
      const boost = store.getBoost(guildId, now);
      const running = boost && `linh khí ${times(boost.rate)}, hết ${time(boost.ends_at)}`;
      if (event.kind === 'stop') return running ? `Kết thúc sớm sự kiện ${running}` : 'Không có sự kiện nhân linh khí nào đang chạy';
      if (event.kind === 'drop') {
        return `Thả ngay một cơ duyên: **${prize(event)}**, ${event.item ? 'bốc thăm một người tham gia' : 'chia theo khí vận cho người tham gia'}. Người đang hoạt động tự động tham gia`;
      }
      if (event.kind !== 'boost') {
        return `Mở ngay **${EVENT_TEXT[event.kind].title}** trong ${durationText(config[event.kind].openMs)}, những người đang hoạt động tự động tham gia`;
      }
      return `Linh khí **${times(event.rate)}** cho cả máy chủ trong **${durationText(event.ms)}** kể từ lúc xác nhận${running ? `\nThay cho sự kiện đang chạy: ${running}` : ''}`;
    },

    /** Bắt đầu một sự kiện đã qua eventProblem. Trả về câu ghi nhật ký. */
    async startEvent(guildId, event, channelId, now) {
      const home = newsChannel(guildId) ?? store.getChannel(guildId) ?? channelId;
      if (event.kind !== 'boost' && event.kind !== 'stop') {
        await postEvent(guildId, store.addEvent(guildId, channelId, event, now), channelId);
        return event.kind === 'drop' ? `đã thả cơ duyên ${prize(event)}.` : `đã mở sự kiện ${EVENT_TEXT[event.kind].title}.`;
      }
      if (event.kind === 'stop') {
        if (!store.stopBoost(guildId)) return null;
        await broadcast(guildId, home, { content: '🎊 Sự kiện nhân linh khí đã kết thúc sớm.' }).catch(console.error);
        return 'đã kết thúc sớm sự kiện nhân linh khí.';
      }
      const endsAt = now + event.ms;
      store.startBoost(guildId, home, event.rate, endsAt);
      // Sự kiện đã chạy, nên không gửi được thông báo cũng không hủy.
      await broadcast(guildId, home, {
        embeds: [
          {
            color: COLOR,
            title: `🎊 Linh khí triều dâng ${times(event.rate)}`,
            description: `Mọi linh khí từ nhắn tin, treo voice, điểm danh và lịch luyện được nhân **${number(event.rate)}** lần.\nKết thúc ${time(endsAt)}.`,
          },
        ],
      }).catch((error) => console.error('Không báo được sự kiện:', error));
      return `đã bật sự kiện linh khí ${times(event.rate)} trong ${durationText(event.ms)}.`;
    },

    async joinEvent(interaction, id) {
      const { guild_id: guildId, member } = interaction;
      const { status, event, members } = store.joinEvent(id, guildId, member.user.id, Date.now());
      if (status !== 'ok') {
        await api.whisper(
          interaction,
          status === 'joined' ? 'Bạn đã tham gia rồi (người đang hoạt động được tự động ghi danh), hãy chờ kết quả.' : 'Sự kiện này đã kết thúc.',
        );
        return;
      }
      await api.update(interaction, { ...eventView(event, members), allowed_mentions: { parse: [] } });
    },

    /** Báo các sự kiện vừa kết thúc và chốt các sự kiện nhóm hết giờ. */
    async tick(now) {
      for (const { guild_id: guildId, channel_id: channelId, rate } of store.expireBoosts(now)) {
        await broadcast(guildId, channelId, { content: `🎊 Sự kiện linh khí ${times(rate)} đã kết thúc.` }).catch((error) =>
          console.error('Không báo được sự kiện kết thúc:', error),
        );
      }
      for (const result of store.settleEvents(now)) await announceResult(result);
      for (const { guildId, userId, learned } of store.settleLegacies(now)) {
        const content = `📜 ${mention(userId)} chưa chọn truyền thừa nên tự động ${legacyText(learned)}.`;
        await tell(guildId, userId, content).catch((error) => console.error('Không báo được truyền thừa:', error));
      }
    },
  };
}
