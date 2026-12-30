import { config } from '../../config.js';
import { COLOR, durationText, number } from '../../format.js';
import { button, row } from '../api.js';
import { eventProblem } from '../events.js';
import { parseForm } from '../predictions.js';

/** Bản nháp AI soạn cho quản trị: kiểm tra, gửi kèm nút xác nhận, rồi thực hiện. */
export function createDrafts({ store, api, setup, predictions, events, reply }) {
  /**
   * Kiểm tra một bản nháp, chưa thay đổi gì. Trả về { error }, hoặc { title, text, draft, run }.
   * Dùng cho cả lúc soạn lẫn lúc xác nhận, vì mọi thứ có thể đã đổi giữa hai lần.
   */
  function plan({ guildId, guild, channelId }, draft, now) {
    if (draft.type === 'setting') {
      const change = setup.planSetting(guildId, guild, draft);
      if (change.error) return change;
      const { label, before, after, value, save } = change;
      return {
        title: 'Đổi cài đặt',
        text: `**${label}**\nTừ: ${before}\nThành: ${after}`,
        draft: { ...draft, value },
        async run(userId) {
          save();
          await setup.changed(guildId, userId, `đã đổi ${label.toLowerCase()} qua AI: ${after}`);
          return { ok: true, message: 'Đã lưu.' };
        },
      };
    }
    if (draft.type === 'prediction') {
      const form = parseForm(draft.form);
      const error = form.error ?? predictions.blocked(guildId);
      if (error) return { error };
      return {
        title: 'Tạo dự đoán',
        text: [
          `**${form.question}**`,
          ...form.options.map((name) => `▫️ ${name}`),
          `Đoán đúng được **${number(form.reward)} linh thạch**`,
          `Đóng sau **${durationText(form.duration)}** kể từ lúc xác nhận, đăng ở <#${setup.predictChannel(guildId)}>`,
        ].join('\n'),
        draft,
        run: (userId) => predictions.publish(guildId, userId, form),
      };
    }
    const { event } = draft;
    const error =
      eventProblem(event) ??
      (event.kind === 'stop' && !store.getBoost(guildId, now) ? 'Không có sự kiện nhân linh khí nào đang chạy.' : null);
    if (error) return { error };
    return {
      title: event.kind === 'stop' ? 'Kết thúc sự kiện' : 'Tạo sự kiện',
      text: events.describeEvent(guildId, event, now),
      draft,
      async run(userId) {
        const what = await events.startEvent(guildId, event, channelId, now);
        await setup.notify(guildId, `📝 <@${userId}> ${what} (qua AI)`);
        return { ok: true, message: event.kind === 'stop' ? 'Đã kết thúc sự kiện.' : 'Sự kiện đã bắt đầu.' };
      },
    };
  }

  async function sendDraft(question, { title, text, draft }, now) {
    const id = crypto.randomUUID();
    store.saveDraft(id, question.guildId, draft, now);
    await reply(question, {
      // Nằm ở nội dung để được thay bằng kết quả khi bấm nút.
      content: `Chưa thay đổi gì. Quản trị hãy xác nhận trong ${durationText(config.ai.draftMs)}.`,
      embeds: [
        {
          color: COLOR,
          title: `📝 Bản nháp: ${title}`,
          description: text.slice(0, 4000),
        },
      ],
      components: [row(button(`ai:ok:${id}`, 'Xác nhận', 'success'), button(`ai:no:${id}`, 'Hủy', 'secondary'))],
    });
  }

  return {
    plan,
    sendDraft,

    /** Nút Xác nhận hoặc Hủy dưới bản nháp. Quyền quản trị đã được kiểm tra ở index.js. */
    async answer(interaction, guild, action, id) {
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      const now = Date.now();
      const close = (content) => api.update(interaction, { content, components: [], allowed_mentions: { parse: [] } });
      const draft = store.takeDraft(id, guildId, now);
      if (!draft) {
        await close('⌛ Bản nháp này đã dùng hoặc đã hết hạn.');
        return;
      }
      if (action !== 'ok') {
        await close(`🚫 <@${member.user.id}> đã hủy bản nháp.`);
        return;
      }
      const planned = plan({ guildId, guild, channelId }, draft, now);
      if (planned.error) {
        await close(`⚠️ ${planned.error}`);
        return;
      }
      await close('⏳ Đang thực hiện...');
      let result;
      try {
        result = await planned.run(member.user.id);
      } catch (error) {
        console.error('Không thực hiện được bản nháp:', error);
        result = { ok: false, message: 'Không thực hiện được, hãy kiểm tra quyền của bot ở kênh này.' };
      }
      await api.editReply(interaction, {
        content: result.ok ? `✅ <@${member.user.id}> đã xác nhận. ${result.message}` : `⚠️ ${result.message}`,
        allowed_mentions: { parse: [] },
      });
    },
  };
}
