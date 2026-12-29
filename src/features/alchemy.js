import { FORMULAS, alchemyLevel, bonusChance, brewChance, brewGrades, formulaLabel, isFormula, pillName, rarityOf } from '../alchemy.js';
import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { ITEMS, itemLabel } from '../items.js';
import { willOf } from '../journeyStore.js';
import { button, row } from './api.js';

const EPHEMERAL = 64;
const PAGE = 8;
const percent = (value) => `${Math.round(value * 100)}%`;
const label = (recipe) => `${ITEMS[recipe].emoji} ${pillName(recipe)}`;
const costText = (recipe, stock) =>
  Object.entries(FORMULAS[recipe].items)
    .map(([item, count]) => `${stock ? `${number(stock[item] ?? 0)}/` : ''}${count} ${ITEMS[item].name}`)
    .join(', ');

/** Một đan phương vừa nhận, dùng khi kể chuyện. */
export const learnedText = ({ formula, known }) =>
  `**${formulaLabel(formula)}** (${known ? `đã biết nên thêm ${config.alchemy.readExp} thông thạo` : 'tự học'})`;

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

/** Kể kết quả một lần luyện: các dòng để hiện. */
function resultLines({ recipe, made, failed, bonus, exp, before, level, mastery }) {
  return [
    ...Object.entries(made).map(([item, amount]) => `🎉 Ra lò **${amount} ${itemLabel(item)}**: ${ITEMS[item].note}.`),
    ...(bonus ? [`✨ Tay nghề cao, thêm được **${bonus}** viên.`] : []),
    ...(failed ? [`💥 Nổ lò, hỏng **${failed}** mẻ ${pillName(recipe)}, mất nguyên liệu.`] : []),
    `+${exp} kinh nghiệm luyện đan.`,
    ...(level > before.level ? [`🆙 Lên **đan sư phẩm ${level}**!`] : []),
    ...(mastery > before.mastery ? [`🆙 Đan phương ${pillName(recipe)} đạt **${config.alchemy.masteryNames[mastery - 1]}**!`] : []),
  ];
}
/** Một dòng cho nhật ký. */
function gist({ recipe, made, failed, level, before }) {
  const pills = Object.entries(made).map(([item, amount]) => `${amount} ${itemLabel(item)}`);
  return [
    `luyện ${label(recipe)}`,
    pills.length ? `ra **${pills.join(', ')}**` : '',
    failed ? `hỏng ${failed} mẻ` : '',
    level > before.level ? `lên **đan sư phẩm ${level}**` : '',
  ].filter(Boolean).join(', ');
}

