import { mention, number } from '../format.js';
import { realmName } from '../rules/realms.js';
import { checkInLines } from './members.js';

/** Tu luyện khi hoạt động: nhắn tin, treo voice và điểm danh. `syncRoles` xem breakthrough.js. */
export function createCultivation({ store, syncRoles, report, tell, journey, alchemy, events }) {
  return {
    /** Một tin nhắn của thành viên. */
    async chatted(guildId, userId, channelId, now) {
      const result = store.chat(guildId, userId, now);
      if (!result) return;
      await report(guildId, userId, result, channelId);
      await journey.wander(guildId, userId, 'chat', now, channelId);
      await alchemy.wander(guildId, userId, 'chat', now, channelId);
      await events.drop(guildId, now, channelId);
    },

    /** Một phút treo voice của những người { id, rate, talk, live, room?, roomPeers? } trong máy chủ. Lỗi của một người không ảnh hưởng người khác. */
    async idled(guildId, people, now) {
      const rooms = new Map();
      for (const person of people) {
        if (!person.room || person.roomPeers === 1) continue;
        if (!rooms.has(person.room)) rooms.set(person.room, []);
        rooms.get(person.room).push(person.id);
      }
      for (const { id, rate, talk, live, room, roomPeers: passedPeers } of people) {
        try {
          const peersInRoom = room ? rooms.get(room) ?? [] : [];
          const roomPeers = passedPeers ?? (peersInRoom.length || 1);
          const roommates = roomPeers >= 2 ? peersInRoom.filter((other) => other !== id) : [];
          await report(guildId, id, store.idle(guildId, id, rate, now, { talk, live, roomPeers }));
          await journey.wander(guildId, id, 'voice', now, undefined, { roomPeers, roommates });
          await alchemy.wander(guildId, id, 'voice', now);
        } catch (error) {
          console.error('Lỗi khi cộng linh khí treo voice:', error);
        }
      }
      if (people.length) await events.drop(guildId, now);
    },

    /** Báo kết quả tự điểm danh `result` của store.checkIn. */
    async checkedIn(guildId, userId, channelId, result, roles = []) {
      const { grant, points, streak } = result;
      const reward = grant.reward ? `\n⬆️ Lên **${realmName(grant.realm, grant.after)}**, thưởng thêm **${number(grant.reward)} linh thạch**` : '';
      const text = `✅ ${mention(userId)} tự động điểm danh, nhận **${number(points)} linh thạch** và **${number(grant.amount)} linh khí**. 🔥 Chuỗi: **${number(streak)} ngày**${reward}`;
      try {
        await tell(guildId, userId, [text, ...checkInLines(result)].join('\n'), channelId);
      } finally {
        // Bù role cho người đã đạt mốc trước khi admin cài role mốc.
        await syncRoles({ guildId, userId, realm: grant.realm, roles });
      }
    },
  };
}
