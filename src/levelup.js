import { number } from './format.js';

/** Vì sao không thể dùng role này làm role mốc, hoặc null nếu dùng được. */
export function roleProblem(guild, role) {
  if (role.id === guild.id || role.managed) return 'Role này do Discord hoặc bot khác quản lý.';
  if (!guild.roles.everyone.permissions.has(role.permissions.bitfield, false)) {
    return 'Role này có quyền riêng, không nên phát tự động theo level.';
  }
  if (!role.editable) return 'Bot cần quyền Manage Roles và role của bot phải nằm trên role này.';
  return null;
}

/** Gán các role mốc thành viên đã đạt nhưng chưa có. Lỗi chỉ được ghi log. */
export async function syncLevelRoles(store, member, level) {
  for (const { level: required, role_id: roleId } of store.getLevelRoles(member.guild.id)) {
    if (required > level || member.roles.cache.has(roleId)) continue;
    const role = member.guild.roles.cache.get(roleId);
    const problem = role ? roleProblem(member.guild, role) : 'Role đã bị xóa.';
    if (problem) {
      console.warn(`[${member.guild.name}] Bỏ qua role mốc level ${required}: ${problem}`);
      continue;
    }
    try {
      await member.roles.add(roleId, `Đạt level ${required}`);
    } catch (error) {
      console.error(`[${member.guild.name}] Không gán được role mốc level ${required}:`, error);
    }
  }
}

/** Thông báo và gán role khi vừa lên level. Không bao giờ ném lỗi. */
export async function handleLevelUp(store, member, result, fallbackChannel = null) {
  if (!result || result.after <= result.before) return;
  await syncLevelRoles(store, member, result.after);
  try {
    const channelId = store.getChannel(member.guild.id);
    const channel = channelId ? member.guild.channels.cache.get(channelId) : fallbackChannel;
    await channel?.send({
      content: `🎉 <@${member.id}> đã lên **level ${result.after}** và nhận **${number(result.reward)} điểm**!`,
      allowedMentions: { users: [member.id] },
    });
  } catch (error) {
    console.error(`[${member.guild.name}] Không gửi được thông báo lên level:`, error);
  }
}
