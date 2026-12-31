import { config } from '../config.js';
import { COLOR, number, percent, time } from '../format.js';
import { itemLabel, pillKey } from '../rules/items.js';
import { powerLabel, powerText } from '../rules/powers.js';
import { REALMS, TIERS, pathsFrom, realmName } from '../rules/realms.js';
import { EPHEMERAL, button, row } from './api.js';
import { progressText } from './profile.js';

const joinedAt = (member) => Date.parse(member.joined_at) || null;

/** Xếp nút thành các hàng, Discord cho tối đa 5 nút mỗi hàng. */
const buttonRows = (buttons) =>
  Array.from({ length: Math.ceil(buttons.length / 5) }, (_, index) => row(...buttons.slice(index * 5, index * 5 + 5)));

/** Đột phá. `syncRoles({ guildId, userId, realm, roles })` gán role mốc, do mỗi bản cung cấp và không ném lỗi. */
export function createBreakthrough({ store, api, syncRoles, fortune, announce }) {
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
      line('brews', `🧪 Tự luyện 1 ${itemLabel(needs.pill)}`),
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
    async open(interaction) {
      const view = breakthroughView(interaction.guild_id, interaction.member, Date.now());
      await api.reply(interaction, { ...view, flags: EPHEMERAL });
    },

    async act(interaction, path) {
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
  };
}
