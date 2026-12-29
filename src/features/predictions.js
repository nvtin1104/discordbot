import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { button, fields, row, textInput } from './api.js';

const UNITS = { p: 60_000, h: 3_600_000, d: 86_400_000 };
const MAX_NAMES = 20;
const cut = (text, size) => (text.length > size ? `${text.slice(0, size - 1)}…` : text);

/** "30" hoặc "30p" là phút, "2h", "1d", ghép được như "1h30p" hay "2 tiếng". Trả về mili giây, hoặc null nếu sai. */
export function parseDuration(text) {
  const clean = text
    .normalize('NFC')
    .toLowerCase()
    .replaceAll(/\s/g, '')
    .replaceAll('phút', 'p')
    .replaceAll(/tiếng|giờ/g, 'h')
    .replaceAll('ngày', 'd');
  if (/^\d+$/.test(clean)) return Number(clean) * UNITS.p || null;
  if (!/^(\d+[phd])+$/.test(clean)) return null;
  let total = 0;
  for (const [, amount, unit] of clean.matchAll(/(\d+)([phd])/g)) total += Number(amount) * UNITS[unit];
  return total || null;
}

/** Đọc form tạo dự đoán: trả về { error } hoặc dữ liệu hợp lệ. */
export function parseForm({ question, options, reward, duration }) {
  const { maxOptions, maxReward, maxDurationMs } = config.prediction;
  const list = [...new Set(options.split('\n').map((line) => line.trim()).filter(Boolean))];
  if (!question.trim()) return { error: 'Hãy nhập câu hỏi.' };
  if (question.trim().length > 200) return { error: 'Câu hỏi tối đa 200 ký tự.' };
  if (list.length < 2 || list.length > maxOptions) {
    return { error: `Cần từ 2 đến ${maxOptions} phương án khác nhau, mỗi dòng một phương án.` };
  }
  if (list.some((item) => item.length > 80)) return { error: 'Mỗi phương án tối đa 80 ký tự.' };
  const points = Number(reward);
  if (!Number.isInteger(points) || points < 1 || points > maxReward) {
    return { error: `Linh thạch thưởng phải là số nguyên từ 1 đến ${number(maxReward)}.` };
  }
  const time = parseDuration(duration);
  if (!time || time > maxDurationMs) return { error: 'Thời gian không hợp lệ. Ví dụ: 30p, 2h, 1d (tối đa 30 ngày).' };
  return { question: question.trim(), options: list, reward: points, duration: time };
}

