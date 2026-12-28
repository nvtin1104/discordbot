import { attendanceDays } from '../attendance.js';
import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { itemLabel } from '../items.js';
import { REALMS, ROOTS, STATS, TIERS, realmCost, realmName, speed, tierFromQi } from '../realms.js';
import { avatarUrl, button, option, row } from './api.js';
import { checkInLines } from './members.js';

const EPHEMERAL = 64;
const MEDALS = ['🥇', '🥈', '🥉'];
const percent = (value) => `${Math.round(value * 100)}%`;
const time = (at) => `<t:${Math.ceil(at / 1000)}:R>`;

function progressBar(ratio, size = 12) {
  const filled = Math.floor(ratio * size);
  return '▰'.repeat(filled) + '▱'.repeat(size - filled);
}

function progressText(progress) {
  const { tier, current, needed, full, extra } = progress;
  if (full) return `${progressBar(1)}\nĐã viên mãn, tích trữ thêm **${number(extra)}** linh khí cho cảnh giới sau`;
  const next = tier < TIERS ? `lên tầng ${tier + 1}` : 'viên mãn';
  return `${progressBar(current / needed)}\n${number(current)}/${number(needed)} linh khí, còn **${number(needed - current)}** để ${next}`;
}

/** Tên phần thưởng của một cơ duyên. */
const prize = ({ item, points }) => (item ? `1 ${itemLabel(item)}` : `${number(points)} linh thạch`);

/**
 * Tu luyện: nhận linh khí, đột phá, hồ sơ và cơ duyên.
 * `syncRoles({ guildId, userId, realm, roles })` gán role mốc, do mỗi bản cung cấp và không ném lỗi.
 */
