import catalog from '../catalog/chi-so-phu.json' with { type: 'json' };

export const ATTRIBUTE_THRESHOLDS = catalog.thresholds;
export const ATTRIBUTE_TRACKS = catalog.tracks;
const EFFECTS = Object.fromEntries(Object.entries(ATTRIBUTE_TRACKS).flatMap(([stat, track]) => Object.entries(track.effects).map(([effect, values]) => [effect, { stat, values }])));

/** Cấp là tổng điểm hiện có, không tiêu hao điểm và không cần lưu thêm cột. */
export function attributeRank(points = 0) {
  return Math.max(0, ATTRIBUTE_THRESHOLDS.findLastIndex((need) => points >= need));
}

export function attributeBonus(row, effect) {
  const entry = EFFECTS[effect];
  return entry ? entry.values[attributeRank(row?.[entry.stat])] : 0;
}

export const maxAttributeBonus = (effect) => EFFECTS[effect]?.values.at(-1) ?? 0;

export function attributeInfo(row, stat) {
  const track = ATTRIBUTE_TRACKS[stat];
  const points = row[stat] ?? 0;
  const rank = attributeRank(points);
  return {
    stat, points, level: rank + 1, name: track.names[rank],
    start: ATTRIBUTE_THRESHOLDS[rank], next: ATTRIBUTE_THRESHOLDS[rank + 1] ?? null,
    effects: Object.fromEntries(Object.entries(track.effects).map(([key, values]) => [key, values[rank]])),
    passives: track.passives.map((passive) => ({ ...passive, unlocked: rank + 1 >= passive.level, need: ATTRIBUTE_THRESHOLDS[passive.level - 1] })),
  };
}

/** Một số hiệu ứng dùng tỉ lệ tương đối, một số cộng trực tiếp điểm phần trăm. */
export const ATTRIBUTE_EFFECT_LABELS = {
  chatQi: 'linh khí chat', learn: 'thuần thục & EXP nghề', craftChance: 'tỉ lệ luyện thành công (điểm %)',
  autoBrew: 'tần suất tự luyện đan', craftSpeed: 'giảm thời gian luyện đan/khí',
  voiceQi: 'linh khí voice', maxWill: 'tinh lực tối đa', willRegen: 'tốc độ hồi tinh lực',
  autoJourney: 'tần suất tự lịch luyện', journeyCost: 'giảm tinh lực mỗi chuyến', allQi: 'tốc độ tu luyện chung',
  fortuneRate: 'cơ duyên, thương nhân, gặp NPC & thiên phú', breakthrough: 'tỉ lệ đột phá (điểm %)',
  lootChance: 'cơ hội nhận chiến lợi phẩm lịch luyện', woeAvoid: 'giảm tỉ lệ kiếp nạn',
  hp: 'HP tối đa', lossReduction: 'giảm linh khí mất', ward: 'khiên đầu trận theo HP tối đa',
  wearReduction: 'giảm hao mòn trang bị', willLossReduction: 'giảm tinh lực mất do thất bại/kiếp nạn',
};

export function attributeEffectText(effect, value) {
  const amount = effect === 'maxWill' ? value : Math.round(value * 1000) / 10;
  const label = ATTRIBUTE_EFFECT_LABELS[effect];
  const display = `${amount.toLocaleString('vi-VN')}${effect === 'maxWill' ? '' : '%'}`;
  return label.startsWith('giảm ') ? `giảm ${display} ${label.slice(5)}` : `+${display} ${label}`;
}

export const extraLootChance = (row, base) => Math.min(1, base * (1 + attributeBonus(row, 'lootChance')));
export const reducedWillLoss = (row, amount) => Math.max(0, Math.round(amount * (1 - attributeBonus(row, 'willLossReduction'))));
