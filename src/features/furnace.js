import { FORMULAS, pillName } from '../alchemy.js';
import { planOf } from '../forge.js';
import { gearName } from '../gear.js';
import { ITEMS } from '../items.js';
import { button, row } from './api.js';

export const time = (at) => `<t:${Math.ceil(at / 1000)}:R>`;
/** Nhắc trong trang của cả hai nghề. */
export const SEALED = 'Đang canh lò thì nhắn tin và treo voice không có linh khí, trừ thể chất đặc biệt';

/** Tên món đang luyện, theo nghề. */
const NAMES = {
  dan: ({ recipe, count }) => (Object.hasOwn(FORMULAS, recipe) ? `${count} mẻ ${ITEMS[recipe].emoji} ${pillName(recipe)}` : 'đan'),
  khi: ({ recipe }) => gearName(planOf(recipe).piece),
};
export const furnaceText = (job) => (job ? `🔥 Lò đang luyện **${NAMES[job.kind](job)}**, xong ${time(job.ends_at)}` : '🔥 Lò đang trống');
/** Nút dập lò, dạng mảng để gắn vào một hàng nút. */
export const cancelButton = (job) => (job ? [button(`lo:ask:${job.started_at}`, 'Dập lò', 'danger')] : []);

/** Lò luyện chung của luyện đan và luyện khí: dập lò và báo khi luyện xong. `crafts` là { nghề: { finished(job, result) } }. */
export function createFurnace({ store, api, heaven, crafts }) {
  return {
    /** Dập lò hỏi lại một lần vì mất nguyên liệu. `startedAt` để không dập nhầm lò mới. */
    async act(interaction, action, startedAt) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      const now = Date.now();
      const job = store.furnace(guildId, userId);
      if (!job || job.ends_at <= now || String(job.started_at) !== startedAt) {
        await api.whisper(interaction, 'Lò này đã luyện xong hoặc đã dập rồi.');
        return;
      }
      if (action === 'ask') {
        await api.reply(interaction, {
          content: `${furnaceText(job)}. Dập lò sẽ **mất hết nguyên liệu và tinh lực** đã dùng, bạn chắc chứ?`,
          components: [row(button(`lo:off:${startedAt}`, 'Dập lò', 'danger'))],
          flags: 64,
        });
        return;
      }
      if (action !== 'off') return;
      store.cancelCraft(guildId, userId, now);
      heaven.record(guildId, userId, `💨 dập lò, bỏ dở **${NAMES[job.kind](job)}**`);
      await api.update(interaction, { content: `Đã dập lò, bỏ dở **${NAMES[job.kind](job)}**.`, components: [] });
    },

    /** Báo các lò vừa luyện xong. Lỗi của một lò không ảnh hưởng lò khác. */
    async tick(now) {
      for (const { job, result } of store.finishCrafts(now)) {
        await crafts[job.kind].finished(job, result).catch((error) => console.error('Không báo được lò luyện xong:', error));
      }
    },
  };
}
