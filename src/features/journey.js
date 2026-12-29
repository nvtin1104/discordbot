import { BEASTS } from '../combat.js';
import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { LURES, gearName, lureCapacity } from '../gear.js';
import { itemLabel } from '../items.js';
import { fleeChance } from '../journeyStore.js';
import { button, row } from './api.js';
import { healthBar, power } from './combat.js';
import { lootText } from './cultivation.js';

const time = (at) => `<t:${Math.ceil(at / 1000)}:R>`;
const mention = (id) => `<@${id}>`;
const percent = (value) => `${Math.round(value * 100)}%`;
const CALM = [
  'ngồi ngắm mây trôi bên vách núi, tâm cảnh tĩnh lặng',
  'nghe một lão tiều phu kể chuyện xưa, chợt có chỗ ngộ ra',
  'trú mưa trong ngôi miếu hoang, vận công một vòng',
  'đi qua một thung lũng đầy linh vụ, hít thở thật sâu',
];

/** Một món trang bị nhặt được. */
const gearText = (item) => `**${gearName(item)}**${item.left ? ' (túi đầy nên phải bỏ lại)' : ', mặc ở `/trangbi`'}`;

/** Lịch luyện. Tin nhắn công khai nhưng chỉ chủ nhân bấm được nút. `report` báo khi linh khí giúp lên tầng. */
export function createJourney({ store, api, report }) {
  const willText = ({ now, max, fullAt }) => `💪 Nghị lực: **${now}/${max}**${now < max ? `, đầy ${time(fullAt)}` : ''}`;

  /** Phần cuối tin và các nút, theo tình trạng hiện tại. */
  function view(guildId, userId, now, title, lines) {
    const { row: person, will, encounter } = store.journey(guildId, userId, now);
    const { cost, kinds } = config.journey;
    const body = [...lines, ''];
    const buttons = [];
    if (encounter) {
      const { death } = kinds[encounter.kind];
      body.push(
        `⚠️ **${encounter.name}** đang chặn đường! (${BEASTS[encounter.kind].label})`,
        `Bỏ trốn thành công **${percent(fleeChance(person, encounter.kind, now))}**, không thoát thì bị đánh trước. Nếu thua, **${percent(death)}** khả năng mất mạng và mất hết đồ.`,
      );
      buttons.push(button(`lich:fight:${userId}`, 'Chiến đấu', 'danger'), button(`lich:flee:${userId}`, 'Bỏ trốn', 'secondary'));
    } else {
      const tired = will.now < cost;
      if (tired) {
        body.push(`😮‍💨 Bạn đã kiệt sức, phải nghỉ. Đi tiếp được ${time(will.readyAt)}, hoặc dùng ${itemLabel('hoi_luc')} trong \`/tuido\`.`);
      }
      buttons.push(button(`lich:go:${userId}`, `Chu du (${cost} nghị lực)`, 'primary', tired));
      if (person.lure_count) {
        const lure = itemLabel(LURES[person.lure]);
        body.push(`Ô đan: ${lure} **${person.lure_count}/${lureCapacity(person)}**`);
        buttons.push(button(`lich:lure:${userId}`, 'Dụ yêu (tốn 1 đan)', 'success', tired));
      }
    }
    body.push(willText(will));
    return { embeds: [{ color: COLOR, title, description: `${mention(userId)}\n${body.join('\n')}` }], components: [row(...buttons)] };
  }

  /** Kết quả một trận đánh. */
  function battleLines({ me, enemy, left, rounds, win, points, grant, loot, gear, kills, dead, saved, used, broken = [] }) {
    const lines = [
      `**${enemy.name}** (${power(enemy)})`,
      `\nBạn: ${healthBar(left[0], me.hp)}`,
      `Yêu thú: ${healthBar(left[1], enemy.hp)}`,
      `Đánh ${rounds} hiệp.\n`,
    ];
    if (dead) {
      lines.push(
        `💀 Bạn đã bỏ mạng! **Thiên đạo ra tay cứu giúp**, giữ lại cảnh giới, linh thạch và công pháp cho bạn.`,
        `Mất hết **${number(dead.items)}** vật phẩm và **${number(dead.gear)}** món trang bị. Thiên đạo ban lại y phục và nhẫn trữ vật cơ bản.`,
      );
    } else if (win) {
      lines.push(
        `🎉 Thắng! Nhận **${number(points)} linh thạch**, **${number(grant.amount)} linh khí** và **${kills} điểm săn yêu**.`,
        ...loot.map((item) => `🎁 Rơi ra ${lootText(item)}.`),
        ...(gear ? [`🎁 Rơi ra ${gearText(gear)}.`] : []),
      );
    } else {
      lines.push(
        ...(saved ? [`${itemLabel('ho_than')} vỡ tan, cứu bạn một mạng!`] : []),
        `😵 Bạn thua và bị thương, mất thêm ${config.journey.lostWill} nghị lực, trang bị mòn đi.`,
      );
    }
    if (used) lines.push(`${itemLabel('hoi_linh')} đã tự dùng **${used}** viên khi cạn linh lực.`);
    if (broken.length) lines.push(`🔧 Đã hỏng: ${broken.join(', ')}. Sửa ở \`/trangbi\`.`);
    return lines;
  }

  function roamView(guildId, userId, now, result) {
    const { event, lured, points, grant, loot, gear, enemy } = result;
    const show = (title, lines) => view(guildId, userId, now, title, lines);
    if (event === 'beast') {
      return show('🐺 Gặp yêu thú', [lured ? `Bạn đốt 1 ${itemLabel(lured)}, mùi hương lan khắp núi rừng...` : 'Cỏ cây bỗng lay động dữ dội...']);
    }
    if (event === 'ambush') {
      return show(result.dead ? '💀 Bỏ mạng nơi hoang dã' : '🗡️ Bị tập kích', ['Yêu thú lao ra từ bóng tối, không kịp bỏ chạy!', ...battleLines(result)]);
    }
    if (event === 'stones') return show('🧭 Lịch luyện', [`Bạn tìm được **${number(points)} linh thạch** trong một hang động.`]);
    if (event === 'item') return show('🧭 Lịch luyện', [`Bạn nhặt được **${lootText(loot[0])}**.`]);
    if (event === 'gear') return show('🧭 Lịch luyện', [`Bạn tìm thấy ${gearText(gear)}.`]);
    return show('🧭 Lịch luyện', [`Bạn ${CALM[grant.amount % CALM.length]}, được **${number(grant.amount)} linh khí**.`]);
  }

  return {
    async open(interaction) {
      const { guild_id: guildId, member } = interaction;
      const lines = ['Chu du thiên hạ có thể gặp cơ duyên, bảo vật, yêu thú hoặc bị tập kích. Chết thì mất hết vật phẩm và trang bị, chỉ giữ được cảnh giới, linh thạch và công pháp.'];
      await api.reply(interaction, view(guildId, member.user.id, Date.now(), '🧭 Lịch luyện', lines));
    },

    async act(interaction, action, owner) {
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      const userId = member.user.id;
      if (userId !== owner) {
        await api.whisper(interaction, 'Đây là chuyến lịch luyện của người khác, hãy dùng `/lichluyen`.');
        return;
      }
      const now = Date.now();
      const roaming = action === 'go' || action === 'lure';
      const result = roaming ? store.roam(guildId, userId, now, action === 'lure') : store.face(guildId, userId, action, now);
      let data;
      if (result.status === 'fled') {
        data = view(guildId, userId, now, '💨 Bỏ trốn', [`Bạn thi triển thân pháp, cắt đuôi được **${result.name}**.`]);
      } else if (result.status !== 'ok') {
        const notes = {
          blocked: 'Yêu thú vẫn đang chặn đường, chưa đi tiếp được.',
          tired: 'Nghị lực không đủ cho chuyến đi này.',
          lure: 'Ô đan đang trống, hãy lắp đan dụ yêu ở `/trangbi`.',
          none: 'Yêu thú đã không còn ở đây.',
        };
        data = view(guildId, userId, now, '🧭 Lịch luyện', [notes[result.status]]);
      } else if (roaming) {
        data = roamView(guildId, userId, now, result);
      } else {
        const title = result.dead ? '💀 Bỏ mạng nơi hoang dã' : result.win ? '⚔️ Chiến thắng' : '⚔️ Thất bại';
        data = view(guildId, userId, now, title, [...(result.caught ? ['Bạn không chạy thoát và bị đánh trước!'] : []), ...battleLines(result)]);
      }
      await api.update(interaction, data);
      if (result.grant) await report(guildId, userId, result.grant, channelId);
    },
  };
}
