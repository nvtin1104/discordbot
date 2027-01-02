import { config } from '../config.js';
import { number } from '../format.js';
import { attendanceDays } from '../rules/attendance.js';
import { ATTRIBUTE_THRESHOLDS, ATTRIBUTE_TRACKS, attributeEffectText, attributeInfo } from '../rules/attributes.js';
import { fighter, powerOf } from '../rules/combat.js';
import { FLYING_SWORDS, flyingSwordRankOf, hiddenStatOf, isFlyingSword } from '../rules/flying-swords.js';
import {
  ALL_SLOTS,
  GEAR_GRADES,
  LURES,
  SLOTS,
  capacityOf,
  gearCost,
  gearName,
  gradeName,
  isSpecialItem,
  itemSpaceOf,
  lureCapacity,
  maxDurability,
  pieceBonus,
  pieceCapacity,
  realmNeed,
  repairCost,
  sellPrice,
  slotCost,
  slotLevel,
} from '../rules/gear.js';
import { ITEMS, battlePill, formation, isCore, isItem, itemLabel, pillFor, pillRange } from '../rules/items.js';
import { willOf } from '../rules/journey.js';
import { BOND, RACES, bondLevel, bondText, npcPower, npcRealm, raceOf } from '../rules/npc.js';
import { GENDERS, natureOf, natureText } from '../rules/personality.js';
import { PHYSIQUES, physiqueLabel, physiqueText, resonanceText } from '../rules/physiques.js';
import { powerLabel, powerText } from '../rules/powers.js';
import {
  OPEN_STATS,
  REALMS,
  ROOTS,
  ROOT_GRADES,
  STAGES,
  STATS,
  TIERS,
  activeBuffs,
  foundationsOf,
  progressOf,
  realmName,
  rootLabel,
  rootSpeed,
  speed,
} from '../rules/realms.js';
import { mindOf, mindText, renownOf, renownText } from '../rules/renown.js';
import { SKILLS, skillLabel } from '../rules/skills.js';
import { ELEMENTS, GRADES, TECHNIQUES, elementsOf, expOf, fitOf, levelOf } from '../rules/techniques.js';
import { WEAPONS, WEAPON_TYPES, classOf, spiritOf } from '../rules/weapons.js';
import { WORLD_LEVELS, WORLD_LOCATIONS as locations, WORLD_VEINS, worldInfo, worldRate } from '../rules/world.js';

export const VEIN_COORDS = Object.fromEntries(locations.map((place) => [place.item, place]));

const pixel = (path) => `/assets/pixel/${path}.png`;
const sprites = (group, names) => Object.fromEntries(names.map((key) => [key, pixel(`${group}/${key}`)]));
const slots = Object.keys(SLOTS);
const places = locations.map(({ id }) => id);
export const ASSET_MANIFEST = {
  art: { worldMap: pixel('map'), sanctumBg: pixel('bg'), paper: pixel('paper') },
  elements: sprites('elements', ['kim','moc','thuy','hoa','tho','vo']),
  gear: sprites('gear', slots),
  veins: sprites('veins', WORLD_VEINS.map(({level}) => level)),
  realms: sprites('realms', ['pham','linh','tien','dao']),
  races: sprites('races', ['nhan','yeu','linh','ma','co']),
  scenes: sprites('scenes', places),
  thumbs: sprites('thumbs', places),
  ui: sprites('ui', [
    'profile',
    'loadout',
    'world',
    'secret',
    'social',
    'jade',
    'gate',
    'furnace',
    'crane',
    'book',
    'lotus',
    'will',
    'qi',
    'sound-on',
    'sound-off',
    'lock',
    'repair',
    'upgrade',
    'sell',
    'trash',
    'preview',
  ]),
  items: sprites('items', [
    'pill-qi',
    'pill-buff',
    'pill-heal',
    'pill-battle',
    'pill-break',
    'pill-special',
    'core',
    'herb',
    'ore',
    'huyen-thiet',
    'talisman',
    'formation',
    'treasure',
    'scroll',
  ]),
  variant: sprites('variant', ['kiem','giay']),
  layers: sprites('layers', ['base', ...slots]),
  alt: sprites('alt', slots),
  brush: { ring: pixel('ring'), stroke: pixel('stroke'), seal: pixel('seal') },
  chrome: sprites('chrome', [
    'frame',
    'medallion',
    'plaque',
    'bar',
    'panel-wood',
    'panel-parchment',
    'slot-bg',
    'slot-selected',
    'btn-normal',
    'btn-hover',
    'btn-active',
    'btn-disabled',
    'hotbar',
    'tooltip',
  ]),
};

function worldMilestones(current) {
  const levels = new Set([...WORLD_LEVELS.map((_, i) => i + 1), ...WORLD_VEINS.map(v => v.level), current, current + 1]);
  if (current > 1) levels.add(current - 1);
  return [...levels].sort((a, b) => a - b).map((level) => {
    const {name, qi, speed, points, items} = worldInfo(level);
    return {level, name, qi, speed, points, items: Object.entries(items).map(([key, count]) => ({name: itemLabel(key), count})),
      reached: level <= current, current: level === current};
  });
}

function worldVeins(level, status, stock) {
  return WORLD_VEINS.map((vein) => {
    const {region, x, y} = VEIN_COORDS[vein.item];
    const unlocked = vein.level <= level;
    return {...vein, region, x, y, unlocked, icon: ASSET_MANIFEST.veins[vein.level],
      itemLabel: itemLabel(vein.item), stock: stock[vein.item] ?? 0,
      pillLabel: itemLabel(vein.pill), toolLabel: itemLabel(vein.tool),
      harvested: status.harvest?.item === vein.item,
      canHarvest: unlocked && status.active && !status.harvest};
  });
}

const REALM_TIER_ASSET = (realm) => {
  if (realm >= 12) return ASSET_MANIFEST.realms.dao;
  if (realm >= 9) return ASSET_MANIFEST.realms.tien;
  if (realm >= 5) return ASSET_MANIFEST.realms.linh;
  return ASSET_MANIFEST.realms.pham;
};

function formatGearPiece(person, piece) {
  const maxDur = maxDurability(piece);
  const bonuses = pieceBonus(person, piece);
  const flying = Boolean(piece.model && isFlyingSword(piece.model));
  const weapon = Boolean(piece.model && !flying && WEAPONS[piece.model]);
  const hidden = flying ? hiddenStatOf(piece) : null;
  const spirit = spiritOf(piece);
  const needRealm = realmNeed(piece);
  const level = piece.level ?? 0;
  return {
    id: piece.id ?? null,
    slot: piece.slot,
    slotName: SLOTS[piece.slot]?.name ?? piece.slot,
    slotEmoji: SLOTS[piece.slot]?.emoji ?? '✨',
    icon: ASSET_MANIFEST.gear[piece.slot] ?? ASSET_MANIFEST.gear.vu_khi,
    name: gearName(piece),
    grade: piece.grade,
    gradeName: gradeName(piece),
    level,
    durability: piece.durability,
    maxDurability: maxDur,
    broken: piece.durability <= 0,
    model: piece.model ?? null,
    flying,
    unique: Boolean(
      (flying && FLYING_SWORDS[piece.model]?.unique) ||
      (weapon && WEAPONS[piece.model]?.unique),
    ),
    rankName: flying
      ? flyingSwordRankOf(piece.model).name
      : weapon
        ? classOf(piece.model).name
        : GEAR_GRADES[piece.grade]?.name ?? '',
    weaponType: weapon ? WEAPON_TYPES[WEAPONS[piece.model].type]?.name ?? null : null,
    spiritLevel: spirit,
    hiddenStat: hidden
      ? { key: hidden.key, name: hidden.name, note: hidden.note ?? '' }
      : null,
    bonuses,
    capacityBonus: pieceCapacity(person, piece),
    size: SLOTS[piece.slot]?.size ?? 1,
    realmNeed: needRealm,
    realmNeedName: REALMS[needRealm]?.name ?? 'Luyện Khí',
    sellPrice: sellPrice(piece),
    repairCost: repairCost(piece),
    upgradeCost: level < config.gear.maxLevel ? gearCost(piece) : null,
    isAlt: Boolean(piece.grade >= 3 || /ma_|huyet|xich_/.test(piece.model ?? '')),
  };
}

function itemCategory(key) {
  const def = ITEMS[key];
  if (!def) return 'other';
  if (def.purity) return 'ore';
  if (isCore(key)) return 'core';
  if (LURES.includes(key) || def.use?.formation || key === 'ho_than') return 'talisman';
  if (def.use || def.grade) return 'pill';
  if (def.size === 0) return 'material';
  return 'other';
}

