import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { gearName } from '../gear.js';
import { itemLabel } from '../items.js';
import { healthBar, power } from './combat.js';
import { lootText } from './cultivation.js';

const time = (at) => `<t:${Math.ceil(at / 1000)}:R>`;
const mention = (id) => `<@${id}>`;
const CALM = [
  'ngồi ngắm mây trôi bên vách núi, tâm cảnh tĩnh lặng',
  'nghe một lão tiều phu kể chuyện xưa, chợt có chỗ ngộ ra',
  'trú mưa trong ngôi miếu hoang, vận công một vòng',
  'đi qua một thung lũng đầy linh vụ, hít thở thật sâu',
];

/** Một món trang bị nhặt được. */
const gearText = (item) => `**${gearName(item)}**${item.left ? ' (túi đầy nên phải bỏ lại)' : ', mặc ở `/trangbi`'}`;

/** Lịch luyện tự diễn ra khi nhắn tin hoặc treo voice, bot chỉ báo kết quả. `report` báo khi linh khí giúp lên tầng. */
export function createJourney({ store, sendNear, report }) {
  const willText = ({ now, max, fullAt }) => `💪 Tinh lực: **${now}/${max}**${now < max ? `, đầy ${time(fullAt)}` : ''}`;

  /** Kết quả một trận đánh. */
  function battleLines({ me, enemy, left, rounds, win, points, grant, loot, gear, kills, used, broken = [] }) {
    const lines = [
      `**${enemy.name}** (${power(enemy)})`,
      `\nBạn: ${healthBar(left[0], me.hp)}`,
      `Yêu thú: ${healthBar(left[1], enemy.hp)}`,
      `Đánh ${rounds} hiệp.\n`,
    ];
    if (win) {
      lines.push(
        `🎉 Thắng! Nhận **${number(points)} linh thạch**, **${number(grant.amount)} linh khí** và **${kills} điểm săn yêu**.`,
        ...loot.map((item) => `🎁 Rơi ra ${lootText(item)}.`),
        ...(gear ? [`🎁 Rơi ra ${gearText(gear)}.`] : []),
      );
    } else {
      lines.push(`😵 Bạn thua và bị thương, mất thêm ${config.journey.lostWill} tinh lực, trang bị mòn đi.`);
    }
    if (used) lines.push(`${itemLabel('hoi_linh')} đã tự dùng **${used}** viên khi cạn linh lực.`);
    if (broken.length) lines.push(`🔧 Đã hỏng: ${broken.join(', ')}. Sửa ở \`/trangbi\`.`);
    return lines;
  }

  /** Tiêu đề và các dòng kể lại một chuyến đi. */
  function story(result) {
    const { event, lured, points, grant, loot, gear, enemy, fled, caught, win } = result;
    if (event === 'beast' || event === 'ambush') {
      const intro =
        event === 'ambush' ? 'Yêu thú lao ra từ bóng tối, không kịp bỏ chạy!'
        : lured ? `Đốt 1 ${itemLabel(lured)}, mùi hương lan khắp núi rừng, yêu thú tìm đến.`
        : 'Cỏ cây bỗng lay động dữ dội, yêu thú chặn đường!';
      if (fled) return ['💨 Bỏ trốn', [intro, `Tự biết không địch lại, bạn thi triển thân pháp cắt đuôi được **${enemy.name}**.`]];
      const title = win ? '⚔️ Chiến thắng' : '⚔️ Thất bại';
      return [title, [intro, ...(caught ? ['Bạn bỏ chạy nhưng không thoát và bị đánh trước!'] : []), ...battleLines(result)]];
    }
    const text = {
      stones: () => `Bạn tìm được **${number(points)} linh thạch** trong một hang động.`,
      item: () => `Bạn nhặt được **${lootText(loot[0])}**.`,
      gear: () => `Bạn tìm thấy ${gearText(gear)}.`,
      calm: () => `Bạn ${CALM[grant.amount % CALM.length]}, được **${number(grant.amount)} linh khí**.`,
    };
    return ['🧭 Lịch luyện', [text[event]()]];
  }

  return {
    /** Gọi khi một người vừa nhắn tin hoặc treo voice, thỉnh thoảng họ đi lịch luyện. `source`: 'chat' hoặc 'voice'. */
    async wander(guildId, userId, source, now, channelId) {
      const result = store.wander(guildId, userId, source, now);
      if (!result) return;
      const [title, lines] = story(result);
      const description = [mention(userId), ...lines, '', `${willText(result.will)} (chuyến này tốn ${config.journey.cost})`].join('\n');
      await sendNear(guildId, channelId, { embeds: [{ color: COLOR, title, description }] });
      if (result.grant) await report(guildId, userId, result.grant, channelId);
    },
  };
}
