import { config } from '../config.js';
import {
  BLUEPRINTS, COMMON_BLUEPRINTS, armorTarget, blueprintEmoji, blueprintLabel, blueprintName, forgeChance, forgeGrades, forgeLevel, forgeMastery,
  isArmor, isBlueprint, isUnique, planOf,
} from '../forge.js';
import { COLOR, durationText, number } from '../format.js';
import { craftMs } from '../furnaceStore.js';
import { GEAR_GRADES, gearName, gradeName, maxDurability, realmNeed } from '../gear.js';
import { ITEMS, itemLabel } from '../items.js';
import { willOf } from '../journeyStore.js';
import { REALMS } from '../realms.js';
import { WEAPONS, WEAPON_CLASSES, WEAPON_ELEMENTS, classOf, elementLabel, spiritPool, spiritText, weaponKey } from '../weapons.js';
import { button, row } from './api.js';
import { SEALED, cancelButton, furnaceText, time } from './furnace.js';
import { effectLine } from './gear.js';

const EPHEMERAL = 64;
const PAGE = 25; // giới hạn menu của Discord
const PAGES = Math.ceil(BLUEPRINTS.length / PAGE);
const percent = (value) => `${Math.round(value * 1000) / 10}%`.replace('.', ',');

/** Một khí phổ vừa nhận, dùng khi kể chuyện. */
export const learnedBlueprint = ({ formula, known }) =>
  `**${blueprintLabel(formula)}** (${known ? `đã biết nên thêm ${config.forge.readExp} thông thạo` : 'tự học'})`;

/** Món đang chọn từ các phần của custom_id. Sai hoặc thiếu thì về mặc định. `tier` là cảnh giới của vũ khí hoặc phẩm cấp trang bị. */
function choose(blueprint, tier, element) {
  const key = isBlueprint(blueprint) ? blueprint : config.forge.start[0];
  const most = isArmor(key) ? GEAR_GRADES.length : REALMS.length;
  const at = Number.isInteger(Number(tier)) && Number(tier) >= 0 && Number(tier) < most ? Number(tier) : 0;
  const kind = WEAPON_ELEMENTS.includes(element) ? element : 'vo';
  return {
    blueprint: key,
    tier: at,
    element: kind,
    target: isUnique(key) ? key : isArmor(key) ? armorTarget(key, at) : weaponKey(key, kind, at),
  };
}

