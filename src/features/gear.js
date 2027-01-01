import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import {
  ALL_SLOTS,
  LURES,
  SLOTS,
  gearCost,
  gearName,
  gradeName,
  lureCapacity,
  maxDurability,
  pieceBonus,
  pieceCapacity,
  realmNeed,
  repairCost,
  sellPrice,
  shopPiece,
  slotCost,
  slotLevel,
} from '../rules/gear.js';
import { ITEMS, itemLabel } from '../rules/items.js';
import { flyingSwordResonates, hiddenStatText, isFlyingSword } from '../rules/flying-swords.js';
import { REALMS } from '../rules/realms.js';
import { resonates, spiritOf, spiritText } from '../rules/weapons.js';
import { EPHEMERAL, button, row } from './api.js';

const MAX_OPTIONS = 25; // giới hạn menu của Discord
const STAT = {
  hp: 'HP',
  attack: 'công',
  defense: 'thủ',
  haste: 'tốc đánh',
  dodge: 'né đòn',
  guard: 'giảm thương',
  crit: 'chí mạng',
  energy: 'linh lực',
  speed: 'tốc độ tu luyện',
  maxWill: 'tinh lực tối đa',
  journeyCost: 'tinh lực lịch luyện',
  willRegen: 'hồi tinh lực',
};
const MISSING = {
  ore: `Không đủ ${itemLabel('huyen_thiet')}, nhặt thêm khi lịch luyện.`,
  poor: 'Không đủ linh thạch.',
  max: 'Đã đạt cấp tối đa.',
  none: 'Không còn món này.',
  full: 'Túi không đủ chỗ. Hãy dùng hoặc bán bớt đồ trước.',
};
const decimal = (value) => number(Math.round(value * 10) / 10);
function formatStat(key, value) {
  if (key === 'maxWill') return `+${number(Math.round(value))} ${STAT[key]}`;
  if (key === 'journeyCost') return `-${decimal(value * 100)}% ${STAT[key]}`;
  if (key === 'willRegen') return `+${decimal(value * 100)}% ${STAT[key]}`;
  return `+${decimal(value)}% ${STAT[key]}`;
}
/** Tác dụng của một món nếu `person` mặc nó. */
export const effectLine = (person, item) =>
  SLOTS[item.slot].capacity
    ? `sức chứa +${pieceCapacity(person, item)}`
    : Object.entries(pieceBonus(person, item)).map(([key, value]) => formatStat(key, value)).join(', ');

