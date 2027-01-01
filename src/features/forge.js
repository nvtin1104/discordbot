import { config } from '../config.js';
import { attributeBonus } from '../rules/attributes.js';
import {
  AIDS, BLUEPRINTS, COMMON_BLUEPRINTS, RICH, aidBit, aidsFor, armorTarget, blueprintEmoji, blueprintLabel, blueprintName, forgeBoost, forgeChance,
  forgeGrades, forgeLevel, forgeMastery, gatherOres, isArmor, isBlueprint, isFlyingSwordBlueprint, isTool, isUnique, pickedAids, planName, planOf,
} from '../rules/forge.js';
import { COLOR, durationText, number, time } from '../format.js';
import {
  FLYING_SWORDS, FLYING_SWORD_ELEMENTS, FLYING_SWORD_RANKS, flyingSwordElementLabel, flyingSwordKey, flyingSwordRankOf, hiddenPool, hiddenStatText,
  isFlyingSword,
} from '../rules/flying-swords.js';
import { GEAR_GRADES, gearName, gradeName, maxDurability, realmNeed } from '../rules/gear.js';
import { ITEMS, ORES, ORE_NAMES, itemLabel, oreKeys, stockOf } from '../rules/items.js';
import { REALMS } from '../rules/realms.js';
import { WEAPONS, WEAPON_CLASSES, WEAPON_ELEMENTS, classOf, elementLabel, spiritPool, spiritText, weaponKey } from '../rules/weapons.js';
import { EPHEMERAL, button, row } from './api.js';
import { SEALED, cancelButton, furnaceText } from './furnace.js';
import { willOf } from '../rules/journey.js';
import { craftMs } from '../rules/furnace.js';
import { effectLine } from './gear.js';

const PAGE = 25; // giới hạn menu của Discord
const ALL_PICKS = AIDS.reduce((sum, key) => sum | aidBit(key), RICH);
const PAGES = Math.ceil(BLUEPRINTS.length / PAGE);
const percent = (value) => `${Math.round(value * 1000) / 10}%`.replace('.', ',');

/** Một khí phổ vừa nhận, dùng khi kể chuyện. */
export const learnedBlueprint = ({ formula, known }) =>
  `**${blueprintLabel(formula)}** (${known ? `đã biết nên thêm ${config.forge.readExp} thông thạo` : 'tự học'})`;

/** Món đang chọn từ các phần của custom_id. Sai hoặc thiếu thì về mặc định. `tier` là cảnh giới của vũ khí hoặc phẩm cấp trang bị, `picks` là khoáng và phụ trợ, xem aidBit. */
function choose(blueprint, tier, element, picks) {
  const key = isBlueprint(blueprint) ? blueprint : config.forge.start[0];
  const most = isTool(key) ? 1 : isArmor(key) ? GEAR_GRADES.length : REALMS.length;
  const at = Number.isInteger(Number(tier)) && Number(tier) >= 0 && Number(tier) < most ? Number(tier) : 0;
  const kind = WEAPON_ELEMENTS.includes(element) ? element : 'vo';
  return {
    blueprint: key,
    tier: at,
    element: kind,
    picks: Number(picks) & ALL_PICKS,
    target: isUnique(key) || isTool(key) ? key : isArmor(key) ? armorTarget(key, at) : isFlyingSwordBlueprint(key) ? flyingSwordKey(kind, at) : weaponKey(key, kind, at),
  };
}

/** Danh sách vật phẩm kèm số lượng: "3 Tinh Thiết, 1 Yêu Đan". */
const listed = (items) => Object.entries(items).map(([item, count]) => `${number(count)} ${itemLabel(item)}`).join(', ');
/** Tác dụng của khoáng tốt và phụ trợ, hoặc chuỗi rỗng. */
function boostText({ chance, fine, spirit, time, refund }) {
  return [
    chance && `+${percent(chance)} thành công`,
    fine && `tinh luyện ${number(Math.round(fine * 10) / 10)}`,
    spirit && `+${percent(spirit)} linh tính`,
    time && `-${percent(time)} thời gian`,
    refund && `hỏng giữ ${percent(refund)} nguyên liệu`,
  ].filter(Boolean).join(', ');
}

