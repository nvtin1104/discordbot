import { FORMULAS, alchemyLevel, brewChance, brewGrades } from '../alchemy.js';
import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { ITEMS, itemLabel } from '../items.js';
import { button, row } from './api.js';

const EPHEMERAL = 64;
const percent = (value) => `${Math.round(value * 100)}%`;
const plain = (recipe) => ITEMS[recipe].name.replace(/ phẩm 1$/, '');
const costText = ({ items, points }) =>
  [...Object.entries(items).map(([item, count]) => `${count} ${ITEMS[item].name}`), `${number(points)} linh thạch`].join(', ');

/** Tỉ lệ ra từng phẩm khi thành công, phẩm cao trước, chỉ nêu những phẩm đáng kể. */
export function gradeText(level) {
  const grades = brewGrades(level);
  const total = grades.reduce((sum, [, weight]) => sum + weight, 0);
  return grades
    .toReversed()
    .slice(0, 4)
    .map(([grade, weight]) => `phẩm ${grade} ${percent(weight / total)}`)
    .join(', ');
}

/** Luyện đan bằng nguyên liệu trong túi. */
export function createAlchemy({ store, api }) {
  function view(guildId, userId, note = '', last = null) {
    const { alchemy_exp: exp } = store.getCultivator(guildId, userId);
    const have = Object.fromEntries(store.bag(guildId, userId).map(({ item, count }) => [item, count]));
    const level = alchemyLevel(exp);
    const next = config.alchemy.levelExp[level];
    const materials = [...new Set(Object.values(FORMULAS).flatMap(({ items }) => Object.keys(items)))];
    return {
      embeds: [
        {
          color: COLOR,
          title: '⚗️ Luyện đan',
          description: [
            ...(note ? [`${note}\n`] : []),
            `Đan sư cấp **${level}/${config.alchemy.levelExp.length}**, kinh nghiệm ${next ? `${number(exp)}/${number(next)}` : `${number(exp)} (cao nhất)`}`,
            `Thành công thì ra: ${gradeText(level)}`,
            `💎 **${number(store.getMember(guildId, userId).points)}** linh thạch, ${materials.map((item) => `${itemLabel(item)} **${number(have[item] ?? 0)}**`).join(', ')}`,
            '\n__Đan phương__',
            ...Object.entries(FORMULAS).map(
              ([key, formula]) => `${ITEMS[key].emoji} **${plain(key)}**${formula.count > 1 ? ` ×${formula.count}` : ''}: ${costText(formula)}. Thành công ${percent(brewChance(key, level))}`,
            ),
            `\nLuyện hỏng thì mất nguyên liệu nhưng vẫn được kinh nghiệm. ${itemLabel('linh_thao')} mua ở \`/cuahang\` hoặc nhặt được, nguyên liệu khác đến từ lịch luyện và cơ duyên.`,
          ].join('\n'),
        },
      ],
      components: [
        row({
          type: 3,
          custom_id: 'luyendan:pick',
          placeholder: 'Luyện 1 mẻ',
          min_values: 1,
          max_values: 1,
          options: Object.entries(FORMULAS).map(([key, formula]) => ({
            label: plain(key),
            value: key,
            description: costText(formula).slice(0, 100),
            emoji: { name: ITEMS[key].emoji },
          })),
        }),
        ...(last
          ? [row(...[1, config.alchemy.maxBatch].map((count) => button(`luyendan:go:${last}:${count}`, `Luyện ${count} mẻ ${plain(last)}`, 'secondary')))]
          : []),
      ],
    };
  }

  return {
    async open(interaction) {
      await api.reply(interaction, { ...view(interaction.guild_id, interaction.member.user.id), flags: EPHEMERAL });
    },

    /** Từ menu (đan nằm trong values) hoặc từ nút luyện tiếp (đan và số mẻ nằm trong custom_id). */
    async act(interaction, action, picked, times) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      const recipe = action === 'pick' ? interaction.data.values[0] : picked;
      const count = action === 'pick' ? 1 : Number(times);
      const { status, made, failed, exp, before, level } = store.brew(guildId, userId, recipe, count);
      if (status === 'none') {
        await api.update(interaction, view(guildId, userId, 'Không có đan phương này.'));
        return;
      }
      const notes = {
        items: () => `Không đủ nguyên liệu cho ${count} mẻ ${plain(recipe)}: mỗi mẻ cần ${costText(FORMULAS[recipe])}.`,
        poor: () => `Không đủ linh thạch cho ${count} mẻ ${plain(recipe)}.`,
        full: () => 'Túi không đủ chỗ, hãy dùng hoặc bán bớt ở `/tuido`.',
        ok: () =>
          [
            ...Object.entries(made).map(([item, amount]) => `🎉 Ra lò **${amount} ${itemLabel(item)}**: ${ITEMS[item].note}.`),
            ...(failed ? [`💥 Hỏng **${failed}** mẻ.`] : []),
            `+${exp} kinh nghiệm luyện đan.${level > before ? ` 🆙 Lên **đan sư cấp ${level}**!` : ''}`,
          ].join('\n'),
      };
      await api.update(interaction, view(guildId, userId, notes[status](), recipe));
    },
  };
}
