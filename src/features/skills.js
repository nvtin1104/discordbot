import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { priceFor } from '../rules/renown.js';
import { SKILLS, SKILL_TYPES, fitsTechnique, isPassive, priceOf, skillExpOf, skillLabel, skillText } from '../rules/skills.js';
import { ELEMENTS, TECHNIQUES, levelOf, techniqueLabel } from '../rules/techniques.js';
import { row } from './api.js';

const EPHEMERAL = 64;

/** Xem, lắp và mua kỹ năng. */
export function createSkills({ store, api }) {
  const choice = (key, description, chosen = false) => ({
    label: SKILLS[key].name,
    value: key,
    description: description.slice(0, 100),
    default: chosen,
  });
  const select = (customId, placeholder, options) =>
    row({ type: 3, custom_id: customId, placeholder, options, min_values: 1, max_values: 1 });

  function view(guildId, userId, note = '') {
    const { row: person, known, slots } = store.skills(guildId, userId);
    const { technique } = person;
    const { points } = store.getMember(guildId, userId);
    const { element } = TECHNIQUES[technique];
    const usable = known.filter(({ key }) => fitsTechnique(key, technique));
    const active = usable.filter(({ key }) => !isPassive(key));
    const owned = new Set(known.map(({ key }) => key));
    const goods = Object.keys(SKILLS).filter((key) => priceOf(key) && !owned.has(key) && fitsTechnique(key, technique));
    const next = config.skill.slotLevels[slots.length];
    const lines = usable.map(({ key, exp, level }) => {
      if (isPassive(key)) return `${skillLabel(key)} (Bị động): ${skillText(key)}`;
      const progress = level < config.skill.maxLevel ? `, thuần thục ${number(exp)}/${number(skillExpOf(level + 1))}` : '';
      return `${skillLabel(key)} **cấp ${level}** (${SKILL_TYPES[SKILLS[key].type].name}${progress}): ${skillText(key, level)}`;
    });
    const hidden = known.length - usable.length;
    return {
      embeds: [
        {
          color: COLOR,
          title: '✨ Kỹ năng',
          description: [
            ...(note ? [`${note}\n`] : []),
            `Công pháp chủ tu: **${techniqueLabel(technique)}** cấp ${levelOf(person.technique_exp)}, dùng được kỹ năng ${element ? `hệ ${ELEMENTS[element].name} và vô hệ` : 'vô hệ'}.`,
            `💎 Hiện có: **${number(points)} linh thạch**\n`,
            '__Đang lắp__',
            ...slots.map((key, index) => `Ô ${index + 1}: ${key ? skillLabel(key) : 'trống'}`),
            ...(slots.every((key) => !key) ? [`Chưa lắp gì nên dùng ${skillLabel('vo_1')}.`] : []),
            ...(next ? [`Ô tiếp theo mở khi công pháp đạt cấp ${next}.`] : []),
            '\n__Đã học, dùng được__',
            ...lines,
            ...(hidden ? [`Còn ${hidden} kỹ năng khác hệ, đổi công pháp để dùng.`] : []),
            `\nKỹ năng đang lắp lên cấp cùng công pháp, tối đa bằng nửa cấp công pháp. Bị động học là có tác dụng, không chiếm ô. Kỹ năng phụ và tuyệt kỹ học từ Ngọc Giản.`,
          ].join('\n'),
        },
      ],
      components: [
        ...slots.map((equipped, index) =>
          select(
            `kynang:slot:${index + 1}`,
            `Ô ${index + 1}: chọn kỹ năng`,
            active.map(({ key, level }) => choice(key, skillText(key, level), key === equipped)),
          ),
        ),
        ...(goods.length
          ? [select('kynang:buy', 'Mua kỹ năng', goods.map((key) => choice(key, `${number(priceFor(person, priceOf(key)))} linh thạch: ${skillText(key)}`)))]
          : []),
      ],
    };
  }

  return {
    async open(interaction) {
      await api.reply(interaction, { ...view(interaction.guild_id, interaction.member.user.id), flags: EPHEMERAL });
    },

    async act(interaction, action, slot) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      const key = interaction.data.values?.[0];
      const status = action === 'buy' ? store.buySkill(guildId, userId, key) : store.equipSkill(guildId, userId, Number(slot), key);
      const notes =
        action === 'buy'
          ? {
              ok: () => `Đã học **${SKILLS[key].name}**.`,
              poor: () => `Không đủ linh thạch, cần **${number(priceFor(store.getCultivator(guildId, userId), priceOf(key)))}**.`,
              known: () => 'Bạn đã biết kỹ năng này.',
              none: () => 'Kỹ năng này không bán.',
            }
          : {
              ok: () => `Đã lắp **${SKILLS[key].name}** vào ô ${slot}.`,
              none: () => 'Bạn chưa học kỹ năng này.',
              element: () => 'Kỹ năng này khác hệ với công pháp chủ tu.',
              slot: () => 'Ô này chưa mở.',
            };
      await api.update(interaction, view(guildId, userId, notes[status]()));
    },
  };
}
