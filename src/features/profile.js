import { config } from '../config.js';
import { ATTRIBUTE_THRESHOLDS, ATTRIBUTE_TRACKS, attributeEffectText, attributeInfo } from '../rules/attributes.js';
import { COLOR, number, percent, time, times } from '../format.js';
import { attendanceDays } from '../rules/attendance.js';
import { fighter } from '../rules/combat.js';
import { gearName } from '../rules/gear.js';
import { insightText } from '../rules/insight.js';
import { battlePill, formation, itemLabel } from '../rules/items.js';
import { willOf } from '../rules/journey.js';
import { natureText } from '../rules/personality.js';
import { physiqueLabel, physiqueText, resonanceText } from '../rules/physiques.js';
import { powerLabel, powerText } from '../rules/powers.js';
import {
  OPEN_STATS,
  PATHS,
  REALMS,
  STAGES,
  STATS,
  TIERS,
  activeBuffs,
  costRate,
  foundationsOf,
  progressOf,
  realmCost,
  realmName,
  rootLabel,
  rootSpeed,
  speed,
} from '../rules/realms.js';
import { mindText, renownText } from '../rules/renown.js';
import { skillLabel } from '../rules/skills.js';
import { TECHNIQUES, levelOf, techniqueLabel } from '../rules/techniques.js';
import { worldInfo, worldRate } from '../rules/world.js';
import { EPHEMERAL, avatarUrl, button, option, row } from './api.js';
import { progressBar } from './progress.js';
import { WOES } from './report.js';

const MEDALS = ['🥇', '🥈', '🥉'];
const potentials = Object.values(PATHS).flatMap((table) => Object.values(table).map(({ potential }) => potential));

export function progressText(progress) {
  const { tier, current, needed, full, extra } = progress;
  if (full) return `${progressBar(1)}\nĐã viên mãn, tích trữ thêm **${number(extra)}** linh khí cho cảnh giới sau. Đang ở bình cảnh nên linh khí chuyển sang tu công pháp khi tinh lực trên ${config.technique.focus.reserve}`;
  const next = tier < TIERS ? `lên tầng ${tier + 1}` : 'viên mãn';
  return `${progressBar(current / needed)}\n${number(current)}/${number(needed)} linh khí, còn **${number(needed - current)}** để ${next}`;
}

/** Hồ sơ, chỉ số, các cảnh giới và bảng xếp hạng. */
export function createProfile({ store, api }) {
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
    const stats = Object.entries(STATS).map(([key, { name, emoji }]) => {
      const rank = attributeInfo(person, key);
      return `${emoji} ${name}: **${person[key]}** · Cấp ${rank.level} ${rank.name}`;
    });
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
      ngo_tinh: `+${percent(person.ngo_tinh * config.stats.learn)} thuần thục, +${percent(person.ngo_tinh * perSpeed)} linh khí, +${percent(person.ngo_tinh * stat)} công, +${percent(person.ngo_tinh * energyStat)} linh lực`,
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
            '**Hiệu ứng gốc theo điểm** (buff cấp và nội tại xem ở nút bên dưới):',
            ...Object.entries(STATS).map(
              ([key, { name, emoji, note }]) => `${emoji} **${name} ${person[key]} · Cấp ${attributeInfo(person, key).level}**: ${note} (${effects[key]})`,
            ),
            `Ngộ tính tăng nhờ đan hiếm, cơ duyên và phúc thưởng toàn thế giới, số viên đan đã dùng: ${insightText(person)}`,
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
        row(button('hoso:phuchiso', '🌟 Cấp độ & nội tại chỉ số', 'secondary')),
      ],
    };
  }

  function attributeView(person) {
    const levels = ATTRIBUTE_THRESHOLDS.length;
    return {
      embeds: [{
        color: COLOR,
        title: '🌟 Chỉ số phụ · Cấp độ & nội tại',
        description: `Tự nâng cấp khi đạt **${ATTRIBUTE_THRESHOLDS.join(' / ')} điểm**. Không tiêu hao điểm; buff cấp hiện tại có hiệu lực ngay, nội tại tự kích hoạt, không cần trang bị.\n`,
        fields: Object.entries(STATS).map(([key, { name, emoji }]) => {
          const info = attributeInfo(person, key);
          const track = ATTRIBUTE_TRACKS[key];
          const passiveEffects = new Set(info.passives.flatMap((passive) => passive.effects));
          const buffs = Object.entries(info.effects).filter(([effect, value]) => value && !passiveEffects.has(effect)).map(([effect, value]) => attributeEffectText(effect, value));
          const skills = info.passives.map((passive) => {
            const values = passive.effects.map((effect) => attributeEffectText(effect, passive.unlocked ? info.effects[effect] : track.effects[effect][passive.level - 1]));
            return `${passive.unlocked ? '✅' : '🔒'} **${passive.name}**${passive.unlocked ? '' : ` (mốc ${number(passive.need)} điểm)`}: ${values.join(', ')}`;
          });
          const progress = info.next === null ? 1 : (info.points - info.start) / (info.next - info.start);
          return {
            name: `${emoji} ${name} · Cấp ${info.level}/${levels} — ${info.name}`,
            value: [
              `${progressBar(progress)} ${number(info.points)}${info.next === null ? ' điểm (tối đa cấp)' : `/${number(info.next)} điểm · còn ${number(info.next - info.points)} đến ${track.names[info.level]}`}`,
              `**Buff cấp:** ${buffs.join(', ') || 'Chưa có bonus cấp độ.'}`,
              ...skills,
            ].join('\n'),
          };
        }),
      }],
    };
  }

  return {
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
          row(button('hoso:phuchiso', '🌟 Cấp độ & nội tại chỉ số', 'secondary')),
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

    async attributes(interaction) {
      const person = store.getCultivator(interaction.guild_id, interaction.member.user.id);
      await api.reply(interaction, { ...attributeView(person), flags: EPHEMERAL });
    },

    async raiseStat(interaction, stat) {
      const { guild_id: guildId, member } = interaction;
      if (!store.raiseStat(guildId, member.user.id, stat)) {
        await api.whisper(interaction, OPEN_STATS.includes(stat) ? 'Bạn đã hết điểm tiềm năng.' : 'Ngộ tính tăng nhờ đan hiếm, cơ duyên hoặc phúc thưởng thế giới; không cộng bằng điểm tiềm năng.');
        return;
      }
      await api.update(interaction, statsView(guildId, member.user.id));
    },
  };
}
