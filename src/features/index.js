import { createGames } from './games.js';
import { createMembers } from './members.js';
import { createPredictions } from './predictions.js';
import { createSetup, isAdmin } from './setup.js';

export { createApi } from './api.js';
export { commandData, settingsSubcommands } from './commands.js';
export { checkInLines } from './members.js';

const TYPE = { command: 2, component: 3, modal: 5 };
const SETTINGS = new Set(['setup', 'diem', 'xem']);

/**
 * Tính năng dùng chung cho bản Node và Cloudflare. `interaction` luôn ở dạng JSON thô của Discord.
 * `guild` là { name, hasChannel(id), canSend(id) } do mỗi bản cung cấp.
 */
export function createFeatures({ store, api, ...testing }) {
  const members = createMembers({ store, api });
  const setup = createSetup({ store, api, memberWelcome: members.memberWelcome });
  const predictions = createPredictions({ store, api, setup });
  const games = createGames({ store, api, ...testing });

  const commands = {
    banxidach: games.openTable,
    oantuti: games.duel,
    taixiu: games.taixiu,
    baucua: games.baucua,
    chuyendiem: members.transfer,
    lichsu: members.history,
    chuoiserver: members.serverStreak,
  };

  /** Hàm xử lý tương tác này, hoặc null nếu không thuộc phần dùng chung. */
  function route({ type, data }) {
    if (type === TYPE.command) {
      if (data.name === 'caidat' && SETTINGS.has(data.options?.[0]?.name)) return setup.command;
      return Object.hasOwn(commands, data.name) ? commands[data.name] : null;
    }
    const [area, action, ...rest] = (data.custom_id ?? '').split(':');
    if (type === TYPE.component && (area === 'duel' || area === 'table')) {
      return (interaction) => games.press(interaction, [area, action, ...rest]);
    }
    if (type === TYPE.component && area === 'predict' && action === 'pick') {
      return (interaction) => predictions.pick(interaction, rest[0], Number(rest[1]));
    }
    if (area !== 'setup' && area !== 'predict') return null;
    return async (interaction, guild) => {
      if (!isAdmin(interaction)) {
        await api.whisper(interaction, 'Chỉ người có quyền Manage Server mới dùng được.');
      } else if (area === 'setup') {
        await (type === TYPE.modal ? setup.submit(interaction, action) : setup.component(interaction, guild, action));
      } else {
        await (type === TYPE.modal
          ? predictions.create(interaction)
          : predictions.admin(interaction, action, ...rest));
      }
    };
  }

  /** Bắt lỗi của một thông báo phụ, để không làm hỏng việc chính. */
  const quietly = (work) => work.catch((error) => console.error('Không gửi được thông báo:', error));

  return {
    /** Trả về false nếu tương tác không thuộc phần dùng chung. Không bao giờ ném lỗi. */
    async handle(interaction, guild) {
      const run = route(interaction);
      if (!run) return false;
      try {
        await run(interaction, guild);
      } catch (error) {
        console.error('Lỗi khi xử lý tương tác:', error);
        const text = 'Có lỗi xảy ra, hãy thử lại sau.';
        // Đã trả lời rồi thì Discord từ chối whisper, khi đó gửi tin nối tiếp.
        await api
          .whisper(interaction, text)
          .catch(() => api.followUp(interaction, text))
          .catch(() => console.error('Không báo được lỗi cho người dùng.'));
      }
      return true;
    },

    joined: (guildId, guildName, user) => quietly(members.joined(guildId, guildName, user)),
    checkedIn: (guildId, result, channelId) => quietly(members.checkedIn(guildId, result, channelId)),
    /** Gọi sau khi /caidat của mỗi bản đổi kênh hoặc role mốc. */
    settingsChanged: (guildId, userId) => setup.changed(guildId, userId, 'đã đổi cài đặt bằng lệnh `/caidat`.'),

    async tick(now) {
      await games.tick(now);
      await predictions.tick(now);
    },
    nextDeadline: () => store.nextDeadline(),
  };
}

/**
 * Bot có được bật Server Members Intent không. Hỏi trước khi đăng nhập, vì xin intent chưa bật
 * thì Discord từ chối luôn kết nối.
 */
export async function hasMembersIntent(request) {
  const GATEWAY_GUILD_MEMBERS = (1 << 14) | (1 << 15);
  try {
    const application = await request('GET', '/applications/@me');
    return Boolean((application?.flags ?? 0) & GATEWAY_GUILD_MEMBERS);
  } catch (error) {
    console.warn('Không kiểm tra được Server Members Intent, coi như chưa bật:', error);
    return false;
  }
}
