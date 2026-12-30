import { attendanceDays } from '../rules/attendance.js';
import { fighter } from '../rules/combat.js';
import { config } from '../config.js';
import { COLOR, durationText, number } from '../format.js';
import { gearName } from '../rules/gear.js';
import { ITEMS, battlePill, formation, itemLabel, pillKey } from '../rules/items.js';
import { insightText, learnBonus } from '../rules/insight.js';
import { learnedText } from './alchemy.js';
import { createJourney } from './journey.js';
import { physiqueLabel, physiqueText, resonanceText } from '../rules/physiques.js';
import {
  PATHS,
  REALMS,
  rootSpeed,
  STAGES,
  STATS,
  OPEN_STATS,
  TIERS,
  activeBuffs,
  costRate,
  foundationsOf,
  pathsFrom,
  progressOf,
  realmCost,
  realmName,
  rootLabel,
  speed,
} from '../rules/realms.js';
import { NPC, npcName } from '../rules/npc.js';
import { natureText } from '../rules/personality.js';
import { powerLabel, powerText } from '../rules/powers.js';
import { mindText, renownText } from '../rules/renown.js';
import { RECIPES } from '../rules/roots.js';
import { skillLabel } from '../rules/skills.js';
import { TECHNIQUES, levelOf, techniqueLabel } from '../rules/techniques.js';
import { worldInfo, worldRate } from '../rules/world.js';
import { avatarUrl, button, option, row } from './api.js';
import { createFortune, legacyText } from './fortune.js';
import { checkInLines } from './members.js';
import { willOf } from '../rules/journey.js';
import { EVENT_KINDS, TRIAL_KINDS, crowdRate } from '../rules/events.js';
import { progressBar } from './progress.js';

const EPHEMERAL = 64;
const MEDALS = ['🥇', '🥈', '🥉'];
const percent = (value) => `${Math.round(value * 100)}%`;
const joinedAt = (member) => Date.parse(member.joined_at) || null;
const time = (at) => `<t:${Math.ceil(at / 1000)}:R>`;

/** Xếp nút thành các hàng, Discord cho tối đa 5 nút mỗi hàng. */
const buttonRows = (buttons) =>
  Array.from({ length: Math.ceil(buttons.length / 5) }, (_, index) => row(...buttons.slice(index * 5, index * 5 + 5)));

function progressText(progress) {
  const { tier, current, needed, full, extra } = progress;
  if (full) return `${progressBar(1)}\nĐã viên mãn, tích trữ thêm **${number(extra)}** linh khí cho cảnh giới sau. Đang ở bình cảnh nên linh khí chuyển sang tu công pháp khi tinh lực trên ${config.technique.focus.reserve}`;
  const next = tier < TIERS ? `lên tầng ${tier + 1}` : 'viên mãn';
  return `${progressBar(current / needed)}\n${number(current)}/${number(needed)} linh khí, còn **${number(needed - current)}** để ${next}`;
}

/** Tên phần thưởng của một cơ duyên. */
const prize = ({ item, points }) => (item ? `1 ${itemLabel(item)}` : `${number(points)} linh thạch`);

const potentials = Object.values(PATHS).flatMap((table) => Object.values(table).map(({ potential }) => potential));
const mention = (id) => `<@${id}>`;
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
const WOES = { tau_hoa: '🔥 Tẩu hỏa nhập ma', tam_ma: '👁️ Tâm ma quấy nhiễu', danh_len: '🐾 Yêu thú đánh lén', cuop: '🥷 Gặp cướp', bi_danh: '👊 Tai bay vạ gió', set_danh: '🌩️ Thiên lôi giáng xuống' };