/** Luyện khí: xem mọi vũ khí, trang bị và đồ dùng, luyện món đã biết khí phổ, xem kho khoáng và phân giải đồ thừa. */
export function createForge({ store, api, heaven }) {
  function view(guildId, userId, chosen, note = '') {
    const { blueprint, tier, element, picks, target } = chosen;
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
    const { piece, goods } = plan;
    const ores = gatherOres(plan.items, stock, picks & RICH);
    const aids = pickedAids(plan, picks);
    const boost = forgeBoost(ores.fine, aids);
    const state = ['blueprint', 'tier', 'element', 'picks'].map((key) => chosen[key]).join(':');
    const rankInfo = piece?.model ? (isFlyingSword(piece.model) ? flyingSwordRankOf(piece.model) : classOf(piece.model)) : null;
    const lines = goods ? [`**${planName(plan)}** mỗi lần luyện`, ITEMS[goods.item].note] : [`**${gearName(piece)}**, ${rankInfo ? `${rankInfo.emoji} ${rankInfo.name}` : GEAR_GRADES[piece.grade].name}${isUnique(blueprint) ? ' độc bản' : ''}`];
    if (piece) lines.push(`Cần **${REALMS[realmNeed(piece)].name}** để mặc. ${piece.model ? 'Phàm phẩm: ' : ''}${effectLine(person, { ...piece, durability: 1 })}, độ bền ${maxDurability(piece)}`);
    if (piece?.model) {
      const weights = forgeGrades(plan, level, mastery, boost);
      const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
      lines.push(`Phẩm chất ra lò: ${weights.map(([grade, weight]) => `${GEAR_GRADES[grade].name.replace(' phẩm', '')} ${percent(weight / total)}`).join(', ')}`);
      if (isFlyingSword(piece.model)) {
        const { spirit, hiddenChance } = flyingSwordRankOf(piece.model);
        const hiddens = hiddenPool(piece.model).map((skill) => hiddenStatText({ ...piece, skill }));
        if (isUnique(blueprint)) lines.push(`Luôn có linh tính & chỉ số ẩn: ${hiddens.join()}`);
        else {
          lines.push(`Thức tỉnh chỉ số ẩn ${percent(Math.min(1, hiddenChance[0] + boost.spirit))} đến ${percent(Math.min(1, hiddenChance.at(-1) + boost.spirit))}: ${hiddens.join('; ')}`);
          if (spirit.at(-1)) lines.push(`Sinh linh tính ${percent(Math.min(1, spirit[0] + boost.spirit))} đến ${percent(Math.min(1, spirit.at(-1) + boost.spirit))} theo phẩm chất`);
        }
      } else {
        const { spirit } = classOf(piece.model);
        const skills = spiritPool(piece.model).map((skill) => spiritText({ ...piece, spirit: 1, skill }));
        if (isUnique(blueprint)) lines.push(`Luôn có linh tính: ${skills.join()}`);
        else if (spirit.at(-1)) lines.push(`Sinh linh tính ${percent(Math.min(1, spirit[0] + boost.spirit))} đến ${percent(Math.min(1, spirit.at(-1) + boost.spirit))} theo phẩm chất, một trong: ${skills.join('; ')}`);
      }
    }
    lines.push(
      ...(plan.worldLevel ? [`🌏 Khí phổ linh mạch tự mở khi thế giới cấp **${plan.worldLevel}** (xem /thegioi).`] : []),
      `Nguyên liệu: ${Object.entries(plan.items).map(([item, count]) => `${number(stockOf(stock, item))}/${count} ${itemLabel(item)}`).join(', ')}`,
      `Dùng khoáng phẩm ${picks & RICH ? 'cao' : 'thấp'} trước${boostText(boost) ? `: ${boostText(boost)}` : ''}`,
      `Thành công **${percent(forgeChance(plan, level, mastery, boost, attributeBonus(person, 'craftChance')))}**, tốn ${plan.will} tinh lực, luyện **${durationText(craftMs(config.forge, plan.minutes * (1 - boost.time), 1, level - plan.level, mastery, attributeBonus(person, 'craftSpeed')))}**`,
      ...(attributeBonus(person, 'craftChance') ? [`🧠 Nội tại Ngộ tính: +${percent(attributeBonus(person, 'craftChance'))} thành công, giảm ${percent(attributeBonus(person, 'craftSpeed'))} thời gian.`] : []),
      used === undefined
        ? '🔒 Chưa có khí phổ này'
        : `Khí phổ ${masteryNames[mastery - 1]} ${goal ? `${number(used)}/${number(goal)}` : ''}${level < plan.level ? `\n🔒 Cần luyện khí sư phẩm ${plan.level}` : ''}`,
    );
    const select = (action, placeholder, options, many = false) =>
      row({ type: 3, custom_id: `luyenkhi:${action}:${state}`, placeholder, options, min_values: many ? 0 : 1, max_values: many ? options.length : 1 });
    const extras = [
      { label: 'Dùng khoáng phẩm cao trước', value: 'cao', description: 'Khoáng tốt: dễ thành, phẩm cao, đồ ra lò có sẵn cấp nâng', emoji: { name: '💎' }, default: Boolean(picks & RICH) },
      ...aidsFor(plan).map((key) => ({ label: `${ITEMS[key].name} (có ${number(stock[key] ?? 0)})`, value: key, description: ITEMS[key].note, emoji: { name: ITEMS[key].emoji }, default: aids.includes(key) })),
    ];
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
            '\nKhí phổ và khoáng thạch gặp khi lịch luyện, mua của thương nhân hoặc đấu giá. Khoáng có 4 phẩm: hạ, trung, thượng, cực. Hỏng thì mất nguyên liệu nhưng vẫn tăng kinh nghiệm và thông thạo.',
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
            description: isUnique(key)
              ? isFlyingSword(key)
                ? `${flyingSwordRankOf(key).name} độc bản, ${REALMS[FLYING_SWORDS[key].realm].name}, ${flyingSwordElementLabel(FLYING_SWORDS[key].element)}`
                : `${classOf(key).name} độc bản, ${REALMS[WEAPONS[key].realm].name}, ${elementLabel(WEAPONS[key].element)}`
              : isTool(key)
              ? ITEMS[key].note
              : isArmor(key)
              ? 'Trang bị, 5 phẩm cấp'
              : isFlyingSwordBlueprint(key)
              ? 'Phi kiếm, 6 bậc × 9 thuộc tính, có chỉ số ẩn'
              : 'Vũ khí, mọi cảnh giới và hệ',
            emoji: { name: blueprintEmoji(key) },
            default: key === blueprint,
          })),
        ),
        ...(isUnique(blueprint) || isTool(blueprint)
          ? []
          : [
              select(
                'bac',
                isArmor(blueprint) ? 'Chọn phẩm cấp' : 'Chọn cảnh giới',
                isArmor(blueprint)
                  ? GEAR_GRADES.map(({ name, realm }, value) => ({ label: name, value: String(value), description: `Mặc từ ${REALMS[realm].name}`, default: value === tier }))
                  : isFlyingSwordBlueprint(blueprint)
                  ? REALMS.map(({ name }, value) => ({ label: name, value: String(value), description: flyingSwordRankOf(flyingSwordKey(element, value)).name, default: value === tier }))
                  : REALMS.map(({ name }, value) => ({ label: name, value: String(value), description: classOf(weaponKey(blueprint, element, value)).name, default: value === tier })),
              ),
            ]),
        ...(isUnique(blueprint) || isArmor(blueprint) || isTool(blueprint)
          ? []
          : [
              select(
                'he',
                'Chọn hệ',
                isFlyingSwordBlueprint(blueprint)
                  ? FLYING_SWORD_ELEMENTS.map((key) => ({ label: FLYING_SWORDS[flyingSwordKey(key, tier)].name, value: key, description: flyingSwordElementLabel(key), default: key === element }))
                  : WEAPON_ELEMENTS.map((key) => ({ label: WEAPONS[weaponKey(blueprint, key, tier)].name, value: key, description: elementLabel(key), default: key === element })),
              ),
            ]),
        select('phu', 'Bỏ thêm phụ trợ (không bắt buộc)', extras, true),
        row(
          button(`luyenkhi:go:${state}`, 'Khai lò', 'success', Boolean(job) || used === undefined),
          button(turn(page - 1), 'Trang trước', 'secondary', page === 0),
          button(turn(page + 1), 'Trang sau', 'secondary', page >= PAGES - 1),
          button('luyenkhi:kho', '⛏️ Kho & phân giải', 'secondary'),
          ...cancelButton(job),
        ),
      ],
    };
  }

  /** Kho khoáng thạch, phụ trợ và phân giải trang bị thừa. */
  function vault(guildId, userId, note = '') {
    const stock = Object.fromEntries(store.bag(guildId, userId).map(({ item, count }) => [item, count]));
    const { loose } = store.gear(guildId, userId);
    const has = (item) => stock[item] > 0;
    const ores = ORES.filter((base) => oreKeys(base).some(has)).map(
      (base) => `${itemLabel(base)}: ${oreKeys(base).flatMap((key, index) => (has(key) ? [`${ORE_NAMES[index].replace(' phẩm', '')} **${number(stock[key])}**`] : [])).join(', ')}`,
    );
    const aids = AIDS.filter(has).map((key) => `${itemLabel(key)} ×**${number(stock[key])}**`);
    const kinds = ORES.flatMap(oreKeys).filter(has);
    const scraps = loose.slice(0, PAGE);
    return {
      embeds: [
        {
          color: COLOR,
          title: '⛏️ Kho khoáng và phân giải',
          description: [
            ...(note ? [`${note}\n`] : []),
            ores.join('\n') || 'Chưa có khoáng thạch, gặp mỏ khoáng khi lịch luyện hoặc phân giải trang bị.',
            `\n${itemLabel('huyen_thiet')} ×**${number(stock.huyen_thiet ?? 0)}** (không chia phẩm)`,
            `Phụ trợ: ${aids.join(', ') || 'chưa có'}`,
            `\nPhân giải thu lại ${percent(config.forge.salvageRate)} Huyền Thiết và khoáng thạch, ${percent(config.forge.salvageLevel)} Huyền Thiết đã nâng cấp. **Chọn xong là phân giải ngay, không lấy lại được.**${loose.length > PAGE ? ` Đang hiện ${PAGE}/${loose.length} món.` : ''}`,
          ].join('\n').slice(0, 4096),
        },
      ],
      components: [
        // Tối đa 3 menu: mỗi loại khoáng 4 phẩm, mỗi menu 25 món.
        ...[0, 1, 2].flatMap((part) => {
          const options = kinds.slice(part * PAGE, (part + 1) * PAGE).map((key) => ({
            label: ITEMS[key].name, value: key, emoji: { name: ITEMS[key].emoji }, description: `Bán ${number(stock[key])} được ${number(stock[key] * ITEMS[key].sell)} linh thạch`,
          }));
          return options.length ? [row({ type: 3, custom_id: `luyenkhi:ban:${part}`, placeholder: part ? `Bán hết một loại khoáng (tiếp ${part + 1})` : 'Bán hết một loại khoáng', options, min_values: 1, max_values: 1 })] : [];
        }),
        ...(scraps.length
          ? [
              row({
                type: 3,
                custom_id: 'luyenkhi:tan',
                placeholder: 'Phân giải trang bị không mặc (chọn được nhiều món)',
                options: scraps.map((item) => ({ label: gearName(item), value: String(item.id), description: gradeName(item) })),
                min_values: 1,
                max_values: scraps.length,
              }),
            ]
          : []),
        row(button('luyenkhi:ve', 'Về lò luyện', 'secondary')),
      ],
    };
  }

  return {
    async open(interaction) {
      await api.reply(interaction, { ...view(interaction.guild_id, interaction.member.user.id, choose()), flags: EPHEMERAL });
    },

    /** Menu chọn khí phổ, cảnh giới (phẩm cấp), hệ, phụ trợ; nút khai lò và đổi trang; kho khoáng, bán và phân giải. */
    async act(interaction, action, ...rest) {
      const { guild_id: guildId, channel_id: channelId, member } = interaction;
      const userId = member.user.id;
      const show = (chosen, note) => api.update(interaction, view(guildId, userId, chosen, note));
      if (action === 'page') return show(choose(BLUEPRINTS[Number(rest[0]) * PAGE]));
      const values = interaction.data.values ?? [];
      const [value] = values;
      const stay = (note) => api.update(interaction, vault(guildId, userId, note));
      if (action === 'kho') return stay();
      if (action === 've') return show(choose());
      if (action === 'ban') {
        if (!ORES.flatMap(oreKeys).includes(value)) return stay();
        const { count, points } = store.sellAll(guildId, userId, value);
        return stay(count ? `Đã bán ${number(count)} ${itemLabel(value)}, được **${number(points)} linh thạch**.` : 'Bạn không còn món này.');
      }
      if (action === 'tan') {
        const { pieces, parts } = store.salvage(guildId, userId, values);
        if (!pieces.length) return stay('Không còn món này.');
        const names = pieces.map(gearName).join(', ').slice(0, 900);
        await stay(`🔨 Đã phân giải **${names}**, thu được ${listed(parts) || 'toàn vụn sắt'}.`);
        heaven.record(guildId, userId, `🔨 phân giải ${pieces.length} trang bị, thu được ${listed(parts) || 'toàn vụn sắt'}`);
        return undefined;
      }
      const [blueprint, tier, element, picks] = rest;
      if (action === 'loai') return show(choose(value, tier, element, picks));
      if (action === 'bac') return show(choose(blueprint, value, element, picks));
      if (action === 'he') return show(choose(blueprint, tier, value, picks));
      if (action === 'phu') {
        return show(choose(blueprint, tier, element, values.reduce((sum, key) => sum | (key === 'cao' ? RICH : AIDS.includes(key) ? aidBit(key) : 0), 0)));
      }
      const chosen = choose(blueprint, tier, element, picks);
      if (action !== 'go') return show(chosen);
      const { status, endsAt } = store.forge(guildId, userId, chosen.target, Date.now(), channelId, chosen.picks);
      const plan = planOf(chosen.target);
      const name = `**${planName(plan)}**`;
      const notes = {
        none: () => 'Bạn chưa có khí phổ này.',
        world: () => `🔒 Khí phổ này cần thế giới cấp ${plan.worldLevel}.`,
        busy: () => 'Lò đang luyện món khác, hãy chờ xong hoặc dập lò.',
        level: () => `Luyện ${name} cần **luyện khí sư phẩm ${plan.level}**.`,
        items: () => `Không đủ nguyên liệu luyện ${name}.`,
        aid: () => 'Không đủ phụ trợ đã chọn, hãy bỏ chọn hoặc kiếm thêm.',
        will: () => `Không đủ tinh lực, luyện ${name} tốn ${plan.will}.`,
        full: () => 'Túi không đủ chỗ, hãy dùng hoặc bán bớt ở `/tuido`.',
        ok: () => `🔥 Đã khai lò luyện ${name}, xong ${time(endsAt)}.`,
      };
      await show(chosen, notes[status]());
      if (status === 'ok') heaven.record(guildId, userId, `🔥 khai lò luyện ${name}`);
      return undefined;
    },

    /** Báo kết quả một lò vừa luyện xong. */
    async finished({ guild_id: guildId, user_id: userId, channel_id: channelId }, { plan, success, piece, goods, back, exp, before, level, mastery }) {
      const name = planName(success ? { piece, goods } : plan);
      const rose = [
        ...(level > before.level ? [`🆙 Lên **luyện khí sư phẩm ${level}**!`] : []),
        ...(mastery > before.mastery ? [`🆙 Khí phổ ${blueprintName(plan.blueprint)} đạt **${config.forge.masteryNames[mastery - 1]}**!`] : []),
      ];
      const lines = goods
        ? [`🎉 Ra lò **${name}**, xem ở \`/tuido\`.`]
        : piece
        ? [
            `🎉 Ra lò **${name}** (${gradeName(piece)}), mặc ở \`/trangbi\`.`,
            ...(piece.model && isFlyingSword(piece.model)
              ? [
                  ...(piece.skill ? [`Chỉ số ẩn thức tỉnh! ${hiddenStatText(piece)}`] : []),
                  ...(piece.spirit ? ['✨ Phi Kiếm đã sinh linh tính!'] : []),
                ]
              : piece.spirit
              ? [`Khí linh thức tỉnh! ${spiritText(piece)}`]
              : []),
          ]
        : [`💥 Nổ lò, hỏng **${name}**, ${Object.keys(back).length ? `Hộ Lô Phù giữ lại được ${listed(back)}` : 'mất nguyên liệu'}.`];
      const description = [`<@${userId}> mở lò luyện khí.`, ...lines, `+${exp} kinh nghiệm luyện khí.`, ...rose].join('\n');
      const gist = success ? `⚒️ luyện thành **${name}**${piece ? ` (${gradeName(piece)})` : ''}` : `💥 luyện hỏng **${name}**`;
      const title = success ? '⚒️ Luyện khí thành công' : '💥 Luyện khí thất bại';
      await heaven.tell(guildId, userId, gist, { content: `<@${userId}>`, embeds: [{ color: COLOR, title, description }] }, channelId);
    },
  };
}

