import { COLOR, number } from '../format.js';
import { physiqueLabel, physiqueText, resonanceText } from '../physiques.js';
import { rootLabel, rootSpeed } from '../realms.js';
import { TECHNIQUES, fitOf } from '../techniques.js';
import { button, row } from './api.js';

const EPHEMERAL = 64;
const time = (at) => `<t:${Math.ceil(at / 1000)}:R>`;
const mention = (id) => `<@${id}>`;
const NAMES = { physique: 'thể chất', root: 'linh căn' };

const physiqueLine = (person) =>
  [`**${physiqueLabel(person)}**: ${physiqueText(person)}`, resonanceText(person)].filter(Boolean).join('. ');
/** Linh căn kèm ảnh hưởng tới công pháp và thể chất, vì đổi hệ làm đổi cả hai. */
const rootLine = (person) => {
  const fit = Math.round(fitOf(person.technique, person.elements) * 100);
  return [
    `**${rootLabel(person)}**: tốc độ gốc ×${number(rootSpeed(person))}`,
    `${TECHNIQUES[person.technique].name} phát huy ${fit}%`,
    `thể chất ${physiqueText(person)}`,
  ].join(', ');
};

/** Cơ duyên nhận thể chất và linh căn: báo, so sánh và cho chủ nhân chọn. `sendNear` gửi vào kênh Thiên Đạo, kênh đang chat hoặc kênh bot. */
export function createFortune({ store, api, sendNear }) {
  function describe(guildId, userId, { kind, value, expires_at: expiresAt }) {
    const person = store.getCultivator(guildId, userId);
    const next = kind === 'root' ? { ...person, ...value } : { ...person, physique: value };
    const line = kind === 'root' ? rootLine : physiqueLine;
    return `Hiện tại: ${line(person)}\nDung hợp: ${line(next)}\nHết hạn ${time(expiresAt)}.`;
  }

  const buttons = ({ id }) =>
    row(button(`offer:yes:${id}`, 'Dung hợp', 'success'), button(`offer:no:${id}`, 'Từ bỏ', 'secondary'));

  /** Trang riêng: thể chất, linh căn và các cơ duyên đang chờ. */
  function page(guildId, userId, note = '') {
    const person = store.getCultivator(guildId, userId);
    const offers = store.offers(guildId, userId, Date.now());
    return {
      embeds: [
        {
          color: COLOR,
          title: '🧬 Thể chất và linh căn',
          description: [
            ...(note ? [`${note}\n`] : []),
            `Thể chất: ${physiqueLine(person)}`,
            `Linh căn: ${rootLine(person)}`,
            '\nThể chất theo hệ mạnh ×1,3 khi trùng hệ với cả linh căn và công pháp, ×0,7 khi không trùng thứ nào.',
            'Thể chất và linh căn mới đến từ cơ duyên, bí cảnh, đột phá, căn cơ càng cao càng dễ gặp.',
          ].join('\n'),
        },
        ...offers.map((offer, index) => ({
          color: COLOR,
          title: `✨ Cơ duyên ${index + 1}: ${NAMES[offer.kind]}`,
          description: describe(guildId, userId, offer),
        })),
      ],
      components: [...offers.map((offer, index) =>
        row(
          button(`offer:yes:${offer.id}`, `Dung hợp ${index + 1}`, 'success'),
          button(`offer:no:${offer.id}`, `Từ bỏ ${index + 1}`, 'secondary'),
        ),
      ), row(button('hoso:linhcan', 'Phương thuốc linh căn'))],
    };
  }

  return {
    /** Báo một cơ duyên vừa nhận. Lỗi chỉ được ghi log vì chủ nhân vẫn xem lại được ở /hoso. */
    async announce(guildId, userId, offer, channelId) {
      if (!offer) return;
      await sendNear(guildId, channelId, {
        content: mention(userId),
        embeds: [
          {
            color: COLOR,
            title: '🌌 Thiên địa dị tượng, cơ duyên trời ban!',
            description: `${mention(userId)} gặp cơ duyên đổi **${NAMES[offer.kind]}**.\n\n${describe(guildId, userId, offer)}\nXem lại ở \`/hoso\`, mục Thể chất & linh căn.`,
          },
        ],
        components: [buttons(offer)],
        allowed_mentions: { users: [userId] },
      }).catch((error) => console.error('Không báo được cơ duyên thể chất, linh căn:', error));
    },

    async open(interaction) {
      await api.reply(interaction, { ...page(interaction.guild_id, interaction.member.user.id), flags: EPHEMERAL });
    },

    async answer(interaction, action, id) {
      const { guild_id: guildId, member } = interaction;
      const userId = member.user.id;
      const { status, offer, row: person } = store.answerOffer(id, guildId, userId, action === 'yes', Date.now());
      if (status !== 'ok') {
        await api.whisper(
          interaction,
          status === 'other' ? 'Cơ duyên này không dành cho bạn.' : 'Cơ duyên này đã được chọn hoặc đã tan biến.',
        );
        return;
      }
      const label = offer.kind === 'root' ? rootLabel : physiqueLabel;
      const note =
        action === 'yes'
          ? `🎉 ${mention(userId)} dung hợp thành công, ${NAMES[offer.kind]} mới: **${label(person)}**!`
          : `🍃 ${mention(userId)} đã từ bỏ cơ duyên đổi ${NAMES[offer.kind]}.`;
      // Bấm từ trang riêng thì ở lại trang đó, vì có thể còn cơ duyên khác.
      const secret = (interaction.message?.flags ?? 0) & EPHEMERAL;
      await api.update(
        interaction,
        secret ? page(guildId, userId, note) : { content: '', embeds: [{ color: COLOR, title: '🌌 Cơ duyên', description: note }], components: [] },
      );
    },
  };
}
