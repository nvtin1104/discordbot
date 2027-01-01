import { config } from '../config.js';
import { COLOR, durationText, number } from '../format.js';
import { itemLabel } from '../rules/items.js';
import { WORLD_LEVELS, WORLD_VEINS, worldInfo } from '../rules/world.js';
import { progressBar } from './progress.js';
import { EPHEMERAL, button, row } from './api.js';

const MAX_NAMES = 25;

/** Phần thưởng mỗi người nhận khi thế giới đạt một cấp. */
const rewardText = ({ points, items }) =>
  [`${number(points)} linh thạch`, ...Object.entries(items).map(([item, count]) => `${count} ${itemLabel(item)}`)].join(', ');

/** Cấp độ thế giới, tăng nhờ mọi người tu luyện. */
export function createWorld({ store, api, broadcast, heaven }) {
  function veinsView(guildId, userId, now, note = '') {
    const { level, active, participants, goal, harvest } = store.worldHarvestStatus(guildId, userId, now);
    const stock = Object.fromEntries(store.bag(guildId, userId).map(({ item, count }) => [item, count]));
    const unlocked = WORLD_VEINS.filter((vein) => vein.level <= level);
    const ready = Boolean(harvest && !harvest.bonus && participants >= goal);
    return {
      embeds: [{
        color: COLOR,
        title: '⛰️ Linh mạch thế giới',
        description: [
          ...(note ? [note, ''] : []),
          `**Thế giới cấp ${level}** · Đã mở ${unlocked.length}/${WORLD_VEINS.length} linh mạch`,
          `Cộng hưởng hôm nay: **${participants}/${goal}** người khai thác · ${progressBar(Math.min(1, participants / goal))}`,
          harvest ? `✅ Đã khai thác ${itemLabel(harvest.item)} hôm nay.${harvest.bonus ? ' Đã nhận cộng hưởng.' : ready ? ' Có thể nhận thêm 1 nguyên liệu.' : ''}`
            : active ? '✅ Đã hoạt động hôm nay; chọn một linh mạch để khai thác.' : '🔒 Hãy nhắn tin hoặc treo voice được tính tu luyện hôm nay.',
          '',
          ...WORLD_VEINS.flatMap((vein) => [
            `${vein.level <= level ? '✅' : '🔒'} **Cấp ${vein.level} · ${vein.name}**`,
            `  ${vein.count} × ${itemLabel(vein.item)} / ngày (có ${number(stock[vein.item] ?? 0)})`,
            `  Mở đan phương ${itemLabel(vein.pill)} và khí phổ ${itemLabel(vein.tool)}`,
          ]),
          '',
          'Mỗi người khai thác một lần/ngày, chọn một mạch đã mở. Khi đủ người cùng khai thác, mỗi người đã tham gia nhận thêm 1 nguyên liệu từ mạch đã chọn. Làm mới lúc 0h giờ Việt Nam.',
          'Công thức tự mở theo cấp thế giới; chế tạo tại `/luyendan` và `/luyenkhi`.',
        ].join('\n'),
      }],
      components: [
        ...(unlocked.length && !harvest && active ? [row({
          type: 3, custom_id: 'thegioi:harvest', placeholder: 'Chọn linh mạch khai thác',
          options: unlocked.map((vein) => ({ label: vein.name, value: vein.item, description: `${vein.count} nguyên liệu · cấp ${vein.level}` })),
        })] : []),
        row(button('thegioi:bonus', 'Nhận cộng hưởng', 'success', !ready), button('thegioi:refresh', 'Làm mới', 'secondary')),
      ],
    };
  }
  function risenEmbed({ level, reached, people }, year) {
    const { name, speed } = worldInfo(level);
    const more = people.length > MAX_NAMES ? ` và ${people.length - MAX_NAMES} người khác` : '';
    const names = people.slice(0, MAX_NAMES).map((id) => `<@${id}>`).join(', ');
    return {
      color: COLOR,
      title: `🌏 Thế giới lên cấp ${level}: ${name}!`,
      description: [
        `Năm thứ ${number(year)}, nhờ mọi người cùng tu luyện, linh khí trời đất đậm đặc hơn: cả máy chủ được **+${speed}%** linh khí.`,
        ...(people.length
          ? ['', '🎁 Thưởng cho mỗi người:', ...reached.map((value) => `Cấp ${value}: **${rewardText(worldInfo(value))}**`), `Người nhận: ${names}${more}`]
          : []),
      ].join('\n'),
    };
  }

  return {
    /** Phát thưởng và báo những thế giới vừa lên cấp. Thưởng đã cộng nên lỗi gửi tin chỉ được ghi log. */
    async settle(now, chatChannel = null) {
      for (const risen of store.settleWorlds(now)) {
        await broadcast(risen.guildId, chatChannel, { embeds: [risenEmbed(risen, store.worldYear(risen.guildId, now))], allowed_mentions: { parse: [] } }).catch(
          (error) => console.error('Không báo được thế giới lên cấp:', error),
        );
        await heaven.note(risen.guildId, null, `🌏 Thế giới lên cấp ${risen.level}: **${worldInfo(risen.level).name}**`);
      }
    },

    async open(interaction) {
      const { level, qi } = store.getWorld(interaction.guild_id);
      const omen = store.getOmen(interaction.guild_id, Date.now());
      const { name, speed, qi: start } = worldInfo(level);
      const next = worldInfo(level + 1);
      const progress = [
        progressBar((qi - start) / (next.qi - start)),
        `${number(qi)}/${number(next.qi)} linh khí, còn **${number(next.qi - qi)}** để lên cấp ${level + 1}`,
      ];
      // Các cấp có tên riêng, thêm cấp nối tiếp đang ở và cấp kế tiếp.
      const shown = [...new Set([...WORLD_LEVELS.keys(), ...[level - 1, level].filter((index) => index >= WORLD_LEVELS.length)])];
      const levels = shown.map((index) => {
        const item = worldInfo(index + 1);
        const mark = index + 1 === level ? '👉' : index < level ? '✅' : '🔒';
        return `${mark} **${index + 1}. ${item.name}**: +${item.speed}% linh khí${index ? `, thưởng ${rewardText(item)}` : ''}`;
      });
      await api.reply(interaction, {
        embeds: [
          {
            color: COLOR,
            title: `🌏 Thế giới cấp ${level}: ${name}`,
            description: [
              `📜 Năm thứ **${number(store.worldYear(interaction.guild_id, Date.now()))}** kể từ khai thiên, mỗi năm là ${durationText(config.worldLevel.yearDays * 86_400_000)} ngoài đời.`,
              ...progress,
              `Cả máy chủ đang được **+${speed}%** linh khí.`,
              ...(omen ? [`${omen.emoji} **${omen.name}**: ${omen.text} Kết thúc <t:${Math.ceil(omen.ends_at / 1000)}:R>.`] : []),
              '',
              ...levels,
              `♾️ Sau cấp ${WORLD_LEVELS.length}, thế giới còn lên cấp mãi.`,
              `⛰️ Linh mạch: **${WORLD_VEINS.filter((vein) => vein.level <= level).length}/${WORLD_VEINS.length}** đã mở. Khai thác nguyên liệu và mở công thức mới ở nút bên dưới.`,
              '',
              `Linh khí ai nhận được cũng góp cho thế giới. Khi lên cấp, người nhắn tin hoặc treo voice trong ${durationText(config.worldLevel.activeMs)} gần nhất đều được thưởng.`,
            ].join('\n'),
          },
        ],
        components: [row(button('thegioi:mach', '⛰️ Linh mạch & công thức', 'primary'))],
      });
    },
    async act(interaction, action) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      const now = Date.now();
      if (action === 'mach') return api.reply(interaction, { ...veinsView(guildId, userId, now), flags: EPHEMERAL });
      let note = '';
      if (action === 'harvest' || action === 'bonus') {
        const result = action === 'harvest'
          ? store.harvestWorld(guildId, userId, interaction.data.values?.[0], now)
          : store.claimWorldResonance(guildId, userId, now);
        const notes = {
          locked: '🔒 Linh mạch chưa mở hoặc không hợp lệ.',
          inactive: 'Hãy hoạt động tu luyện trong ngày trước khi khai thác.',
          done: 'Bạn đã nhận phần này hôm nay.',
          unharvested: 'Bạn cần khai thác linh mạch trước.',
          waiting: 'Chưa đủ người tham gia để cộng hưởng.',
        };
        note = result.status === 'ok' ? `✅ Nhận **${result.count} × ${itemLabel(result.item)}**.` : notes[result.status];
      }
      return api.update(interaction, veinsView(guildId, userId, now, note));
    },
  };
}