export function createCultivation({ store, api, syncRoles }) {
  /** Có vừa đạt tầng đáng thông báo không. */
  function isMilestone({ before, after }) {
    if (after.full && !before.full) return true;
    return config.realm.announceTiers.some((tier) => before.tier < tier && after.tier >= tier);
  }

  const announce = (guildId, userId, content, fallbackChannel) => {
    const channelId = store.getChannel(guildId) ?? fallbackChannel;
    return channelId ? api.send(channelId, { content, allowed_mentions: { users: [userId] } }) : null;
  };

  /**
   * Gửi vào kênh đang chat, không gửi được ở đó thì gửi vào kênh bot.
   * Trả về { channelId, messageId }, hoặc null nếu không có kênh nào.
   */
  async function sendNear(guildId, chatChannel, data) {
    const channels = [...new Set([chatChannel, store.getChannel(guildId)])].filter(Boolean);
    for (const [index, channelId] of channels.entries()) {
      try {
        const message = await api.send(channelId, data);
        return { channelId, messageId: message?.id ?? null };
      } catch (error) {
        if (index === channels.length - 1) throw error;
      }
    }
    return null;
  }

  /** Báo lên tầng ở kênh bot, báo nhặt được đồ ngay ở kênh đang chat. */
  async function report(guildId, userId, result, chatChannel) {
    if (isMilestone(result)) {
      const reward = result.reward ? ` và nhận **${number(result.reward)} linh thạch**` : '';
      const next = result.after.full && result.realm < REALMS.length - 1 ? ' Dùng `/dotpha` để xem điều kiện đột phá.' : '';
      const text = `✨ <@${userId}> đã đạt **${realmName(result.realm, result.after)}**${reward}!${next}`;
      await announce(guildId, userId, text, chatChannel);
    }
    if (result.find) {
      await sendNear(guildId, chatChannel, {
        content: `🍀 <@${userId}> gặp cơ duyên, nhặt được **${prize(result.find)}**!`,
        allowed_mentions: { users: [userId] },
      });
    }
  }

  /** Thả cơ duyên chung nếu đã đến giờ: ở kênh đang chat, hoặc kênh bot nếu chỉ có người treo voice. */
  async function drop(guildId, now, chatChannel) {
    const wanted = chatChannel ?? store.getChannel(guildId);
    const event = wanted && store.rollDrop(guildId, wanted, now);
    if (!event) return;
    try {
      const sent = await sendNear(guildId, chatChannel, {
        embeds: [
          {
            color: COLOR,
            title: '🌠 Cơ duyên xuất hiện',
            description: `Linh quang lóe lên, **${prize(event)}** rơi xuống nơi này!\nAi nhanh tay thì được, tan biến ${time(event.expiresAt)}.`,
          },
        ],
        components: [row(button(`drop:claim:${event.id}`, 'Nhặt lấy', 'success'))],
      });
      if (sent?.messageId) store.setDropMessage(event.id, sent.channelId, sent.messageId);
    } catch (error) {
      store.deleteDrop(event.id);
      throw error;
    }
  }

  function profileEmbed(guildId, user) {
    const person = store.getCultivator(guildId, user.id);
    const member = store.getMember(guildId, user.id);
    const progress = tierFromQi(person.realm, person.qi);
    const { yesterday } = attendanceDays(Date.now());
    const streak = member.last_day >= yesterday ? member.streak : 0; // chuỗi đã đứt thì hiện 0
    const stats = Object.entries(STATS).map(([key, { name, emoji }]) => `${emoji} ${name}: **${person[key]}**`);
    return {
      color: COLOR,
      author: { name: user.global_name ?? user.username ?? 'Đạo hữu', icon_url: avatarUrl(user) },
      title: realmName(person.realm, progress),
      description: progressText(progress),
      fields: [
        { name: 'Linh thạch', value: number(member.points), inline: true },
        { name: 'Linh căn', value: ROOTS[person.root].name, inline: true },
        { name: 'Tốc độ tu luyện', value: percent(speed(person)), inline: true },
        { name: 'Chuỗi điểm danh', value: `${number(streak)} ngày`, inline: true },
        { name: 'Điểm tiềm năng', value: number(person.potential), inline: true },
        { name: 'Chỉ số', value: stats.join('\n') },
      ],
    };
  }

  function statsView(guildId, userId) {
    const person = store.getCultivator(guildId, userId);
    const { speed: perSpeed, luckChance, luckFind, guard } = config.stats;
    const effects = {
      ngo_tinh: `+${percent(person.ngo_tinh * perSpeed)}`,
      can_cot: `+${percent(person.can_cot * perSpeed)}`,
      khi_van: `+${percent(person.khi_van * luckFind)} gặp cơ duyên, +${percent(person.khi_van * luckChance)} đột phá`,
      the_phach: `-${percent(Math.min(person.the_phach * guard, config.stats.maxGuard))}`,
    };
    return {
      embeds: [
        {
          color: COLOR,
          title: '📊 Chỉ số cá nhân',
          description: [
            `Linh căn: **${ROOTS[person.root].name}** (tốc độ ×${number(ROOTS[person.root].speed)})`,
            ...Object.entries(STATS).map(
              ([key, { name, emoji, note }]) => `${emoji} **${name} ${person[key]}**: ${note} (${effects[key]})`,
            ),
            `\nĐiểm tiềm năng còn lại: **${person.potential}**. Mỗi lần đột phá được thêm ${config.breakthrough.potential} điểm.`,
          ].join('\n'),
        },
      ],
      components: [
        row(
          ...Object.entries(STATS).map(([key, { name }]) =>
            button(`stat:${key}`, `+1 ${name}`, 'primary', person.potential < 1),
          ),
        ),
      ],
    };
  }

  function breakthroughView(guildId, userId, now, note = '') {
    const needs = store.requirements(guildId, userId, now);
    const { row: person, progress } = needs;
    const lines = note ? [`${note}\n`] : [];
    lines.push(`Cảnh giới: **${realmName(person.realm, progress)}**`, progressText(progress));
    if (needs.max) {
      lines.push('\nBạn đã ở đỉnh cao của đại đạo, không còn cảnh giới nào phía trên.');
      return { embeds: [{ color: COLOR, title: '⛰️ Đại đạo tận cùng', description: lines.join('\n') }], components: [] };
    }
    const mark = (done) => (done ? '✅' : '❌');
    const { need } = needs;
    lines.push(
      `\n${mark(progress.full)} Viên mãn tầng ${TIERS}`,
      `${mark(needs.questDone)} Nhắn **${Math.min(person.quest_messages, need.messages)}/${need.messages}** tin hoặc treo voice **${Math.min(person.quest_minutes, need.minutes)}/${need.minutes}** phút (tính từ lúc viên mãn, tối đa 1 tin mỗi phút)`,
    );
    if (needs.pill) lines.push(`${mark(needs.hasPill)} 1 ${itemLabel(needs.pill)} (mua ở \`/cuahang\`)`);
    if (needs.waiting) lines.push(`⏳ Đang dưỡng thương, thử lại được ${time(person.retry_at)}`);
    lines.push(
      `\n🎲 Tỉ lệ thành công: **${percent(needs.chance)}**`,
      `💥 Thất bại: mất **${number(needs.loss)}** linh khí${needs.pill ? ' và viên đan' : ''}, không tụt cảnh giới`,
    );
    if (person.boost) lines.push(`${itemLabel('pha_chuong')} đang có tác dụng`);
    if (person.guard) lines.push(`${itemLabel('ho_mach')} đang có tác dụng`);
    return {
      embeds: [
        { color: COLOR, title: `⚡ Đột phá ${REALMS[person.realm + 1].name}`, description: lines.join('\n') },
      ],
      components: [row(button('dotpha:go', 'Đột phá', 'danger', !needs.ready))],
    };
  }

  return {
    /** Một tin nhắn của thành viên. */
    async chatted(guildId, userId, channelId, now) {
      const result = store.chat(guildId, userId, now);
      if (!result) return;
      await report(guildId, userId, result, channelId);
      await drop(guildId, now, channelId);
    },

    /** Một phút treo voice của những người { id, rate } trong máy chủ. Lỗi của một người không ảnh hưởng người khác. */
    async idled(guildId, people, now) {
      for (const { id, rate } of people) {
        try {
          await report(guildId, id, store.idle(guildId, id, rate, now));
        } catch (error) {
          console.error('Lỗi khi cộng linh khí treo voice:', error);
        }
      }
      if (people.length) await drop(guildId, now);
    },

    report,

    async checkIn(interaction) {
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      const userId = member.user.id;
      const result = store.checkIn(guildId, userId, Date.now());
      const { points, streak } = store.getMember(guildId, userId);
      if (!result) {
        await api.reply(interaction, {
          content: `Hôm nay bạn đã điểm danh rồi. Chuỗi hiện tại: **${streak} ngày**. Quay lại sau 0h (giờ Việt Nam) nhé!`,
        });
        return null;
      }
      const { grant } = result;
      const lines = [
        `Nhận **${number(result.points)} linh thạch** và **${number(grant.amount)} linh khí**.`,
        `🔥 Chuỗi: **${number(streak)} ngày**`,
      ];
      if (grant.reward) {
        lines.push(`⬆️ Lên **${realmName(grant.realm, grant.after)}**, thưởng thêm **${number(grant.reward)} linh thạch**`);
      }
      lines.push(...checkInLines(result), `💎 Tổng linh thạch: **${number(points)}**`);
      try {
        await api.reply(interaction, {
          embeds: [{ color: COLOR, title: '✅ Điểm danh thành công', description: lines.join('\n') }],
        });
      } finally {
        // Bù role cho người đã đạt mốc trước khi admin cài role mốc.
        await syncRoles({ guildId, userId, realm: grant.realm, roles: member.roles ?? [] });
      }
      return { guildId, channelId, result };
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
            realmName(item.realm, tierFromQi(item.realm, item.qi)),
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
      const { realm: current } = store.getCultivator(interaction.guild_id, interaction.member.user.id);
      const lines = REALMS.map(({ name, world, pill }, realm) => {
        const header = REALMS[realm - 1]?.world === world ? '' : `\n__${world}__\n`;
        const mark = realm === current ? '👉 ' : '';
        return `${header}${mark}**${name}**: ${number(realmCost(realm))} linh khí${pill ? `, cần ${itemLabel(pill)}` : ''}`;
      });
      await api.reply(interaction, {
        embeds: [
          {
            color: COLOR,
            title: '⛰️ Các cảnh giới',
            description: `Mỗi cảnh giới có ${TIERS} tầng. Viên mãn tầng ${TIERS} rồi thì phải đột phá, linh khí dư vẫn được tích trữ.\n${lines.join('\n')}`,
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
        await api.whisper(interaction, 'Bạn đã hết điểm tiềm năng.');
        return;
      }
      await api.update(interaction, statsView(guildId, member.user.id));
    },

    async breakthroughInfo(interaction) {
      const view = breakthroughView(interaction.guild_id, interaction.member.user.id, Date.now());
      await api.reply(interaction, { ...view, flags: EPHEMERAL });
    },

    async breakthrough(interaction) {
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      const userId = member.user.id;
      const now = Date.now();
      const result = store.breakthrough(guildId, userId, now);
      if (result.status === 'blocked') {
        await api.update(interaction, breakthroughView(guildId, userId, now, 'Bạn chưa đủ điều kiện đột phá.'));
        return;
      }
      const success = result.status === 'success';
      const note = success
        ? `🎉 Thành công! Bạn đã bước vào **${REALMS[result.realm].name}**, nhận **${number(result.reward)} linh thạch** và ${config.breakthrough.potential} điểm tiềm năng (cộng ở \`/hoso\`).`
        : `💥 Thất bại, mất **${number(result.lost)}** linh khí. Tỉ lệ lần sau: **${percent(result.chance)}**.`;
      try {
        await api.update(interaction, breakthroughView(guildId, userId, now, note));
      } finally {
        if (success) await syncRoles({ guildId, userId, realm: result.realm, roles: member.roles ?? [] });
        await announce(
          guildId,
          userId,
          success
            ? `⚡🎉 Thiên địa dị tượng! <@${userId}> đột phá thành công, bước vào **${realmName(result.realm, result.progress)}**!`
            : `⚡💥 <@${userId}> đột phá **${REALMS[result.realm + 1].name}** thất bại, cần dưỡng thương một thời gian.`,
          channelId,
        );
      }
    },

    async claimDrop(interaction, id) {
      const { guild_id: guildId, member } = interaction;
      const won = store.claimDrop(id, guildId, member.user.id, Date.now());
      if (!won) {
        await api.whisper(interaction, 'Cơ duyên này đã có chủ hoặc đã tan biến.');
        return;
      }
      await api.update(interaction, {
        embeds: [
          {
            color: COLOR,
            title: '🌠 Cơ duyên đã có chủ',
            description: `<@${member.user.id}> nhanh tay nhận được **${prize(won)}**!`,
          },
        ],
        components: [],
      });
    },

    /** Sửa tin nhắn của các cơ duyên hết hạn. */
    async tick(now) {
      for (const { channel_id: channelId, message_id: messageId } of store.expireDrops(now)) {
        if (!messageId) continue;
        await api
          .edit(channelId, messageId, {
            embeds: [{ color: COLOR, title: '🌠 Cơ duyên đã tan biến', description: 'Không ai kịp nhặt lần này.' }],
            components: [],
          })
          .catch((error) => console.error('Không sửa được tin cơ duyên:', error));
      }
    },
  };
}
