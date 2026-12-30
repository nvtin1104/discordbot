import { config } from '../config.js';
import { COLOR, number } from '../format.js';
import { ITEMS, itemLabel } from '../rules/items.js';
import { ROOTS, ROOT_GRADES, rootLabel, rootSpeed } from '../rules/realms.js';
import { RECIPES, applyChange, changeText, changesOf, costOf, costText } from '../rules/roots.js';
import { TECHNIQUES, fitOf } from '../rules/techniques.js';
import { button, row } from './api.js';

const EPHEMERAL = 64;
const describe = (person) =>
  `**${rootLabel(person)}**: tốc độ ×${number(rootSpeed(person))}, ${TECHNIQUES[person.technique].name} phát huy ${Math.round(fitOf(person.technique, person.elements) * 100)}%`;

/** Xem linh căn và dùng phương thuốc để thay đổi. */
export function createRoots({ store, api }) {
  function view(guildId, userId, note = '') {
    const { row: person, recipes, items } = store.roots(guildId, userId);
    const have = (item) => items[item] ?? 0;
    const ready = (recipe) =>
      recipes.includes(recipe) &&
      costOf(person, recipe) !== null &&
      have(RECIPES[recipe].item) >= costOf(person, recipe) &&
      have('yeu_dan') >= config.root.cores;
    const options = changesOf(person).filter((change) => ready(change.split(':')[0]));
    const lines = Object.entries(RECIPES).map(([key, { name, emoji, item, note: what }]) => {
      if (!recipes.includes(key)) return `🔒 **${name}**: ${what}. Chưa học.`;
      const cost = costOf(person, key);
      const need = cost === null ? 'linh căn hiện tại không cần nữa' : `cần ${costText(person, key)}`;
      return `${emoji} **${name}**: ${what}, ${need}. Đang có ${number(have(item))} ${itemLabel(item)}.`;
    });
    return {
      embeds: [
        {
          color: COLOR,
          title: '🌱 Linh căn',
          description: [
            ...(note ? [`${note}\n`] : []),
            describe(person),
            `Phẩm cấp: ${ROOT_GRADES.map(({ name, speed }) => `${name} ×${number(speed)}`).join(', ')}.`,
            `Số hệ: ${ROOTS.map(({ name, speed }) => `${name} ×${number(speed)}`).join(', ')}.`,
            '\n__Phương thuốc__',
            ...lines,
            `\n🔮 Yêu Đan đang có: ${number(have('yeu_dan'))}.`,
            `Linh căn chỉ thay đổi được nhờ cơ duyên và phương thuốc. Phương thuốc học từ ${itemLabel('dan_phuong')}; cổ phương và dị vật rơi ở cơ duyên, bí cảnh và Yêu Vương.`,
          ].join('\n'),
        },
      ],
      components: options.length
        ? [
            row({
              type: 3,
              custom_id: 'linhcan:pick',
              placeholder: 'Luyện phương thuốc',
              min_values: 1,
              max_values: 1,
              options: options.map((change) => ({
                label: changeText(change),
                value: change,
                description: `Tốn ${costText(person, change.split(':')[0])}`.slice(0, 100),
              })),
            }),
          ]
        : [],
    };
  }

  return {
    async open(interaction) {
      await api.reply(interaction, { ...view(interaction.guild_id, interaction.member.user.id), flags: EPHEMERAL });
    },

    /** `pick` hỏi lại trước khi luyện, `do` luyện thật, `back` quay về. */
    async act(interaction, action, ...rest) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      if (action === 'pick') {
        const change = interaction.data.values[0];
        const person = store.getCultivator(guildId, userId);
        const next = applyChange(person, change);
        if (!next) {
          await api.update(interaction, view(guildId, userId, 'Linh căn đã thay đổi, hãy chọn lại.'));
          return;
        }
        const recipe = change.split(':')[0];
        const waiting = store.offers(guildId, userId, Date.now()).some(({ kind }) => kind === 'root');
        await api.update(interaction, {
          embeds: [
            {
              color: COLOR,
              title: `${RECIPES[recipe].emoji} ${changeText(change)}`,
              description: [
                `Hiện tại: ${describe(person)}`,
                `Sau khi luyện: ${describe({ ...person, ...next })}`,
                `Tốn: ${costText(person, recipe)}`,
                ...(waiting ? ['⚠️ Cơ duyên linh căn đang chờ của bạn sẽ tan biến, vì nó tính theo linh căn hiện tại.'] : []),
              ].join('\n'),
            },
          ],
          components: [
            row(button(`linhcan:do:${change}`, 'Luyện', 'success'), button('linhcan:back', 'Quay lại', 'secondary')),
          ],
        });
        return;
      }
      if (action !== 'do') {
        await api.update(interaction, view(guildId, userId));
        return;
      }
      const { status, row: person } = store.refineRoot(guildId, userId, rest.join(':'));
      const notes = {
        ok: () => `🎉 Luyện thành công, linh căn mới: **${rootLabel(person)}**!`,
        recipe: () => 'Bạn chưa học phương thuốc này.',
        poor: () => 'Không đủ dị vật hoặc Yêu Đan.',
        none: () => 'Linh căn đã thay đổi, hãy chọn lại.',
      };
      await api.update(interaction, view(guildId, userId, notes[status]()));
    },
  };
}
