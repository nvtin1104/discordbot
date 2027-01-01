import { config } from '../config.js';
import { attributeBonus } from '../rules/attributes.js';
import {
  ALL_SLOTS,
  LURES,
  SLOTS,
  STARTER,
  capacityOf,
  gearCost,
  gearName,
  isSpecialItem,
  itemSpaceOf,
  lureCapacity,
  maxDurability,
  realmNeed,
  repairCost,
  sellPrice,
  shopPiece,
  sizeOf,
  slotCost,
  slotLevel,
} from '../rules/gear.js';
import { priceFor } from '../rules/renown.js';
import { ITEMS, isCore, isItem } from '../rules/items.js';
import { FLYING_SWORDS, flyingSwordRankOf, hiddenPool, isFlyingSword } from '../rules/flying-swords.js';
import { flyingSwordEffect } from '../rules/gear.js';
import { WEAPONS, classOf, spiritPool } from '../rules/weapons.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS gear (
    id INTEGER PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    slot TEXT NOT NULL,
    grade INTEGER NOT NULL,
    level INTEGER NOT NULL DEFAULT 0,
    durability INTEGER NOT NULL,
    worn INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS gear_owner ON gear (guild_id, user_id);
`;
// Thêm sau khi bảng đã chạy thật. model: khóa vũ khí. spirit: xem spiritOf trong weapons.js. skill: kỹ năng khí linh.
const ADDED_COLUMNS = { model: 'TEXT', spirit: 'INTEGER NOT NULL DEFAULT 0', skill: 'TEXT' };
/** Độ bền tối đa đã tăng bấy nhiêu lần khi có vũ khí, đồ có từ trước được nhân theo một lần. */
export const OLD_DURABILITY_RATE = 2;

/** Trang bị và sức chứa của túi. Nhận các hàm chung từ cultivation/index.js. */
export function createGear({ db, sql, transaction, ensure, addPoints, takePoints, random, read, update, addItem, countItem, takeItem }) {
  db.exec(SCHEMA);
  const existing = new Set(sql("SELECT name FROM pragma_table_info('gear')").all().map(({ name }) => name));
  transaction(() => {
    for (const [name, type] of Object.entries(ADDED_COLUMNS)) {
      if (!existing.has(name)) db.exec(`ALTER TABLE gear ADD COLUMN ${name} ${type}`);
    }
    if (!existing.has('model')) sql('UPDATE gear SET durability = durability * ?').run(OLD_DURABILITY_RATE);
  });
  const owner = (row) => [row.guild_id, row.user_id];
  const all = (row) =>
    sql('SELECT * FROM gear WHERE guild_id = ? AND user_id = ? ORDER BY grade DESC, level DESC, id').all(...owner(row));
  const insert = (row, { slot, grade, level = 0, model = null, spirit = 0, skill = null }, worn = 0) =>
    sql('INSERT INTO gear (guild_id, user_id, slot, grade, level, durability, worn, model, spirit, skill) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      ...owner(row), slot, grade, level, maxDurability({ grade, model }), worn, model, spirit, skill,
    );
  const find = (row, id) => all(row).find((item) => item.id === Number(id));
  const setWorn = (id, worn) => sql('UPDATE gear SET worn = ? WHERE id = ?').run(worn, id);

  /** Gắn đồ đang mặc vào `row`. Người chưa từng có đồ được phát bộ cơ bản. */
  function attach(row) {
    if (!row.outfitted) {
      for (const slot of STARTER) insert(row, { slot, grade: 0 }, 1);
      update(row, { outfitted: 1 });
    }
    row.gear = sql('SELECT * FROM gear WHERE guild_id = ? AND user_id = ? AND worn = 1 ORDER BY grade DESC, level DESC, id').all(...owner(row));
    return row;
  }

  /** Kích thước đồ trong túi. Đồ đang mặc và đan đã lắp vào ô không tính. Vật phẩm không đặc biệt cùng loại chỉ chiếm 1 slot. */
  function usedSpace(row) {
    const items = sql('SELECT item, count FROM inventory WHERE guild_id = ? AND user_id = ? AND count > 0').all(...owner(row));
    const loose = all(row).filter(({ worn }) => !worn);
    return (
      items.reduce((sum, { item, count }) => sum + (isItem(item) ? itemSpaceOf(item, count) : 0), 0) +
      loose.reduce((sum, { slot }) => sum + SLOTS[slot].size, 0)
    );
  }
  const freeSpace = (row) => capacityOf(row) - usedSpace(row);

  /** Tự động dọn túi (bán đồ thường không đặc biệt dư thừa có giá thu mua) khi túi đầy. */
  function autoClearBag(row) {
    const items = sql('SELECT item, count FROM inventory WHERE guild_id = ? AND user_id = ? AND count > 0').all(...owner(row));
    const sold = [];
    let totalPoints = 0;
    for (const { item, count } of items) {
      if (!isItem(item) || isSpecialItem(item) || isCore(item)) continue;
      const def = ITEMS[item];
      if (!def.sell || def.base === 'hoi_luc' || def.use?.qi || def.use?.buff) continue;
      if (def.size === 0) continue;
      takeItem(...owner(row), item, count);
      const earned = count * def.sell;
      addPoints(...owner(row), earned, `Tự dọn túi bán ${def.name}`);
      sold.push({ item, count, points: earned });
      totalPoints += earned;
    }
    return { sold, totalPoints };
  }

  /** Cất tối đa `count` vật phẩm vào túi, trả về số đã cất. Vật phẩm không đặc biệt cùng loại đã có trong túi không tốn thêm slot. */
  function stow(row, item, count = 1) {
    const size = sizeOf(item);
    if (!size) {
      addItem(...owner(row), item, count);
      return count;
    }
    if (!isSpecialItem(item)) {
      if (countItem(...owner(row), item) > 0) {
        addItem(...owner(row), item, count);
        return count;
      }
      if (freeSpace(row) < size) return 0;
      addItem(...owner(row), item, count);
      return count;
    }
    const fits = Math.min(count, Math.max(0, Math.floor(freeSpace(row) / size)));
    if (fits) addItem(...owner(row), item, fits);
    return fits;
  }

  /** Một vũ khí hoặc phi kiếm mới, có thể sinh linh tính / chỉ số ẩn tùy hạng và phẩm chất. `more` cộng vào tỉ lệ sinh linh tính. */
  function mint(model, grade, more = 0) {
    if (isFlyingSword(model)) {
      const sword = FLYING_SWORDS[model];
      const rank = flyingSwordRankOf(model);
      const awake = sword.unique || random() < rank.spirit[grade] + more;
      const hasHidden = sword.unique || random() < rank.hiddenChance[grade] + more;
      const pool = hiddenPool(model);
      return {
        slot: 'phi_kiem',
        grade,
        model,
        spirit: Number(awake),
        skill: hasHidden ? pool[Math.floor(random() * pool.length)] : null,
      };
    }
    const awake = WEAPONS[model].unique || random() < classOf(model).spirit[grade] + more;
    const pool = spiritPool(model);
    return { slot: 'vu_khi', grade, model, spirit: Number(awake), skill: awake ? pool[Math.floor(random() * pool.length)] : null };
  }

  /** Nhận một món trang bị: { slot, grade, model?, level, left }, `left` là túi đầy nên bỏ lại. `force` thì luôn vào túi. */
  function gain(row, piece, force = false) {
    const left = !force && freeSpace(row) < SLOTS[piece.slot].size;
    if (!left) insert(row, piece);
    return { ...piece, level: piece.level ?? 0, left };
  }

  /** Bỏ hẳn một món không mặc. Trả về món đó, hoặc null nếu không có. */
  function discard(row, id) {
    const item = find(row, id);
    if (!item || item.worn) return null;
    sql('DELETE FROM gear WHERE id = ?').run(item.id);
    return item;
  }

  /** Khí linh của vũ khí và phi kiếm đang dùng lớn lên sau một trận. */
  function nurture(row, win) {
    const gainExp = win ? config.weapon.spiritWin : config.weapon.spiritLoss;
    for (const item of row.gear.filter(({ slot, spirit, durability }) => (slot === 'vu_khi' || slot === 'phi_kiem') && spirit && durability > 0)) {
      item.spirit += gainExp;
      sql('UPDATE gear SET spirit = ? WHERE id = ?').run(item.spirit, item.id);
    }
  }

  /** Bào mòn đồ đang mặc trong các ô `slots`, trả về tên những món vừa hỏng. */
  function wear(row, slots, amount) {
    const broken = [];
    const reduce = Math.min(0.85, attributeBonus(row, 'wearReduction') + flyingSwordEffect(row, 'wearReduction'));
    const loss = amount > 0 ? Math.max(1, Math.round(amount * (1 - reduce))) : 0;
    for (const item of row.gear.filter(({ slot, durability }) => slots.includes(slot) && durability > 0)) {
      item.durability = Math.max(0, item.durability - loss);
      sql('UPDATE gear SET durability = ? WHERE id = ?').run(item.durability, item.id);
      if (!item.durability) broken.push(gearName(item));
    }
    return broken;
  }

  /** Trả đan dụ yêu đang lắp về túi. False nếu túi không đủ chỗ. */
  function returnLures(row) {
    if (!row.lure_count) return true;
    const item = LURES[row.lure];
    if (freeSpace(row) < sizeOf(item) * row.lure_count) return false;
    addItem(...owner(row), item, row.lure_count);
    update(row, { lure: 0, lure_count: 0 });
    return true;
  }

  /** Đổi đồ đang mặc bằng `change`, hoàn tác bằng `undo` nếu làm túi quá tải hơn trước. */
  function swap(row, change, undo) {
    const before = freeSpace(row);
    change();
    attach(row);
    const after = freeSpace(row);
    if (after >= 0 || after >= before) return { status: 'ok' };
    undo();
    attach(row);
    return { status: 'full' };
  }

  /** Trừ linh thạch và Huyền Thiết. Trả về null nếu đủ, hoặc trạng thái lỗi. */
  function pay(row, { points, ore }, reason) {
    if (countItem(...owner(row), 'huyen_thiet') < ore) return 'ore';
    if (!takePoints(...owner(row), points, reason)) return 'poor';
    takeItem(...owner(row), 'huyen_thiet', ore);
    return null;
  }

  /** Chạy trong transaction với người chơi đã đọc. */
  const withRow = (work) => (guildId, userId, ...rest) =>
    transaction(() => {
      ensure(guildId, userId);
      return work(read(guildId, userId), ...rest);
    });

  return {
    attach, stow, gain, wear, mint, nurture, discard, autoClearBag: (row) => autoClearBag(row),
    freeSpace,
    methods: {
      /** Tự động dọn túi (bán đồ thường không đặc biệt) trả về { sold, totalPoints }. */
      clearBag: withRow((row) => autoClearBag(row)),
      /** { row, worn, loose, used, capacity, ore, lures: [{ item, count }] }. */
      gear: withRow((row) => ({
        row,
        worn: row.gear,
        loose: all(row).filter(({ worn }) => !worn),
        used: usedSpace(row),
        capacity: capacityOf(row),
        ore: countItem(...owner(row), 'huyen_thiet'),
        lures: LURES.filter(Boolean)
          .map((item) => ({ item, count: countItem(...owner(row), item) }))
          .filter(({ count }) => count),
      })),

      /** Mặc một món, món cũ cùng ô về túi: { status: 'none' | 'realm' (chưa đủ cảnh giới) | 'full' | 'ok', item }. */
      wearGear: withRow((row, id) => {
        const item = find(row, id);
        if (!item || item.worn) return { status: 'none' };
        if (realmNeed(item) > row.realm) return { status: 'realm', item };
        const old = row.gear.find(({ slot }) => slot === item.slot);
        const set = (fresh) => {
          setWorn(item.id, Number(fresh));
          if (old) setWorn(old.id, Number(!fresh));
        };
        return { ...swap(row, () => set(true), () => set(false)), item };
      }),

      /** Tháo đồ ở một ô, kể cả ô đan: { status: 'none' | 'full' | 'ok' }. */
      takeOff: withRow((row, slot) => {
        if (slot === 'dan') {
          if (!row.lure_count) return { status: 'none' };
          return { status: returnLures(row) ? 'ok' : 'full' };
        }
        const item = row.gear.find((worn) => worn.slot === slot);
        if (!item) return { status: 'none' };
        return { ...swap(row, () => setWorn(item.id, 0), () => setWorn(item.id, 1)), item };
      }),

      /** Lắp đan dụ yêu từ túi cho đầy ô: { status: 'none' | 'full' (ô đã đầy hoặc túi không đủ chỗ để đổi) | 'ok', count }. */
      loadLure: withRow((row, item) => {
        const lure = LURES.indexOf(item);
        const have = lure > 0 ? countItem(...owner(row), item) : 0;
        if (!have) return { status: 'none' };
        const same = row.lure === lure;
        const count = Math.min(have, lureCapacity(row) - (same ? row.lure_count : 0));
        if (count <= 0) return { status: 'full' };
        takeItem(...owner(row), item, count);
        if (!same && !returnLures(row)) {
          addItem(...owner(row), item, count);
          return { status: 'full' };
        }
        update(row, { lure, lure_count: (same ? row.lure_count : 0) + count });
        return { status: 'ok', count };
      }),

      /** Nâng cấp một món đang mặc: { status: 'none' | 'max' | 'ore' | 'poor' | 'ok', item }. */
      upgradeGear: withRow((row, slot) => {
        const item = row.gear.find((worn) => worn.slot === slot);
        if (!item) return { status: 'none' };
        if (item.level >= config.gear.maxLevel) return { status: 'max' };
        const problem = pay(row, gearCost(item), `Nâng cấp ${gearName(item)}`);
        if (problem) return { status: problem };
        sql('UPDATE gear SET level = level + 1 WHERE id = ?').run(item.id);
        return { status: 'ok', item: { ...item, level: item.level + 1 } };
      }),

      /** Nâng cấp một ô, giữ mãi kể cả khi mất đồ: { status: 'none' | 'max' | 'ore' | 'poor' | 'ok', level }. */
      upgradeSlot: withRow((row, slot) => {
        if (!Object.hasOwn(ALL_SLOTS, slot)) return { status: 'none' };
        const level = slotLevel(row, slot);
        if (level >= config.gear.maxLevel) return { status: 'max' };
        const problem = pay(row, slotCost(level), `Nâng cấp ô ${ALL_SLOTS[slot].name}`);
        if (problem) return { status: problem };
        update(row, { [`slot_${slot}`]: level + 1 });
        return { status: 'ok', level: level + 1 };
      }),

      /** Sửa hết đồ đang mặc: { status: 'none' | 'poor' | 'ok', cost }. */
      repairGear: withRow((row) => {
        const worn = row.gear.filter((item) => item.durability < maxDurability(item));
        const cost = worn.reduce((sum, item) => sum + repairCost(item), 0);
        if (!cost) return { status: 'none', cost };
        if (!takePoints(...owner(row), cost, 'Sửa trang bị')) return { status: 'poor', cost };
        for (const item of worn) sql('UPDATE gear SET durability = ? WHERE id = ?').run(maxDurability(item), item.id);
        return { status: 'ok', cost };
      }),

      /** Bán một món không mặc: { status: 'none' | 'ok', item, points }. */
      sellGear: withRow((row, id) => {
        const item = discard(row, id);
        if (!item) return { status: 'none' };
        const points = sellPrice(item);
        addPoints(...owner(row), points, `Bán ${gearName(item)}`);
        return { status: 'ok', item, points };
      }),

      /** Mua một món phàm phẩm: { status: 'none' | 'full' | 'poor' | 'ok' }. */
      buyGear: withRow((row, slot) => {
        if (!Object.hasOwn(SLOTS, slot)) return { status: 'none' };
        if (freeSpace(row) < SLOTS[slot].size) return { status: 'full' };
        if (!takePoints(...owner(row), priceFor(row, config.gear.price), `Mua ${gearName(shopPiece(slot))}`)) return { status: 'poor' };
        gain(row, shopPiece(slot));
        return { status: 'ok' };
      }),
    },
  };
}
