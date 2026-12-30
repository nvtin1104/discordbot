import { COLOR } from '../format.js';
import { GENDERS } from '../personality.js';
import { npcName, npcRealm } from '../npc.js';
import { REALMS } from '../realms.js';

/** Chuyện lớn của NPC, mỗi chuyện một dòng. */
const NEWS = {
  rise: ({ npc }) => ['⚡', `${npcName(npc)} đột phá thành công, bước vào **${REALMS[npc.realm].name}**!`],
  late: ({ npc }) => ['✨', `${npcName(npc)} đã đạt **${npcRealm(npc)}**.`],
  fallen: ({ npc }) => ['🥀', `${npcName(npc)} đột phá thất bại, thân tử đạo tiêu. Một tu sĩ khác vừa tìm đến vùng đất này.`],
  leave: ({ npc }) => ['🍂', `${npcName(npc)} từ biệt mọi người, vân du thiên hạ. Một tu sĩ khác vừa tìm đến vùng đất này.`],
  ascend: ({ npc }) => ['🌈', `${npcName(npc)} công đức viên mãn, phá không phi thăng!`],
  friend: ({ npc, other }) => ['🤝', `${npcName(npc)} và ${npcName(other)} kết nghĩa bằng hữu.`],
  foe: ({ npc, other }) => ['💢', `${npcName(npc)} và ${npcName(other)} trở mặt thành thù.`],
  lover: ({ npc, other }) => ['💞', `${npcName(npc)} và ${npcName(other)} kết thành đạo lữ, ${GENDERS[npc.gioi_tinh].they} mời cả vùng uống rượu mừng.`],
};

/** NPC: tự hoạt động mỗi lượt, chỉ báo chuyện lớn và có giới hạn mỗi ngày. */
export function createNpcs({ store, channels, heaven }) {
  return {
    async tick(now) {
      for (const event of store.tickNpcs(now)) {
        if (!event.told) continue;
        const [emoji, text] = NEWS[event.kind](event);
        const data = { embeds: [{ color: COLOR, description: `${emoji} ${text}` }], allowed_mentions: { parse: [] } };
        const sent = await channels.broadcast(event.guildId, null, data).catch((error) => console.error('Không báo được chuyện của NPC:', error));
        await heaven.note(event.guildId, null, `${emoji} ${text}`, sent?.channelId);
      }
    },
  };
}