function useBlockReason(person, key, now) {
  const def = ITEMS[key];
  if (!def?.use) return 'Tự dùng khi đột phá hoặc trong trận.';
  if (isCore(key) && !TECHNIQUES[person.technique]?.special) {
    return 'Cần tu công pháp đặc biệt để hấp thu Yêu Đan.';
  }
  const { use } = pillFor(key, person.realm);
  const { today } = attendanceDays(now);
  const sameDay = person.pill_day === today;
  const pillsToday = sameDay ? (person.pills_today ?? 0) : 0;
  const willPills = sameDay ? (person.will_pills ?? 0) : 0;
  if (use.qi && pillsToday >= config.pillsPerDay) {
    return `Hôm nay đã dùng đủ ${config.pillsPerDay} viên đan tăng linh khí.`;
  }
  if (use.will && willPills >= config.journey.pillsPerDay) {
    return `Hôm nay đã dùng đủ ${config.journey.pillsPerDay} viên Hồi Lực Đan.`;
  }
  if (use.will && !willOf(person, now).used) {
    return 'Tinh lực đang đầy, chưa cần dùng.';
  }
  if (use.flag && person[use.flag]) {
    return 'Đang có hiệu lực cho lần đột phá tới.';
  }
  if (use.cleanse && !(person.debuff_speed > now || person.debuff_combat > now)) {
    return 'Không có trạng thái xấu để giải.';
  }
  if (use.insight && person.realm < use.realm) {
    return `Cần cảnh giới ${REALMS[use.realm]?.name ?? ''}.`;
  }
  if (use.insight && (person[key] ?? 0) >= use.limit) {
    return `Đã dùng đủ giới hạn ${use.limit} viên cả đời.`;
  }
  if (use.formation && formation(person, now)) {
    return 'Đang có trận pháp vận hành.';
  }
  if (use.battle) {
    const active = battlePill(person, now);
    const grade = def.grade ?? 1;
    const base = def.base ?? key;
    if (active && ITEMS[active.item].base !== base) {
      return 'Đang dùng một loại đan chiến đấu khác.';
    }
    if (active && grade < (person.war_rank ?? 1)) {
      return 'Đang dùng đan chiến đấu phẩm cao hơn.';
    }
  }
  if (use.buff) {
    const grade = def.grade ?? 1;
    const col = `buff_${use.buff}`;
    const until = person[col] ?? 0;
    const rank = Math.max(person[`${col}_rank`] ?? 1, 1);
    if (until > now && (grade < rank || (grade === rank && until + use.ms > now + config.maxBuffMs))) {
      return 'Đan tăng tốc đang có tác dụng tối đa hoặc phẩm cao hơn.';
    }
  }
  if (use.root && elementsOf(person.elements).length >= ROOTS.length) {
    return 'Ngũ linh căn đã đủ 5 hệ nên không đổi được.';
  }
  return null;
}

function upgradeBlockReason(cost, points, ore, isMax) {
  if (isMax) return `Đã đạt cấp tối đa (${config.gear.maxLevel}).`;
  if (!cost) return 'Không thể nâng cấp.';
  if (ore < cost.ore) return `Thiếu ${cost.ore - ore} ${ITEMS.huyen_thiet.name}.`;
  if (points < cost.points) return `Thiếu ${number(cost.points - points)} linh thạch.`;
  return null;
}

function buildAttributes(person) {
  const maxLevel = ATTRIBUTE_THRESHOLDS.length;
  return Object.entries(STATS).map(([key, meta]) => {
    const info = attributeInfo(person, key);
    const track = ATTRIBUTE_TRACKS[key];
    const passiveEffectKeys = new Set(info.passives.flatMap((p) => p.effects));
    const buffs = Object.entries(info.effects)
      .filter(([effect, value]) => value && !passiveEffectKeys.has(effect))
      .map(([effect, value]) => attributeEffectText(effect, value));
    const passives = info.passives.map((p) => ({
      name: p.name,
      need: p.need,
      unlocked: p.unlocked,
      text: p.effects
        .map((effect) => attributeEffectText(effect, p.unlocked ? info.effects[effect] : track.effects[effect][p.level - 1]))
        .join(', '),
    }));
    const progress = info.next === null ? 1 : Math.max(0, Math.min(1, (info.points - info.start) / (info.next - info.start)));
    return {
      key,
      name: meta.name,
      emoji: meta.emoji,
      note: meta.note,
      points: info.points,
      level: info.level,
      maxLevel,
      rankName: info.name,
      start: info.start,
      next: info.next,
      nextRankName: info.next === null ? null : track.names[info.level],
      progress,
      canRaise: OPEN_STATS.includes(key) && person.potential > 0,
      buffs,
      passives,
    };
  });
}

function buildFurnace(job, now) {
  if (!job) return null;
  const total = Math.max(1, job.ends_at - job.started_at);
  const done = Math.max(0, Math.min(total, now - job.started_at));
  return {
    kind: job.kind,
    kindLabel: job.kind === 'dan' ? 'Luyện Đan' : 'Luyện Khí',
    recipe: job.recipe,
    recipeName: itemLabel(job.recipe),
    count: job.count,
    startedAt: job.started_at,
    endsAt: job.ends_at,
    remainingMs: Math.max(0, job.ends_at - now),
    progress: done / total,
    ready: job.ends_at <= now,
  };
}

const IDEMPOTENCY_TTL_MS = 15_000;

/**
 * Xây dựng dữ liệu JSON cho Discord Activity (dùng chung cho Cloudflare Workers và Node.js).
 */
