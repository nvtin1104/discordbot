import { createAlchemy } from './alchemy.js';
import { createAssistant } from './ai/index.js';
import { createChronicle } from './chronicle.js';
import { createMarket } from './market.js';
import { createChannels } from './channels.js';
import { createCombat } from './combat.js';
import { createBreakthrough } from './breakthrough.js';
import { createCultivation } from './cultivation.js';
import { createEvents } from './events.js';
import { createFeuds } from './feuds.js';
import { createFortune } from './fortune.js';
import { createJourney } from './journey.js';
import { createProfile } from './profile.js';
import { createReport } from './report.js';
import { createGear } from './gear.js';
import { createForge } from './forge.js';
import { createFurnace } from './furnace.js';
import { createGames } from './games.js';
import { createMembers } from './members.js';
import { createNature } from './nature.js';
import { createNpcs } from './npcs.js';
import { createOmens } from './omens.js';
import { createPredictions } from './predictions.js';
import { createRoots } from './roots.js';
import { createSetup, isAdmin } from './setup.js';
import { createShop } from './shop.js';
import { createSkills } from './skills.js';
import { createTechniques } from './techniques.js';
import { createPairing } from './pairing.js';
import { createWorld } from './world.js';

export { createApi } from './api.js';
export { ASSET_MANIFEST, createActivity, demoSnapshot } from './activity.js';
export { commandData, realmChoices, settingsSubcommands } from './commands.js';

const TYPE = { command: 2, component: 3, modal: 5 };
const SETTINGS = new Set(['setup', 'thiendao', 'linhthach', 'xem']);

/**
 * Tính năng dùng chung cho bản Node và Cloudflare. `interaction` luôn ở dạng JSON thô của Discord.
 * `syncRoles` gán role mốc theo cảnh giới, xem breakthrough.js.
 * `guild` là { name, hasChannel(id), canSend(id) } do mỗi bản cung cấp. Trợ lý AI cần thêm
 * findChannel(text), findRole(text) và roleProblem(id).
 * `autoCheckIn` tắt tự điểm danh, chỉ dùng khi test phần khác.
 * `sleep(ms)` chờ giữa các lượt tỉ thí, chỉ thay khi test.
 * `runAi(model, input, { signal })` gọi model AI. Không có thì trợ lý AI tắt.
 */