/** Trang bị: xem, mặc, tháo, nâng cấp, sửa và bán. Mọi trang đều chỉ chủ nhân thấy. */
export function createGear({ store, api }) {
  const menu = (action, placeholder, options) =>
    options.length
      ? [row({ type: 3, custom_id: `gear:${action}`, placeholder, options: options.slice(0, MAX_OPTIONS), min_values: 1, max_values: 1 })]
      : [];

  /** Các dòng thêm của vũ khí hoặc phi kiếm đang dùng: cộng hưởng, linh tính và chỉ số ẩn. */
  function weaponLines(person, item) {
    const spirit = spiritOf(item);
    if (item.model && isFlyingSword(item.model)) {
      const hidden = hiddenStatText(item);
      return [
        ...(flyingSwordResonates(person, item.model) ? [`└ Cộng hưởng với công pháp chủ tu, mạnh ×${number(config.flyingSword.resonance)}`] : []),
        ...(spirit ? [`└ Linh tính **${spirit.name}**${spirit.next ? ` ${spirit.exp}/${spirit.next}` : ''}`] : []),
        ...(hidden ? [`└ Chỉ số ẩn: ${hidden}`] : []),
      ];
    }
    return [
      ...(item.model && resonates(person, item.model) ? [`└ Cộng hưởng với công pháp chủ tu, mạnh ×${number(config.weapon.resonance)}`] : []),
      ...(spirit ? [`└ Linh tính **${spirit.name}**${spirit.next ? ` ${spirit.exp}/${spirit.next}` : ''}: ${spiritText(item)}`] : []),
    ];
  }
  const wearText = (item) => `độ bền ${item.durability}/${maxDurability(item)}`;
  const price = ({ points, ore }) => `${number(points)} linh thạch, ${ore} ${ITEMS.huyen_thiet.name}`;

  function view(guildId, userId, note = '') {
    const { row: person, worn, loose, used, capacity, ore, lures } = store.gear(guildId, userId);
    const { points } = store.getMember(guildId, userId);
    const { maxLevel } = config.gear;
    const lines = Object.entries(SLOTS).map(([slot, { name, emoji }]) => {
      const item = worn.find((one) => one.slot === slot);
      const head = `${emoji} **${name}** (ô cấp ${slotLevel(person, slot)})`;
      if (!item) return `${head}: trống`;
      const state = item.durability ? effectLine(person, item) : '**hỏng, mất tác dụng**';
      return `${head}: ${gearName(item)}, ${gradeName(item)}\n${[`└ ${state}, ${wearText(item)}`, ...weaponLines(person, item)].join('\n')}`;
    });
    const lure = person.lure_count ? `${itemLabel(LURES[person.lure])} ` : '';
    lines.push(`${ALL_SLOTS.dan.emoji} **${ALL_SLOTS.dan.name}** (ô cấp ${slotLevel(person, 'dan')}): ${lure}${person.lure_count}/${lureCapacity(person)}`);
    const repair = worn.reduce((sum, item) => sum + repairCost(item), 0);

    const wearable = [
      ...lures.map(({ item, count }) => ({ label: `Lắp ${ITEMS[item].name}`, value: `lure:${item}`, description: `Có ${count} viên`, emoji: { name: ITEMS[item].emoji } })),
      ...loose.map((item) => ({ label: gearName(item), value: `gear:${item.id}`, description: `${realmNeed(item) > person.realm ? `🔒 Cần ${REALMS[realmNeed(item)].name}. ` : ''}${gradeName(item)}, ${item.durability ? effectLine(person, item) : 'đã hỏng'}, ${wearText(item)}`.slice(0, 100) })),
    ];
    const upgrades = [
      ...worn.filter(({ level }) => level < maxLevel).map((item) => ({ label: `Nâng ${gearName(item)} lên +${item.level + 1}`, value: `gear:${item.slot}`, description: price(gearCost(item)) })),
      ...Object.entries(ALL_SLOTS)
        .filter(([slot]) => slotLevel(person, slot) < maxLevel)
        .map(([slot, { name, emoji }]) => ({ label: `Nâng ô ${name} lên cấp ${slotLevel(person, slot) + 1}`, value: `slot:${slot}`, description: price(slotCost(slotLevel(person, slot))), emoji: { name: emoji } })),
    ];
    const removable = [
      ...worn.map((item) => ({ label: `Tháo ${gearName(item)}`, value: item.slot })),
      ...(person.lure_count ? [{ label: `Tháo ${ITEMS[LURES[person.lure]].name}`, value: 'dan' }] : []),
    ];
    const sellable = loose.map((item) => ({ label: `Bán ${gearName(item)}`, value: String(item.id), description: `${gradeName(item)}, được ${number(sellPrice(item))} linh thạch` }));
    return {
      embeds: [
        {
          color: COLOR,
          title: '🧰 Trang bị',
          description: [
            ...(note ? [`${note}\n`] : []),
            ...lines,
            `\n📦 Sức chứa: **${number(used)}/${number(capacity)}** (đồ đang mặc không tính)`,
            `💎 **${number(points)}** linh thạch, ${itemLabel('huyen_thiet')} **${number(ore)}**`,
            `Mỗi cấp trang bị tăng ${config.gear.levelBonus * 100}% tác dụng, mỗi cấp ô tăng ${config.gear.slotBonus * 100}% (ô đan: thêm 1 viên). Cấp ô giữ mãi, kể cả khi mất đồ.`,
          ].join('\n'),
        },
      ],
      components: [
        ...menu('wear', 'Mặc trang bị hoặc lắp đan', wearable),
        ...menu('up', 'Nâng cấp trang bị hoặc ô', upgrades),
        ...menu('off', 'Tháo ra', removable),
        ...menu('sell', 'Bán trang bị không mặc', sellable),
        row(button('gear:fix', repair ? `Sửa hết (${number(repair)} linh thạch)` : 'Trang bị còn nguyên vẹn', 'success', !repair)),
      ],
    };
  }

  const actions = {
    wear(guildId, userId, value) {
      const [type, id] = value.split(':');
      if (type === 'lure') {
        const { status, count } = store.loadLure(guildId, userId, id);
        return status === 'ok' ? `Đã lắp ${count} ${itemLabel(id)}.` : status === 'full' ? 'Ô đan đã đầy, hoặc túi không đủ chỗ để đổi loại đan.' : MISSING[status];
      }
      const { status, item } = store.wearGear(guildId, userId, id);
      if (status === 'realm') return `**${gearName(item)}** cần cảnh giới **${REALMS[realmNeed(item)].name}** mới dùng được.`;
      return status === 'ok' ? `Đã mặc **${gearName(item)}**.` : MISSING[status];
    },
    off(guildId, userId, slot) {
      const { status } = store.takeOff(guildId, userId, slot);
      return status === 'ok' ? 'Đã tháo và cất vào túi.' : MISSING[status];
    },
    up(guildId, userId, value) {
      const [type, slot] = value.split(':');
      if (type === 'slot') {
        const { status, level } = store.upgradeSlot(guildId, userId, slot);
        return status === 'ok' ? `Ô **${ALL_SLOTS[slot].name}** đã lên cấp **${level}**.` : MISSING[status];
      }
      const { status, item } = store.upgradeGear(guildId, userId, slot);
      return status === 'ok' ? `Đã nâng lên **${gearName(item)}**.` : MISSING[status];
    },
    sell(guildId, userId, id) {
      const { status, item, points } = store.sellGear(guildId, userId, id);
      return status === 'ok' ? `Đã bán **${gearName(item)}**, được **${number(points)} linh thạch**.` : MISSING[status];
    },
    fix(guildId, userId) {
      const { status, cost } = store.repairGear(guildId, userId);
      return { ok: `Đã sửa hết trang bị, tốn **${number(cost)} linh thạch**.`, poor: MISSING.poor, none: 'Không có gì cần sửa.' }[status];
    },
  };

  return {
    async open(interaction) {
      await api.reply(interaction, { ...view(interaction.guild_id, interaction.member.user.id), flags: EPHEMERAL });
    },

    async act(interaction, action, slot) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      if (action === 'buy') {
        // Bấm từ cửa hàng nên trả lời bằng tin mới.
        const { status } = store.buyGear(guildId, userId, slot);
        await api.whisper(interaction, status === 'ok' ? `Đã mua **${gearName(shopPiece(slot))}**. Mặc ở \`/trangbi\`.` : MISSING[status]);
        return;
      }
      if (!Object.hasOwn(actions, action)) return;
      const note = actions[action](guildId, userId, interaction.data.values?.[0]);
      await api.update(interaction, view(guildId, userId, note));
    },
  };
}