export function createActivity({ store }) {
  const seenRequests = new Map();

  function pruneSeen(now) {
    if (seenRequests.size < 32) return;
    for (const [key, at] of seenRequests) {
      if (now - at > IDEMPOTENCY_TTL_MS) seenRequests.delete(key);
    }
  }

  function snapshot(guildId, userId, now = Date.now(), meta = {}) {
    const person = store.getCultivator(guildId, userId);
    const member = store.getMember(guildId, userId);
    const progress = progressOf(person);
    const combat = fighter(person, now);
    const will = willOf(person, now);
    const world = store.getWorld(guildId);
    const worldMeta = worldInfo(world.level);
    const nextWorld = worldInfo(world.level + 1);
    const worldYear = store.worldYear(guildId, now);
    const boost = store.getBoost(guildId, now);
    const omen = store.getOmen(guildId, now);
    const harvestStatus = store.worldHarvestStatus(guildId, userId, now);

    const { yesterday } = attendanceDays(now);
    const streak = member.last_day >= yesterday ? member.streak : 0;

    const baseSpeed = speed(person, now);
    const totalSpeed = baseSpeed * (boost?.rate ?? 1) * (omen?.qi ?? 1) * worldRate(world.level);

    const elementKeys = elementsOf(person.elements);
    const tech = TECHNIQUES[person.technique];
    const techLevel = levelOf(person.technique_exp);
    const techNextExp = techLevel < config.technique.maxLevel ? expOf(techLevel + 1) : expOf(config.technique.maxLevel);
    const techStartExp = expOf(techLevel);
    const techProgress =
      techLevel >= config.technique.maxLevel
        ? 1
        : Math.max(0, Math.min(1, (person.technique_exp - techStartExp) / Math.max(1, techNextExp - techStartExp)));

    const bagRows = store.bag(guildId, userId);
    const bagStock = Object.fromEntries(bagRows.map(({ item, count }) => [item, count]));
    const gearInfo = store.gear
      ? store.gear(guildId, userId)
      : {
          worn: person.gear,
          loose: [],
          used: bagRows.reduce((sum, { item, count }) => sum + itemSpaceOf(item, count), 0),
          capacity: capacityOf(person),
          ore: bagStock.huyen_thiet ?? 0,
        };
    const bagUsed = gearInfo.used;
    const bagCapacity = gearInfo.capacity;
    const freeSpace = bagCapacity - bagUsed;
    const oreCount = gearInfo.ore ?? 0;
    const repairAllCost = person.gear.reduce((sum, piece) => sum + repairCost(piece), 0);
    const canRepairAll = repairAllCost > 0 && member.points >= repairAllCost;
    const repairBlockReason =
      repairAllCost <= 0
        ? 'Trang bị đang mặc còn nguyên vẹn.'
        : member.points < repairAllCost
          ? `Thiếu ${number(repairAllCost - member.points)} linh thạch.`
          : null;

    const bagItems = bagRows
      .filter(({ item, count }) => count > 0 && ITEMS[item])
      .map(({ item, count }) => {
        const def = ITEMS[item];
        const absorbed = pillFor(item, person.realm);
        const usable = Boolean(def.use);
        const useReason = useBlockReason(person, item, now);
        const sellUnit = def.sell ?? 0;
        const canSell = sellUnit > 0;
        const lureIndex = LURES.indexOf(item);
        const isLure = lureIndex > 0;
        const lureCap = lureCapacity(person);
        const lureSame = person.lure === lureIndex;
        const canLoadLure = isLure && (!lureSame || person.lure_count < lureCap);
        const loadLureBlockReason = !isLure
          ? null
          : !canLoadLure
            ? 'Ô đan dụ yêu đã đầy.'
            : null;
        return {
          key: item,
          name: def.name,
          emoji: def.emoji ?? '📦',
          count,
          note: absorbed.note ?? def.note ?? '',
          grade: def.grade ?? null,
          purity: def.purity ?? null,
          space: itemSpaceOf(item, count),
          category: itemCategory(item),
          isSpecial: isSpecialItem(item),
          usable,
          canUse: usable && !useReason,
          useBlockReason: useReason,
          sellPrice: sellUnit,
          canSell,
          sellBlockReason: canSell ? null : 'Vật phẩm này không thể bán.',
          canDiscard: true,
          isLure,
          canLoadLure,
          loadLureBlockReason,
        };
      })
      .sort((a, b) => (b.grade ?? 0) - (a.grade ?? 0) || b.count - a.count);

    const buffs = [...activeBuffs(person, now), battlePill(person, now), formation(person, now)]
      .filter(Boolean)
      .map(({ item, until }) => ({
        item,
        label: itemLabel(item),
        until,
        remainingMs: Math.max(0, until - now),
      }));

    const debuffs = [
      ...(person.debuff_speed > now
        ? [{ key: 'tau_hoa', name: 'Tẩu hỏa nhập ma', detail: `-${Math.round((1 - config.woe.speed) * 100)}% tốc độ tu luyện`, until: person.debuff_speed }]
        : []),
      ...(person.debuff_combat > now
        ? [{ key: 'tam_ma', name: 'Tâm ma quấy nhiễu', detail: `-${Math.round((1 - config.woe.combat) * 100)}% công & thủ`, until: person.debuff_combat }]
        : []),
    ];

    const gearBySlot = Object.fromEntries(person.gear.map((piece) => [piece.slot, formatGearPiece(person, piece)]));
    const equipmentSlots = Object.entries(SLOTS).map(([slot, def]) => {
      const sLevel = person[`slot_${slot}`] ?? 0;
      const equipped = gearBySlot[slot] ?? null;
      const sCost = sLevel < config.gear.maxLevel ? slotCost(sLevel) : null;
      const sReason = upgradeBlockReason(sCost, member.points, oreCount, sLevel >= config.gear.maxLevel);
      const gReason = equipped
        ? upgradeBlockReason(equipped.upgradeCost, member.points, oreCount, equipped.level >= config.gear.maxLevel)
        : 'Chưa mặc trang bị ở ô này.';
      const takeOffFreeAfter = equipped ? freeSpace - def.size - equipped.capacityBonus : freeSpace;
      const takeOffReason = !equipped
        ? 'Ô trang bị đang trống.'
        : takeOffFreeAfter < 0 && takeOffFreeAfter < freeSpace
          ? 'Túi không đủ chỗ để tháo món này.'
          : null;
      return {
        slot,
        name: def.name,
        emoji: def.emoji,
        icon: ASSET_MANIFEST.gear[slot] ?? ASSET_MANIFEST.gear.vu_khi,
        slotLevel: sLevel,
        slotUpgradeCost: sCost,
        canUpgradeSlot: !sReason,
        upgradeSlotBlockReason: sReason,
        canUpgradeGear: Boolean(equipped) && !gReason,
        upgradeGearBlockReason: gReason,
        canTakeOff: Boolean(equipped) && !takeOffReason,
        takeOffBlockReason: takeOffReason,
        equipped,
      };
    });

    const looseGear = (gearInfo.loose ?? []).map((piece) => {
      const formatted = formatGearPiece(person, piece);
      const current = gearBySlot[piece.slot] ?? null;
      const need = formatted.realmNeed;
      const capDelta = formatted.capacityBonus - (current?.capacityBonus ?? 0);
      const sizeDelta = current ? 0 : -formatted.size;
      const afterFree = freeSpace + capDelta - sizeDelta;
      let wearBlockReason = null;
      if (need > person.realm) {
        wearBlockReason = `Cần cảnh giới ${REALMS[need]?.name ?? ''}.`;
      } else if (afterFree < 0 && afterFree < freeSpace) {
        wearBlockReason = 'Đổi món này sẽ làm túi vượt quá sức chứa.';
      }
      return {
        ...formatted,
        canWear: !wearBlockReason,
        wearBlockReason,
      };
    });

    const lureSlotLevel = slotLevel(person, 'dan') ?? 0;
    const lureUpgradeCost = lureSlotLevel < config.gear.maxLevel ? slotCost(lureSlotLevel) : null;
    const lureUpgradeReason = upgradeBlockReason(
      lureUpgradeCost,
      member.points,
      oreCount,
      lureSlotLevel >= config.gear.maxLevel,
    );
    const lureKey = person.lure_count > 0 ? LURES[person.lure] ?? null : null;
    const lureTakeOffReason =
      !person.lure_count
        ? 'Ô đan đang trống.'
        : freeSpace < person.lure_count
          ? 'Túi không đủ chỗ để tháo đan dụ yêu.'
          : null;
    const lureSlot = {
      slot: 'dan',
      name: ALL_SLOTS.dan.name,
      item: lureKey,
      label: lureKey ? itemLabel(lureKey) : null,
      count: person.lure_count ?? 0,
      capacity: lureCapacity(person),
      slotLevel: lureSlotLevel,
      slotUpgradeCost: lureUpgradeCost,
      canUpgradeSlot: !lureUpgradeReason,
      upgradeSlotBlockReason: lureUpgradeReason,
      canTakeOff: Boolean(person.lure_count) && !lureTakeOffReason,
      takeOffBlockReason: lureTakeOffReason,
    };

    const renown = renownOf(person);
    const mind = mindOf(person);
    const nature = natureOf(person);
    const physiqueDef = PHYSIQUES[person.physique];

    const veins = worldVeins(world.level, harvestStatus, bagStock);

    const resonanceReady = Boolean(
      harvestStatus.harvest &&
      !harvestStatus.harvest.bonus &&
      harvestStatus.participants >= harvestStatus.goal,
    );

    const npcs = (store.npcs?.(guildId) ?? []).map((npc) => {
      const info = store.npcInfo?.(guildId, userId, npc.id, now);
      const bond = info?.bond ?? { points: 0, affection: 0, grudge: 0, nhan_duyen: 0, partner: 0 };
      const race = raceOf(npc);
      const gender = GENDERS[npc.gioi_tinh] ?? GENDERS[1];
      return {
        id: npc.id,
        name: npc.name,
        gender: gender.name,
        genderEmoji: gender.emoji,
        race: npc.race ?? 'nhan',
        raceName: race.name,
        raceEmoji: race.emoji,
        raceIcon: ASSET_MANIFEST.races[npc.race ?? 'nhan'] ?? ASSET_MANIFEST.races.nhan,
        realm: npc.realm,
        realmName: npcRealm(npc),
        power: npcPower(npc),
        personality: natureText(npc),
        last: npc.last,
        bondLevel: bondLevel(bond.points),
        bondText: bondText(bond),
        affection: bond.affection ?? 0,
        grudge: bond.grudge ?? 0,
        karma: bond.nhan_duyen ?? 0,
        partner: Boolean(bond.partner),
      };
    });

    const resolveName = (id) => meta.names?.[id] ?? `Đạo hữu #${String(id).slice(-4)}`;
    const resolveAvatar = (id) => meta.avatars?.[id] ?? null;

    const topCultivators = (store.topCultivators?.(guildId) ?? []).map((row, index) => ({
      rank: index + 1,
      userId: row.user_id,
      name: resolveName(row.user_id),
      avatar: resolveAvatar(row.user_id),
      realm: row.realm,
      realmName: realmName(row.realm, progressOf(row)),
      isSelf: row.user_id === userId,
    }));

    const topPoints = (store.topPoints?.(guildId) ?? []).map((row, index) => ({
      rank: index + 1,
      userId: row.user_id,
      name: resolveName(row.user_id),
      avatar: resolveAvatar(row.user_id),
      points: row.points,
      isSelf: row.user_id === userId,
    }));

    const chronicleAll = (store.chronicle?.(guildId, null, 0)?.rows ?? []).map((row) => ({
      userId: row.user_id,
      userName: row.user_id ? resolveName(row.user_id) : 'Thiên Đạo',
      text: row.text,
      at: row.at,
    }));
    const chronicleMine = (store.chronicle?.(guildId, userId, 0)?.rows ?? []).map((row) => ({
      userId: row.user_id,
      userName: resolveName(userId),
      text: row.text,
      at: row.at,
    }));

    return {
      mode: meta.mode ?? 'live',
      now,
      guild: {
        id: guildId,
        name: meta.guildName ?? 'Cửu Châu Tiên Giới',
      },
      user: {
        id: userId,
        name: meta.userName ?? resolveName(userId),
        avatar: meta.userAvatar ?? resolveAvatar(userId),
      },
      cultivator: {
        realm: person.realm,
        realmTitle: REALMS[person.realm]?.name ?? 'Luyện Khí',
        realmWorld: REALMS[person.realm]?.world ?? 'Phàm Giới',
        realmFullName: realmName(person.realm, progress),
        realmIcon: REALM_TIER_ASSET(person.realm),
        tier: progress.tier,
        maxTier: TIERS,
        stage: progress.stage,
        stageName: STAGES[progress.stage] ?? 'Sơ kỳ',
        qi: person.qi,
        currentQi: progress.current,
        neededQi: progress.needed,
        extraQi: progress.extra,
        full: progress.full,
        qiProgress: progress.full ? 1 : Math.max(0, Math.min(1, progress.current / Math.max(1, progress.needed))),
        points: member.points,
        streak,
        will: { now: will.now, max: will.max, ratio: Math.max(0, Math.min(1, will.now / Math.max(1, will.max))) },
        potential: person.potential,
        speed: {
          base: baseSpeed,
          total: totalSpeed,
          worldBonus: worldMeta.speed,
          boostRate: boost?.rate ?? 1,
          omenRate: omen?.qi ?? 1,
        },
        root: {
          label: rootLabel(person),
          name: ROOTS[person.root]?.name ?? 'Tứ linh căn',
          gradeName: ROOT_GRADES[person.root_grade]?.name ?? 'Sơ cấp',
          speed: rootSpeed(person),
          elements: elementKeys.map((key) => ({
            key,
            name: ELEMENTS[key].name,
            emoji: ELEMENTS[key].emoji,
            icon: ASSET_MANIFEST.elements[key],
          })),
        },
        physique: {
          key: person.physique,
          label: physiqueLabel(person),
          detail: physiqueText(person),
          resonance: resonanceText(person),
          grade: physiqueDef?.grade ?? 'pham',
          element: physiqueDef?.element ?? null,
        },
        foundations: foundationsOf(person).map(({ name, emoji }) => ({ name, emoji })),
        daoGains: {
          speed: person.dao_speed,
          hp: person.dao_hp,
          attack: person.dao_attack,
          defense: person.dao_defense,
        },
        renown: {
          points: person.danh_vong ?? 0,
          name: renown.name,
          text: renownText(person),
          discount: renown.discount,
          fortune: renown.fortune,
        },
        mind: {
          points: person.tam_tinh ?? 0,
          name: mind.name,
          text: mindText(person),
          speed: mind.speed,
          chance: mind.chance,
        },
        personality: {
          text: natureText(person),
          axes: nature,
        },
        pk: {
          wins: person.pk_wins ?? 0,
          losses: person.pk_losses ?? 0,
        },
        combat: {
          hp: combat.hp,
          attack: combat.attack,
          defense: combat.defense,
          crit: combat.crit,
          haste: Math.round(combat.haste),
          energy: combat.energy,
          dodge: combat.dodge,
          guard: combat.guard,
          power: powerOf(combat),
        },
        attributes: buildAttributes(person),
        technique: {
          key: person.technique,
          name: tech?.name ?? 'Dẫn Khí Quyết',
          element: tech?.element ?? null,
          elementName: tech?.element ? ELEMENTS[tech.element].name : 'Vô hệ',
          elementIcon: ASSET_MANIFEST.elements[tech?.element ?? 'vo'],
          grade: tech?.grade ?? 'hoang',
          gradeName: GRADES[tech?.grade ?? 'hoang']?.name ?? 'Hoàng phẩm',
          level: techLevel,
          maxLevel: config.technique.maxLevel,
          exp: person.technique_exp,
          progress: techProgress,
          fit: fitOf(person.technique, person.elements),
        },
        skills: (person.skills ?? []).map(({ key, level }) => ({
          key,
          label: skillLabel(key),
          name: SKILLS[key]?.name ?? key,
          element: SKILLS[key]?.element ?? null,
          elementIcon: ASSET_MANIFEST.elements[SKILLS[key]?.element ?? 'vo'],
          level,
        })),
        powers: (person.powers ?? []).map((power) => ({
          key: power.key,
          rank: power.rank,
          label: powerLabel(power),
          text: powerText(power),
        })),
        equipmentSlots,
        looseGear,
        lureSlot,
        bag: {
          used: bagUsed,
          capacity: bagCapacity,
          ore: oreCount,
          repairAllCost,
          canRepairAll,
          repairBlockReason,
          pillRange: pillRange(person.realm),
          items: bagItems,
        },
        furnace: buildFurnace(store.furnace?.(guildId, userId) ?? null, now),
        buffs,
        debuffs,
        history: (store.history?.(guildId, userId) ?? []).slice(0, 10),
      },
      world: {
        level: world.level,
        name: worldMeta.name,
        qi: world.qi,
        startQi: worldMeta.qi,
        nextQi: nextWorld.qi,
        nextName: nextWorld.name,
        progress: Math.max(0, Math.min(1, (world.qi - worldMeta.qi) / Math.max(1, nextWorld.qi - worldMeta.qi))),
        speedBonus: worldMeta.speed,
        year: worldYear,
        yearDays: config.worldLevel.yearDays,
        boost: boost ? { rate: boost.rate, endsAt: boost.ends_at, remainingMs: Math.max(0, boost.ends_at - now) } : null,
        omen: omen
          ? {
              key: omen.key ?? omen.name,
              name: omen.name,
              emoji: omen.emoji,
              text: omen.text,
              qi: omen.qi ?? 1,
              endsAt: omen.ends_at,
              remainingMs: Math.max(0, omen.ends_at - now),
            }
          : null,
        harvest: {
          active: harvestStatus.active,
          participants: harvestStatus.participants,
          goal: harvestStatus.goal,
          done: Boolean(harvestStatus.harvest),
          item: harvestStatus.harvest?.item ?? null,
          itemLabel: harvestStatus.harvest ? itemLabel(harvestStatus.harvest.item) : null,
          bonusClaimed: Boolean(harvestStatus.harvest?.bonus),
          resonanceReady,
        },
        veins,
        levels: worldMilestones(world.level),
        locations,
        secretRealms: store.openSecretRealms(guildId, userId, now),
      },
      npcs,
      leaderboard: {
        cultivators: topCultivators,
        points: topPoints,
      },
      chronicle: {
        all: chronicleAll,
        mine: chronicleMine,
      },
      assets: ASSET_MANIFEST,
      meta: {
        realmsTotal: REALMS.length,
        racesCount: Object.keys(RACES).length,
        bondLevels: BOND.levels.length,
      },
    };
  }

  function act(guildId, userId, action, payload = {}, now = Date.now(), meta = {}) {
    const rawReqId = typeof payload?.requestId === 'string' ? payload.requestId.trim().slice(0, 128) : '';
    if (rawReqId) {
      pruneSeen(now);
      const dedupeKey = `${guildId}:${userId}:${rawReqId}`;
      const seenAt = seenRequests.get(dedupeKey);
      if (seenAt !== undefined && now - seenAt <= IDEMPOTENCY_TTL_MS) {
        return {
          ok: false,
          duplicate: true,
          message: 'Thao tác này đã được xử lý.',
          state: snapshot(guildId, userId, now, meta),
        };
      }
      seenRequests.set(dedupeKey, now);
    }

    let ok = false;
    let message = 'Hành động không hợp lệ.';

    if (action === 'join_secret_realm') {
      const eventId = typeof payload?.eventId === 'string' ? payload.eventId : '';
      const { status } = store.joinEvent(eventId, guildId, userId, now, 'secretRealm');
      ok = status !== 'gone';
      message = {ok: 'Đã tiến vào bí cảnh.', joined: 'Bạn đã tham gia bí cảnh này.', gone: 'Bí cảnh đã đóng hoặc không tồn tại.'}[status];
    } else if (action === 'raise_stat') {
      const stat = String(payload?.stat ?? '');
      if (OPEN_STATS.includes(stat) && store.raiseStat(guildId, userId, stat)) {
        ok = true;
        message = `Đã cộng +1 ${STATS[stat].name}.`;
      } else {
        message = OPEN_STATS.includes(stat)
          ? 'Bạn đã hết điểm tiềm năng.'
          : 'Ngộ tính không cộng bằng điểm tiềm năng.';
      }
    } else if (action === 'harvest_vein') {
      const item = String(payload?.item ?? '');
      const result = store.harvestWorld(guildId, userId, item, now);
      if (result.status === 'ok') {
        ok = true;
        message = `Khai thác thành công ${result.count} × ${itemLabel(result.item)}!`;
      } else {
        const notes = {
          locked: 'Linh mạch chưa mở hoặc không hợp lệ.',
          inactive: 'Hãy nhắn tin hoặc treo voice tu luyện hôm nay trước khi khai thác.',
          done: 'Bạn đã khai thác linh mạch hôm nay rồi.',
        };
        message = notes[result.status] ?? 'Không thể khai thác lúc này.';
      }
    } else if (action === 'claim_resonance') {
      const result = store.claimWorldResonance(guildId, userId, now);
      if (result.status === 'ok') {
        ok = true;
        message = `Cộng hưởng thành công! Nhận thêm ${result.count} × ${itemLabel(result.item)}.`;
      } else {
        const notes = {
          unharvested: 'Bạn cần khai thác linh mạch trước.',
          done: 'Bạn đã nhận cộng hưởng hôm nay rồi.',
          waiting: 'Chưa đủ đạo hữu cùng khai thác để cộng hưởng.',
        };
        message = notes[result.status] ?? 'Không thể nhận cộng hưởng lúc này.';
      }
    } else if (action === 'wear_gear') {
      const gearId = Number(payload?.gearId);
      if (!Number.isSafeInteger(gearId) || gearId <= 0) {
        message = 'Trang bị không hợp lệ.';
      } else {
        const { status, item } = store.wearGear(guildId, userId, gearId);
        if (status === 'ok') {
          ok = true;
          message = `Đã mặc ${gearName(item)}.`;
        } else if (status === 'realm') {
          message = `${gearName(item)} cần cảnh giới ${REALMS[realmNeed(item)].name} mới mặc được.`;
        } else if (status === 'full') {
          message = 'Túi không đủ chỗ để đổi trang bị này.';
        } else {
          message = 'Không tìm thấy trang bị này trong túi.';
        }
      }
    } else if (action === 'take_off_gear') {
      const slot = typeof payload?.slot === 'string' ? payload.slot : '';
      if (!Object.hasOwn(ALL_SLOTS, slot)) {
        message = 'Ô trang bị không hợp lệ.';
      } else {
        const { status } = store.takeOff(guildId, userId, slot);
        if (status === 'ok') {
          ok = true;
          message = `Đã tháo ${ALL_SLOTS[slot].name} và cất vào túi.`;
        } else if (status === 'full') {
          message = 'Túi không đủ chỗ để tháo trang bị này.';
        } else {
          message = 'Ô này chưa có trang bị nào.';
        }
      }
    } else if (action === 'load_lure') {
      const item = typeof payload?.item === 'string' ? payload.item : '';
      if (!LURES.includes(item)) {
        message = 'Vật phẩm này không phải đan dụ yêu.';
      } else {
        const { status, count } = store.loadLure(guildId, userId, item);
        if (status === 'ok') {
          ok = true;
          message = `Đã lắp ${count} × ${itemLabel(item)}.`;
        } else if (status === 'full') {
          message = 'Ô đan đã đầy hoặc túi không đủ chỗ để đổi loại đan.';
        } else {
          message = 'Bạn không còn đan dụ yêu này.';
        }
      }
    } else if (action === 'upgrade_gear') {
      const slot = typeof payload?.slot === 'string' ? payload.slot : '';
      if (!Object.hasOwn(SLOTS, slot)) {
        message = 'Ô trang bị không hợp lệ.';
      } else {
        const { status, item } = store.upgradeGear(guildId, userId, slot);
        if (status === 'ok') {
          ok = true;
          message = `Đã nâng cấp lên ${gearName(item)}.`;
        } else {
          message = {
            none: 'Chưa mặc trang bị ở ô này.',
            max: 'Trang bị đã đạt cấp tối đa.',
            ore: `Không đủ ${ITEMS.huyen_thiet.name}.`,
            poor: 'Không đủ linh thạch.',
          }[status] ?? 'Không thể nâng cấp trang bị.';
        }
      }
    } else if (action === 'upgrade_slot') {
      const slot = typeof payload?.slot === 'string' ? payload.slot : '';
      if (!Object.hasOwn(ALL_SLOTS, slot)) {
        message = 'Ô trang bị không hợp lệ.';
      } else {
        const { status, level } = store.upgradeSlot(guildId, userId, slot);
        if (status === 'ok') {
          ok = true;
          message = `Ô ${ALL_SLOTS[slot].name} đã lên cấp ${level}.`;
        } else {
          message = {
            none: 'Ô trang bị không hợp lệ.',
            max: 'Ô trang bị đã đạt cấp tối đa.',
            ore: `Không đủ ${ITEMS.huyen_thiet.name}.`,
            poor: 'Không đủ linh thạch.',
          }[status] ?? 'Không thể nâng cấp ô trang bị.';
        }
      }
    } else if (action === 'repair_gear') {
      const { status, cost } = store.repairGear(guildId, userId);
      if (status === 'ok') {
        ok = true;
        message = `Đã sửa hết trang bị, tốn ${number(cost)} linh thạch.`;
      } else {
        message = status === 'poor' ? 'Không đủ linh thạch để sửa trang bị.' : 'Trang bị còn nguyên vẹn.';
      }
    } else if (action === 'sell_gear') {
      const gearId = Number(payload?.gearId);
      if (!Number.isSafeInteger(gearId) || gearId <= 0) {
        message = 'Trang bị không hợp lệ.';
      } else {
        const { status, item, points } = store.sellGear(guildId, userId, gearId);
        if (status === 'ok') {
          ok = true;
          message = `Đã bán ${gearName(item)}, nhận ${number(points)} linh thạch.`;
        } else {
          message = 'Không tìm thấy trang bị chưa mặc này.';
        }
      }
    } else if (action === 'discard_gear') {
      message = 'Trang bị chỉ có thể bán hoặc phân giải ở /luyenkhi.';
    } else if (action === 'use_item') {
      const item = typeof payload?.item === 'string' ? payload.item : '';
      if (!isItem(item)) {
        message = 'Vật phẩm không tồn tại.';
      } else {
        const result = store.useItem(guildId, userId, item, now);
        if (result.status === 'ok') {
          ok = true;
          message = result.grant
            ? `Đã dùng ${itemLabel(item)}, nhận ${number(result.grant.amount)} linh khí.`
            : `Đã dùng ${itemLabel(item)}.`;
        } else {
          const notes = {
            none: 'Bạn không còn vật phẩm này hoặc không thể dùng tay.',
            special: 'Cần tu công pháp đặc biệt để hấp thu Yêu Đan.',
            limit: 'Hôm nay bạn đã dùng đạt giới hạn loại đan này.',
            realm: `Cần cảnh giới ${REALMS[ITEMS[item].use?.realm ?? 0]?.name ?? ''} mới dùng được.`,
            full: 'Đã dùng đủ giới hạn cả đời cho loại đan này.',
            active: 'Đang có hiệu ứng cùng loại hoặc phẩm cao hơn.',
            useless: 'Hiện chưa cần hoặc không thể áp dụng vật phẩm này.',
          };
          message = notes[result.status] ?? 'Không thể dùng vật phẩm này lúc này.';
        }
      }
    } else if (action === 'sell_item') {
      const item = typeof payload?.item === 'string' ? payload.item : '';
      if (!isItem(item)) {
        message = 'Vật phẩm không tồn tại.';
      } else if (!ITEMS[item].sell) {
        message = 'Vật phẩm này không thể bán.';
      } else {
        const { count, points } = store.sellAll(guildId, userId, item);
        if (count > 0) {
          ok = true;
          message = `Đã bán ${number(count)} × ${itemLabel(item)}, nhận ${number(points)} linh thạch.`;
        } else {
          message = 'Bạn không còn vật phẩm này.';
        }
      }
    } else if (action === 'discard_item') {
      const item = typeof payload?.item === 'string' ? payload.item : '';
      if (!isItem(item)) {
        message = 'Vật phẩm không tồn tại.';
      } else {
        const count = store.discardAll(guildId, userId, item);
        if (count > 0) {
          ok = true;
          message = `Đã vứt ${number(count)} × ${itemLabel(item)}.`;
        } else {
          message = 'Bạn không còn vật phẩm này.';
        }
      }
    }

    return { ok, message, state: snapshot(guildId, userId, now, meta) };
  }

  return { snapshot, act };
}