/** Luyện khí: xem cả 1.000 vũ khí và mọi trang bị, luyện món đã biết khí phổ. */
export function createForge({ store, api, heaven }) {
  function view(guildId, userId, chosen, note = '') {
    const { blueprint, tier, element, target } = chosen;
    const page = Math.floor(BLUEPRINTS.indexOf(blueprint) / PAGE);
    const { row: person, known } = store.blueprints(guildId, userId);
    const stock = Object.fromEntries(store.bag(guildId, userId).map(({ item, count }) => [item, count]));
    const job = store.furnace(guildId, userId);
    const { levelExp, masteryExp, masteryNames } = config.forge;
    const { forge_exp: exp } = person;
    const level = forgeLevel(exp);
    const next = levelExp[level];
    const will = willOf(person, Date.now());
    const plan = planOf(target);
    const used = known.get(blueprint);
    const mastery = forgeMastery(used ?? 0);
    const goal = masteryExp[mastery];
    const { piece } = plan;
    const sample = { ...piece, durability: 1 };
    const state = ['blueprint', 'tier', 'element'].map((key) => chosen[key]).join(':');
    const lines = [`**${gearName(piece)}**, ${piece.model ? `${classOf(piece.model).emoji} ${classOf(piece.model).name}` : GEAR_GRADES[piece.grade].name}${isUnique(blueprint) ? ' độc bản' : ''}`];
    lines.push(`Cần **${REALMS[realmNeed(piece)].name}** để mặc. ${piece.model ? 'Phàm phẩm: ' : ''}${effectLine(person, sample)}, độ bền ${maxDurability(piece)}`);
    if (piece.model) {
      const weights = forgeGrades(plan, level, mastery);
      const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
      lines.push(`Phẩm chất ra lò: ${weights.map(([grade, weight]) => `${GEAR_GRADES[grade].name.replace(' phẩm', '')} ${percent(weight / total)}`).join(', ')}`);
      const { spirit } = classOf(piece.model);
      const skills = spiritPool(piece.model).map((skill) => spiritText({ ...piece, spirit: 1, skill }));
      if (isUnique(blueprint)) lines.push(`Luôn có linh tính: ${skills.join()}`);
      else if (spirit.at(-1)) lines.push(`Sinh linh tính ${percent(spirit[0])} đến ${percent(spirit.at(-1))} theo phẩm chất, một trong: ${skills.join('; ')}`);
    }
    lines.push(
      `Nguyên liệu: ${Object.entries(plan.items).map(([item, count]) => `${number(stock[item] ?? 0)}/${count} ${itemLabel(item)}`).join(', ')}`,
      `Thành công **${percent(forgeChance(plan, level, mastery))}**, tốn ${plan.will} tinh lực, luyện **${durationText(craftMs(config.forge, plan.minutes, 1, level - plan.level, mastery))}**`,
      used === undefined
        ? '🔒 Chưa có khí phổ này'
        : `Khí phổ ${masteryNames[mastery - 1]} ${goal ? `${number(used)}/${number(goal)}` : ''}${level < plan.level ? `\n🔒 Cần luyện khí sư phẩm ${plan.level}` : ''}`,
    );
    const select = (action, placeholder, options) =>
      row({ type: 3, custom_id: `luyenkhi:${action}:${state}`, placeholder, options, min_values: 1, max_values: 1 });
    const turn = (to) => `luyenkhi:page:${to}`;
    return {
      embeds: [
        {
          color: COLOR,
          title: '⚒️ Luyện khí',
          description: [
            ...(note ? [`${note}\n`] : []),
            `**Luyện khí sư phẩm ${level}/${levelExp.length}**, kinh nghiệm ${next ? `${number(exp)}/${number(next)}` : `${number(exp)} (cao nhất)`}. 💪 Tinh lực **${will.now}/${will.max}**`,
            furnaceText(job),
            `Đã biết **${known.size}/${BLUEPRINTS.length}** khí phổ. ${SEALED}.\n`,
            ...lines,
            '\nKhí phổ và khoáng thạch gặp khi lịch luyện, mua của thương nhân hoặc đấu giá. Hỏng thì mất nguyên liệu nhưng vẫn tăng kinh nghiệm và thông thạo.',
          ].join('\n').slice(0, 4096),
        },
      ],
      components: [
        select(
          'loai',
          'Chọn khí phổ',
          BLUEPRINTS.slice(page * PAGE, (page + 1) * PAGE).map((key) => ({
            label: `${known.has(key) ? '' : '🔒 '}${blueprintName(key)}`,
            value: key,
            description: isUnique(key) ? `${classOf(key).name} độc bản, ${REALMS[WEAPONS[key].realm].name}, ${elementLabel(WEAPONS[key].element)}` : isArmor(key) ? 'Trang bị, 5 phẩm cấp' : 'Vũ khí, mọi cảnh giới và hệ',
            emoji: { name: blueprintEmoji(key) },
            default: key === blueprint,
          })),
        ),
        ...(isUnique(blueprint)
          ? []
          : [
              select(
                'bac',
                isArmor(blueprint) ? 'Chọn phẩm cấp' : 'Chọn cảnh giới',
                isArmor(blueprint)
                  ? GEAR_GRADES.map(({ name, realm }, value) => ({ label: name, value: String(value), description: `Mặc từ ${REALMS[realm].name}`, default: value === tier }))
                  : REALMS.map(({ name }, value) => ({ label: name, value: String(value), description: classOf(weaponKey(blueprint, element, value)).name, default: value === tier })),
              ),
            ]),
        ...(isUnique(blueprint) || isArmor(blueprint)
          ? []
          : [select('he', 'Chọn hệ', WEAPON_ELEMENTS.map((key) => ({ label: WEAPONS[weaponKey(blueprint, key, tier)].name, value: key, description: elementLabel(key), default: key === element })))]),
        row(
          button(`luyenkhi:go:${state}`, 'Khai lò', 'success', Boolean(job) || used === undefined),
          button(turn(page - 1), 'Trang trước', 'secondary', page === 0),
          button(turn(page + 1), 'Trang sau', 'secondary', page >= PAGES - 1),
          ...cancelButton(job),
        ),
      ],
    };
  }

  return {
    async open(interaction) {
      await api.reply(interaction, { ...view(interaction.guild_id, interaction.member.user.id, choose()), flags: EPHEMERAL });
    },

    /** Menu chọn khí phổ, cảnh giới (phẩm cấp), hệ; nút khai lò và đổi trang. */
    async act(interaction, action, ...rest) {
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      const userId = member.user.id;
      const show = (chosen, note) => api.update(interaction, view(guildId, userId, chosen, note));
      if (action === 'page') return show(choose(BLUEPRINTS[Number(rest[0]) * PAGE]));
      const [blueprint, tier, element] = rest;
      const value = interaction.data.values?.[0];
      if (action === 'loai') return show(choose(value, tier, element));
      if (action === 'bac') return show(choose(blueprint, value, element));
      if (action === 'he') return show(choose(blueprint, tier, value));
      const chosen = choose(blueprint, tier, element);
      if (action !== 'go') return show(chosen);
      const { status, endsAt } = store.forge(guildId, userId, chosen.target, Date.now(), channelId);
      const plan = planOf(chosen.target);
      const name = `**${gearName(plan.piece)}**`;
      const notes = {
        none: () => 'Bạn chưa có khí phổ này.',
        busy: () => 'Lò đang luyện món khác, hãy chờ xong hoặc dập lò.',
        level: () => `Luyện ${name} cần **luyện khí sư phẩm ${plan.level}**.`,
        items: () => `Không đủ nguyên liệu luyện ${name}.`,
        will: () => `Không đủ tinh lực, luyện ${name} tốn ${plan.will}.`,
        full: () => 'Túi không đủ chỗ, hãy dùng hoặc bán bớt ở `/tuido`.',
        ok: () => `🔥 Đã khai lò luyện ${name}, xong ${time(endsAt)}.`,
      };
      await show(chosen, notes[status]());
      if (status === 'ok') heaven.record(guildId, userId, `🔥 khai lò luyện ${name}`);
      return undefined;
    },

    /** Báo kết quả một lò vừa luyện xong. */
    async finished({ guild_id: guildId, user_id: userId, channel_id: channelId }, { plan, piece, exp, before, level, mastery }) {
      const name = gearName(piece ?? plan.piece);
      const rose = [
        ...(level > before.level ? [`🆙 Lên **luyện khí sư phẩm ${level}**!`] : []),
        ...(mastery > before.mastery ? [`🆙 Khí phổ ${blueprintName(plan.blueprint)} đạt **${config.forge.masteryNames[mastery - 1]}**!`] : []),
      ];
      const lines = piece
        ? [`🎉 Ra lò **${name}** (${gradeName(piece)}), mặc ở \`/trangbi\`.`, ...(piece.spirit ? [`Khí linh thức tỉnh! ${spiritText(piece)}`] : [])]
        : [`💥 Nổ lò, hỏng **${name}**, mất nguyên liệu.`];
      const description = [`<@${userId}> mở lò luyện khí.`, ...lines, `+${exp} kinh nghiệm luyện khí.`, ...rose].join('\n');
      const gist = piece ? `⚒️ luyện thành **${name}** (${gradeName(piece)})` : `💥 luyện hỏng **${name}**`;
      const title = piece ? '⚒️ Luyện khí thành công' : '💥 Luyện khí thất bại';
      await heaven.tell(guildId, userId, gist, { content: `<@${userId}>`, embeds: [{ color: COLOR, title, description }] }, channelId);
    },
  };
}