export function createFeatures({ store, api, syncRoles = async (_target) => {}, runAi, sleep = undefined, autoCheckIn = true, isOnline = (guildId, now) => store.hasRecentActivity(guildId, now), ...testing }) {
  const channels = createChannels({ store, api });
  const members = createMembers({ store, api, broadcast: channels.broadcast });
  const setup = createSetup({ store, api, memberWelcome: members.memberWelcome });
  const predictions = createPredictions({ store, api, setup });
  const games = createGames({ store, api, ...testing });

  const heaven = createChronicle({ store, api, channels });
  const alchemy = createAlchemy({ store, api, heaven });
  const forge = createForge({ store, api, heaven });
  const furnace = createFurnace({ store, api, heaven, crafts: { dan: alchemy, khi: forge } });
  const market = createMarket({ store, api, heaven });
  const profile = createProfile({ store, api });
  const fortune = createFortune({ store, api, sendNear: channels.sendHeaven });
  const { report, announce, tell } = createReport({ channels, heaven, fortune });
  const breakthrough = createBreakthrough({ store, api, syncRoles, fortune, announce });
  const events = createEvents({ store, api, channels, heaven, fortune, report, tell });
  const journey = createJourney({ store, heaven, market, report, fortune });
  const cultivation = createCultivation({ store, syncRoles, report, tell, journey, alchemy, events });
  const world = createWorld({ store, api, broadcast: channels.broadcast, heaven });
  const nature = createNature({ store, api });
  const omens = createOmens({ store, channels, heaven, isOnline });
  const npcs = createNpcs({ store, api, channels, heaven, report, lecture: events.lecture, fortune });
  const feuds = createFeuds({ store, api, heaven });
  const pairing = createPairing({ store, api, heaven, report });
  const combat = createCombat({ store, api, sleep, heaven });
  const gear = createGear({ store, api });
  const techniques = createTechniques({ store, api });
  const roots = createRoots({ store, api });
  const skills = createSkills({ store, api });
  const shop = createShop({ store, api, report, heaven, market });

  const assistant = createAssistant({ store, api, setup, predictions, events, runAi });

  /**
   * Tự điểm danh ở lần đầu trong ngày một người vào máy chủ, nhắn tin, treo voice hoặc dùng bot.
   * Linh thạch được cộng ngay, trả về hàm gửi thông báo, hoặc null nếu hôm nay đã điểm danh. Không bao giờ ném lỗi.
   */
  function attend(guildId, userId, channelId, now, roles) {
    if (!autoCheckIn) return null;
    try {
      const result = store.checkIn(guildId, userId, now);
      if (!result) return null;
      return async () => {
        await quietly(cultivation.checkedIn(guildId, userId, channelId, result, roles));
        await quietly(members.checkedIn(guildId, result, channelId));
        await quietly(report(guildId, userId, result.grant, channelId));
      };
    } catch (error) {
      console.error('Không tự điểm danh được:', error);
      return null;
    }
  }

  const commands = {
    hoso: profile.profile,
    top: profile.top,
    thegioi: world.open,
    dotpha: breakthrough.open,
    trangbi: gear.open,
    tithi: combat.challenge,
    npc: npcs.open,
    anoan: feuds.open,
    tangqua: feuds.gift,
    songtu: pairing.invite,
    congphap: techniques.open,
    kynang: skills.open,
    cuahang: shop.open,
    tuido: shop.bag,
    luyendan: alchemy.open,
    luyenkhi: forge.open,
    thiendao: heaven.open,
    banxidach: games.openTable,
    oantuti: games.duel,
    taixiu: games.taixiu,
    baucua: games.baucua,
    chuyenlinhthach: members.transfer,
  };

  /** Các nút dưới /hoso, luôn mở thông tin của người bấm. */
  const profilePages = { chiso: profile.stats, phuchiso: profile.attributes, thechat: fortune.open, linhcan: roots.open, canhgioi: profile.realms, tinhcach: nature.open, lichsu: members.history };

  /** Các nút và menu ai cũng dùng được, theo phần đầu của custom_id. */
  const components = {
    thegioi: (interaction, [, action]) => world.act(interaction, action),
    duel: games.press,
    table: games.press,
    dotpha: (interaction, [, , path]) => breakthrough.act(interaction, path),
    // Nút trên các tin lịch luyện cũ.
    lich: (interaction) => api.whisper(interaction, 'Lịch luyện giờ tự diễn ra khi bạn nhắn tin hoặc treo voice, không cần bấm nữa.'),
    gear: (interaction, [, action, slot]) => gear.act(interaction, action, slot),
    pk: (interaction, [, action, ...rest]) => combat.answer(interaction, action, ...rest),
    hoso: (interaction, [, page]) => profilePages[page](interaction),
    stat: (interaction, [, stat]) => profile.raiseStat(interaction, stat),
    tinhcach: (interaction, [, action, value]) => nature.act(interaction, action, value),
    npc: (interaction, [, action, id]) => npcs.act(interaction, action, id),
    tangqua: (interaction, [, to]) => feuds.give(interaction, to),
    songtu: (interaction, [, action, ...rest]) => pairing.answer(interaction, action, ...rest),
    drop: (interaction, [, , id]) => events.joinEvent(interaction, id),
    offer: (interaction, [, action, id, index]) => fortune.answer(interaction, action, id, index),
    linhcan: (interaction, [, action, ...rest]) => roots.act(interaction, action, ...rest),
    kynang: (interaction, [, action, slot]) => skills.act(interaction, action, slot),
    congphap: (interaction, [, action]) => techniques.act(interaction, action),
    shop: (interaction, [, , item, count]) => shop.buy(interaction, item, Number(count)),
    luyendan: (interaction, [, action, ...rest]) => alchemy.act(interaction, action, ...rest),
    luyenkhi: (interaction, [, action, ...rest]) => forge.act(interaction, action, ...rest),
    lo: (interaction, [, action, startedAt]) => furnace.act(interaction, action, startedAt),
    thiendao: (interaction, [, scope, page]) => heaven.act(interaction, scope, page),
    thuongnhan: (interaction, [, id]) => market.buy(interaction, id),
    daugia: (interaction, [, id, amount]) => market.bid(interaction, id, amount),
    bag: (interaction, [, action, target]) => shop.bagAction(interaction, action, target),
  };

  /** Hàm xử lý tương tác này, hoặc null nếu không thuộc phần dùng chung. */
  function route({ type, data }) {
    if (type === TYPE.command) {
      if (data.name === 'caidat' && SETTINGS.has(data.options?.[0]?.name)) return setup.command;
      return Object.hasOwn(commands, data.name) ? commands[data.name] : null;
    }
    const [area, action, ...rest] = (data.custom_id ?? '').split(':');
    if (type === TYPE.component && Object.hasOwn(components, area)) {
      return (interaction) => components[area](interaction, [area, action, ...rest]);
    }
    if (type === TYPE.component && area === 'predict' && action === 'pick') {
      return (interaction) => predictions.pick(interaction, rest[0], Number(rest[1]));
    }
    if (area !== 'setup' && area !== 'predict' && area !== 'ai') return null;
    return async (interaction, guild) => {
      if (!isAdmin(interaction)) {
        await api.whisper(interaction, 'Chỉ người có quyền Manage Server mới dùng được.');
      } else if (area === 'ai') {
        await assistant.answerDraft(interaction, guild, action, rest[0]);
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
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      // Cộng linh thạch trước để lệnh thấy ngay, báo sau vì Discord chỉ chờ trả lời 3 giây.
      const announce = attend(guildId, member.user.id, channelId, Date.now(), member.roles);
      const run = route(interaction);
      if (!run) {
        void announce?.();
        return false;
      }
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
      await announce?.();
      return true;
    },

    /** Gọi khi có người vào máy chủ: chào mừng rồi điểm danh, vì quà chào mừng chỉ dành cho người bot chưa từng gặp. */
    async joined(guildId, guildName, user, now = Date.now()) {
      await quietly(members.joined(guildId, guildName, user));
      if (!user.bot) await attend(guildId, user.id, null, now)?.();
    },
    /** Gọi trước chatted với mỗi tin nhắn. Trả về true thì bỏ qua tin này, xem channels.js. */
    keepClean: channels.keepClean,
    /** Gọi khi thành viên nhắn tin. */
    async chatted(guildId, userId, channelId, now = Date.now()) {
      await attend(guildId, userId, channelId, now)?.();
      await quietly(cultivation.chatted(guildId, userId, channelId, now));
      await quietly(world.settle(now, channelId));
    },
    /** Gọi khi thành viên tag bot, xem `ask` trong ai/index.js. */
    asked: (question, now) => quietly(assistant.ask(question, now)),
    /** Gọi mỗi phút với những người đang treo voice, dạng [{ id, rate, talk, live }]. */
    async idled(guildId, people, now = Date.now()) {
      for (const { id } of people) await attend(guildId, id, null, now)?.();
      await quietly(cultivation.idled(guildId, people, now));
      await quietly(world.settle(now));
    },
    /** Gọi sau khi /caidat của mỗi bản đổi kênh hoặc role mốc. */
    settingsChanged: (guildId, userId) => setup.changed(guildId, userId, 'đã đổi cài đặt bằng lệnh `/caidat`.'),

    async tick(now) {
      await games.tick(now);
      await predictions.tick(now);
      await events.tick(now);
      await quietly(market.tick(now));
      await quietly(furnace.tick(now));
      await quietly(omens.tick(now));
      await quietly(npcs.tick(now));
      await quietly(feuds.tick(now));
      // Linh khí từ điểm danh, lịch luyện, đan dược và sự kiện cũng có thể làm thế giới lên cấp.
      await quietly(world.settle(now));
    },
    /** Khôi phục đợt phát quà sớm trước 00h và xóa tin nhắn quà tặng + lên cấp thế giới vừa đăng trên Discord. */
    async rollbackEarlyNewYear2027() {
      const reverted = store.rollbackEarlyNewYear2027();
      for (const { guildId, giftAt } of reverted) {
        const targets = [...new Set([channels.heavenChannel(guildId), store.getOption(guildId, 'notice_channel'), store.getChannel(guildId)])].filter(Boolean);
        for (const channelId of targets) {
          const messages = await api.listMessages(channelId, 25).catch(() => null);
          if (!Array.isArray(messages)) continue;
          for (const msg of messages) {
            if (!msg?.author?.bot) continue;
            const sentAt = Date.parse(msg.timestamp ?? '');
            if (Number.isFinite(sentAt) && (sentAt < giftAt - 60_000 || sentAt > giftAt + 180_000)) continue;
            const text = [msg.content ?? '', ...(msg.embeds ?? []).flatMap((e) => [e.title ?? '', e.description ?? ''])].join('\n');
            if (/CHÚC MỪNG NĂM MỚI ĐINH MÙI 2027|Chúc Mừng Năm Mới Đinh Mùi 2027|Thế giới lên cấp/.test(text)) {
              await quietly(api.remove(channelId, msg.id));
            }
          }
        }
      }
      return reverted;
    },
    /** Phát quà Chúc Mừng Năm Mới Đinh Mùi 2027 một lần duy nhất từ 00:00 01/01/2027 và báo tại kênh Thiên Đạo. */
    async announceNewYear2027(now = Date.now()) {
      const gifted = store.grantNewYear2027(now);
      for (const { guildId, count, pills } of gifted) {
        const gist = `🎆 Chúc Mừng Năm Mới Đinh Mùi 2027! Thiên Đạo ban thưởng cho **${count}** đạo hữu: ☄️ **Đinh Mùi Kiếm** (+20,27% may mắn, tự trang bị), **+2.027 linh thạch**, **+${pills} loại đan dược dùng bình thường** (mỗi loại 1 viên) và **+2.027 linh khí**!`;
        const payload = {
          embeds: [
            {
              color: 0xf1c40f,
              title: '🎆 CHÚC MỪNG NĂM MỚI ĐINH MÙI 2027! 🧧',
              description: [
                'Năm mới **Đinh Mùi 2027** đã đến! Thiên Đạo giáng phúc ban thưởng cho toàn thể **' + count + ' đạo hữu** trong máy chủ:',
                '',
                '☄️ **Đinh Mùi Kiếm** (Thiên phẩm, độc bản — **+20,27% may mắn**, đã **tự động trang bị** vào ô Phi kiếm)',
                '💎 **+2.027 linh thạch**',
                `💊 **Đan dược dùng bình thường**: mỗi loại **1 viên** (${pills} loại, không gồm đan đột phá)`,
                '✨ **+2.027 linh khí**',
                '',
                '🎊 Chúc các đạo hữu năm mới an khang thịnh vượng, đạo tâm kiên định, cơ duyên ngập tràn, sớm ngày phi thăng Đạo Tổ!',
              ].join('\n'),
            },
          ],
          allowed_mentions: { parse: [] },
        };
        await quietly(heaven.tell(guildId, null, gist, payload));
      }
      if (gifted.length) await quietly(world.settle(now));
      return gifted;
    },
    nextDeadline: () => store.nextDeadline(),
  };
}

/**
 * Bot có được bật Server Members Intent không. Hỏi trước khi đăng nhập, vì xin intent chưa bật
 * thì Discord từ chối luôn kết nối.
 */
export async function gatewayIntents(request) {
  const GATEWAY_GUILD_MEMBERS = (1 << 14) | (1 << 15);
  const GATEWAY_PRESENCE = (1 << 12) | (1 << 13);
  try {
    const application = await request('GET', '/applications/@me');
    const flags = application?.flags ?? 0;
    return { members: Boolean(flags & GATEWAY_GUILD_MEMBERS), presence: Boolean(flags & GATEWAY_PRESENCE) };
  } catch (error) {
    console.warn('Không kiểm tra được intent Discord, coi như chưa bật:', error);
    return { members: false, presence: false };
  }
}
export const hasMembersIntent = async (request) => (await gatewayIntents(request)).members;