/** Một vật phẩm vừa nhận, ghi rõ nếu đã tự dùng. */
export function lootText({ item, used, grant, learned, skill, recipe, exotic, formula, known, left }) {
  if (formula) return `1 ${itemLabel(item)}: ${learnedText({ formula, known })}`;
  if (grant) return `1 ${itemLabel(item)} (tự hấp thu, +${number(grant.amount)} linh khí)`;
  if (learned) {
    const what = learned.known ? `thêm ${config.technique.bookExp} thuần thục` : 'lĩnh ngộ';
    return `1 ${itemLabel(item)} (tự học, ${what} ${techniqueLabel(learned.technique)})`;
  }
  if (skill) {
    const what = skill.known ? `thêm ${config.skill.bookExp} thuần thục` : 'lĩnh ngộ';
    return `1 ${itemLabel(item)} (tự học, ${what} ${skillLabel(skill.skill)})`;
  }
  if (recipe) return `1 ${itemLabel(item)} (tự học ${RECIPES[recipe].name}, xem ở \`/hoso\`, mục Thể chất & linh căn)`;
  if (exotic) return `1 ${itemLabel(item)} (đã biết hết, đổi thành 1 ${itemLabel(exotic)}${left ? ', túi đầy nên phải bỏ lại' : ''})`;
  if (left) return `1 ${itemLabel(item)} (túi đầy nên phải bỏ lại)`;
  return `1 ${itemLabel(item)}${used ? ' (tự dùng, hết trạng thái xấu)' : ''}`;
}

/** Danh sách dài thì cắt bớt để không vượt giới hạn của Discord. */
const MAX_LINES = 25;
const listed = (lines) =>
  lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES), `… và ${lines.length - MAX_LINES} người khác`] : lines;

const times = (rate) => `×${number(rate)}`;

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

/**
 * Tu luyện: nhận linh khí, đột phá, hồ sơ và cơ duyên.
 * `syncRoles({ guildId, userId, realm, roles })` gán role mốc, do mỗi bản cung cấp và không ném lỗi.
 */
