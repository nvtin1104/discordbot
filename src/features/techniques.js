import { config } from '../config.js';
import { COLOR, durationText, number } from '../format.js';
import { priceFor } from '../rules/renown.js';
import { rootLabel } from '../rules/realms.js';
import { physiqueOf } from '../rules/physiques.js';
import { slotsOf, skillLabel } from '../rules/skills.js';
import { ELEMENTS, GRADES, TECHNIQUES, bonusOf, expOf, fitOf, techniqueLabel } from '../rules/techniques.js';
import { row } from './api.js';

const EPHEMERAL = 64;
const LABELS = { speed: 'tốc độ', attack: 'công', defense: 'thủ', hp: 'HP', energy: 'linh lực', dodge: 'né đòn', guard: 'giảm thương' };
const forSale = Object.keys(TECHNIQUES).filter((key) => TECHNIQUES[key].grade === 'hoang');

/** Xem, đổi và mua công pháp. */
export function createTechniques({ store, api }) {
  const effects = (key, elements, exp) =>
    Object.entries(bonusOf(key, elements, exp))
      .filter(([, value]) => value > 0)
      .map(([name, value]) => `+${value.toLocaleString('vi-VN', { maximumFractionDigits: value < 5 ? 1 : 0 })}% ${LABELS[name]}`)
      .join(', ') || 'công pháp cơ bản, không cộng thêm';

  const choice = (key, description) => ({
    label: TECHNIQUES[key].name,
    value: key,
    description: description.slice(0, 100),
  });
  const select = (customId, placeholder, options) =>
    row({ type: 3, custom_id: customId, placeholder, options, min_values: 1, max_values: 1 });

  function fitText(key, elements) {
    if (!TECHNIQUES[key].element) return 'vô hệ';
    const fit = fitOf(key, elements);
    return `hệ ${ELEMENTS[TECHNIQUES[key].element].name}, ${fit < 1 ? 'không hợp linh căn' : 'hợp linh căn'}`;
  }

  function view(guildId, userId, note = '') {
    const { row: person, known } = store.techniques(guildId, userId);
    const { points } = store.getMember(guildId, userId);
    const { maxLevel } = config.technique;
    const price = priceFor(person, config.technique.price);
    const lines = known.map(({ key, exp, level }) => {
      const { grade, skill, element } = TECHNIQUES[key];
      const resonates = element && element === physiqueOf(person).element ? ', cộng hưởng thể chất' : '';
      const progress = level < maxLevel ? `, thuần thục ${number(exp)}/${number(expOf(level + 1))}` : ', đã đại thành';
      return [
        `${key === person.technique ? '👉 ' : ''}${techniqueLabel(key)} **cấp ${level}** (${GRADES[grade].name}, ${fitText(key, person.elements)}${resonates}${progress})`,
        `  ${effects(key, person.elements, exp)}. Kèm kỹ năng ${skillLabel(skill)}`,
      ].join('\n');
    });
    const owned = new Set(known.map(({ key }) => key));
    const others = known.filter(({ key }) => key !== person.technique);
    const goods = forSale.filter((key) => !owned.has(key));
    return {
      embeds: [
        {
          color: COLOR,
          title: '📖 Công pháp',
          description: [
            ...(note ? [`${note}\n`] : []),
            `Linh căn: **${rootLabel(person)}**`,
            `💎 Hiện có: **${number(points)} linh thạch**`,
            `Công pháp chủ tu (👉) mở **${slotsOf(person.technique_exp)}** ô kỹ năng, lắp ở \`/kynang\`.\n`,
            `Hợp hệ linh căn thì công pháp mạnh hơn, không hợp chỉ được một nửa. Nhắn tin và treo voice tăng thuần thục cho công pháp chủ tu. Học công pháp mới cùng hệ được kế thừa một nửa thuần thục. Đổi chủ tu phải chờ ${durationText(config.technique.switchMs)} giữa hai lần. Mỗi lần học tốn ${config.technique.learnWill} tinh lực. Viên mãn cảnh giới thì tự chuyển sang tu công pháp, thuần thục ×${config.technique.focus.exp}. Phẩm cao rơi ra từ Bí Tịch, công pháp đặc biệt phải luyện bằng đan riêng của nó.`,
            'Khắc chế: Kim → Mộc → Thổ → Thủy → Hỏa → Kim.\n',
            ...lines,
          ]
            .join('\n')
            .slice(0, 4096), // giới hạn của Discord khi đã học gần hết
        },
      ],
      components: [
        ...(others.length
          ? [
              select(
                'congphap:equip',
                'Đổi công pháp chủ tu',
                others.map(({ key, exp }) => choice(key, effects(key, person.elements, exp))),
              ),
            ]
          : []),
        ...(goods.length
          ? [
              select(
                'congphap:buy',
                `Mua công pháp Hoàng phẩm (${number(price)} linh thạch, ${config.technique.learnWill} tinh lực)`,
                goods.map((key) => choice(key, `${fitText(key, person.elements)}: ${effects(key, person.elements, 0)}`)),
              ),
            ]
          : []),
      ],
    };
  }

  return {
    async open(interaction) {
      await api.reply(interaction, { ...view(interaction.guild_id, interaction.member.user.id), flags: EPHEMERAL });
    },

    async act(interaction, action) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      const key = interaction.data.values?.[0];
      let note;
      if (action === 'buy') {
        const status = store.buyTechnique(guildId, userId, key);
        note = {
          ok: () => `Đã học **${TECHNIQUES[key].name}**. Chọn ở menu để chủ tu.`,
          poor: () => `Không đủ linh thạch, cần **${number(priceFor(store.getCultivator(guildId, userId), config.technique.price))}**.`,
          will: () => `Không đủ tinh lực, học công pháp tốn **${config.technique.learnWill}**.`,
          known: () => 'Bạn đã biết công pháp này.',
          none: () => 'Công pháp này không bán.',
        }[status]();
      } else {
        const { status, at } = store.equip(guildId, userId, key, Date.now());
        note = {
          ok: () => `Đang chủ tu **${TECHNIQUES[key].name}**, bộ kỹ năng đã đổi theo hệ.`,
          same: () => 'Bạn đang chủ tu công pháp này rồi.',
          wait: () => `Kinh mạch chưa ổn định, đổi tiếp được <t:${Math.ceil(at / 1000)}:R>.`,
          none: () => 'Bạn chưa học công pháp này.',
        }[status]();
      }
      await api.update(interaction, view(guildId, userId, note));
    },
  };
}