/**
 * Dữ liệu mẫu phong phú cho chế độ xem trước (khi mở trực tiếp bằng trình duyệt ngoài Discord).
 */
export function demoSnapshot(now = Date.now(), requestedLevel = 7) {
  const level = Number.isSafeInteger(requestedLevel) && requestedLevel > 0 && requestedLevel <= 50 ? requestedLevel : 7;
  const current = worldInfo(level);
  const next = worldInfo(level + 1);
  const qi = Math.round(current.qi + (next.qi - current.qi) * (162.5 / 350));
  return {
    mode: 'demo',
    now,
    guild: { id: 'demo-guild', name: 'Cửu Châu Tiên Vực (Xem trước)' },
    user: { id: 'demo-user', name: 'Thanh Vân', avatar: null },
    cultivator: {
      realm: 3,
      realmTitle: 'Nguyên Anh',
      realmWorld: REALMS[3].world,
      realmFullName: 'Nguyên Anh tầng 7 hậu kỳ',
      realmIcon: ASSET_MANIFEST.realms.pham,
      tier: 7,
      maxTier: 12,
      stage: 2,
      stageName: 'hậu kỳ',
      qi: 382000,
      currentQi: 54200,
      neededQi: 72000,
      extraQi: 0,
      full: false,
      qiProgress: 0.753,
      points: 18640,
      streak: 14,
      will: { now: 128, max: 164, ratio: 0.78 },
      potential: 5,
      speed: { base: 2.34, total: 4.38, worldBonus: current.speed, boostRate: 1.5, omenRate: 1.2 },
      root: {
        label: 'Song linh căn cao cấp (🔥 Hỏa, ⚔️ Kim)',
        name: 'Song linh căn',
        gradeName: 'Cao cấp',
        speed: 1.625,
        elements: [
          { key: 'hoa', name: 'Hỏa', emoji: '🔥', icon: ASSET_MANIFEST.elements.hoa },
          { key: 'kim', name: 'Kim', emoji: '⚔️', icon: ASSET_MANIFEST.elements.kim },
        ],
      },
      physique: {
        key: 'hoa_thanh',
        label: '🔥 Xích Viêm Thánh Thể',
        detail: 'Tăng mạnh công kích & tốc độ tu luyện hệ Hỏa',
        resonance: 'Cộng hưởng tối đa ×1,3 với linh căn và công pháp',
        grade: 'thanh',
        element: 'hoa',
      },
      foundations: [
        { name: 'Thiên đạo Trúc Cơ', emoji: '🌟' },
        { name: 'Kim Đan phẩm 8', emoji: '🟡' },
      ],
      daoGains: { speed: 24, hp: 48, attack: 32, defense: 26 },
      renown: { points: 1120, name: 'Danh Động Thiên Hạ', text: 'Danh Động Thiên Hạ (1.120)', discount: 12, fortune: 20 },
      mind: { points: 840, name: 'Minh Tâm', text: 'Minh Tâm (840)', speed: 10, chance: 6 },
      personality: { text: 'Quả Quyết · Hiếu Học', axes: { courage: 0.65, caution: 0.35, greed: 0.25, warmth: 0.55, study: 0.8 } },
      pk: { wins: 19, losses: 6 },
      combat: {
        hp: 14820,
        attack: 2340,
        defense: 1490,
        crit: 0.28,
        haste: 142,
        energy: 520,
        dodge: 0.16,
        guard: 0.21,
        power: 9840,
      },
      attributes: [
        {
          key: 'ngo_tinh',
          name: 'Ngộ tính',
          emoji: '🧠',
          note: 'Tăng tốc lĩnh hội công pháp, luyện đan, luyện khí và linh khí chat',
          points: 34,
          level: 3,
          maxLevel: 7,
          rankName: 'Thông Tuệ',
          start: 25,
          next: 50,
          nextRankName: 'Minh Ngộ',
          progress: 0.36,
          canRaise: false,
          buffs: ['+9% linh khí chat', '+9 điểm % thuần thục & EXP nghề'],
          passives: [
            { name: 'Đan Tâm Thông Tuệ', need: 25, unlocked: true, text: '+3 điểm % thành công luyện đan/khí, +12% tần suất tự luyện' },
            { name: 'Nhất Niệm Thành Pháp', need: 100, unlocked: false, text: 'Giảm 10% thời gian luyện lò' },
          ],
        },
        {
          key: 'can_cot',
          name: 'Căn cốt',
          emoji: '🦴',
          note: 'Tăng thủ, giảm thương, tinh lực và linh khí voice',
          points: 58,
          level: 4,
          maxLevel: 7,
          rankName: 'Linh Cốt',
          start: 50,
          next: 100,
          nextRankName: 'Ngọc Cốt',
          progress: 0.16,
          canRaise: true,
          buffs: ['+12% linh khí voice', '+20 tinh lực tối đa'],
          passives: [
            { name: 'Sinh Sinh Bất Tức', need: 25, unlocked: true, text: 'Hồi tinh lực nhanh hơn 16%' },
            { name: 'Địa Mạch Thần Hành', need: 100, unlocked: false, text: '+15% tần suất lịch luyện, giảm 12% tinh lực' },
          ],
        },
        {
          key: 'khi_van',
          name: 'Khí vận',
          emoji: '🍀',
          note: 'Tăng cơ duyên, chí mạng, né đòn và tỉ lệ đột phá',
          points: 108,
          level: 5,
          maxLevel: 7,
          rankName: 'Hồng Phúc',
          start: 100,
          next: 200,
          nextRankName: 'Thiên Quyến',
          progress: 0.08,
          canRaise: true,
          buffs: ['+18% tần suất cơ duyên', '+4 điểm % đột phá'],
          passives: [
            { name: 'Tầm Bảo Linh Cảm', need: 25, unlocked: true, text: '+18% cơ hội chiến lợi phẩm phụ khi lịch luyện' },
            { name: 'Phúc Tinh Hộ Mệnh', need: 100, unlocked: true, text: 'Giảm 12% tần suất kiếp nạn' },
          ],
        },
        {
          key: 'the_phach',
          name: 'Thể phách',
          emoji: '💪',
          note: 'Tăng HP và giảm linh khí mất khi đột phá thất bại',
          points: 42,
          level: 3,
          maxLevel: 7,
          rankName: 'Thiết Bì',
          start: 25,
          next: 50,
          nextRankName: 'Đồng Cốt',
          progress: 0.68,
          canRaise: true,
          buffs: ['+9% HP', 'Giảm 8% linh khí mất'],
          passives: [
            { name: 'Kim Thân Hộ Mạch', need: 25, unlocked: true, text: 'Khiên đầu trận bằng 6% HP' },
            { name: 'Bất Diệt Chi Thể', need: 100, unlocked: false, text: 'Giảm 24% hao mòn trang bị' },
          ],
        },
      ],
      technique: {
        key: 'hoa_3',
        name: 'Phần Thiên Viêm Quyết',
        element: 'hoa',
        elementName: 'Hỏa',
        elementIcon: ASSET_MANIFEST.elements.hoa,
        grade: 'dia',
        gradeName: 'Địa phẩm',
        level: 7,
        maxLevel: 10,
        exp: 2450,
        progress: 0.64,
        fit: 1.3,
      },
      skills: [
        { key: 'hoa_1', label: '🔥 Liệt Hỏa Chưởng', name: 'Liệt Hỏa Chưởng', element: 'hoa', elementIcon: ASSET_MANIFEST.elements.hoa, level: 7 },
        { key: 'hoa_2', label: '🔥 Phần Thành Hỏa Vũ', name: 'Phần Thành Hỏa Vũ', element: 'hoa', elementIcon: ASSET_MANIFEST.elements.hoa, level: 6 },
        { key: 'vo_1', label: '☯️ Ngưng Thần Hộ Khí', name: 'Ngưng Thần Hộ Khí', element: null, elementIcon: ASSET_MANIFEST.elements.vo, level: 5 },
      ],
      powers: [
        { key: 'thon_linh', rank: 2, label: '✨ Thôn Linh (Bậc 3)', text: '+18% tốc độ tu luyện' },
        { key: 'kim_cuong', rank: 1, label: '🛡️ Kim Cương Bất Hoại (Bậc 2)', text: '+14% HP tối đa' },
      ],
      equipmentSlots: [
        {
          slot: 'vu_khi',
          name: 'Vũ khí',
          emoji: '⚔️',
          icon: ASSET_MANIFEST.gear.vu_khi,
          slotLevel: 4,
          slotUpgradeCost: { points: 500, ore: 5 },
          canUpgradeSlot: true,
          upgradeSlotBlockReason: null,
          canUpgradeGear: true,
          upgradeGearBlockReason: null,
          canTakeOff: true,
          takeOffBlockReason: null,
          equipped: {
            id: 101,
            slot: 'vu_khi',
            slotName: 'Vũ khí',
            slotEmoji: '⚔️',
            icon: ASSET_MANIFEST.gear.vu_khi,
            name: '⚔️ Xích Viêm Long Kiếm +5 ✨',
            grade: 3,
            gradeName: '🟣 Cổ Khí Địa phẩm',
            level: 5,
            durability: 142,
            maxDurability: 160,
            broken: false,
            model: 'kiem_hoa_3',
            flying: false,
            unique: false,
            rankName: 'Cổ Khí',
            weaponType: 'Kiếm',
            spiritLevel: 2,
            hiddenStat: null,
            bonuses: { attack: 28, crit: 4 },
            capacityBonus: 0,
            size: 2,
            realmNeed: 3,
            realmNeedName: 'Nguyên Anh',
            sellPrice: 640,
            repairCost: 144,
            upgradeCost: { points: 1440, ore: 9 },
            isAlt: true,
          },
        },
        {
          slot: 'phi_kiem',
          name: 'Phi Kiếm',
          emoji: '☄️',
          icon: ASSET_MANIFEST.gear.phi_kiem,
          slotLevel: 3,
          slotUpgradeCost: { points: 400, ore: 4 },
          canUpgradeSlot: true,
          upgradeSlotBlockReason: null,
          canUpgradeGear: true,
          upgradeGearBlockReason: null,
          canTakeOff: true,
          takeOffBlockReason: null,
          equipped: {
            id: 102,
            slot: 'phi_kiem',
            slotName: 'Phi Kiếm',
            slotEmoji: '☄️',
            icon: ASSET_MANIFEST.gear.phi_kiem,
            name: '☄️ Đinh Mùi Kiếm +3 ✨',
            grade: 4,
            gradeName: '🌟 Thần Kiếm Thiên phẩm',
            level: 3,
            durability: 210,
            maxDurability: 220,
            broken: false,
            model: 'pk_dinh_mui',
            flying: true,
            unique: true,
            rankName: 'Thần Kiếm',
            weaponType: null,
            spiritLevel: 3,
            hiddenStat: { key: 'phuoc_loc', name: 'Phúc Lộc Đinh Mùi', note: '+20,27% may mắn' },
            bonuses: { attack: 22, haste: 14, speed: 12 },
            capacityBonus: 0,
            size: 2,
            realmNeed: 3,
            realmNeedName: 'Nguyên Anh',
            sellPrice: 1200,
            repairCost: 100,
            upgradeCost: { points: 1200, ore: 8 },
            isAlt: true,
          },
        },
        {
          slot: 'ao',
          name: 'Áo',
          emoji: '🥋',
          icon: ASSET_MANIFEST.gear.ao,
          slotLevel: 3,
          slotUpgradeCost: { points: 400, ore: 4 },
          canUpgradeSlot: true,
          upgradeSlotBlockReason: null,
          canUpgradeGear: true,
          upgradeGearBlockReason: null,
          canTakeOff: true,
          takeOffBlockReason: null,
          equipped: {
            id: 103,
            slot: 'ao',
            slotName: 'Áo',
            slotEmoji: '🥋',
            icon: ASSET_MANIFEST.gear.ao,
            name: 'Thanh Vân Bào',
            grade: 1,
            gradeName: 'Hoàng phẩm',
            level: 0,
            durability: 112,
            maxDurability: 120,
            broken: false,
            model: null,
            flying: false,
            unique: false,
            rankName: 'Hoàng phẩm',
            weaponType: null,
            spiritLevel: 0,
            hiddenStat: null,
            bonuses: { hp: 8, defense: 8, guard: 1.4 },
            capacityBonus: 0,
            size: 2,
            realmNeed: 0,
            realmNeedName: 'Luyện Khí',
            sellPrice: 120,
            repairCost: 32,
            upgradeCost: { points: 120, ore: 2 },
            isAlt: false,
          },
        },
        ...['mu', 'giay', 'dai', 'ngoc', 'nhan', 'tui'].map((slot, idx) => {
          const icon = ASSET_MANIFEST.gear[slot];
          const def = SLOTS[slot];
          return {
            slot,
            name: def.name,
            emoji: def.emoji,
            icon,
            slotLevel: 2,
            slotUpgradeCost: { points: 300, ore: 3 },
            canUpgradeSlot: true,
            upgradeSlotBlockReason: null,
            canUpgradeGear: true,
            upgradeGearBlockReason: null,
            canTakeOff: true,
            takeOffBlockReason: null,
            equipped: {
              id: 104 + idx,
              slot,
              slotName: def.name,
              slotEmoji: def.emoji,
              icon,
              name: def.names[1],
              grade: 1,
              gradeName: 'Hoàng phẩm',
              level: 0,
              durability: 120,
              maxDurability: 120,
              broken: false,
              model: null,
              flying: false,
              unique: false,
              rankName: 'Hoàng phẩm',
              weaponType: null,
              spiritLevel: 0,
              hiddenStat: null,
              bonuses: def.bonus ?? {},
              capacityBonus: def.capacity ? Math.round(def.capacity * 1.5) : 0,
              size: def.size,
              realmNeed: 0,
              realmNeedName: 'Luyện Khí',
              sellPrice: 120,
              repairCost: 0,
              upgradeCost: { points: 120, ore: 2 },
              isAlt: false,
            },
          };
        }),
      ],
      looseGear: [
        {
          id: 201,
          slot: 'ao',
          slotName: 'Áo',
          slotEmoji: '🥋',
          icon: ASSET_MANIFEST.gear.ao,
          name: '🥋 Huyền Ngọc Đạo Bào +2',
          grade: 3,
          gradeName: 'Địa phẩm',
          level: 2,
          durability: 240,
          maxDurability: 240,
          broken: false,
          model: null,
          flying: false,
          unique: false,
          rankName: 'Địa phẩm',
          weaponType: null,
          spiritLevel: 0,
          hiddenStat: null,
          bonuses: { hp: 17.6, defense: 17.6, guard: 3.1 },
          capacityBonus: 0,
          size: 2,
          realmNeed: 3,
          realmNeedName: 'Nguyên Anh',
          sellPrice: 420,
          repairCost: 0,
          upgradeCost: { points: 720, ore: 6 },
          isAlt: true,
          canWear: true,
          wearBlockReason: null,
        },
        {
          id: 202,
          slot: 'giay',
          slotName: 'Giày',
          slotEmoji: '🥾',
          icon: ASSET_MANIFEST.gear.giay,
          name: '🥾 Lăng Ba Tiên Hài',
          grade: 4,
          gradeName: 'Thiên phẩm',
          level: 0,
          durability: 340,
          maxDurability: 340,
          broken: false,
          model: null,
          flying: false,
          unique: false,
          rankName: 'Thiên phẩm',
          weaponType: null,
          spiritLevel: 0,
          hiddenStat: null,
          bonuses: { haste: 10.8, dodge: 4.2 },
          capacityBonus: 0,
          size: 1,
          realmNeed: 5,
          realmNeedName: 'Luyện Hư',
          sellPrice: 900,
          repairCost: 0,
          upgradeCost: { points: 300, ore: 5 },
          isAlt: true,
          canWear: false,
          wearBlockReason: 'Cần cảnh giới Luyện Hư.',
        },
        {
          id: 203,
          slot: 'vu_khi',
          slotName: 'Vũ khí',
          slotEmoji: '⚔️',
          icon: ASSET_MANIFEST.gear.vu_khi,
          name: '⚔️ Thanh Phong Kiếm +1',
          grade: 2,
          gradeName: '🔵 Linh Khí Huyền phẩm',
          level: 1,
          durability: 140,
          maxDurability: 140,
          broken: false,
          model: 'kiem_moc_2',
          flying: false,
          unique: false,
          rankName: 'Linh Khí',
          weaponType: 'Kiếm',
          spiritLevel: 0,
          hiddenStat: null,
          bonuses: { attack: 16, defense: 6 },
          capacityBonus: 0,
          size: 2,
          realmNeed: 1,
          realmNeedName: 'Trúc Cơ',
          sellPrice: 280,
          repairCost: 0,
          upgradeCost: { points: 360, ore: 4 },
          isAlt: false,
          canWear: true,
          wearBlockReason: null,
        },
      ],
      lureSlot: {
        slot: 'dan',
        name: 'Đan dụ yêu',
        item: 'phu_thuong',
        label: '🔥 Dụ Yêu Đan',
        count: 3,
        capacity: 7,
        slotLevel: 2,
        slotUpgradeCost: { points: 300, ore: 3 },
        canUpgradeSlot: true,
        upgradeSlotBlockReason: null,
        canTakeOff: true,
        takeOffBlockReason: null,
      },
      bag: {
        used: 18,
        capacity: 42,
        ore: 18,
        repairAllCost: 276,
        canRepairAll: true,
        repairBlockReason: null,
        pillRange: pillRange(3),
        items: [
          {
            key: 'tu_khi',
            name: 'Tụ Khí Đan phẩm 1',
            emoji: '💊',
            count: 4,
            note: '+45.000 linh khí (giảm do dưới khoảng phẩm 2–4)',
            grade: 1,
            purity: null,
            space: 1,
            category: 'pill',
            isSpecial: false,
            usable: true,
            canUse: true,
            useBlockReason: null,
            sellPrice: 30,
            canSell: true,
            sellBlockReason: null,
            canDiscard: true,
            isLure: false,
            canLoadLure: false,
            loadLureBlockReason: null,
          },
          {
            key: 'hoi_luc',
            name: 'Hồi Lực Đan phẩm 1',
            emoji: '💊',
            count: 3,
            note: 'Hồi +40 tinh lực',
            grade: 1,
            purity: null,
            space: 1,
            category: 'pill',
            isSpecial: false,
            usable: true,
            canUse: true,
            useBlockReason: null,
            sellPrice: 25,
            canSell: true,
            sellBlockReason: null,
            canDiscard: true,
            isLure: false,
            canLoadLure: false,
            loadLureBlockReason: null,
          },
          {
            key: 'tu_linh_p4',
            name: 'Tụ Linh Đan phẩm 4',
            emoji: '💊',
            count: 5,
            note: '+80% linh khí trong 2 giờ',
            grade: 4,
            purity: null,
            space: 1,
            category: 'pill',
            isSpecial: false,
            usable: true,
            canUse: true,
            useBlockReason: null,
            sellPrice: 120,
            canSell: true,
            sellBlockReason: null,
            canDiscard: true,
            isLure: false,
            canLoadLure: false,
            loadLureBlockReason: null,
          },
          {
            key: 'huyen_thiet',
            name: 'Huyền Thiết',
            emoji: '⛏️',
            count: 18,
            note: 'Dùng nâng cấp trang bị và ô',
            grade: null,
            purity: null,
            space: 0,
            category: 'material',
            isSpecial: false,
            usable: false,
            canUse: false,
            useBlockReason: 'Dùng nâng cấp trang bị hoặc luyện khí.',
            sellPrice: 20,
            canSell: true,
            sellBlockReason: null,
            canDiscard: true,
            isLure: false,
            canLoadLure: false,
            loadLureBlockReason: null,
          },
          {
            key: 'thien_dia_tinh',
            name: 'Thiên Địa Tinh',
            emoji: '💎',
            count: 6,
            note: 'Nguyên liệu linh mạch cấp 6',
            grade: null,
            purity: null,
            space: 0,
            category: 'material',
            isSpecial: false,
            usable: false,
            canUse: false,
            useBlockReason: 'Nguyên liệu luyện đan và luyện khí.',
            sellPrice: 0,
            canSell: false,
            sellBlockReason: 'Vật phẩm này không thể bán.',
            canDiscard: true,
            isLure: false,
            canLoadLure: false,
            loadLureBlockReason: null,
          },
          {
            key: 'yeu_dan',
            name: 'Yêu Đan (Luyện Khí)',
            emoji: '🔮',
            count: 9,
            note: 'Dùng đột phá và luyện đan',
            grade: null,
            purity: null,
            space: 0,
            category: 'core',
            isSpecial: false,
            usable: true,
            canUse: false,
            useBlockReason: 'Cần tu công pháp đặc biệt để hấp thu Yêu Đan.',
            sellPrice: 15,
            canSell: true,
            sellBlockReason: null,
            canDiscard: true,
            isLure: false,
            canLoadLure: false,
            loadLureBlockReason: null,
          },
          {
            key: 'ho_than',
            name: 'Hộ Thân Phù',
            emoji: '🧿',
            count: 3,
            note: 'Tự chặn một lần kiếp nạn',
            grade: null,
            purity: null,
            space: 1,
            category: 'talisman',
            isSpecial: false,
            usable: false,
            canUse: false,
            useBlockReason: 'Tự kích hoạt khi gặp kiếp nạn.',
            sellPrice: 50,
            canSell: true,
            sellBlockReason: null,
            canDiscard: true,
            isLure: false,
            canLoadLure: false,
            loadLureBlockReason: null,
          },
        ],
      },
      furnace: {
        kind: 'dan',
        kindLabel: 'Luyện Đan',
        recipe: 'thien_minh_dan',
        recipeName: '💊 Thiên Minh Đan',
        count: 2,
        startedAt: now - 14 * 60_000,
        endsAt: now + 6 * 60_000,
        remainingMs: 6 * 60_000,
        progress: 0.7,
        ready: false,
      },
      buffs: [
        { item: 'tu_linh', label: '💊 Tụ Linh Đan phẩm 4', until: now + 45 * 60_000, remainingMs: 45 * 60_000 },
      ],
      debuffs: [],
      history: [
        { amount: 1200, reason: 'Thế giới lên cấp 7', at: now - 20 * 60_000 },
        { amount: -600, reason: 'Mua Tụ Linh Đan', at: now - 55 * 60_000 },
        { amount: 350, reason: 'Điểm danh chuỗi 14 ngày', at: now - 3 * 3600_000 },
      ],
    },
    world: {
      level, name: current.name, qi, startQi: current.qi, nextQi: next.qi, nextName: next.name,
      progress: (qi - current.qi) / (next.qi - current.qi), speedBonus: current.speed,
      year: 128,
      yearDays: 1,
      boost: { rate: 1.5, endsAt: now + 95 * 60_000, remainingMs: 95 * 60_000 },
      omen: {
        key: 'linh_trieu',
        name: 'Linh Triều Hàng Lâm',
        emoji: '🌌',
        text: 'Linh khí trời đất dâng trào, toàn thế giới tu luyện nhanh hơn +20%.',
        qi: 1.2,
        endsAt: now + 140 * 60_000,
        remainingMs: 140 * 60_000,
      },
      harvest: {
        active: true,
        participants: 2,
        goal: 3,
        done: false,
        item: null,
        itemLabel: null,
        bonusClaimed: false,
        resonanceReady: false,
      },
      veins: worldVeins(level, {active: true}, {dia_linh_ngoc: 11, thien_dia_tinh: 6}),
      levels: worldMilestones(level), locations,
      secretRealms: [{id: 'demo-1', expiresAt: now + config.secretRealm.openMs, participants: 2,
        allies: ['Kiếm Trần Tử'], points: 980, qi: 72400, joined: false, messageUrl: null}],
    },
    npcs: [
      {
        id: 1,
        name: 'Bạch Lạc Tuyết',
        gender: 'Nữ',
        genderEmoji: '♀️',
        race: 'linh',
        raceName: 'Linh Tộc',
        raceEmoji: '🌿',
        raceIcon: ASSET_MANIFEST.races.linh,
        realm: 4,
        realmName: 'Hóa Thần tầng 3 trung kỳ',
        power: 16200,
        personality: 'Ôn Hòa · Hiếu Học',
        last: 'đang tĩnh tọa hấp thu nguyệt hoa bên Huyền Tuyền',
        bondLevel: 2,
        bondText: '💠 Tri kỷ (48 điểm)',
        affection: 48,
        grudge: 0,
        karma: 14,
        partner: false,
      },
      {
        id: 2,
        name: 'Huyền Minh Yêu Quân',
        gender: 'Nam',
        genderEmoji: '♂️',
        race: 'yeu',
        raceName: 'Yêu Tộc',
        raceEmoji: '🦊',
        raceIcon: ASSET_MANIFEST.races.yeu,
        realm: 3,
        realmName: 'Nguyên Anh tầng 9 viên mãn',
        power: 12950,
        personality: 'Cuồng Ngạo · Quả Quyết',
        last: 'vừa luyện thành một lò Bồi Nguyên Đan phẩm 5',
        bondLevel: 1,
        bondText: '🤝 Giao hảo (22 điểm)',
        affection: 22,
        grudge: 5,
        karma: 6,
        partner: false,
      },
      {
        id: 3,
        name: 'Lâm Tiêu Dao',
        gender: 'Nam',
        genderEmoji: '♂️',
        race: 'nhan',
        raceName: 'Nhân Tộc',
        raceEmoji: '🧑',
        raceIcon: ASSET_MANIFEST.races.nhan,
        realm: 2,
        realmName: 'Kim Đan tầng 11 hậu kỳ',
        power: 7420,
        personality: 'Cẩn Trọng · Trung Hậu',
        last: 'vừa kết thúc chuyến lịch luyện tại Thanh Vân Sơn',
        bondLevel: 3,
        bondText: '💞 Đạo lữ (92 điểm)',
        affection: 92,
        grudge: 0,
        karma: 42,
        partner: true,
      },
    ],
    leaderboard: {
      cultivators: [
        { rank: 1, userId: 'u1', name: 'Thái Hư Đạo Quân', avatar: null, realm: 5, realmName: 'Luyện Hư tầng 4 trung kỳ', isSelf: false },
        { rank: 2, userId: 'u2', name: 'Tử Vi Tiên Tử', avatar: null, realm: 4, realmName: 'Hóa Thần tầng 8 sơ kỳ', isSelf: false },
        { rank: 3, userId: 'demo-user', name: 'Thanh Vân', avatar: null, realm: 3, realmName: 'Nguyên Anh tầng 7 hậu kỳ', isSelf: true },
        { rank: 4, userId: 'u4', name: 'Kiếm Trần Tử', avatar: null, realm: 3, realmName: 'Nguyên Anh tầng 2 sơ kỳ', isSelf: false },
      ],
      points: [
        { rank: 1, userId: 'u2', name: 'Tử Vi Tiên Tử', avatar: null, points: 42800, isSelf: false },
        { rank: 2, userId: 'demo-user', name: 'Thanh Vân', avatar: null, points: 18640, isSelf: true },
        { rank: 3, userId: 'u1', name: 'Thái Hư Đạo Quân', avatar: null, points: 15210, isSelf: false },
        { rank: 4, userId: 'u4', name: 'Kiếm Trần Tử', avatar: null, points: 9320, isSelf: false },
      ],
    },
    chronicle: {
      all: [
        { userId: null, userName: 'Thiên Đạo', text: '🌌 Dị tượng Linh Triều Hàng Lâm xuất hiện, toàn máy chủ +20% linh khí!', at: now - 12 * 60_000 },
        { userId: 'demo-user', userName: 'Thanh Vân', text: '☄️ Ngự Đinh Mùi Kiếm du ngoạn Linh Triều Đại Hải, nhặt được 2 Thiên Địa Tinh.', at: now - 28 * 60_000 },
        { userId: 'u1', userName: 'Thái Hư Đạo Quân', text: '⚡ Độ kiếp thành công, tiến vào Luyện Hư tầng 4 trung kỳ!', at: now - 75 * 60_000 },
        { userId: null, userName: 'Thiên Đạo', text: '🌏 Thế giới tiến cấp 7: Thiên Địa Cộng Minh (+40% linh khí toàn máy chủ).', at: now - 190 * 60_000 },
      ],
      mine: [
        { userId: 'demo-user', userName: 'Thanh Vân', text: '☄️ Ngự Đinh Mùi Kiếm du ngoạn Linh Triều Đại Hải, nhặt được 2 Thiên Địa Tinh.', at: now - 28 * 60_000 },
        { userId: 'demo-user', userName: 'Thanh Vân', text: '🔥 Khai lò luyện 2 mẻ Thiên Minh Đan.', at: now - 40 * 60_000 },
        { userId: 'demo-user', userName: 'Thanh Vân', text: '⚔️ Tỉ thí thắng Kiếm Trần Tử, danh vọng +3.', at: now - 140 * 60_000 },
      ],
    },
    assets: ASSET_MANIFEST,
    meta: { realmsTotal: REALMS.length, racesCount: Object.keys(RACES).length, bondLevels: BOND.levels.length },
  };
}