export function createPredictions({ store, api, setup }) {
  function view(prediction, result) {
    const { id, question, options, reward, closes_at: closesAt, status } = prediction;
    const counts = result?.counts ?? store.guessCounts(id, options.length);
    const total = counts.reduce((sum, count) => sum + count, 0);
    const lines = options.map(
      (name, i) => `${result?.choice === i ? '✅' : '▫️'} **${name}**: ${number(counts[i])} người`,
    );
    const when = `<t:${Math.floor(closesAt / 1000)}:R>`;
    let note = `⏰ Đóng ${when}. Chọn miễn phí, đổi được cho đến khi đóng.`;
    if (result) note = result.choice === null ? '🚫 Dự đoán đã bị hủy.' : `🏁 Kết quả: **${options[result.choice]}**`;
    else if (status !== 'open') note = '🔒 Đã đóng, đang chờ kết quả.';
    const buttons = options.map((name, i) => button(`predict:pick:${id}:${i}`, name));
    return {
      embeds: [
        {
          color: COLOR,
          title: `🔮 ${question}`,
          description: [
            `Đoán đúng được **${number(reward)} linh thạch**.`,
            ...lines,
            `👥 ${number(total)} người tham gia`,
            note,
          ].join('\n'),
        },
      ],
      components:
        status === 'open' && !result
          ? [buttons.slice(0, 5), buttons.slice(5)].filter((part) => part.length).map((part) => row(...part))
          : [],
      allowed_mentions: { parse: [] },
    };
  }

  const resultSelect = ({ id, question, options }) =>
    row({
      type: 3,
      custom_id: `predict:result:${id}`,
      placeholder: cut(`Kết quả: ${question}`, 150),
      options: [
        ...options.map((label, i) => ({ label, value: String(i) })),
        { label: 'Hủy dự đoán này', value: 'cancel', description: 'Không ai được cộng linh thạch', emoji: { name: '🚫' } },
      ],
    });

  async function redraw(prediction, result) {
    try {
      await api.edit(prediction.channel_id, prediction.message_id, view(prediction, result));
    } catch (error) {
      console.error('Không cập nhật được tin nhắn dự đoán:', error);
    }
  }

  /** Vì sao máy chủ chưa tạo thêm dự đoán được, hoặc null. */
  function blocked(guildId) {
    if (!setup.predictChannel(guildId)) return 'Hãy chọn kênh dự đoán hoặc kênh bot trên bảng cài đặt trước.';
    if (store.pendingPredictions(guildId).length >= config.prediction.maxOpen) {
      return `Đang có ${config.prediction.maxOpen} dự đoán chưa có kết quả, hãy chốt bớt trước.`;
    }
    return null;
  }

  async function openForm(interaction) {
    const problem = blocked(interaction.guild_id);
    if (problem) {
      await api.whisper(interaction, problem);
      return;
    }
    await api.modal(interaction, {
      custom_id: 'predict:new',
      title: 'Tạo dự đoán',
      components: [
        textInput('question', 'Câu hỏi', { max_length: 200, placeholder: 'Trận tối nay đội nào thắng?' }),
        textInput('options', 'Các phương án, mỗi dòng một phương án', {
          style: 2,
          max_length: 900,
          placeholder: 'Đội A\nĐội B\nHòa',
        }),
        textInput('reward', 'Linh thạch thưởng cho mỗi người đoán đúng', { max_length: 7, value: '100' }),
        textInput('duration', 'Đóng sau bao lâu (30p, 2h, 1d)', { max_length: 20, value: '1h' }),
      ],
    });
  }

  async function create(interaction) {
    const guildId = interaction.guild_id;
    const form = parseForm(fields(interaction));
    const problem = form.error ?? blocked(guildId);
    if (problem) {
      await api.whisper(interaction, problem);
      return;
    }
    await api.defer(interaction);
    const { message } = await publish(guildId, interaction.member.user.id, form);
    await api.editReply(interaction, { content: message });
  }

  /** Đăng dự đoán đã qua parseForm vào kênh dự đoán. Trả về { ok, message } để báo cho người tạo. */
  async function publish(guildId, userId, form) {
    const problem = blocked(guildId);
    if (problem) return { ok: false, message: problem };
    const id = crypto.randomUUID();
    const channelId = setup.predictChannel(guildId);
    store.createPrediction({ id, guildId, ...form, closesAt: Date.now() + form.duration, channelId });
    try {
      const message = await api.send(channelId, view(store.getPrediction(id)));
      store.setPredictionMessage(id, message.id);
    } catch (error) {
      store.deletePrediction(id);
      console.error('Không đăng được dự đoán:', error);
      return { ok: false, message: `Không đăng được dự đoán vào <#${channelId}>. Hãy kiểm tra quyền của bot.` };
    }
    await setup.notify(
      guildId,
      `🔮 <@${userId}> đã tạo dự đoán **${form.question}**. Khi có kết quả, chọn ở đây:`,
      [resultSelect({ id, ...form })],
    );
    return { ok: true, message: `Đã đăng dự đoán vào <#${channelId}>.` };
  }

  async function pick(interaction, id, choice) {
    const prediction = store.getPrediction(id);
    if (
      !prediction?.options[choice] ||
      !store.guess(id, interaction.member.user.id, choice, Date.now())
    ) {
      await api.whisper(interaction, 'Dự đoán này đã đóng.');
      return;
    }
    await api.update(interaction, view(prediction));
    await api.followUp(interaction, `Bạn đã chọn **${prediction.options[choice]}**. Bấm phương án khác nếu muốn đổi.`);
  }

  async function list(interaction) {
    const pending = store.pendingPredictions(interaction.guild_id);
    await api.reply(interaction, {
      content: pending.length ? 'Chọn kết quả cho dự đoán:' : 'Không có dự đoán nào đang chờ kết quả.',
      components: pending.map(resultSelect),
      flags: 64,
    });
  }

  /** Hỏi lại trước khi cộng linh thạch, vì không hoàn tác được. */
  async function confirm(interaction, id) {
    const prediction = store.getPrediction(id);
    const value = interaction.data.values[0];
    if (!prediction || prediction.status === 'done') {
      await api.whisper(interaction, 'Dự đoán này đã được chốt.');
      return;
    }
    const cancel = value === 'cancel';
    await api.reply(interaction, {
      content: cancel
        ? `Hủy dự đoán **${prediction.question}**? Không ai được cộng linh thạch.`
        : `Chốt **${prediction.question}** với kết quả **${prediction.options[value]}**? Người đoán đúng sẽ được cộng linh thạch ngay.`,
      components: [row(button(`predict:confirm:${id}:${value}`, 'Xác nhận', cancel ? 'danger' : 'success'))],
      flags: 64,
      allowed_mentions: { parse: [] },
    });
  }

  async function resolve(interaction, id, value) {
    const prediction = store.getPrediction(id);
    const choice = value === 'cancel' ? null : Number(value);
    const counts = prediction && store.guessCounts(id, prediction.options.length);
    const winners = prediction && prediction.guild_id === interaction.guild_id && store.resolvePrediction(id, choice);
    if (!winners) {
      await api.update(interaction, { content: 'Dự đoán này đã được chốt.', components: [] });
      return;
    }
    await api.update(interaction, { content: choice === null ? 'Đã hủy.' : 'Đã chốt và cộng linh thạch.', components: [] });
    await redraw(prediction, { choice, counts });

    const { question, options, reward, channel_id: channelId, guild_id: guildId } = prediction;
    const named = winners.slice(0, MAX_NAMES);
    const rest = winners.length - named.length;
    let text = `🚫 Dự đoán **${question}** đã bị hủy.`;
    if (choice !== null) {
      const names = named.map((userId) => `<@${userId}>`).join(', ') + (rest ? ` và ${number(rest)} người khác` : '');
      text = `🏁 **${question}**\nKết quả: **${options[choice]}**\n${
        winners.length ? `🎉 ${names} đoán đúng, mỗi người được **${number(reward)} linh thạch**!` : 'Không ai đoán đúng.'
      }`;
    }
    try {
      await api.send(channelId, { content: text, allowed_mentions: { users: named } });
    } catch (error) {
      console.error('Không báo được kết quả dự đoán:', error);
    }
    await setup.notify(
      guildId,
      choice === null
        ? `🚫 <@${interaction.member.user.id}> đã hủy dự đoán **${question}**.`
        : `🏁 <@${interaction.member.user.id}> đã chốt **${question}**: **${options[choice]}**, ${number(winners.length)} người được cộng ${number(reward)} linh thạch.`,
    );
  }

  return {
    create,
    publish,
    blocked,
    pick,

    /** Các nút chỉ dành cho quản trị. */
    async admin(interaction, action, id, value) {
      if (action === 'new') await openForm(interaction);
      else if (action === 'list') await list(interaction);
      else if (action === 'result') await confirm(interaction, id);
      else if (action === 'confirm') await resolve(interaction, id, value);
    },

    async tick(now) {
      for (const prediction of store.closeDuePredictions(now)) {
        await redraw(prediction);
        await setup.notify(
          prediction.guild_id,
          `🔒 Dự đoán **${prediction.question}** đã đóng. Khi có kết quả, chọn ở đây:`,
          [resultSelect(prediction)],
        );
      }
    },
  };
}
