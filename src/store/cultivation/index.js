import { config } from '../../config.js';
import { createAscend } from './ascend.js';
import { createAlchemy } from '../alchemy.js';
import { createChronicle } from '../chronicle.js';
import { createEvents } from '../events.js';
import { createFeuds } from '../feuds.js';
import { createForge } from '../forge.js';
import { createFurnace } from '../furnace.js';
import { createGear } from '../gear.js';
import { createHeaven } from '../heaven.js';
import { createJourney } from '../journey.js';
import { createMarket } from '../market.js';
import { createNpcs } from '../npcs.js';
import { createTalents } from '../talents.js';
import { createBag } from './bag.js';
import { createBreakthrough } from './breakthrough.js';
import { createDice } from './dice.js';
import { createDuel } from './duel.js';
import { createItems } from './items.js';
import { createPerson } from './person.js';
import { createPractice } from './practice.js';
import { createQi } from './qi.js';
import { migrate, repairDatabase } from './schema.js';
import { createWorld } from './world.js';
import { createStatRewards } from './stat-rewards.js';

/**
 * Nối các phần tu luyện của store. `base` là các hàm chung từ createStore.
 *
 * Mọi phần nhận chung một `tools`: hàm chung cộng với những gì các phần trước đã góp. Phần nào cần một phần
 * được tạo sau nó thì gọi qua `tools.gear`, `tools.talents`... lúc chạy, không lấy ra ngay khi khởi tạo.
 */
export function createCultivation(base) {
  const existing = migrate(base);
  const tools = { ...base };
  /** @type {any} Các hàm được góp dần nên TypeScript của bản Cloudflare không tự suy ra được. */
  const methods = {};
  /** Thêm một phần: hàm dùng chung vào `tools`, `methods` ra ngoài store. */
  function add({ methods: more = {}, ...shared }) {
    Object.assign(tools, shared);
    for (const name of Object.keys(more)) if (Object.hasOwn(methods, name)) throw new Error(`Trùng hàm của store: ${name}`);
    Object.assign(methods, more);
  }
  /** Như `add`, nhưng cả phần nằm ở `tools[name]`. */
  function mount(name, part) {
    tools[name] = part;
    add({ methods: part.methods });
  }

  add(createDice(tools));
  add(createPerson(tools));
  add(createBag(tools));
  add(createWorld(tools));
  add(createStatRewards(tools));
  add(createQi(tools));
  add(createItems(tools));
  add(createDuel(tools));

  mount('furnace', createFurnace(tools));
  mount('talents', createTalents({ ...tools, stow: (...item) => tools.gear.stow(...item) }));
  mount('gear', createGear(tools));
  // Đề nghị của bản trước không có phẩm cấp nên không dùng được nữa.
  if (!existing.has('root_grade')) base.sql("DELETE FROM offers WHERE kind = 'root'").run();
  const { talents, gear, furnace } = tools;
  add({ tryFortune: talents.tryFortune });

  const heaven = createHeaven({ ...tools, bless: (guildId) => tools.npcs.bless(guildId) });
  add({ methods: heaven.methods, omenOf: heaven.omenOf });
  mount('npcs', createNpcs({ ...tools, dueGuilds: heaven.dueGuilds, stow: gear.stow, tryFortune: talents.tryFortune, feuds: () => tools.feuds }));
  mount('feuds', createFeuds({ ...tools, stow: gear.stow, dueGuilds: heaven.dueGuilds, npcs: () => tools.npcs }));
  const { enroll, ...events } = createEvents({
    ...tools, offerLegacy: talents.offerLegacy, offerBody: talents.offerBody,
  });
  add({ methods: events, enroll });
  mount('alchemy', createAlchemy(tools));
  mount('forge', createForge(tools));
  const { alchemy, forge } = tools;
  mount('market', createMarket({
    ...tools, learn: alchemy.learn, rollFormula: alchemy.rollFormula, learnBlueprint: forge.learn, rollBlueprint: forge.rollBlueprint,
  }));
  add(createJourney({ ...tools, readFormula: alchemy.readFormula, readBlueprint: forge.readBlueprint, sealed: furnace.sealed }));
  add({ methods: createChronicle(tools) });

  add(createPractice(tools));
  add(createBreakthrough(tools));

  // Chạy sửa chữa dữ liệu/migration an toàn theo phiên bản khi khởi động (không làm mất dữ liệu cũ).
  repairDatabase(base);
  methods.repairDatabase = (force = true) => repairDatabase(base, { force });
  add(createAscend(tools));

  const { read, resetDay, grant, gainRate } = tools;
  return {
    methods,
    /** Dùng trong transaction khác của store, ví dụ khi điểm danh. */
    grantCheckIn(guildId, userId, now) {
      const row = read(guildId, userId);
      resetDay(row, now);
      return grant(row, Math.round(config.attendance.qi * gainRate(row, now)));
    },
  };
}