export function createCultivation({ store, api, syncRoles, channels, heaven, alchemy, market }) {
  const { newsChannel, sendHeaven, sendEvent, broadcast } = channels;
  /** Có vừa đạt tầng đáng thông báo không. */
  function isMilestone({ before, after }) {
    if (after.full && !before.full) return true;
    return config.realm.announceTiers.some((tier) => before.tier < tier && after.tier >= tier);
  }

  /** Báo ở kênh thông báo và ghi vào Thiên Đạo. `text` là dòng ghi lại, không kèm tên người. */
  async function announce(guildId, userId, content, text, chatChannel) {
    const sent = await broadcast(guildId, chatChannel, { content, allowed_mentions: { users: [userId] } });
    await heaven.note(guildId, userId, text, sent?.channelId);
  }

  const fortune = createFortune({ store, api, sendNear: sendHeaven });
  const tell = (guildId, userId, content, chatChannel) =>
    heaven.tell(guildId, userId, content.replace(`${mention(userId)} `, ''), { content, allowed_mentions: { users: [userId] } }, chatChannel);

  function findText(userId, find) {
    const start = `🍀 ${mention(userId)} gặp cơ duyên, `;
    if (find.master) return `🧙 ${mention(userId)} gặp **${find.master}** chỉ điểm, ngộ ra **${number(find.grant.amount)} linh khí**!`;
    if (find.items.length) return `${start}nhặt được **${find.items.map(lootText).join('**, **')}**!`;
    return `${start}nhặt được **${prize(find)}**!`;
  }

  function woeText(userId, { kind, blocked, lost, until, enemy, win, points, will, broken }) {
    const start = `${WOES[kind]}! ${mention(userId)}`;
    if (blocked) return `${start} được ${itemLabel('ho_than')} che chở, bình an vô sự (đã dùng 1 lá).`;
    const { speed: slow, combat: weak } = config.woe;
    if (kind === 'tau_hoa') {
      return `${start} mất **${number(lost)}** linh khí, tốc độ tu luyện giảm ${percent(1 - slow)} đến ${time(until)}.`;
    }
    if (kind === 'tam_ma') return `${start} bị giảm ${percent(1 - weak)} công và thủ đến ${time(until)}.`;
    const damage = broken?.length ? ` Đã hỏng: ${broken.join(', ')}, sửa ở \`/trangbi\`.` : ' Trang bị bị mòn đi.';
    if (kind === 'cuop') return points ? `${start} bị cướp mất **${number(points)}** linh thạch!` : `${start} bị chặn đường, nhưng túi rỗng nên cướp cũng chán bỏ đi.`;
    if (kind === 'bi_danh') return `${start} va phải một tu sĩ nóng tính, bị đánh một trận, mất **${will}** tinh lực.${damage}`;
    if (kind === 'set_danh') return `${start} bị sét đánh trúng, mất **${number(lost)}** linh khí.${damage}`;
    return win
      ? `${start} đánh lui **${enemy.name}**.`
      : `${start} thua **${enemy.name}**, mất **${number(lost)}** linh khí.`;
  }

  /** Báo lên tầng ở kênh thông báo, báo nhặt được đồ ngay ở kênh đang chat. */
  async function report(guildId, userId, result, chatChannel) {
    if (isMilestone(result)) {
      const reward = result.reward ? ` và nhận **${number(result.reward)} linh thạch**` : '';
      const next = result.after.full && result.realm < REALMS.length - 1 ? ' Đã tới bình cảnh, từ giờ tự chuyển sang tu công pháp khi còn tinh lực. Dùng `/dotpha` để xem điều kiện đột phá.' : '';
      const text = `✨ <@${userId}> đã đạt **${realmName(result.realm, result.after)}**${reward}!${next}`;
      await announce(guildId, userId, text, `✨ đạt **${realmName(result.realm, result.after)}**`, chatChannel);
    }
    if (result.find) {
      await tell(guildId, userId, findText(userId, result.find), chatChannel);
      await fortune.announce(guildId, userId, result.find.offer, chatChannel);
    }
    if (result.comprehended?.level) {
      const { technique, level } = result.comprehended;
      await tell(guildId, userId, `📖 ${mention(userId)} tham ngộ ở bình cảnh, **${techniqueLabel(technique)}** lên **cấp ${level}**!`, chatChannel);
    }
    if (result.woe) {
      await tell(guildId, userId, woeText(userId, result.woe), chatChannel);
    }
  }

  const journey = createJourney({ store, heaven, market, report });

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
    const joined = members.length ? `\n\nĐã tham gia (${members.length}): ${listed(members.map(mention)).join(', ')}` : '';
    return {
      embeds: [{ color: COLOR, title: `${title} xuất hiện`, description: `${body}${odds}${allies}\nAi hoạt động từ ${durationText(config.world.activeMs)} trước đến khi kết thúc đều **tự động tham gia**. Kết thúc ${time(event.expiresAt)}.${joined}` }],
      components: [row(button(`drop:join:${event.id}`, action, style))],
    };
  }

  function victimLine({ userId, lost, blocked }) {
    if (blocked) return `${mention(userId)}: ${itemLabel('ho_than')} đã che chở`;
    return `${mention(userId)}: ${lost ? `mất **${number(lost)}** linh khí` : 'bình an'}`;
  }

  /** Kết quả của một sự kiện nhóm đã chốt. */
  function resultEmbed({ event, empty, rate, win, shares = [], victims = [], fails = [] }) {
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
    await heaven.note(guildId, null, `${title}: ${description.split('\n')[0]}`, channelId);
    for (const { userId, grant, offer } of result.shares ?? []) {
      await fortune.announce(guildId, userId, offer, channelId);
      if (grant) await report(guildId, userId, grant, channelId).catch((error) => console.error('Không báo được lên tầng:', error));
    }
  }

  function profileEmbed(guildId, user) {
    const person = store.getCultivator(guildId, user.id);
    const member = store.getMember(guildId, user.id);
    const progress = progressOf(person);
    const now = Date.now();
    const { hp, attack, defense, crit, haste, energy, dodge, guard } = fighter(person, now);
    const debuffs = [
      ...(person.debuff_speed > now ? [`${WOES.tau_hoa}: -${percent(1 - config.woe.speed)} tốc độ, hết ${time(person.debuff_speed)}`] : []),
      ...(person.debuff_combat > now ? [`${WOES.tam_ma}: -${percent(1 - config.woe.combat)} công và thủ, hết ${time(person.debuff_combat)}`] : []),
    ];
    const foundations = foundationsOf(person).map(({ name, emoji }) => `${emoji} ${name}`);
    const gains = `+${person.dao_speed}% tốc độ, +${person.dao_hp}% HP, +${person.dao_attack}% công, +${person.dao_defense}% thủ`;
    const will = willOf(person, now);
    const boost = store.getBoost(guildId, now);
    const omen = store.getOmen(guildId, now);
    const { level } = store.getWorld(guildId);
    const buffs = [...activeBuffs(person, now), battlePill(person, now), formation(person, now)].filter(Boolean).map(({ item, until }) => `${itemLabel(item)} hết ${time(until)}`);
    const { yesterday } = attendanceDays(now);
    const streak = member.last_day >= yesterday ? member.streak : 0; // chuỗi đã đứt thì hiện 0
    const stats = Object.entries(STATS).map(([key, { name, emoji }]) => `${emoji} ${name}: **${person[key]}**`);
    return {
      color: COLOR,
      author: { name: user.global_name ?? user.username ?? 'Đạo hữu', icon_url: avatarUrl(user) },
      title: realmName(person.realm, progress),
      description: progressText(progress),
      fields: [
        { name: 'Linh thạch', value: number(member.points), inline: true },
        { name: 'Linh căn', value: rootLabel(person), inline: true },
        { name: 'Thể chất', value: [physiqueLabel(person), physiqueText(person), resonanceText(person)].filter(Boolean).join('\n'), inline: true },
        { name: 'Công pháp', value: `${techniqueLabel(person.technique)} cấp ${levelOf(person.technique_exp)}\nKỹ năng: ${person.skills.map(({ key, level }) => `${skillLabel(key)} ${level}`).join(', ')}`, inline: true },
        { name: 'Trang bị', value: person.gear.map((item) => `${gearName(item)}${item.durability ? '' : ' (hỏng)'}`).join('\n') || 'Không mặc gì', inline: true },
        { name: 'Tinh lực', value: `${will.now}/${will.max}`, inline: true },
        { name: 'Tốc độ tu luyện', value: percent(speed(person, now) * (boost?.rate ?? 1) * (omen?.qi ?? 1) * worldRate(level)), inline: true },
        { name: 'Thế giới', value: `Cấp ${level}: ${worldInfo(level).name} (+${worldInfo(level).speed}% linh khí)`, inline: true },
        { name: 'Chuỗi điểm danh', value: `${number(streak)} ngày`, inline: true },
        { name: 'Điểm tiềm năng', value: number(person.potential), inline: true },
        { name: 'Danh vọng', value: renownText(person), inline: true },
        { name: 'Tâm tính', value: mindText(person), inline: true },
        { name: 'Tính cách', value: natureText(person), inline: true },
        { name: 'Tỉ thí', value: `${number(person.pk_wins)} thắng, ${number(person.pk_losses)} thua`, inline: true },
        {
          name: 'Chiến đấu',
          value: `❤️ HP: **${number(hp)}**\n⚔️ Công: **${number(attack)}**\n🛡️ Thủ: **${number(defense)}**\n💥 Chí mạng: **${percent(crit)}**\n💨 Tốc đánh: **${number(Math.round(haste))}**\n🔹 Linh lực: **${number(energy)}**\n🍃 Né đòn: **${percent(dodge)}**\n🧱 Giảm thương: **${percent(guard)}**`,
          inline: true,
        },
        { name: 'Chỉ số', value: stats.join('\n'), inline: true },
        { name: 'Căn cơ', value: [...(foundations.length ? foundations : ['Chưa Trúc Cơ']), gains].join('\n'), inline: true },
        ...(person.powers.length ? [{ name: 'Thần thông', value: person.powers.map(powerLabel).join('\n') }] : []),
        ...(boost || omen
          ? [{ name: 'Sự kiện', value: [boost && `🎊 Linh khí ${times(boost.rate)}, hết ${time(boost.ends_at)}`, omen && `${omen.emoji} ${omen.name}, hết ${time(omen.ends_at)}`].filter(Boolean).join('\n') }]
          : []),
        ...(buffs.length ? [{ name: 'Đan đang có tác dụng', value: buffs.join('\n') }] : []),
        ...(debuffs.length ? [{ name: 'Trạng thái xấu', value: debuffs.join('\n') }] : []),
      ],
    };
  }

  function statsView(guildId, userId) {
    const person = store.getCultivator(guildId, userId);
    const { speed: perSpeed, luckChance, luckFind, guard } = config.stats;
    const { stat, luckCrit, energyStat, dodgeStat, guardStat } = config.combat;
    const fine = (value) => `${(value * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
    const effects = {
      ngo_tinh: `+${percent(learnBonus(person))} thuần thục, +${percent(person.ngo_tinh * perSpeed)} linh khí, +${percent(person.ngo_tinh * stat)} công, +${percent(person.ngo_tinh * energyStat)} linh lực`,
      can_cot: `+${percent(person.can_cot * perSpeed)} linh khí, +${percent(person.can_cot * stat)} thủ, +${fine(person.can_cot * guardStat)} giảm thương`,
      khi_van: `+${percent(person.khi_van * luckFind)} gặp cơ duyên, +${percent(person.khi_van * luckChance)} đột phá, +${percent(person.khi_van * luckCrit)} chí mạng, +${fine(person.khi_van * dodgeStat)} né đòn`,
      the_phach: `+${percent(person.the_phach * stat)} HP, -${percent(Math.min(person.the_phach * guard, config.stats.maxGuard))} linh khí mất`,
    };
    return {
      embeds: [
        {
          color: COLOR,
          title: '📊 Chỉ số cá nhân',
          description: [
            `Linh căn: **${rootLabel(person)}** (tốc độ ×${number(rootSpeed(person))})`,
            `Thể chất: **${physiqueLabel(person)}** (${physiqueText(person)})`,
            `Công pháp: **${TECHNIQUES[person.technique].name}** (đổi ở \`/congphap\`)`,
            ...Object.entries(STATS).map(
              ([key, { name, emoji, note }]) => `${emoji} **${name} ${person[key]}**: ${note} (${effects[key]})`,
            ),
            `Ngộ tính chỉ tăng nhờ đan hiếm gặp khi lịch luyện hoặc cơ duyên, số viên đã dùng: ${insightText(person)}`,
            `\nĐiểm tiềm năng còn lại: **${person.potential}**. Mỗi lần đột phá được thêm ${Math.min(...potentials)}-${Math.max(...potentials)} điểm tùy cấp.`,
            `\n__Thần thông__ (mỗi lần đột phá lĩnh ngộ một môn)`,
            ...(person.powers.length ? person.powers.map((power) => `${powerLabel(power)}, ${powerText(power)}`) : ['Chưa có']),
          ].join('\n'),
        },
      ],
      components: [
        row(
          ...OPEN_STATS.map((key) =>
            button(`stat:${key}`, `+1 ${STATS[key].name}`, 'primary', person.potential < 1),
          ),
        ),
      ],
    };
  }

  function breakthroughView(guildId, member, now, note = '') {
    const needs = store.requirements(guildId, member.user.id, now, joinedAt(member));
    const { row: person, progress } = needs;
    const lines = note ? [`${note}\n`] : [];
    lines.push(`Cảnh giới: **${realmName(person.realm, progress)}**`, progressText(progress));
    if (needs.max) {
      lines.push('\nBạn đã ở đỉnh cao của đại đạo, không còn cảnh giới nào phía trên.');
      return { embeds: [{ color: COLOR, title: '⛰️ Đại đạo tận cùng', description: lines.join('\n') }], components: [] };
    }
    const mark = (done) => (done ? '✅' : '❌');
    const { need, has } = needs;
    const graded = REALMS[person.realm + 1].paths;
    const line = (key, label) =>
      `${mark(has[key] >= need[key])} ${label}: **${number(Math.min(has[key], need[key]))}/${number(need[key])}**`;
    lines.push(
      '\n__Yêu cầu bắt buộc__',
      `${mark(progress.full)} Viên mãn tầng ${TIERS}`,
      line('days', 'Số ngày đã ở máy chủ'),
      line('cores', itemLabel('yeu_dan')),
      `${mark(has.pill > 0)} 1 ${itemLabel(needs.pill)} (mua ở \`/cuahang\`)`,
      `\n__Hoạt động, làm xong ít nhất ${need.activities} loại__${progress.full ? '' : ' (bắt đầu tính khi viên mãn)'}`,
      line('messages', '💬 Nhắn tin (tối đa 1 tin mỗi phút)'),
      line('minutes', '🎧 Phút treo voice'),
      line('talk', '🎙️ Phút mở mic nói chuyện, có từ 2 người'),
      line('live', '📺 Phút live stream hoặc bật camera trong voice'),
      graded ? '\n__Chọn phẩm cấp__ (phẩm cao cộng nhiều chỉ số hơn, nhưng mọi tầng về sau tốn thêm linh khí)' : '\n__Đột phá__',
    );
    const table = pathsFrom(person.realm);
    for (const [key, path] of Object.entries(table)) {
      const { qi, activities, chance, items, gain } = needs.paths[key];
      const extra = items.map(({ item, count, has: owned }) => `${mark(owned >= count)} ${itemLabel(item)} ${Math.min(owned, count)}/${count}`);
      lines.push(
        `${path.emoji} **${path.label}**: ${[`${mark(person.qi >= qi)} ${number(qi)} linh khí`, `${mark(needs.activities >= activities)} ${activities} hoạt động`, ...extra].join(', ')}, tỉ lệ **${percent(chance)}**`,
        `-# +${gain.speed}% tốc độ, +${gain.hp}% HP, +${gain.attack}% công, +${gain.defense}% thủ, ${path.potential} tiềm năng${path.cost ? `, về sau +${percent(path.cost)} linh khí mỗi tầng` : ''}`,
      );
    }
    lines.push(
      graded
        ? '\n🔯 Thành công thì lĩnh ngộ một thần thông ngẫu nhiên, phẩm cấp càng cao càng dễ ra phẩm giai cao.'
        : `\n🔯 Thành công thì lĩnh ngộ một thần thông ngẫu nhiên, theo cảnh giới và chuyên tâm (hiện **${percent(needs.focus)}**: cấp công pháp chủ tu và ${config.power.focusDays} ngày không đổi công pháp).`,
      `💥 Thất bại: mất **${number(needs.loss)}** linh khí và đan dược, giữ thiên tài địa bảo, không tụt cảnh giới`,
    );
    if (needs.waiting) lines.push(`⏳ Đang dưỡng thương, thử lại được ${time(person.retry_at)}`);
    if (person.boost) lines.push(`${itemLabel(pillKey('pha_chuong', person.boost))} đang có tác dụng`);
    if (person.guard) lines.push(`${itemLabel(pillKey('ho_mach', person.guard))} đang có tác dụng`);
    return {
      embeds: [
        { color: COLOR, title: `⚡ Đột phá ${REALMS[person.realm + 1].name}`, description: lines.join('\n') },
      ],
      components: buttonRows(
        Object.entries(table).map(([key, { label, activities }]) =>
          button(`dotpha:go:${key}`, label, activities ? 'danger' : 'primary', !needs.paths[key].ready),
        ),
      ),
    };
  }

  return {
    /** Một tin nhắn của thành viên. */
    async chatted(guildId, userId, channelId, now) {
      const result = store.chat(guildId, userId, now);
      if (!result) return;
      await report(guildId, userId, result, channelId);
      await journey.wander(guildId, userId, 'chat', now, channelId);
      await alchemy.wander(guildId, userId, 'chat', now, channelId);
      await drop(guildId, now, channelId);
    },

    /** Một phút treo voice của những người { id, rate, talk, live } trong máy chủ. Lỗi của một người không ảnh hưởng người khác. */
    async idled(guildId, people, now) {
      for (const { id, rate, talk, live } of people) {
        try {
          await report(guildId, id, store.idle(guildId, id, rate, now, { talk, live }));
          await journey.wander(guildId, id, 'voice', now);
          await alchemy.wander(guildId, id, 'voice', now);
        } catch (error) {
          console.error('Lỗi khi cộng linh khí treo voice:', error);
        }
      }
      if (people.length) await drop(guildId, now);
    },

    report,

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

    /** Báo kết quả tự điểm danh `result` của store.checkIn. */
    async checkedIn(guildId, userId, channelId, result, roles = []) {
      const { grant, points, streak } = result;
      const reward = grant.reward ? `\n⬆️ Lên **${realmName(grant.realm, grant.after)}**, thưởng thêm **${number(grant.reward)} linh thạch**` : '';
      const text = `✅ ${mention(userId)} tự động điểm danh, nhận **${number(points)} linh thạch** và **${number(grant.amount)} linh khí**. 🔥 Chuỗi: **${number(streak)} ngày**${reward}`;
      try {
        await tell(guildId, userId, [text, ...checkInLines(result)].join('\n'), channelId);
      } finally {
        // Bù role cho người đã đạt mốc trước khi admin cài role mốc.
        await syncRoles({ guildId, userId, realm: grant.realm, roles });
      }
    },

    async profile(interaction) {
      const targetId = option(interaction, 'thanhvien');
      const user = targetId ? interaction.data.resolved?.users?.[targetId] : interaction.member.user;
      if (!user || user.bot) {
        await api.whisper(interaction, 'Bot không tu tiên.');
        return;
      }
      await api.reply(interaction, {
        embeds: [profileEmbed(interaction.guild_id, user)],
        components: [
          row(
            button('hoso:chiso', 'Chỉ số của tôi'),
            button('hoso:thechat', 'Thể chất & linh căn'),
            button('hoso:tinhcach', 'Tính cách & quan hệ'),
            button('hoso:canhgioi', 'Các cảnh giới', 'secondary'),
            button('hoso:lichsu', 'Lịch sử linh thạch', 'secondary'),
          ),
        ],
      });
    },

    async top(interaction) {
      const byPoints = option(interaction, 'loai') === 'linhthach';
      const guildId = interaction.guild_id;
      const entries = byPoints
        ? store.topPoints(guildId).map((item) => [item.user_id, `${number(item.points)} linh thạch`])
        : store.topCultivators(guildId).map((item) => [
            item.user_id,
            realmName(item.realm, progressOf(item)),
          ]);
      const lines = entries.map(([id, value], i) => `${MEDALS[i] ?? `**${i + 1}.**`} <@${id}>: ${value}`);
      await api.reply(interaction, {
        embeds: [
          {
            color: COLOR,
            title: byPoints ? '🏆 Top linh thạch' : '🏆 Top cảnh giới',
            description: lines.join('\n') || 'Chưa có ai trên bảng xếp hạng.',
          },
        ],
      });
    },

    async realms(interaction) {
      const person = store.getCultivator(interaction.guild_id, interaction.member.user.id);
      const { realm: current } = person;
      const lines = REALMS.map(({ name, world, pill, stats }, realm) => {
        const header = REALMS[realm - 1]?.world === world ? '' : `\n__${world}__\n`;
        const mark = realm === current ? '👉 ' : '';
        return `${header}${mark}**${name}**: ${number(realmCost(realm, costRate(person)))} linh khí${pill ? `, cần ${itemLabel(pill)}` : ''}. Cơ bản ${number(stats.hp)} HP, ${number(stats.attack)} công, ${number(stats.defense)} thủ`;
      });
      await api.reply(interaction, {
        embeds: [
          {
            color: COLOR,
            title: '⛰️ Các cảnh giới',
            description: `Mỗi cảnh giới có ${TIERS} tầng, mỗi tầng chia ${STAGES.join(', ')}. Trúc Cơ có ${Object.keys(PATHS.truc_co).length} loại, Kim Đan có ${Object.keys(PATHS.kim_dan).length} phẩm, cộng dồn cho mọi cảnh giới sau. Viên mãn tầng ${TIERS} rồi thì phải đột phá, linh khí dư vẫn được tích trữ.\n${lines.join('\n')}`,
          },
        ],
        flags: EPHEMERAL,
      });
    },

    async stats(interaction) {
      const view = statsView(interaction.guild_id, interaction.member.user.id);
      await api.reply(interaction, { ...view, flags: EPHEMERAL });
    },

    async raiseStat(interaction, stat) {
      const { guild_id: guildId, member } = interaction;
      if (!store.raiseStat(guildId, member.user.id, stat)) {
        await api.whisper(interaction, OPEN_STATS.includes(stat) ? 'Bạn đã hết điểm tiềm năng.' : 'Chỉ số này chỉ tăng nhờ đan dược hiếm, không cộng bằng điểm tiềm năng.');
        return;
      }
      await api.update(interaction, statsView(guildId, member.user.id));
    },

    async breakthroughInfo(interaction) {
      const view = breakthroughView(interaction.guild_id, interaction.member, Date.now());
      await api.reply(interaction, { ...view, flags: EPHEMERAL });
    },

    async breakthrough(interaction, path) {
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      const userId = member.user.id;
      const now = Date.now();
      const result = store.breakthrough(guildId, userId, path, now, joinedAt(member));
      if (result.status === 'blocked') {
        await api.update(interaction, breakthroughView(guildId, member, now, 'Bạn chưa đủ điều kiện đột phá.'));
        return;
      }
      const success = result.status === 'success';
      const by = result.graded ? `, thành tựu **${result.path.name}**` : '';
      const note = success
        ? `🎉 Thành công! Bạn đã bước vào **${REALMS[result.realm].name}**${by}, nhận **${number(result.reward)} linh thạch**, ${number(result.renown)} danh vọng và ${result.path.potential} điểm tiềm năng (cộng ở \`/hoso\`).\n🔯 Lĩnh ngộ thần thông **${powerLabel(result.power)}**, ${powerText(result.power)}.`
        : `💥 Thất bại, mất **${number(result.lost)}** linh khí nhưng rèn được ${result.mind} tâm tính. Tỉ lệ lần sau: **${percent(result.chance)}**.`;
      try {
        await api.update(interaction, breakthroughView(guildId, member, now, note));
      } finally {
        if (success) await syncRoles({ guildId, userId, realm: result.realm, roles: member.roles ?? [] });
        await announce(
          guildId,
          userId,
          success
            ? `⚡🎉 Thiên địa dị tượng! <@${userId}> đột phá thành công, bước vào **${realmName(result.realm, result.progress)}**${by} và lĩnh ngộ thần thông **${powerLabel(result.power)}**!`
            : `⚡💥 <@${userId}> đột phá **${REALMS[result.realm + 1].name}** thất bại, cần dưỡng thương một thời gian.`,
          success
            ? `⚡ đột phá **${REALMS[result.realm].name}**${by}, lĩnh ngộ thần thông **${powerLabel(result.power)}**`
            : `💥 đột phá **${REALMS[result.realm + 1].name}** thất bại`,
          channelId,
        );
        await fortune.announce(guildId, userId, result.offer, channelId);
      }
    },

    fortunePage: fortune.open,
    answerOffer: fortune.answer,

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