/** Luyện đan: tự diễn ra khi tu luyện, hoặc bấm tay ở /luyendan. */
export function createAlchemy({ store, api, heaven }) {
  function view(guildId, userId, note = '', page = 0, last = null) {
    const { row: person, known } = store.formulas(guildId, userId);
    const stock = Object.fromEntries(store.bag(guildId, userId).map(({ item, count }) => [item, count]));
    const { alchemy_exp: exp, brew_off: off } = person;
    const { levelExp, masteryExp, masteryNames } = config.alchemy;
    const level = alchemyLevel(exp);
    const next = levelExp[level];
    const will = willOf(person, Date.now());
    const { used, capacity } = store.gear(guildId, userId);
    const pages = Math.ceil(known.length / PAGE);
    const at = Math.min(Math.max(0, page), pages - 1);
    const shown = known.slice(at * PAGE, (at + 1) * PAGE);
    const materials = [...new Set(Object.values(FORMULAS).flatMap(({ items }) => Object.keys(items)))].filter((item) => stock[item]);
    const line = ({ key, exp: used, mastery }) => {
      const { level: need, count } = FORMULAS[key];
      const { emoji, will: cost } = rarityOf(key);
      const more = bonusChance(key, level, mastery);
      const goal = masteryExp[mastery];
      return [
        `${emoji} **${label(key)}**${count > 1 ? ` ×${count}` : ''}: ${costText(key, stock)}, ${cost} tinh lực`,
        level < need
          ? `  🔒 Cần đan sư phẩm ${need}`
          : `  Thành công ${percent(brewChance(key, level, mastery))}${more ? `, ${percent(more)} thêm 1 viên` : ''}. ${masteryNames[mastery - 1]}${goal ? ` ${number(used)}/${number(goal)}` : ''}`,
      ].join('\n');
    };
    return {
      embeds: [
        {
          color: COLOR,
          title: '⚗️ Luyện đan',
          description: [
            ...(note ? [`${note}\n`] : []),
            `**Đan sư phẩm ${level}/${levelExp.length}**, kinh nghiệm ${next ? `${number(exp)}/${number(next)}` : `${number(exp)} (cao nhất)`}. 💪 Tinh lực **${will.now}/${will.max}**`,
            `Đan 9 phẩm ra lò: ${gradeText(level)}`,
            `Tự luyện khi tu luyện: **${off ? 'đang tắt' : 'đang bật'}**, tự chừa nguyên liệu cho lần đột phá tới`,
            ...(!off && capacity - used < 2 ? ['⚠️ Túi gần đầy nên chưa tự luyện được, hãy dùng hoặc bán bớt ở `/tuido`'] : []),
            `Nguyên liệu: ${materials.map((item) => `${itemLabel(item)} **${number(stock[item])}**`).join(', ') || 'chưa có'}`,
            `\n__Đan phương đã biết: ${known.length}/${Object.keys(FORMULAS).length}__${pages > 1 ? ` (trang ${at + 1}/${pages})` : ''}`,
            ...shown.map(line),
            '\nĐan phương và dược liệu gặp khi lịch luyện, mua của thương nhân hoặc đấu giá. Hỏng thì mất nguyên liệu nhưng vẫn tăng kinh nghiệm và thông thạo.',
          ].join('\n').slice(0, 4096),
        },
      ],
      components: [
        row({
          type: 3,
          custom_id: `luyendan:pick:${at}`,
          placeholder: 'Luyện 1 mẻ',
          min_values: 1,
          max_values: 1,
          options: shown.map(({ key }) => ({
            label: pillName(key),
            value: key,
            description: costText(key).slice(0, 100),
            emoji: { name: ITEMS[key].emoji },
          })),
        }),
        ...(last && isFormula(last)
          ? [row(...[1, config.alchemy.maxBatch].map((count) => button(`luyendan:go:${last}:${count}:${at}`, `Luyện ${count} mẻ ${pillName(last)}`, 'secondary')))]
          : []),
        row(
          button(`luyendan:page:${at - 1}`, 'Trang trước', 'secondary', at === 0),
          button(`luyendan:page:${at + 1}`, 'Trang sau', 'secondary', at >= pages - 1),
          button(`luyendan:auto:${off ? 'on' : 'off'}:${at}`, off ? 'Bật tự luyện' : 'Tắt tự luyện', off ? 'success' : 'secondary'),
        ),
      ],
    };
  }

  async function brew(interaction, recipe, count, page) {
    const { guild_id: guildId, member } = interaction;
    const userId = member.user.id;
    const result = store.brew(guildId, userId, recipe, count, Date.now());
    const notes = {
      none: () => 'Bạn chưa biết đan phương này.',
      level: () => `Luyện ${pillName(recipe)} cần **đan sư phẩm ${FORMULAS[recipe].level}**.`,
      items: () => `Không đủ nguyên liệu cho ${count} mẻ ${pillName(recipe)}: mỗi mẻ cần ${costText(recipe)}.`,
      will: () => `Không đủ tinh lực cho ${count} mẻ ${pillName(recipe)}: mỗi mẻ tốn ${rarityOf(recipe).will}.`,
      full: () => 'Túi không đủ chỗ, hãy dùng hoặc bán bớt ở `/tuido`.',
      ok: () => resultLines(result).join('\n'),
    };
    await api.update(interaction, view(guildId, userId, notes[result.status](), page, result.status === 'none' ? null : recipe));
    if (result.status === 'ok') await heaven.note(guildId, userId, `⚗️ ${gist(result)}`);
  }

  return {
    async open(interaction) {
      await api.reply(interaction, { ...view(interaction.guild_id, interaction.member.user.id), flags: EPHEMERAL });
    },

    /** Menu (đan nằm trong values), nút luyện tiếp, nút đổi trang và nút bật tắt tự luyện. */
    async act(interaction, action, ...rest) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      const pageOf = (value) => (Number.isInteger(Number(value)) ? Number(value) : 0);
      if (action === 'pick') return brew(interaction, interaction.data.values[0], 1, pageOf(rest[0]));
      if (action === 'go') return brew(interaction, rest[0], Number(rest[1]), pageOf(rest[2]));
      if (action === 'auto') {
        store.setAutoBrew(guildId, userId, rest[0] === 'on');
        return api.update(interaction, view(guildId, userId, rest[0] === 'on' ? 'Đã bật tự luyện đan.' : 'Đã tắt tự luyện đan.', pageOf(rest[1])));
      }
      return api.update(interaction, view(guildId, userId, '', pageOf(rest[0])));
    },

    /** Gọi khi một người vừa nhắn tin hoặc treo voice, đủ đan phương và nguyên liệu thì thỉnh thoảng tự luyện một mẻ. */
    async wander(guildId, userId, source, now, channelId) {
      const result = store.autoBrew(guildId, userId, source, now);
      if (!result) return;
      const { will, recipe } = result;
      const description = [
        `<@${userId}> vừa tu luyện vừa khai lò luyện **${label(recipe)}**.`,
        ...resultLines(result),
        '',
        `💪 Tinh lực: **${will.now}/${will.max}** (mẻ này tốn ${rarityOf(recipe).will})`,
      ].join('\n');
      const title = result.failed ? '💥 Luyện đan thất bại' : '⚗️ Luyện đan thành công';
      await heaven.tell(guildId, userId, `⚗️ tự ${gist(result)}`, { embeds: [{ color: COLOR, title, description }] }, channelId);
    },
  };
}