/** Tóm tắt luật cho trợ lý AI. */
export const forgeRules = () => {
  const { forge, weapon } = config;
  return `Luyện khí (/luyenkhi): luyện khí sư có ${forge.levelExp.length} phẩm, luyện được ${Object.keys(WEAPONS).length} vũ khí (${COMMON_BLUEPRINTS.filter((key) => !isArmor(key) && !isTool(key) && !isFlyingSwordBlueprint(key)).map(blueprintName).join(', ')}), ${Object.keys(FLYING_SWORDS).length} Phi Kiếm (${FLYING_SWORD_RANKS.map(({ name }) => name).join(', ')} — giảm tinh lực lịch luyện, tăng sức chiến đấu, tốc độ, tinh lực tối đa và thức tỉnh chỉ số ẩn), mọi trang bị và đồ dùng (${COMMON_BLUEPRINTS.filter(isTool).map(blueprintName).join(', ')}). Vũ khí và Phi Kiếm có 9 hệ: ngũ hành, vô hệ và dị hệ Lôi (gốc Kim), Băng (gốc Thủy), Phong (gốc Mộc). Khoáng thạch có 4 phẩm (${ORE_NAMES.join(', ')}), khoáng càng tốt càng dễ thành, dễ ra phẩm cao và đồ ra lò có sẵn cấp nâng. Phụ trợ bỏ kèm khi khai lò: ${AIDS.map((key) => ITEMS[key].name).join(', ')}. Trang bị thừa phân giải ở /luyenkhi, nút Kho & phân giải, để lấy lại khoáng. Hạng vũ khí: ${WEAPON_CLASSES.map(({ name }) => name).join(', ')}; mỗi món cần đủ cảnh giới mới dùng được. Có ${COMMON_BLUEPRINTS.length} khí phổ thường và ${BLUEPRINTS.length - COMMON_BLUEPRINTS.length} bản vẽ độc bản, ai cũng biết sẵn ${forge.start.map(blueprintName).join(', ')}; khí phổ và khoáng thạch gặp khi lịch luyện, mua của thương nhân, đấu giá. Vũ khí và Phi Kiếm cùng hệ công pháp mạnh ×${weapon.resonance}. Pháp bảo trở lên có thể sinh linh tính (đồ độc bản luôn có), lớn dần qua các trận đánh yêu thú: ${weapon.spiritNames.join(', ')}. Cần thêm ${ITEMS.huyen_thiet.name}.`;
};