/** Tóm tắt luật cho trợ lý AI. */
export const forgeRules = () => {
  const { forge, weapon } = config;
  return `Luyện khí (/luyenkhi): luyện khí sư có ${forge.levelExp.length} phẩm, luyện được ${Object.keys(WEAPONS).length} vũ khí (${COMMON_BLUEPRINTS.filter((key) => !isArmor(key)).map(blueprintName).join(', ')}) và mọi trang bị. Hạng vũ khí: ${WEAPON_CLASSES.map(({ name }) => name).join(', ')}; mỗi món cần đủ cảnh giới mới dùng được. Có ${COMMON_BLUEPRINTS.length} khí phổ thường và ${BLUEPRINTS.length - COMMON_BLUEPRINTS.length} bản vẽ độc bản, ai cũng biết sẵn ${forge.start.map(blueprintName).join(', ')}; khí phổ và khoáng thạch gặp khi lịch luyện, mua của thương nhân, đấu giá. Vũ khí cùng hệ công pháp mạnh ×${weapon.resonance}. Pháp bảo trở lên có thể sinh linh tính (vũ khí độc bản luôn có), thêm một kỹ năng khí linh và lớn dần qua các trận đánh yêu thú: ${weapon.spiritNames.join(', ')}. Cần thêm ${ITEMS.huyen_thiet.name}.`;
};
